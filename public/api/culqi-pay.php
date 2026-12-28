<?php
/**
 * Pasarela de Pago Culqi (Cobro directo por Enlace de Pedido + Webhook oficial de Culqi)
 * - POST /api/culqi-pay.php           -> Cobra token Culqi (sk_test_/sk_live_) o valida sandbox,
 *                                        marca el pedido como 'pagado' en kh_orders_list,
 *                                        emite SSE a Cocina KDS / POS / Bandeja y notifica por WhatsApp.
 * - POST /api/culqi-pay.php?webhook=1 -> Recibe eventos webhook de Culqi (charge.creation.succeeded,
 *                                        order.status.changed) para confirmar pagos asincronos.
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/storage-lib.php';

header('Cache-Control: no-store, no-cache, must-revalidate');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sendResponse(['ok' => false, 'error' => 'Metodo no permitido'], 405);
}

$pdo = getDbConnection();
kvInit($pdo);

$rawBody = file_get_contents('php://input');
$payload = json_decode((string)$rawBody, true);
if (!is_array($payload)) {
    sendResponse(['ok' => false, 'error' => 'JSON invalido'], 400);
}

// =========================================================================
// MODO 0: REGISTRAR PEDIDO DE WHATSAPP EN MYSQL PARA /pagar/<orderId>
// =========================================================================
if (isset($_GET['action']) && $_GET['action'] === 'register_wa_order') {
    $reqTok = requestToken();
    $realtimeSecret = defined('ERP_REALTIME_SECRET')
        ? (string)ERP_REALTIME_SECRET
        : (string)(getenv('ERP_REALTIME_SECRET') ?: '');
    $isAuthorized = ($reqTok !== '' && verifyStaffToken($reqTok) !== null)
        || ($realtimeSecret !== '' && $reqTok !== '' && hash_equals($realtimeSecret, $reqTok));
    if (!$isAuthorized) {
        sendResponse(['ok' => false, 'error' => 'No autorizado para registrar pedidos WhatsApp'], 401);
    }

    $newOrd = is_array($payload['order'] ?? null) ? $payload['order'] : null;
    if (!$newOrd || empty($newOrd['id']) || empty($newOrd['orderNumber'])) {
        sendResponse(['ok' => false, 'error' => 'Pedido invalido'], 400);
    }
    $ordId = (string)$newOrd['id'];
    if (strpos($ordId, 'ord_wa_') !== 0 && strpos((string)$newOrd['orderNumber'], 'WA-') !== 0) {
        sendResponse(['ok' => false, 'error' => 'Solo pedidos WhatsApp permitidos en este endpoint'], 403);
    }
    $mutation = kvMutateAtomic($pdo, 'kh_orders_list', function (?string $rawList) use ($ordId, $newOrd) {
        $ordersList = $rawList ? json_decode($rawList, true) : [];
        if (!is_array($ordersList)) $ordersList = [];
        foreach ($ordersList as $existing) {
            if (is_array($existing) && (string)($existing['id'] ?? '') === $ordId) {
                return ['save' => false, 'value' => null, 'result' => true];
            }
        }
        array_unshift($ordersList, $newOrd);
        if (count($ordersList) > 600) {
            $ordersList = array_slice($ordersList, 0, 600);
        }
        return [
            'save'   => true,
            'value'  => json_encode($ordersList, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'result' => false,
        ];
    });
    $exists = (bool)$mutation['result'];
    if (!$exists) {
        notifyRealtimeBus('kh_orders_list', 'new_order');
    }
    sendResponse(['ok' => true, 'orderId' => $ordId, 'created' => !$exists]);
}

// =========================================================================
// MODO 0B: NOTIFICAR PEDIDO DE TIENDA ONLINE / WEBVIEW POR WHATSAPP (OCTUVIA)
// =========================================================================
if (isset($_GET['action']) && $_GET['action'] === 'notify_store_order') {
    $ord = is_array($payload['order'] ?? null) ? $payload['order'] : null;
    $ordId = is_array($ord) ? trim((string)($ord['id'] ?? '')) : '';
    if ($ordId === '') {
        sendResponse(['ok' => false, 'error' => 'ID de pedido faltante'], 400);
    }
    // Verificar que el pedido realmente exista en el servidor (evita abuso como relay de spam por WhatsApp)
    $rawList = kvGet($pdo, 'kh_orders_list');
    $ordersList = $rawList ? json_decode($rawList, true) : [];
    $serverOrd = null;
    if (is_array($ordersList)) {
        foreach ($ordersList as $existing) {
            if (is_array($existing) && (string)($existing['id'] ?? '') === $ordId) {
                $serverOrd = $existing;
                break;
            }
        }
    }
    if ($serverOrd === null || empty($serverOrd['customerPhone'])) {
        sendResponse(['ok' => false, 'error' => 'Pedido no encontrado en servidor'], 404);
    }
    $ref = trim((string)($serverOrd['culqiReference'] ?? 'TIENDA-ONLINE'));
    if ($ref === '') $ref = 'TIENDA-ONLINE';
    notifyWhatsAppOrderPaid($pdo, $serverOrd, $ref);
    sendResponse(['ok' => true, 'notified' => true]);
}

/**
 * Difunde el cambio de clave al bus SSE local/Node.
 */
function notifyRealtimeBus(string $key, string $type = 'new_order'): void {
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
    $streamHeaders = "Content-Type: application/json\r\n";
    if ($secret !== '') {
        $curlHeaders[] = 'X-ERP-Token: ' . $secret;
        $streamHeaders .= "X-ERP-Token: {$secret}\r\n";
    }

    foreach ($targets as $url) {
        $isLoopback = (strpos($url, 'http://127.0.0.1') === 0 || strpos($url, 'http://localhost') === 0);
        if (function_exists('curl_init')) {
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
        } else {
            $ctx = stream_context_create([
                'http' => [
                    'method'  => 'POST',
                    'header'  => $streamHeaders,
                    'content' => $body,
                    'timeout' => 0.7,
                ],
                'ssl' => [
                    'verify_peer'      => !$isLoopback,
                    'verify_peer_name' => !$isLoopback,
                ],
            ]);
            if (@file_get_contents($url, false, $ctx) !== false) {
                break;
            }
        }
    }
}

/**
 * Envía mensaje de confirmación al cliente por WhatsApp Cloud API si está configurado
 * y registra el mensaje en kh_whatsapp_conversations_v1 para la Bandeja Omnicanal.
 */
