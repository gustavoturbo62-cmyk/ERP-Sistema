<?php
/**
 * Pasarela de Pago Mercado Pago — Checkout Pro (Tarjetas + Yape en Perú)
 * - POST /api/mercadopago-pay.php?action=create_preference -> Crea preferencia Checkout Pro y devuelve init_point.
 * - POST /api/mercadopago-pay.php?action=verify_payment    -> Verifica pago real en API v1/payments/{id},
 *                                                             marca pedido como 'pagado' en kh_orders_list,
 *                                                             emite SSE a Cocina KDS / POS y notifica por WhatsApp.
 * - POST /api/mercadopago-pay.php?action=test_connection   -> Valida Access Token contra /users/me (requiere sesión admin).
 * - POST /api/mercadopago-pay.php?webhook=1                -> Recibe Webhook/IPN oficial de Mercado Pago.
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/storage-lib.php';

header('Cache-Control: no-store, no-cache, must-revalidate');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method !== 'POST' && !(isset($_GET['webhook']) && $_GET['webhook'] === '1')) {
    sendResponse(['ok' => false, 'error' => 'Método no permitido'], 405);
}

$pdo = getDbConnection();
kvInit($pdo);

$rawBody = file_get_contents('php://input');
$payload = [];
if (is_string($rawBody) && trim($rawBody) !== '') {
    $decoded = json_decode($rawBody, true);
    if (is_array($decoded)) {
        $payload = $decoded;
    } elseif (!isset($_GET['webhook'])) {
        sendResponse(['ok' => false, 'error' => 'JSON inválido'], 400);
    }
}

/**
 * Obtiene la configuración de Mercado Pago desde kh_settings_v1 o variables de entorno.
 */
function loadMercadoPagoConfig(PDO $pdo): array {
    $raw = kvGet($pdo, KH_SETTINGS_KEY);
    $settings = $raw ? json_decode($raw, true) : [];
    $companyInfo = is_array($settings['companyInfo'] ?? null) ? $settings['companyInfo'] : [];
    $mp = is_array($companyInfo['mercadoPagoConfig'] ?? null) ? $companyInfo['mercadoPagoConfig'] : [];
    $env = (($mp['environment'] ?? 'test') === 'live') ? 'live' : 'test';

    $accessToken = '';
    if ($env === 'live') {
        $accessToken = trim((string)($mp['liveAccessToken'] ?? ''));
    } else {
        $accessToken = trim((string)($mp['testAccessToken'] ?? ''));
    }
    if ($accessToken === '') {
        $accessToken = trim((string)($mp['accessToken'] ?? ''));
    }
    if ($accessToken === '') {
        $accessToken = trim((string)(getenv('MERCADOPAGO_ACCESS_TOKEN') ?: ''));
    }

    return [
        'enabled'             => !empty($mp['enabled']),
        'environment'         => $env,
        'accessToken'         => $accessToken,
        'yapeEnabled'         => ($mp['yapeEnabled'] ?? true) !== false,
        'binaryMode'          => ($mp['binaryMode'] ?? true) !== false,
        'autoReturn'          => ($mp['autoReturn'] ?? true) !== false,
        'statementDescriptor' => trim((string)($mp['statementDescriptor'] ?? ($companyInfo['commercialName'] ?? 'TIENDA'))),
        'webhookUrl'          => trim((string)($mp['webhookUrl'] ?? '')),
        'webhookSecret'       => trim((string)($mp['webhookSecret'] ?? (getenv('MERCADOPAGO_WEBHOOK_SECRET') ?: ''))),
        'commercialName'      => trim((string)($companyInfo['commercialName'] ?? 'Tienda')),
    ];
}

/**
 * Helper HTTP cURL para la API oficial de Mercado Pago.
 */
