<?php
/**
 * Carta WhatsApp (/carta) — respaldo PHP independiente del servidor Node.
 *
 * GET  /api/carta-wa.php?action=customer&phone=...&chat=...
 *      -> Datos del cliente para autorrellenar la carta (solo si chateó con el negocio en las últimas 72 h).
 * POST /api/carta-wa.php?action=notify   { orderId }
 *      -> El NEGOCIO envía por su API de WhatsApp (Octuvia / Meta Cloud) el detalle completo del pedido
 *         al chat del cliente. El texto se arma en el servidor a partir del pedido guardado (no se acepta
 *         texto del cliente), se envía una sola vez por pedido y solo para pedidos recientes.
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/storage-lib.php';

header('Cache-Control: no-store, no-cache, must-revalidate');

$pdo = getDbConnection();
kvInit($pdo);

$action = isset($_GET['action']) ? (string)$_GET['action'] : '';

function cwIsBsuid(string $raw): bool {
    return (bool)preg_match('/^\+?[A-Z]{2}\.[A-Za-z0-9._-]{6,}$/i', trim($raw));
}

function cwDigits(string $raw): string {
    return (string)preg_replace('/\D+/', '', $raw);
}

function cwLast9(string $raw): string {
    $d = cwDigits($raw);
    return strlen($d) >= 9 ? substr($d, -9) : '';
}

function cwMoney($n): string {
    return 'S/ ' . number_format((float)$n, 2, '.', '');
}

function cwCleanName($name): string {
    $n = trim((string)$name);
    if ($n === '' || $n[0] === '+' || cwIsBsuid($n)) return '';
    if (preg_match('/^\d{7,}$/', $n)) return '';
    return $n;
}

function cwLoadJson(PDO $pdo, string $key): array {
    $raw = kvGet($pdo, $key);
    $data = $raw ? json_decode($raw, true) : null;
    return is_array($data) ? $data : [];
}

// =========================================================================
// AUTORRELLENO
// =========================================================================
if ($action === 'customer' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    $phone = trim((string)($_GET['phone'] ?? ''));
    $chat = trim((string)($_GET['chat'] ?? ''));
    $last9 = cwIsBsuid($phone) ? '' : cwLast9($phone);
    $chatId = $chat !== '' ? ltrim($chat, '+') : (cwIsBsuid($phone) ? ltrim($phone, '+') : '');

    if ($last9 === '' && $chatId === '') {
        sendResponse(['ok' => true, 'customer' => null]);
    }

    // 1) Conversación de WhatsApp activa reciente (el cliente viene desde el chat)
    $convs = cwLoadJson($pdo, 'kh_whatsapp_conversations_v1');
    $convList = array_values(array_filter($convs, 'is_array'));
    $minTs = time() - 72 * 3600;
    $matchedConv = null;
    foreach ($convList as $c) {
        $cp = ltrim((string)($c['customerPhone'] ?? ''), '+');
        $sp = (string)($c['sharedPhone'] ?? '');
        $ap = (string)($c['customerAccount']['phone'] ?? '');
        $hit = false;
        if ($chatId !== '' && strcasecmp($cp, $chatId) === 0) $hit = true;
        if (!$hit && $last9 !== '') {
            foreach ([$cp, $sp, $ap] as $cand) {
                if ($cand !== '' && !cwIsBsuid($cand) && cwLast9($cand) === $last9) { $hit = true; break; }
            }
        }
        if (!$hit) continue;
        $lastAt = strtotime((string)($c['lastMessageAt'] ?? '')) ?: 0;
        if ($lastAt < $minTs) continue;
        if ($matchedConv === null || $lastAt > (strtotime((string)($matchedConv['lastMessageAt'] ?? '')) ?: 0)) {
            $matchedConv = $c;
        }
    }

    if ($matchedConv === null) {
        sendResponse(['ok' => true, 'customer' => null]);
    }

    $acc = is_array($matchedConv['customerAccount'] ?? null) ? $matchedConv['customerAccount'] : [];
    $convPhoneRaw = (string)($matchedConv['customerPhone'] ?? '');
    $bestPhone = (string)($acc['phone'] ?? '');
    if ($bestPhone === '') $bestPhone = (string)($matchedConv['sharedPhone'] ?? '');
    if ($bestPhone === '' && !cwIsBsuid($convPhoneRaw)) $bestPhone = $convPhoneRaw;
    if ($bestPhone === '' && $last9 !== '') $bestPhone = $last9;

    $name = cwCleanName($acc['fullName'] ?? '') ?: cwCleanName($matchedConv['customerName'] ?? '');
    $address = (string)($matchedConv['comandaVirtual']['address'] ?? '');
    if ($address === '') $address = (string)($matchedConv['deliveryAddress'] ?? '');
    if ($address === '' && !empty($matchedConv['savedAddresses'][0]['address'])) {
        $address = (string)$matchedConv['savedAddresses'][0]['address'];
    }
    $reference = (string)($matchedConv['comandaVirtual']['reference'] ?? ($matchedConv['savedAddresses'][0]['reference'] ?? ''));

    // 2) Completar con la cuenta registrada de la tienda (DNI, email, dirección por defecto)
    $phoneForAcc = cwLast9($bestPhone);
    if ($phoneForAcc !== '') {
        $accounts = cwLoadJson($pdo, 'kh_store_customer_accounts_v1');
        foreach ($accounts as $a) {
            if (!is_array($a) || cwLast9((string)($a['phone'] ?? '')) !== $phoneForAcc) continue;
            if ($name === '') $name = cwCleanName($a['fullName'] ?? '');
            if ($address === '' && !empty($a['addresses']) && is_array($a['addresses'])) {
                $def = null;
                foreach ($a['addresses'] as $ad) {
                    if (is_array($ad) && !empty($ad['isDefault'])) { $def = $ad; break; }
                }
                if ($def === null && is_array($a['addresses'][0] ?? null)) $def = $a['addresses'][0];
                if (is_array($def)) {
                    $address = (string)($def['streetAddress'] ?? '');
                    if ($reference === '') $reference = (string)($def['reference'] ?? '');
                }
            }
            break;
        }
    }

    $displayPhone = cwDigits($bestPhone);
    if (strlen($displayPhone) === 11 && strpos($displayPhone, '519') === 0) $displayPhone = substr($displayPhone, 2);

    sendResponse([
        'ok' => true,
        'customer' => [
            'fullName'  => $name,
            'phone'     => $displayPhone,
            'chatId'    => $convPhoneRaw,
            'address'   => $address,
            'reference' => $reference,
        ],
    ]);
}

// =========================================================================
// ENVÍO DEL DETALLE DEL PEDIDO DESDE LA API DEL NEGOCIO
// =========================================================================
function cwPaymentLabel(array $o): string {
    $m = (string)($o['paymentMethod'] ?? '');
    $ref = trim((string)($o['culqiReference'] ?? ''));
    $paid = (string)($o['paymentStatus'] ?? '') === 'pagado';
    switch ($m) {
        case 'culqi':
        case 'tarjeta':
            return 'Tarjeta / Pago Online' . ($paid ? ' (Pagado)' : '') . ($ref !== '' ? ' · Ref: ' . $ref : '');
        case 'yape_plin':
            $isCapture = $ref === '' || stripos($ref, 'constancia') !== false;
            return $isCapture ? 'Yape / Plin (Envía aquí tu captura de pago)' : 'Yape / Plin · ' . $ref;
        case 'transferencia':
            $isCapture = $ref === '' || stripos($ref, 'constancia') !== false;
            return $isCapture ? 'Transferencia bancaria (Envía aquí tu constancia)' : 'Transferencia bancaria · ' . $ref;
        default:
            return $ref !== '' && stripos($ref, 'efectivo') === 0 ? $ref . ' (Contra entrega)' : 'Efectivo (Contra entrega)';
    }
}

function cwExtractBaseChoiceName(array $so): string {
    $base = trim((string)($so['baseChoiceName'] ?? ''));
    if ($base !== '') return $base;
    $raw = (string)($so['choiceName'] ?? '');
    $clean = preg_replace('/\s*\(x\d+\)\s*/i', ' ', $raw);
    $clean = preg_replace('/\s+/', ' ', (string)$clean);
    return trim((string)$clean);
}