function notifyWhatsAppOrderPaid(PDO $pdo, array $order, string $ref): void {
    $phone = preg_replace('/\D+/', '', (string)($order['customerPhone'] ?? ''));
    $orderNum = (string)($order['orderNumber'] ?? '#KH');
    $total = number_format((float)($order['total'] ?? 0), 2, '.', '');
    $confirmText = "✅ *¡Pedido recibido y pago confirmado!*\n"
        . "Recibimos tu pago de *S/ {$total}* para el pedido *{$orderNum}* (Ref: `{$ref}`).\n"
        . "Tu pedido acaba de pasar automáticamente a *Cocina* 🍕🔥. Te avisaremos por aquí apenas salga listo.";

    // 1. Actualizar hilo en kh_whatsapp_conversations_v1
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
                        'id'         => 'wa_pay_' . uniqid(),
                        'sender'     => 'bot',
                        'senderName' => 'Pasarela Culqi',
                        'text'       => $confirmText,
                        'timestamp'  => $nowIso,
                        'status'     => 'delivered',
                    ];
                    $c['lastMessageAt'] = $nowIso;
                    $tags = isset($c['tags']) && is_array($c['tags']) ? $c['tags'] : [];
                    $tags = array_values(array_filter($tags, fn($t) => $t !== 'Pendiente Pago'));
                    if (!in_array('Pedido Activo', $tags, true)) $tags[] = 'Pedido Activo';
                    $c['tags'] = $tags;
                    $updated = true;
                    break;
                }
            }
            unset($c);
            if ($updated) {
                kvSet($pdo, 'kh_whatsapp_conversations_v1', json_encode($convs, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
                notifyRealtimeBus('kh_whatsapp_conversations_v1', 'generic');
            }
        }
    }

    // 2. Enviar por Octuvia API (prioridad) o Meta WhatsApp Cloud API si hay credenciales activas
    if ($phone === '') return;
    $waCfgRaw = kvGet($pdo, 'kh_whatsapp_config_v1');
    $waCfg = $waCfgRaw ? json_decode($waCfgRaw, true) : null;
    if (!is_array($waCfg)) return;

    $tenantId = (string)($order['tenantId'] ?? '');
    $creds = null;
    $mode = (string)($waCfg['numberMode'] ?? $waCfg['routingMode'] ?? 'centralized');
    $central = $waCfg['centralizedCredentials'] ?? $waCfg['centralCredentials'] ?? null;
    if ($mode === 'per_branch' && !empty($waCfg['branchCredentials'][$tenantId]['enabled'])) {
        $creds = $waCfg['branchCredentials'][$tenantId];
    } elseif (is_array($central) && !empty($central['enabled'])) {
        $creds = $central;
    } elseif (is_array($central) && (!empty($central['octuviaApiKey']) || !empty($central['accessToken']))) {
        $creds = $central;
    }
    if (!is_array($creds)) return;

    if (strlen($phone) === 9 && $phone[0] === '9') {
        $phone = '51' . $phone;
    }

    // 2A. Octuvia API (https://api.octuvia.com/v1/messages)
    $octuviaKey = trim((string)($creds['octuviaApiKey'] ?? ''));
    $octuviaAccountId = trim((string)($creds['octuviaAccountId'] ?? ''));
    if ($octuviaKey !== '' && $octuviaAccountId !== '' && function_exists('curl_init')) {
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

    // 2B. Fallback Meta Cloud API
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

    if (function_exists('curl_init')) {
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
}

/**
 * Marca un pedido como pagado en kh_orders_list y dispara SSE + WhatsApp.
 */
function markOrderPaidInStorage(PDO $pdo, string $orderId, string $orderNumber, string $ref, string $methodUsed): ?array {
    $raw = kvGet($pdo, 'kh_orders_list');
    $orders = $raw ? json_decode($raw, true) : null;
    if (!is_array($orders)) return null;

    $found = null;
    $nowIso = gmdate('c');
    foreach ($orders as &$ord) {
        if (!is_array($ord)) continue;
        $matchId = ($orderId !== '' && (string)($ord['id'] ?? '') === $orderId);
        $matchNum = ($orderNumber !== '' && (string)($ord['orderNumber'] ?? '') === $orderNumber);
        if ($matchId || $matchNum) {
            if (($ord['paymentStatus'] ?? '') === 'pagado') {
                return $ord;
            }
            $ord['paymentStatus'] = 'pagado';
            $ord['paymentMethod'] = ($methodUsed === 'yape' || $methodUsed === 'billetera') ? 'yape_plin' : 'culqi';
            $ord['culqiReference'] = $ref;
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

    if ($found === null) return null;

    kvSet($pdo, 'kh_orders_list', json_encode($orders, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    notifyRealtimeBus('kh_orders_list', 'new_order');
    notifyWhatsAppOrderPaid($pdo, $found, $ref);
    return $found;
}

// =========================================================================
// MODO 1: WEBHOOK OFICIAL DE CULQI (?webhook=1)
// =========================================================================
if (isset($_GET['webhook']) && $_GET['webhook'] === '1') {
    $whSettingsRaw = kvGet($pdo, KH_SETTINGS_KEY);
    $whSettings = $whSettingsRaw ? json_decode($whSettingsRaw, true) : [];
    $whCulqiCfg = $whSettings['companyInfo']['culqiConfig'] ?? [];
    $expectedWhSecret = trim((string)($whCulqiCfg['webhookSecret'] ?? getenv('CULQI_WEBHOOK_SECRET') ?: ''));
    if ($expectedWhSecret === '') {
        sendResponse(['ok' => false, 'error' => 'Webhook Culqi no configurado (falta webhookSecret)'], 403);
    }
    $providedWhSecret = trim((string)(
        $_SERVER['HTTP_X_CULQI_WEBHOOK_SECRET']
        ?? $_SERVER['HTTP_X_WEBHOOK_SECRET']
        ?? $_GET['secret']
        ?? ''
    ));
    if ($providedWhSecret === '' || !hash_equals($expectedWhSecret, $providedWhSecret)) {
        sendResponse(['ok' => false, 'error' => 'Firma o secreto de webhook inválido'], 401);
    }

    $eventType = (string)($payload['type'] ?? '');
    $eventData = $payload['data'] ?? [];
    if (is_string($eventData)) {
        $decoded = json_decode($eventData, true);
        if (is_array($decoded)) $eventData = $decoded;
    }

    $isPaidEvent =
        $eventType === 'charge.creation.succeeded' ||
        ($eventType === 'order.status.changed' && strtolower((string)($eventData['state'] ?? '')) === 'paid');

    if (!$isPaidEvent || !is_array($eventData)) {
        sendResponse(['ok' => true, 'ignored' => true, 'type' => $eventType]);
    }

    $meta = is_array($eventData['metadata'] ?? null) ? $eventData['metadata'] : [];
    $orderId = (string)($meta['order_id'] ?? $eventData['order_number'] ?? '');
    $orderNum = (string)($meta['order_number'] ?? '');
    $ref = (string)($eventData['id'] ?? $eventData['reference_code'] ?? ('CULQI-WH-' . time()));

    $updated = markOrderPaidInStorage($pdo, $orderId, $orderNum, $ref, 'culqi');
    sendResponse([
        'ok'      => true,
        'matched' => $updated !== null,
        'orderId' => $updated['id'] ?? null,
    ]);
}

// =========================================================================
// HELPER: ENVIAR CORREO DE CONFIRMACIÓN DE PAGO AL CLIENTE (Y COPIA COMERCIO)
// =========================================================================
function sendPaymentConfirmationEmail(
    array $settings,
    string $toEmail,
    string $chargeId,
    int $amountCents,
    string $description,
    string $customerName = '',
    string $methodLabel = 'Culqi (Tarjeta / Yape)'
): bool {
    $toEmail = trim($toEmail);
    if (!filter_var($toEmail, FILTER_VALIDATE_EMAIL)) {
        return false;
    }

    $company = is_array($settings['companyInfo'] ?? null) ? $settings['companyInfo'] : [];
    $brandName = trim((string)($company['commercialName'] ?? 'Pizza Khalessi'));
    if ($brandName === '') $brandName = 'Pizza Khalessi';

    $host = preg_replace('/^www\./i', '', (string)($_SERVER['HTTP_HOST'] ?? 'pizzakhalessi.com'));
    $host = preg_replace('/:\d+$/', '', (string)$host);
    if ($host === '' || $host === 'localhost') $host = 'pizzakhalessi.com';

    $fromEmail = 'no-reply@' . $host;
    $merchantEmail = trim((string)($company['email'] ?? ''));

    // No enviar correo al correo fallback genérico si el cliente no ingresó uno real
    if (strtolower($toEmail) === 'cliente@pizzakhalessi.com') {
        if (!filter_var($merchantEmail, FILTER_VALIDATE_EMAIL)) {
            return false;
        }
        $toEmail = $merchantEmail;
        $merchantEmail = '';
    }

    $amountFormatted = number_format($amountCents / 100, 2, '.', ',');
    try {
        $tz = new DateTimeZone('America/Lima');
        $dateStr = (new DateTimeImmutable('now', $tz))->format('d/m/Y h:i A');
    } catch (Throwable $e) {
        $dateStr = date('d/m/Y H:i');
    }

    $safeBrand = htmlspecialchars($brandName, ENT_QUOTES, 'UTF-8');
    $safeName = htmlspecialchars($customerName !== '' ? $customerName : 'Cliente', ENT_QUOTES, 'UTF-8');
    $safeDesc = htmlspecialchars($description !== '' ? $description : 'Pedido Online', ENT_QUOTES, 'UTF-8');
    $safeRef = htmlspecialchars($chargeId, ENT_QUOTES, 'UTF-8');
    $safeMethod = htmlspecialchars($methodLabel, ENT_QUOTES, 'UTF-8');

    $subject = '=?UTF-8?B?' . base64_encode("Confirmación de pago S/ {$amountFormatted} — {$brandName}") . '?=';
    $html = <<<HTML
<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"><title>Confirmación de Pago</title></head>
<body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e4e4e7;">
    <div style="background:#18181b;color:#ffffff;padding:20px 24px;">
      <div style="font-size:18px;font-weight:700;">{$safeBrand}</div>
      <div style="font-size:12px;color:#a1a1aa;margin-top:4px;">Comprobante de pago aprobado</div>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 12px;font-size:14px;">Hola <strong>{$safeName}</strong>,</p>
      <p style="margin:0 0 18px;font-size:14px;color:#3f3f46;">Tu pago ha sido procesado correctamente a través de nuestra pasarela Culqi.</p>
      <div style="background:#f9fafb;border:1px solid #e4e4e7;border-radius:12px;padding:16px;margin-bottom:18px;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <tr><td style="padding:6px 0;color:#71717a;">Monto pagado</td><td style="padding:6px 0;text-align:right;font-weight:700;font-size:16px;color:#059669;">S/ {$amountFormatted}</td></tr>
          <tr><td style="padding:6px 0;color:#71717a;">Concepto</td><td style="padding:6px 0;text-align:right;font-weight:600;">{$safeDesc}</td></tr>
          <tr><td style="padding:6px 0;color:#71717a;">Método</td><td style="padding:6px 0;text-align:right;">{$safeMethod}</td></tr>
          <tr><td style="padding:6px 0;color:#71717a;">Código de operación</td><td style="padding:6px 0;text-align:right;font-family:monospace;">{$safeRef}</td></tr>
          <tr><td style="padding:6px 0;color:#71717a;">Fecha y hora</td><td style="padding:6px 0;text-align:right;">{$dateStr}</td></tr>
        </table>
      </div>
      <p style="margin:0;font-size:12px;color:#71717a;">Conserva este correo como constancia de tu compra. Si tienes alguna consulta, contáctanos indicando tu código de operación.</p>
    </div>
  </div>
</body>
</html>
HTML;

    $headers = [
        'MIME-Version: 1.0',
        'Content-Type: text/html; charset=UTF-8',
        'From: ' . '=?UTF-8?B?' . base64_encode($brandName) . '?= <' . $fromEmail . '>',
    ];
    if (filter_var($merchantEmail, FILTER_VALIDATE_EMAIL)) {
        $headers[] = 'Reply-To: ' . $merchantEmail;
        if (strtolower($merchantEmail) !== strtolower($toEmail)) {
            $headers[] = 'Bcc: ' . $merchantEmail;
        }
    }

    return @mail($toEmail, $subject, $html, implode("\r\n", $headers));
}

// =========================================================================
// HELPER: RESOLVER LLAVE SECRETA CULQI DESDE AJUSTES DEL SERVIDOR
// =========================================================================
function resolveCulqiServerAuth(PDO $pdo): array {
    $settingsRaw = kvGet($pdo, KH_SETTINGS_KEY);
    $settings = $settingsRaw ? json_decode($settingsRaw, true) : [];
    if (!is_array($settings)) $settings = [];
    $culqiCfg = is_array($settings['companyInfo']['culqiConfig'] ?? null)
        ? $settings['companyInfo']['culqiConfig']
        : [];
    $env = (string)($culqiCfg['environment'] ?? 'test');
    $secretKey = $env === 'live'
        ? trim((string)($culqiCfg['liveSecretKey'] ?? $culqiCfg['secretKey'] ?? ''))
        : trim((string)($culqiCfg['testSecretKey'] ?? $culqiCfg['secretKey'] ?? ''));
    $publicKey = $env === 'live'
        ? trim((string)($culqiCfg['livePublicKey'] ?? $culqiCfg['publicKey'] ?? ''))
        : trim((string)($culqiCfg['testPublicKey'] ?? $culqiCfg['publicKey'] ?? ''));

    return [
        'settings'  => $settings,
        'culqiCfg'  => $culqiCfg,
        'env'       => $env,
        'secretKey' => $secretKey,
        'publicKey' => $publicKey,
    ];
}

// =========================================================================
// MODO 1Y: COBRO DIRECTO YAPE (POST /v2/tokens/yape + POST /v2/charges sin CORS)
// =========================================================================
if (($payload['mode'] ?? '') === 'yape_charge') {
    $otp = preg_replace('/\D+/', '', (string)($payload['otp'] ?? ''));
    $phone = preg_replace('/\D+/', '', (string)($payload['number_phone'] ?? $payload['phone'] ?? ''));
    $amountCents = (int)($payload['amountCents'] ?? $payload['amount'] ?? 0);
    $email = trim((string)($payload['email'] ?? 'cliente@pizzakhalessi.com'));
    $description = trim((string)($payload['description'] ?? 'Pedido Pizza Khalessi'));
    $customerName = trim((string)($payload['customerName'] ?? ''));

    if (strlen($phone) !== 9 || $phone[0] !== '9') {
        sendResponse(['ok' => false, 'error' => 'Número de celular Yape inválido (debe tener 9 dígitos y empezar con 9).'], 400);
    }
    if (strlen($otp) !== 6) {
        sendResponse(['ok' => false, 'error' => 'El código de aprobación Yape debe tener exactamente 6 dígitos.'], 400);
    }
    if ($amountCents < 100) {
        sendResponse(['ok' => false, 'error' => 'El monto mínimo para pagar con Yape es S/ 1.00.'], 400);
    }

    $auth = resolveCulqiServerAuth($pdo);
    $settings = $auth['settings'];
    $secretKey = $auth['secretKey'];
    $publicKey = $auth['publicKey'];
    $env = $auth['env'];

    if (preg_match('/^pk_(test|live)_[A-Za-z0-9]{12,}$/', $publicKey) !== 1) {
        sendResponse(['ok' => false, 'error' => 'Falta configurar una Llave Pública válida de Culqi en el servidor.'], 500);
    }
    if (preg_match('/^sk_(test|live)_[A-Za-z0-9]{12,}$/', $secretKey) !== 1) {
        sendResponse(['ok' => false, 'error' => 'Falta configurar una Llave Secreta válida de Culqi en el servidor.'], 500);
    }
    if (!function_exists('curl_init')) {
        sendResponse(['ok' => false, 'error' => 'Extensión cURL no habilitada en el servidor PHP'], 500);
    }

    // 1. Tokenizar Yape server-to-server en https://secure.culqi.com/v2/tokens/yape
    $yapeBody = [
        'otp'          => $otp,
        'number_phone' => $phone,
        'amount'       => $amountCents,
    ];
    $chYape = curl_init('https://secure.culqi.com/v2/tokens/yape');
    curl_setopt_array($chYape, [
        CURLOPT_POST           => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 20,
        CURLOPT_HTTPHEADER     => [
            'Content-Type: application/json',
            'Authorization: Bearer ' . $publicKey,
        ],
        CURLOPT_POSTFIELDS     => json_encode($yapeBody, JSON_UNESCAPED_UNICODE),
    ]);
    $yapeResp = curl_exec($chYape);
    $yapeHttp = (int)curl_getinfo($chYape, CURLINFO_HTTP_CODE);
    $yapeErr = curl_error($chYape);
    curl_close($chYape);

    if ($yapeResp === false) {
        sendResponse(['ok' => false, 'error' => 'Error de conexión con Culqi Yape: ' . $yapeErr], 502);
    }

    $yapeJson = json_decode((string)$yapeResp, true);
    if ($yapeHttp < 200 || $yapeHttp >= 300 || !is_array($yapeJson) || empty($yapeJson['id'])) {
        $errMsg = is_array($yapeJson)
            ? (string)($yapeJson['user_message'] ?? $yapeJson['merchant_message'] ?? 'Código de aprobación Yape inválido o expirado.')
            : 'No se pudo validar tu código de aprobación Yape.';
        sendResponse(['ok' => false, 'error' => $errMsg], 402);
    }

    $yapeTokenId = (string)$yapeJson['id'];

    // Si el caller solo pidió token (p. ej. /pagar/:orderId), devolver el token sin cobrar aún
    if (!empty($payload['tokenOnly'])) {
        sendResponse([
            'ok'      => true,
            'tokenId' => $yapeTokenId,
        ]);
    }

    // 2. Ejecutar el cargo real en https://api.culqi.com/v2/charges
    $meta = ['source' => 'store_checkout_yape', 'yape_phone' => $phone];
    if ($customerName !== '') $meta['customer_name'] = mb_substr($customerName, 0, 100);

    $charge = executeCulqiCharge($secretKey, $amountCents, $email, $yapeTokenId, $description, $meta);
    if (empty($charge['ok'])) {
        sendResponse([
            'ok'    => false,
            'error' => (string)($charge['error'] ?? 'Culqi rechazó el cargo con Yape.'),
        ], (int)($charge['httpCode'] ?? 402));
    }

    khRecordVerifiedPayment($pdo, (string)$charge['chargeId'], $amountCents);

    $emailSent = sendPaymentConfirmationEmail(
        $settings,
        $email,
        (string)$charge['chargeId'],
        $amountCents,
        $description,
        $customerName,
        'Yape vía Culqi'
    );

    sendResponse([
        'ok'          => true,
        'chargeId'    => $charge['chargeId'],
        'reference'   => $charge['chargeId'],
        'environment' => $env,
        'emailSent'   => $emailSent,
    ]);
}

// =========================================================================
// MODO 1A: CREAR ORDEN CULQI (POST /v2/orders) PARA HABILITAR YAPE / MULTIPAGOS
// =========================================================================
if (($payload['mode'] ?? '') === 'create_order') {
    $amountCents = (int)($payload['amountCents'] ?? $payload['amount'] ?? 0);
    $email = trim((string)($payload['email'] ?? ''));
    $description = trim((string)($payload['description'] ?? 'Pedido Pizza Khalessi'));
    $customerName = trim((string)($payload['customerName'] ?? ''));
    $customerPhone = preg_replace('/\D+/', '', (string)($payload['customerPhone'] ?? ''));

    if ($amountCents < 100) {
        sendResponse(['ok' => false, 'error' => 'El monto mínimo para generar una orden Culqi es S/ 1.00.'], 400);
    }

    $auth = resolveCulqiServerAuth($pdo);
    $secretKey = $auth['secretKey'];
    $env = $auth['env'];

    if (preg_match('/^sk_(test|live)_[A-Za-z0-9]{12,}$/', $secretKey) !== 1) {
        sendResponse(['ok' => false, 'error' => 'Falta configurar una llave secreta válida de Culqi en el servidor.'], 500);
    }
    if (!function_exists('curl_init')) {
        sendResponse(['ok' => false, 'error' => 'Extensión cURL no habilitada en el servidor PHP'], 500);
    }

    $cleanName = trim((string)preg_replace('/[^\p{L}\s]/u', ' ', $customerName));
    $cleanName = trim((string)preg_replace('/\s+/', ' ', $cleanName));
    $nameParts = preg_split('/\s+/', $cleanName !== '' ? $cleanName : 'Cliente Khalessi');
    $firstName = mb_substr($nameParts[0] ?? 'Cliente', 0, 50);
    if (mb_strlen($firstName) < 2) $firstName = 'Cliente';
    $lastName = mb_substr(count($nameParts) > 1 ? implode(' ', array_slice($nameParts, 1)) : 'Online', 0, 50);
    if (mb_strlen($lastName) < 2) $lastName = 'Online';
    $safeEmail = filter_var($email, FILTER_VALIDATE_EMAIL) ? $email : 'cliente@pizzakhalessi.com';

    $cleanDesc = trim((string)preg_replace('/[^\p{L}\p{N}\s\-\.\,#]/u', ' ', $description));
    $cleanDesc = trim((string)preg_replace('/\s+/', ' ', $cleanDesc));
    if (mb_strlen($cleanDesc) < 5) {
        $cleanDesc = 'Pedido Pizza Khalessi';
    }

    if (strlen($customerPhone) === 9 && $customerPhone[0] === '9') {
        $phoneFormatted = '+51' . $customerPhone;
    } elseif (strlen($customerPhone) === 11 && strpos($customerPhone, '519') === 0) {
        $phoneFormatted = '+' . $customerPhone;
    } else {
        $phoneFormatted = '+51999999999';
    }

    $orderNumber = 'KH-' . date('ymdHis') . '-' . substr(bin2hex(random_bytes(3)), 0, 6);
    $orderBody = [
        'amount'          => $amountCents,
        'currency_code'   => 'PEN',
        'description'     => mb_substr($cleanDesc, 0, 80),
        'order_number'    => $orderNumber,
        'expiration_date' => time() + 86400,
        'confirm'         => false,
        'client_details'  => [
            'first_name'   => $firstName,
            'last_name'    => $lastName,
            'email'        => $safeEmail,
            'phone_number' => $phoneFormatted,
        ],
    ];

    $ch = curl_init('https://api.culqi.com/v2/orders');
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 20,
        CURLOPT_HTTPHEADER     => [
            'Content-Type: application/json',
            'Authorization: Bearer ' . $secretKey,
        ],
        CURLOPT_POSTFIELDS     => json_encode($orderBody, JSON_UNESCAPED_UNICODE),
    ]);
    $respBody = curl_exec($ch);
    $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($respBody === false) {
        sendResponse(['ok' => false, 'error' => 'Error de conexión al crear orden Culqi: ' . $curlErr], 502);
    }

    $respJson = json_decode((string)$respBody, true);
    if ($httpCode < 200 || $httpCode >= 300 || !is_array($respJson) || empty($respJson['id'])) {
        $errMsg = is_array($respJson)
            ? (string)($respJson['user_message'] ?? $respJson['merchant_message'] ?? 'No se pudo crear la orden en Culqi')
            : 'No se pudo crear la orden en Culqi';
        $merchantDetail = is_array($respJson) ? trim((string)($respJson['merchant_message'] ?? '')) : '';
        sendResponse([
            'ok'              => false,
            'error'           => $errMsg,
            'merchantMessage' => $merchantDetail !== '' ? $merchantDetail : null,
            'culqiHttp'       => $httpCode,
        ], 200);
    }

    sendResponse([
        'ok'             => true,
        'orderId'        => (string)$respJson['id'],
        'orderNumber'    => $orderNumber,
        'paymentCode'    => isset($respJson['payment_code']) ? (string)$respJson['payment_code'] : null,
        'qr'             => isset($respJson['qr']) ? (string)$respJson['qr'] : null,
        'expirationDate' => isset($respJson['expiration_date']) ? (int)$respJson['expiration_date'] : ($orderBody['expiration_date'] ?? null),
        'environment'    => $env,
    ]);
}

// =========================================================================
// MODO 1A-CHECK: CONSULTAR ESTADO REAL DE ORDEN CULQI (GET /v2/orders/{id})
// =========================================================================
if (($payload['mode'] ?? '') === 'check_order') {
    $culqiOrderId = trim((string)($payload['orderId'] ?? $payload['culqiOrderId'] ?? ''));
    if ($culqiOrderId === '' || strpos($culqiOrderId, 'ord_') !== 0) {
        sendResponse(['ok' => false, 'error' => 'Identificador de orden Culqi inválido.'], 400);
    }

    $auth = resolveCulqiServerAuth($pdo);
    $secretKey = $auth['secretKey'];
    $env = $auth['env'];

    if (preg_match('/^sk_(test|live)_[A-Za-z0-9]{12,}$/', $secretKey) !== 1) {
        sendResponse(['ok' => false, 'error' => 'Falta configurar una llave secreta válida de Culqi en el servidor.'], 500);
    }
    if (!function_exists('curl_init')) {
        sendResponse(['ok' => false, 'error' => 'Extensión cURL no habilitada en el servidor PHP'], 500);
    }

    $ch = curl_init('https://api.culqi.com/v2/orders/' . urlencode($culqiOrderId));
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 15,
        CURLOPT_HTTPHEADER     => [
            'Authorization: Bearer ' . $secretKey,
        ],
    ]);
    $respBody = curl_exec($ch);
    $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($respBody === false) {
        sendResponse(['ok' => false, 'error' => 'Error consultando orden en Culqi: ' . $curlErr], 502);
    }

    $respJson = json_decode((string)$respBody, true);
    if ($httpCode < 200 || $httpCode >= 300 || !is_array($respJson)) {
        $errMsg = is_array($respJson)
            ? (string)($respJson['user_message'] ?? $respJson['merchant_message'] ?? 'No se pudo consultar la orden en Culqi.')
            : 'No se pudo consultar la orden en Culqi.';
        sendResponse(['ok' => false, 'error' => $errMsg], 402);
    }

    $state = strtolower((string)($respJson['state'] ?? 'created'));
    $isPaid = ($state === 'paid');
    $amountCents = (int)($respJson['amount'] ?? 0);

    if ($isPaid && $amountCents >= 100) {
        khRecordVerifiedPayment($pdo, $culqiOrderId, $amountCents);
    }

    sendResponse([
        'ok'          => true,
        'orderId'     => $culqiOrderId,
        'state'       => $state,
        'paid'        => $isPaid,
        'paymentCode' => isset($respJson['payment_code']) ? (string)$respJson['payment_code'] : null,
        'qr'          => isset($respJson['qr']) ? (string)$respJson['qr'] : null,
        'amountCents' => $amountCents,
        'environment' => $env,
    ]);
}

// =========================================================================
// HELPER: EJECUTAR CARGO REAL EN CULQI CHARGES API v2
// =========================================================================
function executeCulqiCharge(
    string $secretKey,
    int $amountCents,
    string $email,
    string $tokenId,
    string $description,
    array $metadata = []
): array {
    if (!function_exists('curl_init')) {
        return ['ok' => false, 'httpCode' => 500, 'error' => 'Extensión cURL no habilitada en el servidor PHP'];
    }

    $chargeBody = [
        'amount'        => max(100, $amountCents),
        'currency_code' => 'PEN',
        'email'         => filter_var($email, FILTER_VALIDATE_EMAIL) ? $email : 'cliente@pizzakhalessi.com',
        'source_id'     => $tokenId,
        'capture'       => true,
        'description'   => mb_substr(trim($description) !== '' ? trim($description) : 'Pedido Pizza Khalessi', 0, 80),
    ];
    if (!empty($metadata)) {
        $chargeBody['metadata'] = $metadata;
    }

    $ch = curl_init('https://api.culqi.com/v2/charges');
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 25,
        CURLOPT_HTTPHEADER     => [
            'Content-Type: application/json',
            'Authorization: Bearer ' . $secretKey,
        ],
        CURLOPT_POSTFIELDS     => json_encode($chargeBody, JSON_UNESCAPED_UNICODE),
    ]);
    $respBody = curl_exec($ch);
    $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($respBody === false) {
        return ['ok' => false, 'httpCode' => 502, 'error' => 'Error de conexión con Culqi: ' . $curlErr];
    }

    $respJson = json_decode((string)$respBody, true);
    if ($httpCode < 200 || $httpCode >= 300 || !is_array($respJson) || empty($respJson['id'])) {
        $errMsg = is_array($respJson)
            ? (string)($respJson['user_message'] ?? $respJson['merchant_message'] ?? 'Culqi rechazó el cargo')
            : 'Culqi rechazó el cargo';
        return ['ok' => false, 'httpCode' => 402, 'error' => $errMsg, 'culqi' => $respJson];
    }

    return [
        'ok'       => true,
        'chargeId' => (string)$respJson['id'],
        'raw'      => $respJson,
    ];
}