function mpApiRequest(string $method, string $url, string $accessToken, ?array $body = null, ?string $idempotencyKey = null): array {
    if (!function_exists('curl_init')) {
        return ['httpCode' => 500, 'data' => ['message' => 'Extensión cURL no disponible en PHP']];
    }
    $headers = [
        'Content-Type: application/json',
        'Authorization: Bearer ' . $accessToken,
    ];
    if ($idempotencyKey) {
        $headers[] = 'X-Idempotency-Key: ' . $idempotencyKey;
    }
    $ch = curl_init($url);
    $opts = [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 20,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_HTTPHEADER     => $headers,
    ];
    if (strtoupper($method) === 'POST') {
        $opts[CURLOPT_POST] = true;
        $opts[CURLOPT_POSTFIELDS] = json_encode($body ?? [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
    curl_setopt_array($ch, $opts);
    $resp = curl_exec($ch);
    $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($resp === false) {
        return ['httpCode' => 0, 'data' => ['message' => 'Error de red con Mercado Pago: ' . $curlErr]];
    }
    $decoded = json_decode($resp, true);
    return [
        'httpCode' => $httpCode,
        'data'     => is_array($decoded) ? $decoded : ['raw' => $resp],
    ];
}

/**
 * Difunde el cambio de clave al bus SSE local/Node.
 */
function notifyMpRealtimeBus(string $key, string $type = 'new_order'): void {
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

/**
 * Envía notificación de pago confirmado por WhatsApp (Octuvia o Meta Cloud API)
 * y la registra en kh_whatsapp_conversations_v1.
 */
function notifyMpWhatsAppOrderPaid(PDO $pdo, array $order, string $ref, string $mpMethodLabel = 'Mercado Pago'): void {
    $phone = preg_replace('/\D+/', '', (string)($order['customerPhone'] ?? ''));
    $orderNum = (string)($order['orderNumber'] ?? '#KH');
    $total = number_format((float)($order['total'] ?? 0), 2, '.', '');
    $confirmText = "✅ *¡Pedido recibido y pago confirmado!*\n"
        . "Recibimos tu pago de *S/ {$total}* vía *{$mpMethodLabel}* para el pedido *{$orderNum}* (Ref: `{$ref}`).\n"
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
                        'id'         => 'wa_mp_' . uniqid(),
                        'sender'     => 'bot',
                        'senderName' => 'Mercado Pago',
                        'type'       => 'text',
                        'text'       => $confirmText,
                        'timestamp'  => $nowIso,
                        'status'     => 'read',
                    ];
                    $c['lastMessageAt'] = $nowIso;
                    $c['lastMessagePreview'] = "✅ Pago Mercado Pago confirmado ({$orderNum})";
                    $updated = true;
                    break;
                }
            }
            unset($c);
            if ($updated) {
                kvSet($pdo, 'kh_whatsapp_conversations_v1', json_encode($convs, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
                notifyMpRealtimeBus('kh_whatsapp_conversations_v1', 'wa_message');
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

/**
 * Marca el pedido como pagado en kh_orders_list y dispara SSE + WhatsApp.
 */
function markMpOrderPaidInStorage(PDO $pdo, string $orderId, string $orderNumber, string $ref, string $mpMethodId = '', ?float $paidAmount = null, string $currencyId = 'PEN'): ?array {
    if (strtoupper($currencyId) !== 'PEN') {
        return null;
    }
    $mutation = kvMutateAtomic($pdo, 'kh_orders_list', function (?string $raw) use ($orderId, $orderNumber, $ref, $paidAmount) {
        $orders = $raw ? json_decode($raw, true) : null;
        if (!is_array($orders)) {
            return ['save' => false, 'value' => null, 'result' => null];
        }

        // Impedir reutilización del mismo paymentId en otro pedido distinto
        foreach ($orders as $existing) {
            if (!is_array($existing)) continue;
            if ($ref !== '' && (string)($existing['mercadoPagoReference'] ?? '') === $ref) {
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
                if ($paidAmount !== null && $expectedTotal > 0 && ($paidAmount + 0.01) < $expectedTotal) {
                    return ['save' => false, 'value' => null, 'result' => null];
                }
                $ord['paymentStatus'] = 'pagado';
                $ord['paymentMethod'] = 'mercadopago';
                $ord['mercadoPagoReference'] = $ref;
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
        $stmt = $pdo->prepare("UPDATE orders SET payment_status = 'pagado', payment_method = 'mercadopago', updated_at = NOW() WHERE id = :id OR order_number = :num");
        $stmt->execute([':id' => (string)($found['id'] ?? $orderId), ':num' => (string)($found['orderNumber'] ?? $orderNumber)]);
    } catch (\Throwable $e) {
        // tabla SQL opcional
    }
    notifyMpRealtimeBus('kh_orders_list', 'new_order');
    $label = stripos($mpMethodId, 'yape') !== false ? 'Mercado Pago (Yape)' : 'Mercado Pago';
    notifyMpWhatsAppOrderPaid($pdo, $found, $ref, $label);
    return $found;
}

function appendQueryParams(string $baseUrl, array $params): string {
    $sep = strpos($baseUrl, '?') !== false ? '&' : '?';
    return $baseUrl . $sep . http_build_query($params);
}

$mpCfg = loadMercadoPagoConfig($pdo);

// =========================================================================
// MODO 1: WEBHOOK / IPN OFICIAL DE MERCADO PAGO (?webhook=1)
// =========================================================================
if (isset($_GET['webhook']) && $_GET['webhook'] === '1') {
    if ($mpCfg['webhookSecret'] !== '') {
        $provided = trim((string)($_GET['secret'] ?? $_SERVER['HTTP_X_WEBHOOK_SECRET'] ?? ''));
        if ($provided === '' || !hash_equals($mpCfg['webhookSecret'], $provided)) {
            sendResponse(['ok' => false, 'error' => 'Secreto de webhook inválido'], 401);
        }
    }

    $topic = strtolower((string)($payload['type'] ?? $payload['topic'] ?? $_GET['type'] ?? $_GET['topic'] ?? ''));
    $paymentId = '';
    if (isset($payload['data']['id'])) {
        $paymentId = (string)$payload['data']['id'];
    } elseif (isset($_GET['data_id'])) {
        $paymentId = (string)$_GET['data_id'];
    } elseif (isset($_GET['id'])) {
        $paymentId = (string)$_GET['id'];
    } elseif (isset($payload['id']) && $topic === 'payment') {
        $paymentId = (string)$payload['id'];
    }

    if ($paymentId === '' || ($topic !== '' && $topic !== 'payment')) {
        sendResponse(['ok' => true, 'ignored' => true, 'topic' => $topic]);
    }

    if ($mpCfg['accessToken'] === '') {
        sendResponse(['ok' => false, 'error' => 'Mercado Pago Access Token no configurado'], 500);
    }

    $resp = mpApiRequest('GET', 'https://api.mercadopago.com/v1/payments/' . rawurlencode($paymentId), $mpCfg['accessToken']);
    $pay = $resp['data'];
    if ($resp['httpCode'] < 200 || $resp['httpCode'] >= 300 || !is_array($pay)) {
        sendResponse(['ok' => false, 'error' => 'No se pudo consultar el pago en Mercado Pago'], 502);
    }

    $status = strtolower((string)($pay['status'] ?? ''));
    if ($status !== 'approved') {
        sendResponse(['ok' => true, 'status' => $status, 'matched' => false]);
    }

    $extRef = trim((string)($pay['external_reference'] ?? ''));
    $meta = is_array($pay['metadata'] ?? null) ? $pay['metadata'] : [];
    $orderId = trim((string)($meta['order_id'] ?? $extRef));
    $orderNum = trim((string)($meta['order_number'] ?? ''));
    $mpMethodId = (string)($pay['payment_method_id'] ?? '');
    $mpAmount = isset($pay['transaction_amount']) ? (float)$pay['transaction_amount'] : null;
    $mpCurrency = (string)($pay['currency_id'] ?? 'PEN');
    $mpRef = 'MP-' . $paymentId;

    $updated = markMpOrderPaidInStorage($pdo, $orderId, $orderNum, $mpRef, $mpMethodId, $mpAmount, $mpCurrency);
    sendResponse([
        'ok'      => true,
        'status'  => $status,
        'matched' => $updated !== null,
        'orderId' => $updated['id'] ?? $orderId,
    ]);
}

$action = (string)($_GET['action'] ?? $payload['action'] ?? 'create_preference');

// =========================================================================
// MODO 2: PROBAR CONEXIÓN CON ACCESS TOKEN (?action=test_connection)
// =========================================================================
if ($action === 'test_connection') {
    $reqTok = requestToken();
    $staff = $reqTok !== '' ? verifyStaffToken($reqTok) : null;
    if ($staff === null || ($staff['roleId'] ?? '') !== 'role-admin') {
        sendResponse(['ok' => false, 'error' => 'Sesión de administrador requerida'], 403);
    }
    $tokenToTest = trim((string)($payload['accessToken'] ?? $mpCfg['accessToken']));
    if ($tokenToTest === '') {
        sendResponse(['ok' => false, 'error' => 'Ingresa un Access Token de Mercado Pago para probar la conexión.'], 400);
    }
    $resp = mpApiRequest('GET', 'https://api.mercadopago.com/users/me', $tokenToTest);
    if ($resp['httpCode'] < 200 || $resp['httpCode'] >= 300) {
        $msg = (string)($resp['data']['message'] ?? 'Credenciales inválidas en Mercado Pago');
        sendResponse(['ok' => false, 'error' => $msg, 'httpCode' => $resp['httpCode']], 400);
    }
    $siteId = (string)($resp['data']['site_id'] ?? '');
    sendResponse([
        'ok'            => true,
        'userId'        => $resp['data']['id'] ?? null,
        'nickname'      => $resp['data']['nickname'] ?? '',
        'email'         => $resp['data']['email'] ?? '',
        'siteId'        => $siteId,
        'yapeSupported' => strtoupper($siteId) === 'MPE',
    ]);
}

// =========================================================================
// MODO 3: VERIFICAR PAGO AL RETORNAR DE CHECKOUT PRO (?action=verify_payment)
// =========================================================================
if ($action === 'verify_payment') {
    $paymentId = trim((string)($payload['paymentId'] ?? $payload['collection_id'] ?? ''));
    $orderId = trim((string)($payload['orderId'] ?? ''));
    $orderNumber = trim((string)($payload['orderNumber'] ?? ''));

    if ($paymentId === '') {
        sendResponse(['ok' => false, 'error' => 'Falta el ID de pago (payment_id) de Mercado Pago'], 400);
    }
    if ($mpCfg['accessToken'] === '') {
        sendResponse(['ok' => false, 'error' => 'Access Token de Mercado Pago no configurado en el servidor'], 500);
    }

    $resp = mpApiRequest('GET', 'https://api.mercadopago.com/v1/payments/' . rawurlencode($paymentId), $mpCfg['accessToken']);
    $pay = $resp['data'];
    if ($resp['httpCode'] < 200 || $resp['httpCode'] >= 300 || !is_array($pay)) {
        $msg = (string)($pay['message'] ?? 'No se pudo verificar el pago en Mercado Pago');
        sendResponse(['ok' => false, 'error' => $msg], 400);
    }

    $status = strtolower((string)($pay['status'] ?? 'unknown'));
    $statusDetail = (string)($pay['status_detail'] ?? '');
    $mpMethodId = (string)($pay['payment_method_id'] ?? '');
    $extRef = trim((string)($pay['external_reference'] ?? ''));
    $meta = is_array($pay['metadata'] ?? null) ? $pay['metadata'] : [];

    $resolvedOrderId = trim((string)($meta['order_id'] ?? $extRef));
    $resolvedOrderNumber = trim((string)($meta['order_number'] ?? ''));
    $mpAmount = isset($pay['transaction_amount']) ? (float)$pay['transaction_amount'] : null;
    $mpCurrency = (string)($pay['currency_id'] ?? 'PEN');

    // Exigir coincidencia cuando el cliente envía orderId/orderNumber
    if ($orderId !== '' && $resolvedOrderId !== '' && $orderId !== $resolvedOrderId) {
        sendResponse(['ok' => false, 'error' => 'El pago no corresponde al pedido indicado.'], 403);
    }
    if ($orderNumber !== '' && $resolvedOrderNumber !== '' && $orderNumber !== $resolvedOrderNumber) {
        sendResponse(['ok' => false, 'error' => 'El pago no corresponde al número de pedido indicado.'], 403);
    }
    if ($resolvedOrderId === '' && $orderId !== '') $resolvedOrderId = $orderId;
    if ($resolvedOrderNumber === '' && $orderNumber !== '') $resolvedOrderNumber = $orderNumber;

    $updatedOrder = null;
    if ($status === 'approved' && ($resolvedOrderId !== '' || $resolvedOrderNumber !== '')) {
        $updatedOrder = markMpOrderPaidInStorage(
            $pdo,
            $resolvedOrderId,
            $resolvedOrderNumber,
            'MP-' . $paymentId,
            $mpMethodId,
            $mpAmount,
            $mpCurrency
        );
        if ($updatedOrder === null) {
            sendResponse(['ok' => false, 'error' => 'Pago inválido, monto insuficiente o ya asociado a otro pedido.'], 409);
        }
    }

    sendResponse([
        'ok'              => $status === 'approved',
        'status'          => $status,
        'statusDetail'    => $statusDetail,
        'paymentId'       => (string)($pay['id'] ?? $paymentId),
        'reference'       => 'MP-' . (string)($pay['id'] ?? $paymentId),
        'paymentMethodId' => $mpMethodId,
        'externalRef'     => $extRef,
        'orderId'         => $updatedOrder['id'] ?? $resolvedOrderId,
        'order'           => $updatedOrder,
    ]);
}

// =========================================================================
// MODO 3B: COBRO DIRECTO CON YAPE (Checkout API v1/payments, Síncrono)
// =========================================================================
if ($action === 'charge_yape') {
    if ($mpCfg['accessToken'] === '') {
        sendResponse([
            'ok'    => false,
            'error' => 'Configura el Access Token de Mercado Pago en Configuración → Empresa → Pagos.',
        ], 400);
    }

    $token = trim((string)($payload['token'] ?? ''));
    $amount = round((float)($payload['amount'] ?? $payload['transaction_amount'] ?? 0), 2);
    $description = mb_substr(trim((string)($payload['description'] ?? "Pedido {$mpCfg['commercialName']}")), 0, 250);
    $orderId = trim((string)($payload['orderId'] ?? ''));
    $orderNumber = trim((string)($payload['orderNumber'] ?? ''));
    $payerEmail = trim((string)($payload['email'] ?? $payload['customerEmail'] ?? ''));
    if ($payerEmail === '' || !filter_var($payerEmail, FILTER_VALIDATE_EMAIL)) {
        $payerEmail = 'cliente@pizzakhalessi.com';
    }

    if ($token === '') {
        sendResponse(['ok' => false, 'error' => 'Falta el token de Yape generado por MercadoPago.js.'], 400);
    }
    if ($amount <= 0) {
        sendResponse(['ok' => false, 'error' => 'El monto a cobrar con Yape debe ser mayor a S/ 0.00.'], 400);
    }

    $paymentBody = [
        'transaction_amount' => $amount,
        'token'              => $token,
        'description'        => $description,
        'installments'       => 1,
        'payment_method_id'  => 'yape',
        'payer'              => [
            'email' => $payerEmail,
        ],
    ];
    if ($orderId !== '' || $orderNumber !== '') {
        $paymentBody['external_reference'] = $orderId !== '' ? $orderId : $orderNumber;
        $paymentBody['metadata'] = [
            'order_id'     => $orderId,
            'order_number' => $orderNumber,
        ];
    }

    $idempKey = 'mp-yape-' . substr(md5($token . '|' . $amount . '|' . $orderId), 0, 24);
    $resp = mpApiRequest('POST', 'https://api.mercadopago.com/v1/payments', $mpCfg['accessToken'], $paymentBody, $idempKey);
    $pay = $resp['data'];

    if ($resp['httpCode'] < 200 || $resp['httpCode'] >= 300 || !is_array($pay)) {
        $causeMsg = '';
        if (!empty($pay['cause']) && is_array($pay['cause']) && isset($pay['cause'][0]['description'])) {
            $causeMsg = (string)$pay['cause'][0]['description'];
        }
        $errMsg = $causeMsg !== '' ? $causeMsg : (string)($pay['message'] ?? 'No se pudo procesar el pago con Yape.');
        sendResponse(['ok' => false, 'error' => $errMsg, 'details' => $pay['cause'] ?? null], 400);
    }

    $status = strtolower((string)($pay['status'] ?? ''));
    $statusDetail = (string)($pay['status_detail'] ?? '');
    $paymentId = (string)($pay['id'] ?? '');
    $ref = 'MP-YAPE-' . $paymentId;

    if ($status !== 'approved') {
        $friendlyErrors = [
            'cc_rejected_call_for_authorize' => 'Yape rechazó la operación. Verifica tu límite diario o genera un nuevo código.',
            'cc_rejected_insufficient_amount' => 'Saldo insuficiente en tu cuenta Yape.',
            'cc_rejected_other_reason'       => 'No se pudo completar el pago con Yape. Genera un nuevo código de aprobación e intenta de nuevo.',
            'cc_rejected_bad_filled_security_code' => 'El código de aprobación Yape (6 dígitos) es incorrecto o ya expiró.',
        ];
        $msg = $friendlyErrors[$statusDetail] ?? "Pago con Yape no aprobado ({$statusDetail}). Genera un nuevo código en tu app Yape e intenta de nuevo.";
        sendResponse([
            'ok'           => false,
            'status'       => $status,
            'statusDetail' => $statusDetail,
            'paymentId'    => $paymentId,
            'error'        => $msg,
        ], 400);
    }

    $amountCents = (int)round($amount * 100);
    if ($amountCents > 0) {
        khRecordVerifiedPayment($pdo, $ref, $amountCents);
    }

    $updatedOrder = null;
    if ($orderId !== '' || $orderNumber !== '') {
        $updatedOrder = markMpOrderPaidInStorage($pdo, $orderId, $orderNumber, $ref, 'yape');
    }

    sendResponse([
        'ok'              => true,
        'status'          => 'approved',
        'statusDetail'    => $statusDetail,
        'paymentId'       => $paymentId,
        'reference'       => $ref,
        'paymentMethodId' => 'yape',
        'order'           => $updatedOrder,
    ]);
}

// =========================================================================
// MODO 4: CREAR PREFERENCIA CHECKOUT PRO (?action=create_preference)
// =========================================================================
if ($mpCfg['accessToken'] === '') {
    sendResponse([
        'ok'    => false,
        'error' => 'Configura el Access Token de Mercado Pago en Configuración → Empresa → Pasarela de Pagos.',
    ], 400);
}

$orderId = trim((string)($payload['orderId'] ?? ''));
$orderNumber = trim((string)($payload['orderNumber'] ?? ('PED-' . time())));
$totalSoles = round((float)($payload['total'] ?? 0), 2);
if ($totalSoles <= 0) {
    sendResponse(['ok' => false, 'error' => 'El monto total del pedido debe ser mayor a S/ 0.00'], 400);
}

// Construir ítems para Checkout Pro (moneda PEN para habilitar Yape en Perú)
$mpItems = [];
$rawItems = is_array($payload['items'] ?? null) ? $payload['items'] : [];
$itemsSum = 0.0;
foreach ($rawItems as $it) {
    if (!is_array($it)) continue;
    $qty = max(1, (int)($it['quantity'] ?? 1));
    $unitPrice = round((float)($it['unitPrice'] ?? $it['unit_price'] ?? 0), 2);
    if ($unitPrice <= 0) continue;
    $title = mb_substr(trim((string)($it['title'] ?? $it['name'] ?? 'Producto')), 0, 250);
    $mpItems[] = [
        'title'       => $title !== '' ? $title : 'Producto',
        'quantity'    => $qty,
        'unit_price'  => $unitPrice,
        'currency_id' => 'PEN',
    ];
    $itemsSum += ($qty * $unitPrice);
}

// Si hay diferencia por envío o descuento, o no llegaron ítems, consolidar en un único ítem exacto
// para garantizar que el total cobrado en Checkout Pro coincida al centavo con el pedido.
if (count($mpItems) === 0 || abs($itemsSum - $totalSoles) > 0.01) {
    $mpItems = [[
        'title'       => mb_substr("Pedido {$orderNumber} — {$mpCfg['commercialName']}", 0, 250),
        'quantity'    => 1,
        'unit_price'  => $totalSoles,
        'currency_id' => 'PEN',
    ]];
}

$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$defaultOrigin = !empty($_SERVER['HTTP_HOST']) ? ($scheme . '://' . $_SERVER['HTTP_HOST']) : '';
$backUrlBase = trim((string)($payload['backUrlBase'] ?? $defaultOrigin));
if ($backUrlBase === '') {
    $backUrlBase = 'https://localhost/';
}

$commonBackParams = [
    'mp_return' => '1',
    'mp_order'  => $orderId !== '' ? $orderId : $orderNumber,
];

$successUrl = appendQueryParams($backUrlBase, array_merge($commonBackParams, ['mp_status' => 'approved']));
$failureUrl = appendQueryParams($backUrlBase, array_merge($commonBackParams, ['mp_status' => 'failure']));
$pendingUrl = appendQueryParams($backUrlBase, array_merge($commonBackParams, ['mp_status' => 'pending']));

$payerName = trim((string)($payload['customerName'] ?? ''));
$payerEmail = trim((string)($payload['customerEmail'] ?? ''));
$payerPhone = preg_replace('/\D+/', '', (string)($payload['customerPhone'] ?? ''));

$payer = [];
if ($payerName !== '') $payer['name'] = $payerName;
if ($payerEmail !== '' && filter_var($payerEmail, FILTER_VALIDATE_EMAIL)) {
    $payer['email'] = $payerEmail;
}
if ($payerPhone !== '') {
    $payer['phone'] = ['number' => $payerPhone];
}

$statementDesc = preg_replace('/[^A-Za-z0-9 ]/', '', $mpCfg['statementDescriptor']);
$statementDesc = trim(substr((string)$statementDesc, 0, 22));

$prefBody = [
    'items'              => $mpItems,
    'external_reference' => $orderId !== '' ? $orderId : $orderNumber,
    'back_urls'          => [
        'success' => $successUrl,
        'failure' => $failureUrl,
        'pending' => $pendingUrl,
    ],
    'binary_mode'        => (bool)$mpCfg['binaryMode'],
    'metadata'           => [
        'order_id'     => $orderId,
        'order_number' => $orderNumber,
        'tenant_id'    => (string)($payload['tenantId'] ?? ''),
    ],
];

if (!empty($payer)) {
    $prefBody['payer'] = $payer;
}
if ($statementDesc !== '') {
    $prefBody['statement_descriptor'] = $statementDesc;
}

// Mercado Pago solo permite auto_return cuando back_urls.success es HTTPS público (no localhost)
$isPublicHttpsBack = (stripos($successUrl, 'https://') === 0) && !preg_match('/localhost|127\.0\.0\.1/i', $successUrl);
if ($mpCfg['autoReturn'] && $isPublicHttpsBack) {
    $prefBody['auto_return'] = 'approved';
}

// Notification URL (Webhook) solo si es HTTPS público
$whUrl = $mpCfg['webhookUrl'];
if ($whUrl === '' && $defaultOrigin !== '') {
    $whUrl = rtrim($defaultOrigin, '/') . '/api/mercadopago-pay.php?webhook=1';
}
if ($whUrl !== '' && $mpCfg['webhookSecret'] !== '' && stripos($whUrl, 'secret=') === false) {
    $whUrl = appendQueryParams($whUrl, ['secret' => $mpCfg['webhookSecret']]);
}
if (stripos($whUrl, 'https://') === 0 && !preg_match('/localhost|127\.0\.0\.1/i', $whUrl)) {
    $prefBody['notification_url'] = $whUrl;
}

$idempKey = 'mp-pref-' . ($orderId !== '' ? $orderId : $orderNumber) . '-' . substr(md5((string)$totalSoles), 0, 8);
$resp = mpApiRequest('POST', 'https://api.mercadopago.com/checkout/preferences', $mpCfg['accessToken'], $prefBody, $idempKey);
$pref = $resp['data'];

if ($resp['httpCode'] < 200 || $resp['httpCode'] >= 300 || empty($pref['id'])) {
    $errMsg = (string)($pref['message'] ?? $pref['error'] ?? 'Mercado Pago rechazó la creación de la preferencia.');
    sendResponse([
        'ok'      => false,
        'error'   => $errMsg,
        'details' => $pref['cause'] ?? null,
    ], 400);
}

$initPoint = (string)($pref['init_point'] ?? '');
$sandboxInitPoint = (string)($pref['sandbox_init_point'] ?? '');
$checkoutUrl = ($mpCfg['environment'] === 'test' && $sandboxInitPoint !== '')
    ? $sandboxInitPoint
    : $initPoint;

sendResponse([
    'ok'               => true,
    'preferenceId'     => (string)$pref['id'],
    'initPoint'        => $initPoint,
    'sandboxInitPoint' => $sandboxInitPoint,
    'checkoutUrl'      => $checkoutUrl,
    'environment'      => $mpCfg['environment'],
]);