function cwFormatSelectionLabel(array $so, int $qty): string {
    $raw = trim((string)($so['choiceName'] ?? ''));
    if ($qty <= 1) return $raw;
    if (preg_match('/(\(x' . $qty . '\)|\bx' . $qty . '\b)/i', $raw)) {
        return $raw;
    }
    return $raw . " x{$qty}";
}

/**
 * Replica exacta de formatOrderItemBreakdownLines() (src/utils/orderItemSummary.ts):
 * 1. Agrupa selecciones base por groupName sin repetir el prefijo (ej. Quiero el sabor de: A · B)
 * 2. Separa ítems incluidos en la promo (Incluye: ...)
 * 3. Separa adicionales con costo o extras (+ Adicionales: / + ...)
 */
function cwFormatOrderItemBreakdownLines(array $it, string $indent = '   '): array {
    $subOptions = is_array($it['subOptions'] ?? null) ? $it['subOptions'] : [];
    $extras = is_array($it['extras'] ?? null) ? $it['extras'] : [];

    $grouped = [];
    $included = [];
    $additionals = [];

    foreach ($subOptions as $so) {
        if (!is_array($so)) continue;
        $qty = max(1, (int)($so['quantity'] ?? 1));
        $priceDelta = (float)($so['priceDelta'] ?? 0);
        $baseName = cwExtractBaseChoiceName($so);
        $isIncluded = !empty($so['isIncluded']);
        $isRequired = !empty($so['isRequiredGroup']);

        if ($isIncluded) {
            $incQty = max(1, (int)($so['includedQuantity'] ?? ($priceDelta == 0.0 ? $qty : 1)));
            $included[] = $incQty > 1 ? "{$incQty}x {$baseName}" : $baseName;
            $extraQty = max(0, $qty - $incQty);
            if ($extraQty > 0) {
                $additionals[] = ['label' => $baseName, 'quantity' => $extraQty, 'price' => $priceDelta];
            } elseif ($priceDelta > 0) {
                $additionals[] = ['label' => $baseName, 'quantity' => 1, 'price' => $priceDelta];
            }
            continue;
        }

        if (!$isRequired && $priceDelta > 0) {
            $additionals[] = ['label' => $baseName, 'quantity' => $qty, 'price' => $priceDelta];
            continue;
        }

        $groupName = trim((string)preg_replace('/:+\s*$/', '', (string)($so['groupName'] ?? 'Opción')));
        if ($groupName === '') $groupName = 'Opción';
        $key = function_exists('mb_strtolower') ? mb_strtolower($groupName, 'UTF-8') : strtolower($groupName);
        if (!isset($grouped[$key])) {
            $grouped[$key] = ['groupName' => $groupName, 'items' => []];
        }
        $grouped[$key]['items'][] = [
            'label' => cwFormatSelectionLabel($so, $qty),
            'priceDelta' => $priceDelta,
        ];
    }

    foreach ($extras as $ext) {
        if (!is_array($ext)) continue;
        $qty = max(1, (int)($ext['quantity'] ?? 1));
        $unitPrice = (float)($ext['price'] ?? 0);
        $extName = trim((string)($ext['name'] ?? ''));
        if ($extName === '') continue;

        if (!empty($ext['isIncluded'])) {
            $incQty = max(1, (int)($ext['includedQuantity'] ?? 1));
            $included[] = $incQty > 1 ? "{$incQty}x {$extName}" : $extName;
            $extraQty = max(0, $qty - $incQty);
            if ($extraQty > 0) {
                $additionals[] = ['label' => $extName, 'quantity' => $extraQty, 'price' => $unitPrice * $extraQty];
            }
            continue;
        }

        $additionals[] = ['label' => $extName, 'quantity' => $qty, 'price' => $unitPrice * $qty];
    }

    $lines = [];
    foreach ($grouped as $g) {
        $parts = [];
        foreach ($g['items'] as $entry) {
            $lbl = $entry['label'];
            if ($entry['priceDelta'] > 0) {
                $lbl .= ' (+' . cwMoney($entry['priceDelta']) . ')';
            }
            $parts[] = $lbl;
        }
        $lines[] = $indent . $g['groupName'] . ': ' . implode(' · ', $parts);
    }

    if (!empty($included)) {
        $lines[] = $indent . 'Incluye: ' . implode(' + ', $included);
    }

    if (!empty($additionals)) {
        $lines[] = $indent . 'Adicionales:';
        foreach ($additionals as $add) {
            $qtyPrefix = $add['quantity'] > 1 ? "{$add['quantity']}x " : '';
            $priceSuffix = $add['price'] > 0 ? ' (+' . cwMoney($add['price']) . ')' : '';
            $lines[] = $indent . '+ ' . $qtyPrefix . $add['label'] . $priceSuffix;
        }
    }

    return $lines;
}