// =========================================================================
// MODO 1B: COBRO DIRECTO DESDE CHECKOUT TIENDA / KIOSCO (mode === 'direct')
// =========================================================================
if (($payload['mode'] ?? '') === 'direct') {
    $tokenId = trim((string)($payload['tokenId'] ?? $payload['token'] ?? ''));
    $amountCents = (int)($payload['amountCents'] ?? $payload['amount'] ?? 0);
    $email = trim((string)($payload['email'] ?? 'cliente@pizzakhalessi.com'));
    $description = trim((string)($payload['description'] ?? 'Pedido Tienda Online'));
    $customerName = trim((string)($payload['customerName'] ?? ''));
    $customerPhone = trim((string)($payload['customerPhone'] ?? ''));

    $isValidToken = (strpos($tokenId, 'tkn_') === 0 || strpos($tokenId, 'ype_') === 0);
    if ($tokenId === '' || !$isValidToken) {
        sendResponse(['ok' => false, 'error' => 'Token de pago Culqi inválido o ausente.'], 400);
    }
    if ($amountCents < 100) {
        sendResponse(['ok' => false, 'error' => 'El monto mínimo para cobrar con Culqi es S/ 1.00.'], 400);
    }

    $settingsRaw = kvGet($pdo, KH_SETTINGS_KEY);
    $settings = $settingsRaw ? json_decode($settingsRaw, true) : [];
    $culqiCfg = $settings['companyInfo']['culqiConfig'] ?? [];
    $env = (string)($culqiCfg['environment'] ?? 'test');

    // Elegir la Secret Key acorde al entorno configurado (nunca expuesta al cliente)
    $secretKey = $env === 'live'
        ? trim((string)($culqiCfg['liveSecretKey'] ?? $culqiCfg['secretKey'] ?? ''))
        : trim((string)($culqiCfg['testSecretKey'] ?? $culqiCfg['secretKey'] ?? ''));

    // Validar coherencia entre prefijo del token (tkn_live_ / ype_live_) y llave secreta
    $isLiveToken = (strpos($tokenId, 'tkn_live_') === 0 || strpos($tokenId, 'ype_live_') === 0);
    $isYapeToken = (strpos($tokenId, 'ype_') === 0);
    if ($isLiveToken && strpos($secretKey, 'sk_live_') !== 0) {
        // Fallback seguro: si hay liveSecretKey guardada pero env aún no se cambió, rechazar con mensaje claro
        sendResponse([
            'ok'    => false,
            'error' => 'El token es de Producción, pero falta configurar o activar la Llave Secreta de Producción (sk_live_) en Configuración → Culqi.',
        ], 500);
    }
    if (!$isLiveToken && strpos($secretKey, 'sk_test_') !== 0 && strpos($secretKey, 'sk_live_') !== 0) {
        sendResponse([
            'ok'    => false,
            'error' => 'Falta configurar una Llave Secreta válida de Culqi (sk_test_ o sk_live_) en el servidor.',
        ], 500);
    }

    $meta = ['source' => $isYapeToken ? 'store_checkout_yape' : 'store_checkout_card'];
    if ($customerName !== '') $meta['customer_name'] = mb_substr($customerName, 0, 100);
    if ($customerPhone !== '') $meta['customer_phone'] = mb_substr($customerPhone, 0, 40);

    $charge = executeCulqiCharge($secretKey, $amountCents, $email, $tokenId, $description, $meta);
    if (empty($charge['ok'])) {
        sendResponse([
            'ok'    => false,
            'error' => (string)($charge['error'] ?? 'Culqi rechazó el cargo'),
        ], (int)($charge['httpCode'] ?? 402));
    }

    khRecordVerifiedPayment($pdo, (string)$charge['chargeId'], $amountCents);

    $emailSent = sendPaymentConfirmationEmail(
        $settings,
        $email,
        (string)$charge['chargeId'],
        $amountCents,
        $description,
        $customerName,
        $isYapeToken ? 'Yape vía Culqi' : 'Tarjeta vía Culqi'
    );

    sendResponse([
        'ok'          => true,
        'chargeId'    => $charge['chargeId'],
        'reference'   => $charge['chargeId'],
        'environment' => $env,
        'emailSent'   => $emailSent,
    ]);
}

// =========================================================================
// MODO 1C: GUARDAR TARJETA EN CULQI (POST /v2/customers + POST /v2/cards)
// =========================================================================
if (($payload['mode'] ?? '') === 'save_card') {
    $tokenId = trim((string)($payload['tokenId'] ?? ''));
    $email = trim((string)($payload['email'] ?? ''));
    $firstName = trim((string)($payload['firstName'] ?? 'Cliente'));
    $lastName = trim((string)($payload['lastName'] ?? 'Khalessi'));
    $phoneNumber = preg_replace('/\D+/', '', (string)($payload['phoneNumber'] ?? ''));
    $address = trim((string)($payload['address'] ?? 'Lima, Peru'));
    $existingCustomerId = trim((string)($payload['existingCustomerId'] ?? ''));

    if ($tokenId === '' || strpos($tokenId, 'tkn_') !== 0) {
        sendResponse(['ok' => false, 'error' => 'Token de tarjeta Culqi inválido.'], 400);
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        sendResponse(['ok' => false, 'error' => 'Ingresa un correo electrónico válido para guardar tu tarjeta.'], 400);
    }

    $auth = resolveCulqiServerAuth($pdo);
    $secretKey = $auth['secretKey'];
    $env = $auth['env'];

    $isLiveToken = strpos($tokenId, 'tkn_live_') === 0;
    if ($isLiveToken && strpos($secretKey, 'sk_live_') !== 0) {
        sendResponse(['ok' => false, 'error' => 'Falta configurar la Llave Secreta de Producción (sk_live_) en el servidor.'], 500);
    }
    if (preg_match('/^sk_(test|live)_[A-Za-z0-9]{12,}$/', $secretKey) !== 1) {
        sendResponse(['ok' => false, 'error' => 'Falta configurar una Llave Secreta válida de Culqi en el servidor.'], 500);
    }
    if (!function_exists('curl_init')) {
        sendResponse(['ok' => false, 'error' => 'Extensión cURL no habilitada en el servidor PHP'], 500);
    }

    $customerId = '';
    if (preg_match('/^cus_(test|live)_[A-Za-z0-9]+$/', $existingCustomerId) === 1) {
        // Verificar que corresponda al mismo entorno (live vs test)
        $isLiveCus = strpos($existingCustomerId, 'cus_live_') === 0;
        if ($isLiveCus === $isLiveToken) {
            $customerId = $existingCustomerId;
        }
    }

    // 1. Crear o recuperar Customer en Culqi
    if ($customerId === '') {
        if (strlen($phoneNumber) < 6) $phoneNumber = '999999999';
        $cusBody = [
            'first_name'   => mb_substr($firstName !== '' ? $firstName : 'Cliente', 0, 50),
            'last_name'    => mb_substr($lastName !== '' ? $lastName : 'Khalessi', 0, 50),
            'email'        => $email,
            'address'      => mb_substr($address !== '' ? $address : 'Lima, Peru', 0, 100),
            'address_city' => 'Lima',
            'country_code' => 'PE',
            'phone_number' => mb_substr($phoneNumber, 0, 15),
        ];

        $ch = curl_init('https://api.culqi.com/v2/customers');
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 20,
            CURLOPT_HTTPHEADER     => [
                'Content-Type: application/json',
                'Authorization: Bearer ' . $secretKey,
            ],
            CURLOPT_POSTFIELDS     => json_encode($cusBody, JSON_UNESCAPED_UNICODE),
        ]);
        $cusResp = curl_exec($ch);
        $cusHttp = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        $cusJson = json_decode((string)$cusResp, true);
        if ($cusHttp >= 200 && $cusHttp < 300 && is_array($cusJson) && !empty($cusJson['id'])) {
            $customerId = (string)$cusJson['id'];
        } else {
            // Si el cliente ya existe en Culqi con ese email, buscarlo por email
            $chFind = curl_init('https://api.culqi.com/v2/customers?email=' . urlencode($email));
            curl_setopt_array($chFind, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT        => 15,
                CURLOPT_HTTPHEADER     => [
                    'Authorization: Bearer ' . $secretKey,
                ],
            ]);
            $findResp = curl_exec($chFind);
            curl_close($chFind);
            $findJson = json_decode((string)$findResp, true);
            if (is_array($findJson['data'] ?? null) && !empty($findJson['data'][0]['id'])) {
                $customerId = (string)$findJson['data'][0]['id'];
            } else {
                $errMsg = is_array($cusJson)
                    ? (string)($cusJson['user_message'] ?? $cusJson['merchant_message'] ?? 'No se pudo registrar el cliente en Culqi.')
                    : 'No se pudo registrar el cliente en Culqi.';
                sendResponse(['ok' => false, 'error' => $errMsg], 402);
            }
        }
    }

    // 2. Crear Card (crd_...) asociada al Customer usando el token
    $cardBody = [
        'customer_id' => $customerId,
        'token_id'    => $tokenId,
        'validate'    => true,
    ];
    $chCard = curl_init('https://api.culqi.com/v2/cards');
    curl_setopt_array($chCard, [
        CURLOPT_POST           => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 20,
        CURLOPT_HTTPHEADER     => [
            'Content-Type: application/json',
            'Authorization: Bearer ' . $secretKey,
        ],
        CURLOPT_POSTFIELDS     => json_encode($cardBody, JSON_UNESCAPED_UNICODE),
    ]);
    $cardResp = curl_exec($chCard);
    $cardHttp = (int)curl_getinfo($chCard, CURLINFO_HTTP_CODE);
    curl_close($chCard);

    $cardJson = json_decode((string)$cardResp, true);
    if ($cardHttp < 200 || $cardHttp >= 300 || !is_array($cardJson) || empty($cardJson['id'])) {
        $errMsg = is_array($cardJson)
            ? (string)($cardJson['user_message'] ?? $cardJson['merchant_message'] ?? 'Culqi rechazó el registro de la tarjeta.')
            : 'Culqi rechazó el registro de la tarjeta.';
        sendResponse(['ok' => false, 'error' => $errMsg], 402);
    }

    sendResponse([
        'ok'          => true,
        'customerId'  => $customerId,
        'cardId'      => (string)$cardJson['id'],
        'environment' => $env,
    ]);
}