function cwBuildOrderMessage(array $o, string $branchName): string {
    $num = ltrim((string)($o['orderNumber'] ?? ''), '#');
    $name = cwCleanName($o['customerName'] ?? '');
    $L = [];
    $L[] = $name !== ''
        ? "Listo *{$name}*, tu pedido *#{$num}* quedó confirmado ✓"
        : "*✓ PEDIDO CONFIRMADO #{$num}*";
    $L[] = '━━━━━━━━━━━━━━━━━━━━';
    if ($branchName !== '') $L[] = "▪ *Sede:* {$branchName}";
    $L[] = '';
    $L[] = '*DETALLE DEL PEDIDO*';
    $items = is_array($o['items'] ?? null) ? $o['items'] : [];
    $i = 0;
    foreach ($items as $it) {
        if (!is_array($it)) continue;
        $i++;
        $qty = max(1, (int)($it['quantity'] ?? 1));
        $pname = (string)($it['productName'] ?? $it['name'] ?? 'Producto');
        $size = !empty($it['size']['name']) ? ' (' . $it['size']['name'] . ')' : '';
        $lineTotal = isset($it['totalPrice']) ? (float)$it['totalPrice'] : (float)($it['unitPrice'] ?? 0) * $qty;
        $L[] = "{$i}. *{$qty}x {$pname}*{$size} — *" . cwMoney($lineTotal) . '*';
        if (!empty($it['halfAndHalf']['firstHalfName']) && !empty($it['halfAndHalf']['secondHalfName'])) {
            $L[] = '   • Mitades: ' . $it['halfAndHalf']['firstHalfName'] . ' / ' . $it['halfAndHalf']['secondHalfName'];
        }
        foreach (cwFormatOrderItemBreakdownLines($it, '   ') as $bLine) {
            $L[] = $bLine;
        }
        if (!empty($it['notes'])) $L[] = '   • Nota: ' . trim((string)$it['notes']);
    }
    $L[] = '';
    $L[] = '━━━━━━━━━━━━━━━━━━━━';
    $addr = trim((string)($o['deliveryAddress'] ?? ''));
    $isPickup = $addr === '' || stripos($addr, 'recojo') !== false;
    if ($isPickup) {
        $L[] = '▪ *Entrega:* Recojo en local' . ($branchName !== '' ? " ({$branchName})" : '');
    } else {
        $L[] = '▪ *Entrega:* Delivery';
        $L[] = "▪ *Dirección:* {$addr}";
        $refTxt = trim((string)($o['deliveryReference'] ?? ''));
        if ($refTxt !== '') {
            $refTxt = preg_replace('/\s*·\s*Pago:.*$/u', '', $refTxt);
            if (trim((string)$refTxt) !== '') $L[] = '▪ *Referencia:* ' . trim((string)$refTxt);
        }
    }
    $L[] = '▪ *Pago:* ' . cwPaymentLabel($o);
    $L[] = '';
    $L[] = '▪ *Subtotal:* ' . cwMoney($o['subtotal'] ?? $o['total'] ?? 0);
    if (!$isPickup) {
        $fee = (float)($o['deliveryFee'] ?? 0);
        $L[] = '▪ *Delivery:* ' . ($fee > 0 ? cwMoney($fee) : 'Gratis');
    }
    if ((float)($o['discount'] ?? 0) > 0) {
        $coupon = trim((string)($o['couponCode'] ?? ''));
        $L[] = '▪ *Descuento' . ($coupon !== '' ? ' (' . strtoupper($coupon) . ')' : '') . ':* -' . cwMoney($o['discount']);
    }
    $L[] = '*TOTAL: ' . cwMoney($o['total'] ?? 0) . '*';
    $L[] = '';
    $L[] = 'Ya enviamos tu pedido a cocina. Te avisaremos cada etapa por aquí.';
    return implode("\n", $L);
}