// =========================================================================
// MODO 1D: COBRO ONE-CLICK CON TARJETA GUARDADA (source_id = crd_...)
// =========================================================================
if (($payload['mode'] ?? '') === 'charge_saved') {
    // Seguridad IDOR: exigir sesión autenticada de cliente y comprobar que la tarjeta `crd_...` le pertenezca
    $custTok = trim((string)($_SERVER['HTTP_X_CUSTOMER_TOKEN'] ?? $_SERVER['REDIRECT_HTTP_X_CUSTOMER_TOKEN'] ?? ''));
    if ($custTok === '' && function_exists('getallheaders')) {
        foreach ((array)getallheaders() as $hk => $hv) {
            if (strtolower((string)$hk) === 'x-customer-token' && trim((string)$hv) !== '') {
                $custTok = trim((string)$hv);
                break;
            }
        }
    }
    $custClaims = $custTok !== '' ? verifyToken($custTok) : null;
    if (!$custClaims || ($custClaims['role'] ?? '') !== 'customer' || empty($custClaims['sub'])) {
        sendResponse(['ok' => false, 'error' => 'Debes iniciar sesión para pagar con una tarjeta guardada.'], 401);
    }

    $sourceId = trim((string)($payload['sourceId'] ?? $payload['cardId'] ?? ''));
    $amountCents = (int)($payload['amountCents'] ?? $payload['amount'] ?? 0);
    $email = trim((string)($payload['email'] ?? 'cliente@pizzakhalessi.com'));
    $description = trim((string)($payload['description'] ?? 'Pedido Pizza Khalessi'));
    $customerName = trim((string)($payload['customerName'] ?? ''));
    $customerPhone = trim((string)($payload['customerPhone'] ?? ''));

    if ($sourceId === '' || strpos($sourceId, 'crd_') !== 0) {
        sendResponse(['ok' => false, 'error' => 'Identificador de tarjeta guardada inválido.'], 400);
    }

    // Verificar propiedad de la tarjeta en la cuenta del cliente autenticado
    $accRaw = kvGet($pdo, 'kh_store_customer_accounts_v1');
    $accountsList = $accRaw ? json_decode($accRaw, true) : [];
    $ownsCard = false;
    if (is_array($accountsList)) {
        foreach ($accountsList as $acc) {
            if (!is_array($acc) || (string)($acc['id'] ?? '') !== (string)$custClaims['sub']) continue;
            $methods = is_array($acc['paymentMethods'] ?? null) ? $acc['paymentMethods'] : [];
            foreach ($methods as $pm) {
                if (is_array($pm) && trim((string)($pm['culqiCardId'] ?? '')) === $sourceId) {
                    $ownsCard = true;
                    break;
                }
            }
            break;
        }
    }
    if (!$ownsCard) {
        sendResponse(['ok' => false, 'error' => 'Esta tarjeta no pertenece a tu cuenta autenticada.'], 403);
    }

    if ($amountCents < 100) {
        sendResponse(['ok' => false, 'error' => 'El monto mínimo para cobrar con Culqi es S/ 1.00.'], 400);
    }

    $auth = resolveCulqiServerAuth($pdo);
    $settings = $auth['settings'];
    $secretKey = $auth['secretKey'];
    $env = $auth['env'];

    $isLiveCard = strpos($sourceId, 'crd_live_') === 0;
    if ($isLiveCard && strpos($secretKey, 'sk_live_') !== 0) {
        sendResponse(['ok' => false, 'error' => 'La tarjeta es de Producción, pero falta activar la Llave Secreta de Producción (sk_live_).'], 500);
    }
    if (preg_match('/^sk_(test|live)_[A-Za-z0-9]{12,}$/', $secretKey) !== 1) {
        sendResponse(['ok' => false, 'error' => 'Falta configurar una Llave Secreta válida de Culqi en el servidor.'], 500);
    }

    $meta = ['source' => 'saved_card_one_click'];
    if ($customerName !== '') $meta['customer_name'] = mb_substr($customerName, 0, 100);
    if ($customerPhone !== '') $meta['customer_phone'] = mb_substr($customerPhone, 0, 40);

    $charge = executeCulqiCharge($secretKey, $amountCents, $email, $sourceId, $description, $meta);
    if (empty($charge['ok'])) {
        sendResponse([
            'ok'    => false,
            'error' => (string)($charge['error'] ?? 'Culqi rechazó el cargo con tu tarjeta guardada.'),
        ], (int)($charge['httpCode'] ?? 402));
    }

    khRecordVerifiedPayment($pdo, (string)$charge['chargeId'], $amountCents);

    $emailSent = sendPaymentConfirmationEmail(
        $settings,
        $email,
        (string)$charge['chargeId'],
        $amountCents,
        $description,
        $customerName,
        'Tarjeta guardada (Culqi 1-Clic)'
    );

    sendResponse([
        'ok'          => true,
        'chargeId'    => $charge['chargeId'],
        'reference'   => $charge['chargeId'],
        'environment' => $env,
        'emailSent'   => $emailSent,
    ]);
}