function cwHasRealCreds($c): bool {
    if (!is_array($c)) return false;
    $hasOct = trim((string)($c['octuviaApiKey'] ?? '')) !== '' && trim((string)($c['octuviaAccountId'] ?? '')) !== '';
    $hasMeta = trim((string)($c['phoneNumberId'] ?? '')) !== '' && trim((string)($c['accessToken'] ?? '')) !== '';
    return $hasOct || $hasMeta;
}

function cwExtractCredsFromConfig(array $waCfg, string $tenantId): ?array {
    $mode = (string)($waCfg['numberMode'] ?? $waCfg['routingMode'] ?? 'centralized');
    $central = $waCfg['centralizedCredentials'] ?? $waCfg['centralCredentials'] ?? null;
    $branches = is_array($waCfg['branchCredentials'] ?? null) ? $waCfg['branchCredentials'] : [];

    if ($mode === 'per_branch' && isset($branches[$tenantId]) && cwHasRealCreds($branches[$tenantId])) {
        return $branches[$tenantId];
    }
    if (cwHasRealCreds($central)) {
        return $central;
    }
    if (isset($branches[$tenantId]) && cwHasRealCreds($branches[$tenantId])) {
        return $branches[$tenantId];
    }
    foreach ($branches as $b) {
        if (cwHasRealCreds($b)) return $b;
    }
    return null;
}

function cwResolveCreds(PDO $pdo, string $tenantId): ?array {
    // 1) Buscar en kv_storage (MySQL)
    $waCfg = cwLoadJson($pdo, 'kh_whatsapp_config_v1');
    if ($waCfg) {
        $found = cwExtractCredsFromConfig($waCfg, $tenantId);
        if ($found !== null) return $found;
    }
    // 2) Respaldo: leer configuración viva del servidor Node (server/whatsapp_state.json)
    $stateCandidates = [
        dirname(__DIR__) . '/server/whatsapp_state.json',
        dirname(__DIR__, 2) . '/server/whatsapp_state.json',
    ];
    foreach ($stateCandidates as $stateFile) {
        if (!is_file($stateFile) || !is_readable($stateFile)) continue;
        $raw = @file_get_contents($stateFile);
        if (!$raw) continue;
        $st = json_decode($raw, true);
        if (is_array($st['config'] ?? null)) {
            $found = cwExtractCredsFromConfig($st['config'], $tenantId);
            if ($found !== null) return $found;
        }
    }
    return null;
}

function cwSendText(array $creds, string $to, string $text): bool {
    if (!function_exists('curl_init')) return false;
    $octKey = trim((string)($creds['octuviaApiKey'] ?? ''));
    $octAcc = trim((string)($creds['octuviaAccountId'] ?? ''));
    if ($octKey !== '' && $octAcc !== '') {
        $dest = cwIsBsuid($to) ? ltrim($to, '+') : '+' . cwDigits($to);
        $idem = bin2hex(random_bytes(16));
        $ch = curl_init('https://api.octuvia.com/v1/messages');
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 12,
            CURLOPT_HTTPHEADER     => [
                'Content-Type: application/json',
                'Authorization: Bearer ' . $octKey,
                'Idempotency-Key: ' . $idem,
            ],
            CURLOPT_POSTFIELDS     => json_encode([
                'account_id' => $octAcc,
                'to'         => $dest,
                'type'       => 'text',
                'text'       => ['body' => $text],
            ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ]);
        $resp = @curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($resp === false || $code < 200 || $code >= 300) {
            error_log('[carta-wa] Octuvia envío falló HTTP ' . $code . ' to=' . $dest . ' resp=' . substr((string)$resp, 0, 300));
            return false;
        }
        return true;
    }

    $phoneNumberId = trim((string)($creds['phoneNumberId'] ?? ''));
    $accessToken = trim((string)($creds['accessToken'] ?? ''));
    $apiVersion = trim((string)($creds['apiVersion'] ?? 'v21.0')) ?: 'v21.0';
    if ($phoneNumberId === '' || $accessToken === '' || cwIsBsuid($to)) return false;
    $ch = curl_init("https://graph.facebook.com/{$apiVersion}/{$phoneNumberId}/messages");
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 12,
        CURLOPT_HTTPHEADER     => ['Content-Type: application/json', 'Authorization: Bearer ' . $accessToken],
        CURLOPT_POSTFIELDS     => json_encode([
            'messaging_product' => 'whatsapp',
            'recipient_type'    => 'individual',
            'to'                => cwDigits($to),
            'type'              => 'text',
            'text'              => ['preview_url' => false, 'body' => $text],
        ], JSON_UNESCAPED_UNICODE),
    ]);
    $resp = @curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($resp === false || $code < 200 || $code >= 300) {
        error_log('[carta-wa] Meta envío falló HTTP ' . $code . ' to=' . $to . ' resp=' . substr((string)$resp, 0, 300));
        return false;
    }
    return true;
}

function cwSendCtaUrl(array $creds, string $to, string $bodyText, string $ctaLabel, string $ctaUrl): bool {
    $octKey = trim((string)($creds['octuviaApiKey'] ?? ''));
    $octAcc = trim((string)($creds['octuviaAccountId'] ?? ''));
    $cleanLabel = mb_substr(trim($ctaLabel) ?: 'Ver mi pedido', 0, 20);
    $cleanUrl = trim($ctaUrl);
    if ($cleanUrl === '') return false;

    if ($octKey !== '' && $octAcc !== '') {
        $dest = cwIsBsuid($to) ? ltrim($to, '+') : '+' . cwDigits($to);
        if ($dest === '' || $dest === '+') return false;
        $idem = sprintf('%04x%04x-%04x-%04x-%04x-%04x%04x%04x',
            random_int(0, 0xffff), random_int(0, 0xffff),
            random_int(0, 0xffff), random_int(0, 0x0fff) | 0x4000,
            random_int(0, 0x3fff) | 0x8000, random_int(0, 0xffff),
            random_int(0, 0xffff), random_int(0, 0xffff)
        );
        $ch = curl_init('https://api.octuvia.com/v1/messages');
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 12,
            CURLOPT_HTTPHEADER     => [
                'Content-Type: application/json',
                'Authorization: Bearer ' . $octKey,
                'Idempotency-Key: ' . $idem,
            ],
            CURLOPT_POSTFIELDS     => json_encode([
                'account_id'  => $octAcc,
                'to'          => $dest,
                'type'        => 'interactive',
                'interactive' => [
                    'type'    => 'cta_url',
                    'body'    => mb_substr($bodyText, 0, 1024),
                    'cta_url' => [
                        'display_text' => $cleanLabel,
                        'url'          => $cleanUrl,
                    ],
                ],
            ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ]);
        $resp = @curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($resp !== false && $code >= 200 && $code < 300) {
            return true;
        }
        error_log('[carta-wa] Octuvia cta_url falló HTTP ' . $code . ' to=' . $dest . ' resp=' . substr((string)$resp, 0, 300));
        return false;
    }

    $phoneNumberId = trim((string)($creds['phoneNumberId'] ?? ''));
    $accessToken = trim((string)($creds['accessToken'] ?? ''));
    $apiVersion = trim((string)($creds['apiVersion'] ?? 'v21.0')) ?: 'v21.0';
    if ($phoneNumberId === '' || $accessToken === '' || cwIsBsuid($to)) return false;
    $ch = curl_init("https://graph.facebook.com/{$apiVersion}/{$phoneNumberId}/messages");
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 12,
        CURLOPT_HTTPHEADER     => ['Content-Type: application/json', 'Authorization: Bearer ' . $accessToken],
        CURLOPT_POSTFIELDS     => json_encode([
            'messaging_product' => 'whatsapp',
            'recipient_type'    => 'individual',
            'to'                => cwDigits($to),
            'type'              => 'interactive',
            'interactive'       => [
                'type'   => 'cta_url',
                'body'   => ['text' => mb_substr($bodyText, 0, 1024)],
                'action' => [
                    'name'       => 'cta_url',
                    'parameters' => [
                        'display_text' => $cleanLabel,
                        'url'          => $cleanUrl,
                    ],
                ],
            ],
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
    ]);
    $resp = @curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return ($resp !== false && $code >= 200 && $code < 300);
}