// =========================================================================
// MODO 2: COBRO DIRECTO DESDE ENLACE DE PAGO (/pagar/:orderId)
// =========================================================================
$orderId = trim((string)($payload['orderId'] ?? ''));
$tokenId = trim((string)($payload['tokenId'] ?? ''));
$email = trim((string)($payload['email'] ?? 'cliente@pizzakhalessi.com'));
$methodUsed = trim((string)($payload['methodUsed'] ?? 'tarjeta'));
$isSandbox = !empty($payload['sandbox']);

if ($orderId === '') {
    sendResponse(['ok' => false, 'error' => 'Falta orderId'], 400);
}

$ordersRaw = kvGet($pdo, 'kh_orders_list');
$orders = $ordersRaw ? json_decode($ordersRaw, true) : [];
$targetOrder = null;
if (is_array($orders)) {
    foreach ($orders as $o) {
        if (is_array($o) && (string)($o['id'] ?? '') === $orderId) {
            $targetOrder = $o;
            break;
        }
    }
}

if ($targetOrder === null) {
    sendResponse(['ok' => false, 'error' => 'Pedido no encontrado en el servidor'], 404);
}

if (($targetOrder['paymentStatus'] ?? '') === 'pagado') {
    sendResponse([
        'ok'        => true,
        'alreadyPaid' => true,
        'reference' => $targetOrder['culqiReference'] ?? 'PAGADO',
        'order'     => $targetOrder,
    ]);
}

// Resolver Secret Key de Culqi desde gastro_erp_settings_v3 (nunca expuesta al navegador)
$settingsRaw = kvGet($pdo, KH_SETTINGS_KEY);
$settings = $settingsRaw ? json_decode($settingsRaw, true) : [];
$culqiCfg = $settings['companyInfo']['culqiConfig'] ?? [];
$env = (string)($culqiCfg['environment'] ?? 'test');
$secretKey = $env === 'live'
    ? trim((string)($culqiCfg['liveSecretKey'] ?? $culqiCfg['secretKey'] ?? ''))
    : trim((string)($culqiCfg['testSecretKey'] ?? $culqiCfg['secretKey'] ?? ''));

$hasRealSecret = preg_match('/^sk_(test|live)_[A-Za-z0-9]{12,}$/', $secretKey) === 1;
$chargeReference = '';

if ($env === 'live' || $hasRealSecret) {
    if ($isSandbox) {
        sendResponse(['ok' => false, 'error' => 'El modo sandbox está deshabilitado cuando existe una llave secreta de Culqi configurada.'], 400);
    }
    $isCulqiOrderRef = (strpos($tokenId, 'ord_') === 0);
    $isCulqiTokenRef = (strpos($tokenId, 'tkn_') === 0 || strpos($tokenId, 'ype_') === 0);
    if ($tokenId === '' || (!$isCulqiTokenRef && !$isCulqiOrderRef)) {
        sendResponse(['ok' => false, 'error' => 'Token u orden de pago Culqi inválido o ausente.'], 400);
    }
    if (!$hasRealSecret) {
        sendResponse(['ok' => false, 'error' => 'Falta configurar la llave secreta de producción de Culqi.'], 500);
    }
    $amountCents = max(100, (int)round(((float)($targetOrder['total'] ?? 0)) * 100));

    if ($isCulqiOrderRef) {
        // Verificar en Culqi Orders API v2 que la orden QR/Billetera efectivamente esté pagada
        $chOrd = curl_init('https://api.culqi.com/v2/orders/' . urlencode($tokenId));
        curl_setopt_array($chOrd, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 15,
            CURLOPT_HTTPHEADER     => ['Authorization: Bearer ' . $secretKey],
        ]);
        $ordResp = curl_exec($chOrd);
        $ordHttp = (int)curl_getinfo($chOrd, CURLINFO_HTTP_CODE);
        curl_close($chOrd);
        $ordJson = json_decode((string)$ordResp, true);
        if ($ordHttp < 200 || $ordHttp >= 300 || !is_array($ordJson) || strtolower((string)($ordJson['state'] ?? '')) !== 'paid') {
            sendResponse(['ok' => false, 'error' => 'El pago QR/Billetera aún no figura como confirmado en Culqi.'], 402);
        }
        $chargeReference = $tokenId;
        khRecordVerifiedPayment($pdo, $chargeReference, $amountCents);
        sendPaymentConfirmationEmail(
            $settings,
            $email,
            $chargeReference,
            $amountCents,
            'Pedido ' . ($targetOrder['orderNumber'] ?? $orderId),
            (string)($targetOrder['customerName'] ?? ''),
            'Billetera Digital QR vía Culqi'
        );
    } else {
        // Cobro real contra Culqi Charges API v2 usando el monto autoritativo del pedido
        $charge = executeCulqiCharge(
            $secretKey,
            $amountCents,
            $email,
            $tokenId,
            'Pedido ' . ($targetOrder['orderNumber'] ?? $orderId),
            [
                'order_id'     => $orderId,
                'order_number' => (string)($targetOrder['orderNumber'] ?? ''),
                'tenant_id'    => (string)($targetOrder['tenantId'] ?? ''),
            ]
        );
        if (empty($charge['ok'])) {
            sendResponse([
                'ok'    => false,
                'error' => (string)($charge['error'] ?? 'Culqi rechazó el cargo'),
            ], (int)($charge['httpCode'] ?? 402));
        }

        $chargeReference = (string)$charge['chargeId'];
        sendPaymentConfirmationEmail(
            $settings,
            $email,
            $chargeReference,
            $amountCents,
            'Pedido ' . ($targetOrder['orderNumber'] ?? $orderId),
            (string)($targetOrder['customerName'] ?? ''),
            $methodUsed === 'yape' ? 'Yape vía Culqi' : 'Tarjeta vía Culqi'
        );
    }
} else {
    // Modo Sandbox puro (solo permitido cuando env !== 'live' y no hay Secret Key real configurada)
    $chargeReference = $tokenId !== '' ? $tokenId : ('CULQI-LINK-' . strtoupper(substr(md5($orderId . microtime()), 0, 8)));
}

$updatedOrder = markOrderPaidInStorage($pdo, $orderId, '', $chargeReference, $methodUsed);
if ($updatedOrder === null) {
    sendResponse(['ok' => false, 'error' => 'No se pudo actualizar el pedido'], 500);
}

sendResponse([
    'ok'        => true,
    'reference' => $chargeReference,
    'order'     => $updatedOrder,
]);