if ($action === 'notify' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $payload = json_decode((string)file_get_contents('php://input'), true);
    $orderId = is_array($payload) ? trim((string)($payload['orderId'] ?? '')) : '';
    $reqChatId = is_array($payload) ? trim((string)($payload['chatId'] ?? '')) : '';
    $reqPhone = is_array($payload) ? trim((string)($payload['phone'] ?? '')) : '';
    if ($orderId === '') {
        sendResponse(['ok' => false, 'error' => 'Pedido faltante'], 400);
    }

    $orders = cwLoadJson($pdo, 'kh_orders_list');
    $idx = null;
    foreach ($orders as $k => $o) {
        if (is_array($o) && (string)($o['id'] ?? '') === $orderId) { $idx = $k; break; }
    }
    if ($idx === null) {
        sendResponse(['ok' => false, 'error' => 'Pedido no encontrado en servidor'], 404);
    }
    $order = $orders[$idx];

    if (!empty($order['cartaNotifiedAt'])) {
        sendResponse(['ok' => true, 'sent' => true, 'already' => true, 'orderNumber' => $order['orderNumber'] ?? '']);
    }
    $createdTs = strtotime((string)($order['createdAt'] ?? '')) ?: 0;
    if ($createdTs > 0 && $createdTs < time() - 30 * 60) {
        sendResponse(['ok' => false, 'error' => 'Pedido demasiado antiguo para notificar'], 409);
    }

    $chatId = trim((string)($order['waChatId'] ?? ''));
    if ($chatId === '' && $reqChatId !== '' && cwIsBsuid($reqChatId)) {
        $chatId = ltrim($reqChatId, '+');
    }
    $phoneRaw = trim((string)($order['customerPhone'] ?? ''));
    if ($phoneRaw === '' && $reqPhone !== '') $phoneRaw = $reqPhone;
    if ($chatId === '' && cwIsBsuid($phoneRaw)) {
        $chatId = ltrim($phoneRaw, '+');
    }

    $phoneE164 = '';
    if ($phoneRaw !== '' && !cwIsBsuid($phoneRaw) && strlen(cwDigits($phoneRaw)) >= 9) {
        $phoneE164 = cwDigits($phoneRaw);
        if (strlen($phoneE164) === 9 && $phoneE164[0] === '9') $phoneE164 = '51' . $phoneE164;
    }

    // Buscar la conversación activa en Bandeja (también recupera BSUID y la línea exacta del negocio)
    $convs = cwLoadJson($pdo, 'kh_whatsapp_conversations_v1');
    $matchedConvKey = null;
    $matchedConv = null;
    $phoneLast9 = $phoneE164 !== '' ? cwLast9($phoneE164) : '';
    if ($convs) {
        foreach ($convs as $ck => $c) {
            if (!is_array($c)) continue;
            $cp = ltrim((string)($c['customerPhone'] ?? ''), '+');
            $sp = (string)($c['sharedPhone'] ?? '');
            $ap = (string)($c['customerAccount']['phone'] ?? '');
            $hit = ($chatId !== '' && strcasecmp($cp, ltrim($chatId, '+')) === 0);
            if (!$hit && $phoneLast9 !== '') {
                foreach ([$cp, $sp, $ap] as $cand) {
                    if ($cand !== '' && !cwIsBsuid($cand) && cwLast9($cand) === $phoneLast9) { $hit = true; break; }
                }
            }
            if ($hit) {
                $matchedConvKey = $ck;
                $matchedConv = $c;
                break;
            }
        }
    }

    // Prioridad de destinatarios:
    // 1) BSUID / chatId exacto del chat donde abrió la carta (ej. PE.29633735419581064)
    // 2) customerPhone de la conversación activa encontrada
    // 3) Número celular E.164 ingresado por el cliente (ej. 51998289752)
    $targets = [];
    if ($chatId !== '') $targets[] = ltrim($chatId, '+');
    if (is_array($matchedConv) && !empty($matchedConv['customerPhone'])) {
        $mcp = ltrim((string)$matchedConv['customerPhone'], '+');
        if ($mcp !== '' && !in_array($mcp, $targets, true)) $targets[] = $mcp;
    }
    if ($phoneE164 !== '' && !in_array($phoneE164, $targets, true)) {
        $targets[] = $phoneE164;
    }

    if (empty($targets)) {
        sendResponse(['ok' => false, 'error' => 'El pedido no tiene número ni ID de WhatsApp'], 400);
    }

    $tenantId = (string)($order['tenantId'] ?? '');
    $branchName = '';
    $settings = cwLoadJson($pdo, 'gastro_erp_settings_v3');
    $tenants = is_array($settings['tenants'] ?? null) ? $settings['tenants'] : [];
    foreach ($tenants as $t) {
        if (is_array($t) && (string)($t['id'] ?? '') === $tenantId) { $branchName = (string)($t['name'] ?? ''); break; }
    }

    $creds = cwResolveCreds($pdo, $tenantId);
    if ($creds === null) {
        sendResponse(['ok' => false, 'error' => 'WhatsApp API del negocio no configurada'], 503);
    }
    // Respetar la línea/cuenta exacta de la conversación si existe
    if (is_array($matchedConv)) {
        if (!empty($matchedConv['octuviaAccountId'])) {
            $creds['octuviaAccountId'] = (string)$matchedConv['octuviaAccountId'];
        }
        if (!empty($matchedConv['phoneNumberId'])) {
            $creds['phoneNumberId'] = (string)$matchedConv['phoneNumberId'];
        }
    }

    $cleanNum = ltrim(trim((string)($order['orderNumber'] ?? '')), '#');
    $custName = trim((string)($order['customerName'] ?? '')) ?: 'Cliente';
    $storeBase = rtrim(trim((string)($waCfg['storefrontBaseUrl'] ?? '')), '/');
    if ($storeBase === '' && !empty($_SERVER['HTTP_HOST'])) {
        $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
        $storeBase = $scheme . '://' . $_SERVER['HTTP_HOST'];
    }
    if ($storeBase === '') $storeBase = 'https://pizzakhalessi.com';
    $phoneDigitsOnly = cwDigits((string)($order['customerPhone'] ?? ''));
    $kToken = strlen($phoneDigitsOnly) >= 4 ? substr($phoneDigitsOnly, -4) : '';
    $publicOrderUrl = $storeBase . '/pedido/' . rawurlencode($cleanNum) . ($kToken !== '' ? '?k=' . $kToken : '');
    $orderTotalStr = number_format((float)($order['total'] ?? 0), 2, '.', '');
    $ctaBody = "✅ *Pedido #{$cleanNum} confirmado*\nHola *{$custName}*, ya enviamos tu pedido a cocina (*Total: S/ {$orderTotalStr}*).\n\nToca el botón de abajo para ver tu ticket digital y seguir la preparación en vivo 👇";

    $text = cwBuildOrderMessage($order, $branchName);
    $sent = false;
    $sentAsCta = false;
    $sentTarget = '';
    foreach ($targets as $tDest) {
        if (cwSendCtaUrl($creds, $tDest, $ctaBody, 'Ver mi pedido', $publicOrderUrl)) {
            $sent = true;
            $sentAsCta = true;
            $sentTarget = $tDest;
            break;
        }
        if (cwSendText($creds, $tDest, $text)) {
            $sent = true;
            $sentTarget = $tDest;
            break;
        }
    }

    if ($sent) {
        // Marcar como notificado (evita duplicados) y registrar el mensaje en la Bandeja Omnicanal
        $orders[$idx]['cartaNotifiedAt'] = gmdate('c');
        kvSet($pdo, 'kh_orders_list', json_encode(array_values($orders), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

        if ($matchedConvKey !== null && is_array($matchedConv)) {
            $nowIso = gmdate('c');
            if (!isset($matchedConv['messages']) || !is_array($matchedConv['messages'])) $matchedConv['messages'] = [];
            $msgEntry = [
                'id'         => 'wa_carta_' . uniqid(),
                'sender'     => 'bot',
                'senderName' => 'Bot Carta Express',
                'text'       => $sentAsCta ? $ctaBody : $text,
                'timestamp'  => $nowIso,
                'status'     => 'sent',
            ];
            if ($sentAsCta) {
                $msgEntry['interactiveType'] = 'cta_url';
                $msgEntry['ctaLabel'] = 'Ver mi pedido';
                $msgEntry['ctaUrl'] = $publicOrderUrl;
            }
            $matchedConv['messages'][] = $msgEntry;
            $matchedConv['lastMessageAt'] = $nowIso;
            $matchedConv['linkedOrderNumber'] = (string)($order['orderNumber'] ?? '');
            $matchedConv['cart'] = [];
            $convs[$matchedConvKey] = $matchedConv;
            kvSet($pdo, 'kh_whatsapp_conversations_v1', json_encode($convs, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        }
    }

    sendResponse(['ok' => $sent, 'sent' => $sent, 'target' => $sentTarget, 'orderNumber' => $order['orderNumber'] ?? '']);
}

// =========================================================================
// NOTIFICACIÓN DE CAMBIO DE ESTADO DEL PEDIDO (requiere token ERP de admin/cocina/repartidor)
// =========================================================================
if ($action === 'status_notify' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $token = requestToken();
    $admin = $token !== '' ? verifyStaffToken($token) : null;
    if ($admin === null) {
        sendResponse(['ok' => false, 'error' => 'No autorizado'], 401);
    }
    $payload = json_decode((string)file_get_contents('php://input'), true);
    $orderId = is_array($payload) ? trim((string)($payload['orderId'] ?? '')) : '';
    $statusKey = is_array($payload) ? trim((string)($payload['status'] ?? '')) : '';
    $bodyText = is_array($payload) ? trim((string)($payload['bodyText'] ?? '')) : '';
    $tenantId = is_array($payload) ? trim((string)($payload['branchId'] ?? '')) : '';
    $reqChatId = is_array($payload) ? trim((string)($payload['chatId'] ?? '')) : '';
    $reqPhone = is_array($payload) ? trim((string)($payload['toPhone'] ?? '')) : '';
    $orderNum = is_array($payload) ? ltrim(trim((string)($payload['orderNumber'] ?? '')), '#') : '';
    if ($bodyText === '') {
        sendResponse(['ok' => false, 'error' => 'Mensaje vacío'], 400);
    }

    // Deduplicación persistente en servidor por (orderId, status) para evitar envíos duplicados
    $ordersList = cwLoadJson($pdo, 'kh_orders_list');
    $ordIdx = null;
    if ($orderId !== '' && $statusKey !== '' && is_array($ordersList)) {
        foreach ($ordersList as $k => $o) {
            if (is_array($o) && (string)($o['id'] ?? '') === $orderId) {
                $ordIdx = $k;
                if (!empty($o['notifiedStatuses'][$statusKey])) {
                    sendResponse(['ok' => true, 'sent' => true, 'already' => true]);
                }
                break;
            }
        }
    }

    $phoneE164 = '';
    if ($reqPhone !== '' && !cwIsBsuid($reqPhone) && strlen(cwDigits($reqPhone)) >= 9) {
        $phoneE164 = cwDigits($reqPhone);
        if (strlen($phoneE164) === 9 && $phoneE164[0] === '9') $phoneE164 = '51' . $phoneE164;
    }
    $chatId = $reqChatId !== '' ? ltrim($reqChatId, '+') : (cwIsBsuid($reqPhone) ? ltrim($reqPhone, '+') : '');

    $convs = cwLoadJson($pdo, 'kh_whatsapp_conversations_v1');
    $matchedConvKey = null;
    $matchedConv = null;
    $phoneLast9 = $phoneE164 !== '' ? cwLast9($phoneE164) : '';
    if ($convs) {
        foreach ($convs as $ck => $c) {
            if (!is_array($c)) continue;
            $cp = ltrim((string)($c['customerPhone'] ?? ''), '+');
            $sp = (string)($c['sharedPhone'] ?? '');
            $ap = (string)($c['customerAccount']['phone'] ?? '');
            $linked = ltrim((string)($c['linkedOrderNumber'] ?? ''), '#');
            $hit = ($chatId !== '' && strcasecmp($cp, $chatId) === 0)
                || ($orderNum !== '' && $linked !== '' && strcasecmp($linked, $orderNum) === 0);
            if (!$hit && $phoneLast9 !== '') {
                foreach ([$cp, $sp, $ap] as $cand) {
                    if ($cand !== '' && !cwIsBsuid($cand) && cwLast9($cand) === $phoneLast9) { $hit = true; break; }
                }
            }
            if ($hit) {
                $matchedConvKey = $ck;
                $matchedConv = $c;
                break;
            }
        }
    }

    $targets = [];
    if ($chatId !== '') $targets[] = $chatId;
    if (is_array($matchedConv) && !empty($matchedConv['customerPhone'])) {
        $mcp = ltrim((string)$matchedConv['customerPhone'], '+');
        if ($mcp !== '' && !in_array($mcp, $targets, true)) $targets[] = $mcp;
    }
    if ($phoneE164 !== '' && !in_array($phoneE164, $targets, true)) $targets[] = $phoneE164;
    if (empty($targets)) {
        sendResponse(['ok' => false, 'error' => 'Sin destinatario'], 400);
    }

    $creds = cwResolveCreds($pdo, $tenantId);
    if ($creds === null) {
        sendResponse(['ok' => false, 'error' => 'WhatsApp API no configurada'], 503);
    }
    if (is_array($matchedConv)) {
        if (!empty($matchedConv['octuviaAccountId'])) $creds['octuviaAccountId'] = (string)$matchedConv['octuviaAccountId'];
        if (!empty($matchedConv['phoneNumberId'])) $creds['phoneNumberId'] = (string)$matchedConv['phoneNumberId'];
    }

    $sent = false;
    $sentTarget = '';
    foreach ($targets as $tDest) {
        if (cwSendText($creds, $tDest, $bodyText)) {
            $sent = true;
            $sentTarget = $tDest;
            break;
        }
    }

    if ($sent) {
        if ($ordIdx !== null && $statusKey !== '') {
            if (!isset($ordersList[$ordIdx]['notifiedStatuses']) || !is_array($ordersList[$ordIdx]['notifiedStatuses'])) {
                $ordersList[$ordIdx]['notifiedStatuses'] = [];
            }
            $ordersList[$ordIdx]['notifiedStatuses'][$statusKey] = gmdate('c');
            kvSet($pdo, 'kh_orders_list', json_encode(array_values($ordersList), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        }
    }

    if ($sent && $matchedConvKey !== null && is_array($matchedConv)) {
        $nowIso = gmdate('c');
        if (!isset($matchedConv['messages']) || !is_array($matchedConv['messages'])) $matchedConv['messages'] = [];
        $matchedConv['messages'][] = [
            'id'         => 'wa_st_' . uniqid(),
            'sender'     => 'bot',
            'senderName' => 'Seguimiento Pedido',
            'text'       => $bodyText,
            'timestamp'  => $nowIso,
            'status'     => 'sent',
        ];
        $matchedConv['lastMessageAt'] = $nowIso;
        $convs[$matchedConvKey] = $matchedConv;
        kvSet($pdo, 'kh_whatsapp_conversations_v1', json_encode($convs, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }

    sendResponse(['ok' => $sent, 'sent' => $sent, 'target' => $sentTarget]);
}

sendResponse(['ok' => false, 'error' => 'Acción no válida'], 400);
