<?php
/**
 *Almacenamiento compartido en tiempo real para producción (cPanel PHP + MySQL + Node SSE).
 *   GET    /api/storage            -> registro clave/valor completo
 *   GET    /api/storage/{key}      -> {data: "..."}
 *   POST   /api/storage/{key}      -> guarda y fusiona inteligentemente pedidos/CRM + difunde por SSE
 *   DELETE /api/storage/{key}      -> elimina (requiere token válido)
 */

@ini_set('memory_limit', '256M');
@set_time_limit(30);

if (
    !headers_sent() &&
    extension_loaded('zlib') &&
    !ini_get('zlib.output_compression') &&
    isset($_SERVER['HTTP_ACCEPT_ENCODING']) &&
    stripos((string)$_SERVER['HTTP_ACCEPT_ENCODING'], 'gzip') !== false
) {
    @ob_start('ob_gzhandler');
}

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/storage-lib.php';
if (is_file(__DIR__ . '/public-cache-lib.php')) {
    require_once __DIR__ . '/public-cache-lib.php';
}

$method = $_SERVER['REQUEST_METHOD'];
$key = isset($_GET['key']) ? urldecode((string)$_GET['key']) : null;
$rawScopeEarly = isset($_GET['scope']) ? strtolower(trim((string)$_GET['scope'])) : '';

// Fast-path de caché estática en disco para Tienda/Carta pública: 0 consultas MySQL bajo picos de tráfico.
if ($method === 'GET' && ($key === null || $key === '') && function_exists('tryServePublicCacheSnapshot')) {
    $hasAuthHint = !empty($_SERVER['HTTP_X_ERP_TOKEN']) || !empty($_COOKIE[KH_SESSION_COOKIE]);
    if ($rawScopeEarly === 'carta' || ($rawScopeEarly === 'catalog' && !$hasAuthHint)) {
        if (tryServePublicCacheSnapshot($rawScopeEarly)) {
            exit();
        }
    }
}

$pdo = getDbConnection();
kvInit($pdo);

$token = requestToken();
$admin = $token !== '' ? verifyStaffToken($token) : null;

header('Cache-Control: no-store, no-cache, must-revalidate');

function isAllowedSyncKey(string $k, bool $isAuth): bool {
    if (in_array($k, KH_SYNC_KEYS, true)) return true;
    return $isAuth && (strncmp($k, 'kh_', 3) === 0 || strncmp($k, 'gastro_', 7) === 0);
}

function readableFor(string $k, bool $isAuth): bool {
    if (!isAllowedSyncKey($k, $isAuth)) return false;
    return $isAuth || in_array($k, KH_PUBLIC_READ_KEYS, true);
}

function valueFor(string $k, string $v, bool $isAuth): string {
    if (!$isAuth && $k === KH_SETTINGS_KEY) return sanitizeSettingsForPublic($v);
    if (!$isAuth && $k === 'gastro_erp_hr_v1') return sanitizeHrForPublic($v);
    if (!$isAuth && $k === 'kh_orders_list') return sanitizeOrdersForPublic($v);
    return $v;
}

/**
 * Si `kh_orders_list` aún no existe en `kv_storage`, hidrata automáticamente los pedidos
 * existentes desde las tablas relacionales `orders` + `order_items` para no perder ningún pedido previo.
 */
function ensureOrdersHydrated(PDO $pdo): ?string {
    $st = $pdo->prepare("SELECT 1 FROM kv_storage WHERE k = 'kh_orders_list'");
    $st->execute();
    if ($st->fetchColumn() !== false) {
        return '__exists__';
    }

    try {
        $stmt = $pdo->query("SELECT * FROM orders ORDER BY created_at DESC LIMIT 150");
        $rows = $stmt ? $stmt->fetchAll() : [];
        if (empty($rows)) {
            return null;
        }

        $orderIds = array_column($rows, 'id');
        $itemsByOrder = [];
        if (!empty($orderIds)) {
            $inClause = implode(',', array_fill(0, count($orderIds), '?'));
            $itStmt = $pdo->prepare("SELECT * FROM order_items WHERE order_id IN ($inClause)");
            $itStmt->execute($orderIds);
            foreach ($itStmt->fetchAll() as $it) {
                $oid = (string)$it['order_id'];
                $qty = max(1, (int)($it['quantity'] ?? 1));
                $unit = (float)($it['unit_price'] ?? 0);
                $tot = isset($it['total_price']) ? (float)$it['total_price'] : ($unit * $qty);
                $itemsByOrder[$oid][] = [
                    'itemId'       => 'item-' . ($it['id'] ?? uniqid()),
                    'productId'    => (string)($it['product_id'] ?? 'prod-0'),
                    'productName'  => (string)($it['product_name'] ?? 'Producto'),
                    'productImage' => '',
                    'quantity'     => $qty,
                    'unitPrice'    => $unit,
                    'totalPrice'   => $tot,
                ];
            }
        }

        $hydrated = [];
        foreach ($rows as $r) {
            $oid = (string)$r['id'];
            $items = $itemsByOrder[$oid] ?? [];
            $total = (float)($r['total'] ?? 0);
            $itemsSum = 0.0;
            foreach ($items as $it) {
                $itemsSum += (float)$it['totalPrice'];
            }
            $createdIso = !empty($r['created_at']) ? gmdate('c', strtotime((string)$r['created_at'])) : gmdate('c');
            $updatedIso = !empty($r['updated_at']) ? gmdate('c', strtotime((string)$r['updated_at'])) : $createdIso;
            $channel = (string)($r['channel'] ?? 'online');
            $validChannels = ['online', 'pos-salon', 'pos-mostrador', 'pos-delivery'];
            if (!in_array($channel, $validChannels, true)) {
                $channel = 'online';
            }

            $hydrated[] = [
                'id'              => $oid,
                'orderNumber'     => (string)($r['order_number'] ?? '#KH-1001'),
                'tenantId'        => (string)($r['tenant_id'] ?? 'tenant-1'),
                'channel'         => $channel,
                'status'          => (string)($r['status'] ?? 'recibido'),
                'customerName'    => (string)($r['customer_name'] ?? 'Cliente'),
                'customerPhone'   => (string)($r['customer_phone'] ?? ''),
                'deliveryAddress' => (string)($r['delivery_address'] ?? ''),
                'paymentMethod'   => (string)($r['payment_method'] ?? 'efectivo'),
                'paymentStatus'   => (string)($r['payment_status'] ?? 'pendiente'),
                'items'           => $items,
                'subtotal'        => $itemsSum > 0 ? $itemsSum : $total,
                'deliveryFee'     => $itemsSum > 0 && $total > $itemsSum ? round($total - $itemsSum, 2) : 0,
                'discount'        => 0,
                'total'           => $total,
                'createdAt'       => $createdIso,
                'updatedAt'       => $updatedIso,
            ];
        }

        $json = json_encode($hydrated, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        kvSet($pdo, 'kh_orders_list', $json);
        return $json;
    } catch (Throwable $e) {
        return null;
    }
}

/**
 * Notifica al motor Node.js SSE (Passenger `/realtime/broadcast` o puerto local 3000)
 * para actualización instantánea en Cocina KDS, POS, Delivery y Central de Pedidos.
 */
function broadcastRealtimeEvent(string $key, string $eventHint = 'generic'): void {
    $payload = json_encode([
        'action'    => 'set',
        'key'       => $key,
        'large'     => true,
        'eventHint' => $eventHint,
        'ts'        => round(microtime(true) * 1000),
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    $urls = [];
    if (!empty($_SERVER['HTTP_HOST'])) {
        $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
        $urls[] = $scheme . '://' . $_SERVER['HTTP_HOST'] . '/realtime/broadcast';
    }
    $urls[] = 'http://127.0.0.1:3000/broadcast';

    $realtimeSecret = defined('ERP_REALTIME_SECRET') ? (string)ERP_REALTIME_SECRET : (string)(getenv('ERP_REALTIME_SECRET') ?: '');
    $curlHeaders = ['Content-Type: application/json'];
    $streamHeaders = "Content-Type: application/json\r\n";
    if ($realtimeSecret !== '') {
        $curlHeaders[] = 'X-ERP-Token: ' . $realtimeSecret;
        $streamHeaders .= "X-ERP-Token: " . $realtimeSecret . "\r\n";
    }

    foreach ($urls as $url) {
        $isLoopback = (strpos($url, 'http://127.0.0.1') === 0 || strpos($url, 'http://localhost') === 0);
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_POST           => true,
                CURLOPT_POSTFIELDS     => $payload,
                CURLOPT_HTTPHEADER     => $curlHeaders,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_CONNECTTIMEOUT_MS => 300,
                CURLOPT_TIMEOUT_MS        => 500,
                CURLOPT_SSL_VERIFYPEER => !$isLoopback,
                CURLOPT_SSL_VERIFYHOST => $isLoopback ? 0 : 2,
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
                    'content' => $payload,
                    'timeout' => 0.7,
                ],
                'ssl' => [
                    'verify_peer'      => false,
                    'verify_peer_name' => false,
                ],
            ]);
            if (@file_get_contents($url, false, $ctx) !== false) {
                break;
            }
        }
    }
}

if ($method === 'GET') {
    $scope = isset($_GET['scope']) ? strtolower(trim((string)$_GET['scope'])) : '';
    // scope=carta aplica SIEMPRE (incluso si el navegador tiene cookie admin), para que /carta nunca descargue las 48 claves del ERP
    $isCartaScope = ($scope === 'carta');
    $isCatalogScope = ($scope === 'catalog' && $admin === null);
    $isLoginScope = ($scope === 'login' && $admin === null);
    $isKdsScope = ($scope === 'kds' && $admin !== null);
    $isPosScope = ($scope === 'pos' && $admin !== null);
    $isDeliveryScope = ($scope === 'delivery' && $admin !== null);
    $isInboxScope = ($scope === 'inbox' && $admin !== null);
    $isInventoryScope = ($scope === 'inventory' && $admin !== null);
    $isLightweightPublic = $isCartaScope || $isCatalogScope || $isLoginScope;

    if (!$isLightweightPublic) {
        ensureOrdersHydrated($pdo);
    }

    if ($key === null) {
        if ($isLoginScope) {
            // Arranque ultra-liviano de la pantalla de Login (/admin sin sesión): solo branding/ajustes sanitizados.
            $readable = [
                'gastro_erp_settings_v3',
            ];
            if (!isset($_GET['h'])) {
                header('Cache-Control: public, max-age=15, stale-while-revalidate=30');
            }
        } elseif ($isKdsScope) {
            // Alcance ultra-liviano exclusivo para terminales de Cocina KDS (6 claves en lugar de 48).
            $readable = [
                'gastro_erp_settings_v3',
                'gastro_erp_rbac_v3',
                'gastro_erp_hr_v1',
                'kh_orders_list',
                'kh_catalog_products',
                'kh_product_categories_v1',
            ];
        } elseif ($isPosScope) {
            // Alcance liviano exclusivo para terminales de Caja / POS (excluye tienda virtual, galería, WhatsApp, inventario y auditoría).
            $readable = [
                'gastro_erp_settings_v3',
                'gastro_erp_rbac_v3',
                'gastro_erp_hr_v1',
                'kh_orders_list',
                'kh_pos_held_orders_v1',
                'kh_catalog_products',
                'kh_product_categories_v1',
                'kh_product_option_templates_v1',
                'kh_erp_benefits_v1',
                'kh_floor_tables_v1',
                'kh_floor_plan_fixtures_v1',
                'kh_floor_zones_v1',
                'kh_customers_crm_v1',
                'kh_store_customer_accounts_v1',
                'kh_sunat_invoices_v1',
                'kh_facturalo_api_config_v1',
                'kh_reniec_api_config',
                'gastro_erp_cash_closings_v1',
                'gastro_loyalty_v1',
                'kh_label_config_v1',
            ];
        } elseif ($isDeliveryScope) {
            // Alcance liviano exclusivo para Motorizados / Despacho Delivery (8 claves en lugar de 48).
            $readable = [
                'gastro_erp_settings_v3',
                'gastro_erp_rbac_v3',
                'gastro_erp_hr_v1',
                'kh_orders_list',
                'kh_catalog_products',
                'kh_driver_fleet_v1',
                'gastro_delivery_fuel_v1',
                'gastro_mapbox_settings_v1',
            ];
        } elseif ($isInboxScope) {
            // Alcance liviano exclusivo para Bandeja Omnicanal / WhatsApp (12 claves en lugar de 48).
            $readable = [
                'gastro_erp_settings_v3',
                'gastro_erp_rbac_v3',
                'gastro_erp_hr_v1',
                'kh_orders_list',
                'kh_catalog_products',
                'kh_whatsapp_config_v1',
                'kh_agent_flows_v1',
                'kh_whatsapp_conversations_v1',
                'kh_whatsapp_logs_v1',
                'kh_inbox_tags_v1',
                'kh_inbox_quick_replies_v1',
                'kh_inbox_notes_v1',
                'kh_inbox_ops_config_v1',
            ];
        } elseif ($isInventoryScope) {
            // Alcance liviano exclusivo para Almacén / Inventario (15 claves en lugar de 48).
            $readable = [
                'gastro_erp_settings_v3',
                'gastro_erp_rbac_v3',
                'gastro_erp_hr_v1',
                'kh_catalog_products',
                'kh_product_categories_v1',
                'kh_inv_audits_v1',
                'kh_inv_items_v1',
                'kh_inv_lots_v1',
                'kh_inv_movements_v1',
                'kh_inv_purchases_v1',
                'kh_inv_recipes_v1',
                'kh_inv_settings_v1',
                'kh_inv_stock_v1',
                'kh_inv_suppliers_v1',
                'kh_inv_transfers_v1',
                'kh_label_config_v1',
            ];
        } elseif ($isCartaScope) {
            // Alcance ultra-liviano exclusivo para /carta y /wa-menu:
            // excluye kh_orders_list y kh_store_builder_v2 (reduce 60-80% el payload inicial).
            $readable = [
                'gastro_erp_settings_v3',
                'kh_catalog_products',
                'kh_product_categories_v1',
                'kh_product_option_templates_v1',
                'kh_erp_benefits_v1',
                'gastro_google_maps_settings_v1',
                'gastro_mapbox_settings_v1',
            ];
            if (!isset($_GET['h'])) {
                header('Cache-Control: public, max-age=15, stale-while-revalidate=30');
            }
        } elseif ($isCatalogScope) {
            // Alcance liviano para tienda pública sin tracking activo:
            // excluye kh_orders_list para que los pedidos en hora pico jamás invaliden la caché del catálogo.
            // Incluye gastro_erp_hr_v1 (sanitizado a solo vacantes públicas `jobPostings`) para /trabaja y footer.
            $readable = [
                'gastro_erp_settings_v3',
                'gastro_erp_hr_v1',
                'kh_store_builder_v2',
                'kh_catalog_products',
                'kh_product_categories_v1',
                'kh_product_option_templates_v1',
                'kh_erp_benefits_v1',
                'kh_reservation_settings_v1',
                'gastro_google_maps_settings_v1',
                'gastro_mapbox_settings_v1',
            ];
            if (!isset($_GET['h'])) {
                header('Cache-Control: public, max-age=15, stale-while-revalidate=30');
            }
        } else {
            $readable = [];
            foreach (KH_SYNC_KEYS as $k) {
                if (readableFor($k, $admin !== null)) $readable[] = $k;
            }
        }

        // Huella barata (solo metadatos): evita leer ni transmitir MB de datos si nada cambió
        $effectiveAuth = $isCartaScope ? false : ($admin !== null);
        $hash = kvFingerprint($pdo, $readable, $effectiveAuth);
        header('X-Content-Hash: ' . $hash);
        header('ETag: "' . $hash . '"');
        if (isset($_GET['h']) && hash_equals($hash, (string)$_GET['h'])) {
            echo json_encode(['unchanged' => true]);
            exit();
        }
        $ifNoneMatch = isset($_SERVER['HTTP_IF_NONE_MATCH']) ? trim((string)$_SERVER['HTTP_IF_NONE_MATCH']) : '';
        $normEtag = trim($ifNoneMatch, "\"' \t\r\n");
        if (strncmp($normEtag, 'W/', 2) === 0) {
            $normEtag = trim(substr($normEtag, 2), "\"' ");
        }
        if ($normEtag !== '' && hash_equals($hash, $normEtag)) {
            http_response_code(304);
            exit();
        }

        // Lectura en lote (1 sola consulta SQL en lugar de 15-48 consultas N+1)
        $out = [];
        $revs = [];
        if (!empty($readable)) {
            $in = implode(',', array_fill(0, count($readable), '?'));
            $stBatch = $pdo->prepare("SELECT k, v, rev FROM kv_storage WHERE k IN ($in)");
            $stBatch->execute(array_values($readable));
            while ($row = $stBatch->fetch()) {
                $rk = (string)$row['k'];
                $rv = (string)$row['v'];
                if ($rk === 'kh_orders_list') {
                    $clean = sanitizeOrdersJson($rv);
                    if (strlen($clean) < strlen($rv)) {
                        kvSet($pdo, $rk, $clean);
                        $rv = $clean;
                    }
                } elseif (strpos($rv, 'data:image/') !== false) {
                    $clean = externalizeJson($rv);
                    if (strlen($clean) < strlen($rv)) {
                        kvSet($pdo, $rk, $clean);
                        $rv = $clean;
                    }
                }
                $out[$rk] = valueFor($rk, $rv, $effectiveAuth);
                $revs[$rk] = (int)($row['rev'] ?? 1);
            }
        }
        if (!empty($revs)) {
            $out['__revs'] = $revs;
        }
        $body = json_encode(
            $out === [] ? new stdClass() : $out,
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE
        );
        if ($body === false) {
            $body = '{}';
        }
        if ($isCartaScope && function_exists('writePublicCacheSnapshot')) {
            writePublicCacheSnapshot('carta', $hash, $body);
        } elseif ($isCatalogScope && function_exists('writePublicCacheSnapshot')) {
            writePublicCacheSnapshot('catalog', $hash, $body);
        }
        echo $body;
        exit();
    }

    if (!validKey($key) || !readableFor($key, $admin !== null)) {
        sendResponse(['error' => 'Not found'], 404);
    }
    $v = kvGetClean($pdo, $key);
    if ($v === null) sendResponse(['data' => null, 'rev' => 0]);
    $meta = kvGetMeta($pdo, $key);
    sendResponse(['data' => valueFor($key, $v, $admin !== null), 'rev' => (int)($meta['rev'] ?? 1)]);
}

if ($method === 'POST' && isset($_GET['action']) && $_GET['action'] === 'archive_orders') {
    if ($admin === null) {
        sendResponse(['error' => 'No autorizado'], 401);
    }
    $rawArchive = file_get_contents('php://input');
    $archiveInput = is_string($rawArchive) && $rawArchive !== '' ? json_decode($rawArchive, true) : [];
    $retentionDays = isset($archiveInput['retentionDays']) ? max(7, min(365, (int)$archiveInput['retentionDays'])) : 45;
    $maxClosedKeep = isset($archiveInput['maxClosedKeep']) ? max(100, min(2000, (int)$archiveInput['maxClosedKeep'])) : 500;

    $ordersRaw = kvGet($pdo, 'kh_orders_list');
    $ordersArr = $ordersRaw ? json_decode($ordersRaw, true) : null;
    if (!is_array($ordersArr) || count($ordersArr) === 0) {
        sendResponse(['success' => true, 'archivedCount' => 0, 'remainingCount' => 0]);
    }

    $cutoffTs = time() - ($retentionDays * 86400);
    $closedStatuses = ['despachado', 'entregado', 'delivered', 'cancelado', 'cancelled', 'anulado', 'completado'];
    $toArchive = [];
    $toKeep = [];
    $closedKept = 0;

    foreach ($ordersArr as $ord) {
        if (!is_array($ord)) continue;
        $statusLower = strtolower(trim((string)($ord['status'] ?? '')));
        $isClosed = in_array($statusLower, $closedStatuses, true);
        $createdStr = (string)($ord['createdAt'] ?? $ord['created_at'] ?? '');
        $createdTs = $createdStr !== '' ? @strtotime($createdStr) : false;

        if ($isClosed && (($createdTs !== false && $createdTs < $cutoffTs) || $closedKept >= $maxClosedKeep)) {
            $toArchive[] = $ord;
        } else {
            if ($isClosed) $closedKept++;
            $toKeep[] = $ord;
        }
    }

    $archivedCount = 0;
    if (!empty($toArchive)) {
        try {
            $insOrder = $pdo->prepare(
                "INSERT INTO orders (id, tenant_id, order_number, channel, status, table_id, customer_id, customer_name, customer_phone, delivery_address, payment_method, payment_status, subtotal, discount, delivery_fee, total, notes, assigned_driver_id, assigned_driver_name, created_at)
                 VALUES (:id, :tenant_id, :order_number, :channel, :status, :table_id, :customer_id, :customer_name, :customer_phone, :delivery_address, :payment_method, :payment_status, :subtotal, :discount, :delivery_fee, :total, :notes, :driver_id, :driver_name, :created_at)
                 ON DUPLICATE KEY UPDATE status = VALUES(status), payment_status = VALUES(payment_status), total = VALUES(total)"
            );
            $insItem = $pdo->prepare(
                "INSERT INTO order_items (order_id, product_id, product_name, size_label, quantity, unit_price, total_price, notes, options_json)
                 VALUES (:order_id, :product_id, :product_name, :size_label, :quantity, :unit_price, :total_price, :notes, :options_json)"
            );
            $chkItems = $pdo->prepare("SELECT COUNT(*) FROM order_items WHERE order_id = :oid");

            foreach ($toArchive as $o) {
                $oid = (string)($o['id'] ?? '');
                if ($oid === '') continue;
                $cTs = !empty($o['createdAt']) ? @strtotime((string)$o['createdAt']) : false;
                $createdSql = $cTs !== false ? date('Y-m-d H:i:s', $cTs) : date('Y-m-d H:i:s');
                $insOrder->execute([
                    ':id' => substr($oid, 0, 64),
                    ':tenant_id' => substr((string)($o['tenantId'] ?? 'tenant-1'), 0, 64),
                    ':order_number' => substr((string)($o['orderNumber'] ?? $oid), 0, 32),
                    ':channel' => substr((string)($o['channel'] ?? 'salon'), 0, 32),
                    ':status' => substr((string)($o['status'] ?? 'despachado'), 0, 32),
                    ':table_id' => isset($o['tableId']) ? substr((string)$o['tableId'], 0, 64) : null,
                    ':customer_id' => isset($o['customerId']) ? substr((string)$o['customerId'], 0, 64) : null,
                    ':customer_name' => substr((string)($o['customerName'] ?? 'Cliente'), 0, 180),
                    ':customer_phone' => substr((string)($o['customerPhone'] ?? ''), 0, 64),
                    ':delivery_address' => isset($o['deliveryAddress']) ? (string)$o['deliveryAddress'] : null,
                    ':payment_method' => substr((string)($o['paymentMethod'] ?? 'efectivo'), 0, 32),
                    ':payment_status' => substr((string)($o['paymentStatus'] ?? 'pagado'), 0, 32),
                    ':subtotal' => (float)($o['subtotal'] ?? $o['total'] ?? 0),
                    ':discount' => (float)($o['discount'] ?? 0),
                    ':delivery_fee' => (float)($o['deliveryFee'] ?? 0),
                    ':total' => (float)($o['total'] ?? 0),
                    ':notes' => isset($o['notes']) ? (string)$o['notes'] : null,
                    ':driver_id' => isset($o['assignedDriverId']) ? substr((string)$o['assignedDriverId'], 0, 64) : null,
                    ':driver_name' => isset($o['assignedDriverName']) ? substr((string)$o['assignedDriverName'], 0, 120) : null,
                    ':created_at' => $createdSql,
                ]);
                $chkItems->execute([':oid' => substr($oid, 0, 64)]);
                if ((int)$chkItems->fetchColumn() === 0 && !empty($o['items']) && is_array($o['items'])) {
                    foreach ($o['items'] as $it) {
                        if (!is_array($it)) continue;
                        $qty = max(1, (int)($it['quantity'] ?? 1));
                        $unit = (float)($it['unitPrice'] ?? 0);
                        $insItem->execute([
                            ':order_id' => substr($oid, 0, 64),
                            ':product_id' => substr((string)($it['productId'] ?? 'unknown'), 0, 64),
                            ':product_name' => substr((string)($it['productName'] ?? 'Producto'), 0, 180),
                            ':size_label' => isset($it['sizeName']) ? substr((string)$it['sizeName'], 0, 50) : null,
                            ':quantity' => $qty,
                            ':unit_price' => $unit,
                            ':total_price' => (float)($it['totalPrice'] ?? ($unit * $qty)),
                            ':notes' => isset($it['notes']) ? (string)$it['notes'] : null,
                            ':options_json' => !empty($it['selectedExtras']) ? json_encode($it['selectedExtras'], JSON_UNESCAPED_UNICODE) : null,
                        ]);
                    }
                }
                $archivedCount++;
            }
        } catch (Throwable $e) {
            sendResponse(['error' => 'Error al archivar pedidos en tablas relacionales: ' . $e->getMessage()], 500);
        }

        $trimmedJson = json_encode($toKeep, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($trimmedJson !== false) {
            $newRev = kvSet($pdo, 'kh_orders_list', $trimmedJson);
            broadcastRealtimeEvent('kh_orders_list', 'generic');
            sendResponse([
                'success' => true,
                'archivedCount' => $archivedCount,
                'remainingCount' => count($toKeep),
                'rev' => $newRev,
            ]);
        }
    }

    sendResponse([
        'success' => true,
        'archivedCount' => 0,
        'remainingCount' => count($toKeep),
    ]);
}

if ($method === 'POST' || $method === 'DELETE') {
    if (!validKey($key) || !isAllowedSyncKey($key, $admin !== null)) {
        sendResponse(['success' => true, 'ignored' => true]);
    }

    // IMPORTANTE: Evaluar $isPublicWritable ANTES de rechazar tokens vencidos con 401.
    // Así un pedido de Tienda Virtual o actualización operativa JAMÁS falla con HTTP 401
    // aunque el navegador tenga un token antiguo en caché.
    $isPublicWritable = in_array($key, KH_PUBLIC_WRITE_KEYS, true);

    if (!$isPublicWritable && $token !== '' && $admin === null) {
        sendResponse(['error' => 'Token inválido o vencido'], 401);
    }

    if ($admin === null && !$isPublicWritable) {
        sendResponse(['success' => true, 'ignored' => true, 'reason' => $token === '' ? 'no-token' : 'invalid-token']);
    }

    if ($method === 'DELETE') {
        if ($admin === null) sendResponse(['error' => 'No autorizado'], 403);
        kvDelete($pdo, $key);
        if (function_exists('invalidatePublicCacheForKey')) {
            invalidatePublicCacheForKey($key);
        }
        broadcastRealtimeEvent($key, 'remove');
        sendResponse(['success' => true]);
    }

    $raw = file_get_contents('php://input');
    if (strlen($raw) > 16 * 1024 * 1024) {
        sendResponse(['error' => 'Payload demasiado grande'], 413);
    }
    $input = json_decode($raw, true);
    if (!is_array($input) || !isset($input['data'])) {
        sendResponse(['error' => 'Cuerpo JSON inválido'], 400);
    }
    $data = is_string($input['data']) ? $input['data'] : json_encode($input['data'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $hasBaseRev = isset($input['baseRev']) && is_numeric($input['baseRev']);
    $baseRev = $hasBaseRev ? (int)$input['baseRev'] : null;
    $forceWrite = !empty($input['force']);

    // Control de concurrencia optimista: impedir que una caché local vieja pise datos más nuevos del servidor
    $serverMergedKeys = ['kh_orders_list', 'kh_whatsapp_conversations_v1', 'kh_driver_fleet_v1'];
    $publicMergedKeys = [
        'kh_customers_crm_v1',
        'kh_store_customer_accounts_v1',
        'kh_public_reservations_v1',
        'gastro_erp_hr_v1',
    ];
    $isServerMerged = in_array($key, $serverMergedKeys, true)
        || ($admin === null && in_array($key, $publicMergedKeys, true));
    if ($hasBaseRev && !$forceWrite && !$isServerMerged) {
        $currentMeta = kvGetMeta($pdo, $key);
        if ($currentMeta !== null && $currentMeta['rev'] > $baseRev) {
            $currentValue = $currentMeta['v'];
            if ($currentValue !== $data) {
                sendResponse([
                    'success'  => false,
                    'conflict' => true,
                    'rev'      => $currentMeta['rev'],
                    'data'     => valueFor($key, $currentValue, $admin !== null),
                    'error'    => 'Versión local desactualizada; se conservan los datos vigentes del servidor.',
                ], 409);
            }
            sendResponse(['success' => true, 'rev' => $currentMeta['rev'], 'unchanged' => true]);
        }
    }

    // Fusión inteligente de telemetría y estados de motorizados (`kh_driver_fleet_v1`)
    // Evita conflictos 409 cuando delivery-location.php y storage.php (o varios motorizados) escriben en paralelo
    if ($key === 'kh_driver_fleet_v1' && !$forceWrite) {
        $existingRaw = kvGet($pdo, 'kh_driver_fleet_v1');
        $existing = $existingRaw ? json_decode($existingRaw, true) : [];
        $incoming = is_array($input['data']) ? $input['data'] : json_decode($data, true);
        if (is_array($incoming)) {
            $existingDrivers = isset($existing['drivers']) && is_array($existing['drivers']) ? $existing['drivers'] : [];
            $incomingDrivers = isset($incoming['drivers']) && is_array($incoming['drivers']) ? $incoming['drivers'] : [];
            $mergedDrivers = $existingDrivers;
            foreach ($incomingDrivers as $did => $drv) {
                if (!is_array($drv)) continue;
                $didStr = (string)$did;
                if (!isset($mergedDrivers[$didStr]) || !is_array($mergedDrivers[$didStr])) {
                    $mergedDrivers[$didStr] = $drv;
                } else {
                    $prevDrv = $mergedDrivers[$didStr];
                    $prevTs = strtotime((string)($prevDrv['updatedAt'] ?? '')) ?: 0;
                    $nextTs = strtotime((string)($drv['updatedAt'] ?? '')) ?: 0;
                    if ($nextTs >= $prevTs) {
                        $mergedDrivers[$didStr] = array_merge($prevDrv, $drv);
                    } else {
                        $mergedDrivers[$didStr] = array_merge($drv, $prevDrv);
                    }
                }
            }

            $existingBreaks = isset($existing['breaks']) && is_array($existing['breaks']) ? $existing['breaks'] : [];
            $incomingBreaks = isset($incoming['breaks']) && is_array($incoming['breaks']) ? $incoming['breaks'] : [];
            $breakMap = [];
            foreach ($existingBreaks as $brk) {
                if (is_array($brk) && isset($brk['id'])) {
                    $breakMap[(string)$brk['id']] = $brk;
                }
            }
            foreach ($incomingBreaks as $brk) {
                if (!is_array($brk) || !isset($brk['id'])) continue;
                $bid = (string)$brk['id'];
                if (!isset($breakMap[$bid])) {
                    $breakMap[$bid] = $brk;
                } else {
                    $oldB = $breakMap[$bid];
                    $preferNew = !empty($brk['endedAt']) && empty($oldB['endedAt']);
                    $breakMap[$bid] = $preferNew ? array_merge($oldB, $brk) : array_merge($brk, $oldB);
                }
            }
            $mergedBreaks = array_values($breakMap);
            usort($mergedBreaks, function ($a, $b) {
                return strcmp((string)($a['startedAt'] ?? ''), (string)($b['startedAt'] ?? ''));
            });
            if (count($mergedBreaks) > 400) {
                $mergedBreaks = array_slice($mergedBreaks, -400);
            }

            $existingTrails = isset($existing['trails']) && is_array($existing['trails']) ? $existing['trails'] : [];
            $incomingTrails = isset($incoming['trails']) && is_array($incoming['trails']) ? $incoming['trails'] : [];
            $mergedTrails = $existingTrails;
            foreach ($incomingTrails as $tKey => $pts) {
                if (!is_array($pts)) continue;
                $prevPts = isset($mergedTrails[$tKey]) && is_array($mergedTrails[$tKey]) ? $mergedTrails[$tKey] : [];
                $ptMap = [];
                foreach ($prevPts as $pt) {
                    if (is_array($pt) && isset($pt['timestamp'])) {
                        $ptMap[(string)$pt['timestamp']] = $pt;
                    }
                }
                foreach ($pts as $pt) {
                    if (is_array($pt) && isset($pt['timestamp'])) {
                        $ptMap[(string)$pt['timestamp']] = $pt;
                    }
                }
                ksort($ptMap);
                $combined = array_values($ptMap);
                if (count($combined) > 600) {
                    $combined = array_slice($combined, -600);
                }
                $mergedTrails[$tKey] = $combined;
            }
            if (count($mergedTrails) > 30) {
                $mergedTrails = array_slice($mergedTrails, -30, null, true);
            }

            $data = json_encode([
                'drivers' => $mergedDrivers,
                'breaks'  => $mergedBreaks,
                'trails'  => $mergedTrails,
            ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }
    }

    // Fusión inteligente por ID y marca de tiempo (`updatedAt`) para `kh_orders_list`
    if ($key === 'kh_orders_list') {
        $existingRaw = ensureOrdersHydrated($pdo);
        if ($existingRaw === '__exists__') $existingRaw = kvGet($pdo, 'kh_orders_list');
        $existing = $existingRaw ? json_decode($existingRaw, true) : [];
        if (!is_array($existing)) $existing = [];

        $incoming = is_array($input['data']) ? $input['data'] : json_decode($data, true);
        if (is_array($incoming)) {
            $orderMap = [];
            $usedOrderNumbers = [];
            $maxOrderNum = 1020;
            foreach ($existing as $ord) {
                if (is_array($ord) && isset($ord['id'])) {
                    $oid = (string)$ord['id'];
                    $orderMap[$oid] = $ord;
                    $numStr = (string)($ord['orderNumber'] ?? '');
                    if ($numStr !== '') {
                        $usedOrderNumbers[$numStr] = $oid;
                        $digits = (int)preg_replace('/\D+/', '', $numStr);
                        if ($digits > $maxOrderNum) $maxOrderNum = $digits;
                    }
                }
            }

            $statusRank = [
                'recibido'  => 1,
                'en_cocina' => 2,
                'en_horno'  => 3,
                'listo'     => 4,
                'en_ruta'   => 5,
                'entregado' => 6,
                'cancelado' => 7,
            ];

            foreach ($incoming as $ord) {
                if (!is_array($ord) || !isset($ord['id'])) continue;
                $id = (string)$ord['id'];

                if (!isset($orderMap[$id])) {
                    if ($admin === null) {
                        // Visitante público: solo puede crear pedidos online nuevos en estado 'recibido' con precios validados
                        if (($ord['channel'] ?? 'online') !== 'online') continue;
                        $ord['channel'] = 'online';
                        $ord['status'] = 'recibido';
                        if (isset($ord['items']) && is_array($ord['items']) && !empty($ord['items'])) {
                            $pCheck = khValidatePublicOrderPricing(
                                $pdo,
                                $ord['items'],
                                (float)($ord['deliveryFee'] ?? 0),
                                (float)($ord['discount'] ?? 0)
                            );
                            $ord['items'] = $pCheck['items'];
                            $ord['subtotal'] = $pCheck['subtotal'];
                            $ord['deliveryFee'] = $pCheck['deliveryFee'];
                            $ord['discount'] = $pCheck['discount'];
                            $ord['total'] = $pCheck['total'];
                        } else {
                            continue;
                        }
                        $verifiedRef = trim((string)($ord['flowReference'] ?? $ord['mercadoPagoReference'] ?? $ord['culqiReference'] ?? ''));
                        if (($ord['paymentStatus'] ?? 'pendiente') === 'pagado' && !khIsVerifiedPayment($pdo, $verifiedRef, (float)$ord['total'])) {
                            $ord['paymentStatus'] = 'pendiente';
                        }
                    }
                    $numStr = (string)($ord['orderNumber'] ?? '');
                    if ($numStr !== '' && isset($usedOrderNumbers[$numStr]) && $usedOrderNumbers[$numStr] !== $id) {
                        $maxOrderNum++;
                        $ord['orderNumber'] = '#KH-' . $maxOrderNum;
                    } else {
                        $digits = (int)preg_replace('/\D+/', '', $numStr);
                        if ($digits > $maxOrderNum) $maxOrderNum = $digits;
                    }
                    if (!empty($ord['orderNumber'])) {
                        $usedOrderNumbers[(string)$ord['orderNumber']] = $id;
                    }
                    $orderMap[$id] = $ord;
                    continue;
                }

                // Seguridad: un visitante anónimo JAMÁS puede modificar, cancelar ni marcar como pagado un pedido existente
                if ($admin === null) {
                    continue;
                }

                $prev = $orderMap[$id];
                $prevTs = strtotime((string)($prev['updatedAt'] ?? $prev['createdAt'] ?? '')) ?: 0;
                $nextTs = strtotime((string)($ord['updatedAt'] ?? $ord['createdAt'] ?? '')) ?: 0;

                if ($nextTs > $prevTs) {
                    $orderMap[$id] = $ord;
                } elseif ($nextTs === $prevTs) {
                    $prevRank = $statusRank[$prev['status'] ?? 'recibido'] ?? 1;
                    $nextRank = $statusRank[$ord['status'] ?? 'recibido'] ?? 1;
                    if ($nextRank >= $prevRank) {
                        $orderMap[$id] = $ord;
                    }
                }
            }

            $mergedOrders = array_values($orderMap);
            usort($mergedOrders, function ($a, $b) {
                return strcmp((string)($b['createdAt'] ?? ''), (string)($a['createdAt'] ?? ''));
            });
            // Conservar hasta 300 pedidos recientes en el bus vivo
            if (count($mergedOrders) > 300) {
                $mergedOrders = array_slice($mergedOrders, 0, 300);
            }
            $data = json_encode(stripHeavyDataUris($mergedOrders), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }
    }

    // Fusión inteligente por ID y mensajes para conversaciones omnicanal (`kh_whatsapp_conversations_v1`)
    // Si llega `$forceWrite` (ej. eliminación explícita de chat), respetar la lista enviada sin resucitar chats borrados
    if ($key === 'kh_whatsapp_conversations_v1' && !$forceWrite) {
        $existingRaw = kvGet($pdo, 'kh_whatsapp_conversations_v1');
        $existing = $existingRaw ? json_decode($existingRaw, true) : [];
        $incoming = is_array($input['data']) ? $input['data'] : json_decode($data, true);
        if (is_array($existing) && is_array($incoming)) {
            $convMap = [];
            foreach ($existing as $conv) {
                if (!is_array($conv) || !isset($conv['id'])) continue;
                $convMap[(string)$conv['id']] = $conv;
            }
            foreach ($incoming as $conv) {
                if (!is_array($conv) || !isset($conv['id'])) continue;
                $cid = (string)$conv['id'];
                if (!isset($convMap[$cid])) {
                    $convMap[$cid] = $conv;
                    continue;
                }
                $prev = $convMap[$cid];
                $prevMsgs = isset($prev['messages']) && is_array($prev['messages']) ? $prev['messages'] : [];
                $nextMsgs = isset($conv['messages']) && is_array($conv['messages']) ? $conv['messages'] : [];

                $msgMap = [];
                foreach ($prevMsgs as $m) {
                    if (is_array($m) && isset($m['id'])) $msgMap[(string)$m['id']] = $m;
                }
                foreach ($nextMsgs as $m) {
                    if (!is_array($m) || !isset($m['id'])) continue;
                    $mid = (string)$m['id'];
                    if (!isset($msgMap[$mid])) {
                        $msgMap[$mid] = $m;
                    } else {
                        $oldM = $msgMap[$mid];
                        $preferNew = !empty($m['isDeleted']) && empty($oldM['isDeleted'])
                            || (!empty($m['editedAt']) && (string)($m['editedAt']) >= (string)($oldM['editedAt'] ?? ''))
                            || (!empty($m['reactions']) && count($m['reactions']) >= count($oldM['reactions'] ?? []));
                        if ($preferNew) {
                            $msgMap[$mid] = array_merge($oldM, $m);
                        }
                    }
                }
                $mergedMsgs = array_values($msgMap);
                usort($mergedMsgs, function ($a, $b) {
                    return strcmp((string)($a['timestamp'] ?? ''), (string)($b['timestamp'] ?? ''));
                });
                if (count($mergedMsgs) > 80) {
                    $mergedMsgs = array_slice($mergedMsgs, -80);
                }

                $prevLastTs = strtotime((string)($prev['lastMessageAt'] ?? '')) ?: 0;
                $nextLastTs = strtotime((string)($conv['lastMessageAt'] ?? '')) ?: 0;
                $baseConv = $nextLastTs >= $prevLastTs ? array_merge($prev, $conv) : array_merge($conv, $prev);
                $baseConv['messages'] = $mergedMsgs;
                if (!empty($mergedMsgs)) {
                    $lastMsg = end($mergedMsgs);
                    if (!empty($lastMsg['timestamp'])) {
                        $baseConv['lastMessageAt'] = $lastMsg['timestamp'];
                    }
                }
                $convMap[$cid] = $baseConv;
            }
            $mergedConvs = array_values($convMap);
            usort($mergedConvs, function ($a, $b) {
                return strcmp((string)($b['lastMessageAt'] ?? ''), (string)($a['lastMessageAt'] ?? ''));
            });
            if (count($mergedConvs) > 100) {
                $mergedConvs = array_slice($mergedConvs, 0, 100);
            }
            $data = json_encode($mergedConvs, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }
    }

    // Fusión inteligente por ID para cartera de clientes CRM (`kh_customers_crm_v1`) y cuentas de Tienda (`kh_store_customer_accounts_v1`) cuando entra desde Tienda
    if (($key === 'kh_customers_crm_v1' || $key === 'kh_store_customer_accounts_v1') && $admin === null) {
        $existingRaw = kvGet($pdo, $key);
        $existing = $existingRaw ? json_decode($existingRaw, true) : [];
        $incoming = is_array($input['data']) ? $input['data'] : json_decode($data, true);
        if (is_array($existing) && is_array($incoming)) {
            $custMap = [];
            foreach ($existing as $c) {
                if (is_array($c) && isset($c['id'])) $custMap[(string)$c['id']] = $c;
            }
            foreach ($incoming as $c) {
                if (!is_array($c) || !isset($c['id'])) continue;
                $cid = (string)$c['id'];
                // Seguridad: visitantes anónimos solo pueden anexar clientes nuevos con 0 puntos; jamás sobrescribir existentes
                if (!isset($custMap[$cid])) {
                    $c['loyaltyPoints'] = 0;
                    $custMap[$cid] = $c;
                }
            }
            $data = json_encode(array_values($custMap), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }
    }

    // Fusión segura para reservas públicas (`kh_public_reservations_v1`) cuando escribe un visitante anónimo:
    // Jamás permitir eliminar ni modificar reservas existentes de otros clientes; solo anexar nuevas por ID.
    if ($key === 'kh_public_reservations_v1' && $admin === null) {
        $existingResRaw = kvGet($pdo, 'kh_public_reservations_v1');
        $existingRes = $existingResRaw ? json_decode($existingResRaw, true) : [];
        if (!is_array($existingRes)) $existingRes = [];
        $incomingRes = is_array($input['data']) ? $input['data'] : json_decode($data, true);
        if (is_array($incomingRes)) {
            $resMap = [];
            foreach ($existingRes as $r) {
                if (is_array($r) && isset($r['id'])) $resMap[(string)$r['id']] = $r;
            }
            foreach ($incomingRes as $r) {
                if (is_array($r) && isset($r['id']) && !isset($resMap[(string)$r['id']])) {
                    $resMap[(string)$r['id']] = $r;
                }
            }
            $data = json_encode(array_values($resMap), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }
    }

    // Protección de RRHH (`gastro_erp_hr_v1`) cuando escribe un visitante público (/trabaja):
    // Jamás permitir sobrescribir perfiles, asistencia, planilla, TOTP ni vacantes; solo anexar postulaciones nuevas.
    if ($key === 'gastro_erp_hr_v1' && $admin === null) {
        $existingHrRaw = kvGet($pdo, 'gastro_erp_hr_v1');
        $existingHr = $existingHrRaw ? json_decode($existingHrRaw, true) : [];
        if (!is_array($existingHr)) $existingHr = [];
        $incomingHr = is_array($input['data']) ? $input['data'] : json_decode($data, true);
        if (!is_array($incomingHr)) {
            sendResponse(['error' => 'Payload HR inválido'], 400);
        }
        $existingApps = isset($existingHr['jobApplications']) && is_array($existingHr['jobApplications'])
            ? $existingHr['jobApplications']
            : [];
        $incomingApps = isset($incomingHr['jobApplications']) && is_array($incomingHr['jobApplications'])
            ? $incomingHr['jobApplications']
            : [];
        $appMap = [];
        foreach ($existingApps as $app) {
            if (is_array($app) && isset($app['id'])) {
                $appMap[(string)$app['id']] = $app;
            }
        }
        foreach ($incomingApps as $app) {
            if (is_array($app) && isset($app['id']) && !isset($appMap[(string)$app['id']])) {
                $appMap[(string)$app['id']] = $app;
            }
        }
        $existingHr['jobApplications'] = array_values($appMap);
        unset($existingHr['__public']);
        $data = json_encode($existingHr, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    // Protección de ajustes sensibles: jamás sobreescribir usuarios/credenciales existentes con un payload público, vacío o MOCK_USERS
    if ($key === KH_SETTINGS_KEY) {
        $existingSettingsRaw = kvGet($pdo, KH_SETTINGS_KEY);
        $existingSettings = $existingSettingsRaw ? json_decode($existingSettingsRaw, true) : null;
        $incomingSettings = is_array($input['data']) ? $input['data'] : json_decode($data, true);
        if (is_array($existingSettings) && is_array($incomingSettings)) {
            $isPublicPayload = !empty($incomingSettings['__public']);
            $preserveServerUsers = !empty($incomingSettings['__preserveServerUsers']);
            $explicitUsersWrite = !empty($incomingSettings['__explicitUsersWrite']);
            unset(
                $incomingSettings['__public'],
                $incomingSettings['__preserveServerUsers'],
                $incomingSettings['__explicitUsersWrite']
            );
            $existingUsers = isset($existingSettings['users']) && is_array($existingSettings['users']) ? $existingSettings['users'] : [];
            $incomingUsers = isset($incomingSettings['users']) && is_array($incomingSettings['users']) ? $incomingSettings['users'] : [];

            // Detectar si el cliente envió solo los usuarios demo por defecto (MOCK_USERS: usr-1..usr-5)
            // mientras MySQL ya tiene usuarios reales personalizados de producción.
            $mockUserIds = ['usr-1', 'usr-2', 'usr-3', 'usr-4', 'usr-5'];
            $incomingIsPureMock = count($incomingUsers) > 0;
            foreach ($incomingUsers as $iu) {
                $id = is_array($iu) && isset($iu['id']) ? (string)$iu['id'] : '';
                if ($id === '' || !in_array($id, $mockUserIds, true)) {
                    $incomingIsPureMock = false;
                    break;
                }
            }
            $existingHasRealUsers = false;
            foreach ($existingUsers as $eu) {
                $id = is_array($eu) && isset($eu['id']) ? (string)$eu['id'] : '';
                if ($id !== '' && !in_array($id, $mockUserIds, true)) {
                    $existingHasRealUsers = true;
                    break;
                }
            }
            if (!$existingHasRealUsers && count($existingUsers) !== count($incomingUsers) && count($existingUsers) > 0) {
                $existingHasRealUsers = true;
            }

            if (
                count($existingUsers) > 0 &&
                (
                    $isPublicPayload ||
                    $preserveServerUsers ||
                    count($incomingUsers) === 0 ||
                    (!$explicitUsersWrite && $incomingIsPureMock && $existingHasRealUsers)
                )
            ) {
                $incomingSettings['users'] = $existingUsers;
            }
            if ($isPublicPayload || !isset($incomingSettings['driveConfig'])) {
                if (isset($existingSettings['driveConfig'])) {
                    $incomingSettings['driveConfig'] = $existingSettings['driveConfig'];
                }
            }
            if ($isPublicPayload || !isset($incomingSettings['geminiConfig'])) {
                if (isset($existingSettings['geminiConfig'])) {
                    $incomingSettings['geminiConfig'] = $existingSettings['geminiConfig'];
                }
            }
            // Preservar llaves secretas de Culqi y Factúralo si el payload es público o no las incluye
            if ($isPublicPayload && isset($existingSettings['companyInfo']) && is_array($existingSettings['companyInfo'])) {
                if (!isset($incomingSettings['companyInfo']) || !is_array($incomingSettings['companyInfo'])) {
                    $incomingSettings['companyInfo'] = $existingSettings['companyInfo'];
                } else {
                    foreach (['culqiConfig', 'facturaloConfig'] as $secCfg) {
                        if (isset($existingSettings['companyInfo'][$secCfg]) && is_array($existingSettings['companyInfo'][$secCfg])) {
                            $incomingSettings['companyInfo'][$secCfg] = array_merge(
                                $existingSettings['companyInfo'][$secCfg],
                                is_array($incomingSettings['companyInfo'][$secCfg] ?? null) ? $incomingSettings['companyInfo'][$secCfg] : []
                            );
                        }
                    }
                }
            }
            if (isset($incomingSettings['customization']) && is_array($incomingSettings['customization'])) {
                $incomingSettings['customization'] = khSanitizeCustomizationTokens($incomingSettings['customization']);
            }
            $data = json_encode($incomingSettings, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        } elseif (is_array($incomingSettings)) {
            unset(
                $incomingSettings['__public'],
                $incomingSettings['__preserveServerUsers'],
                $incomingSettings['__explicitUsersWrite']
            );
            if (isset($incomingSettings['customization']) && is_array($incomingSettings['customization'])) {
                $incomingSettings['customization'] = khSanitizeCustomizationTokens($incomingSettings['customization']);
            }
            $data = json_encode($incomingSettings, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }
    }

    // Protección del plano de mesas (`kh_floor_tables_v1`): jamás permitir que un cliente sin hidratar
    // sobrescriba un plano personalizado con coordenadas (x/y) usando mesas semilla sin posicionar.
    if ($key === 'kh_floor_tables_v1' && !$forceWrite) {
        $existingTablesRaw = kvGet($pdo, 'kh_floor_tables_v1');
        $existingTables = $existingTablesRaw ? json_decode($existingTablesRaw, true) : null;
        $incomingTables = is_array($input['data']) ? $input['data'] : json_decode($data, true);
        if (is_array($existingTables) && count($existingTables) > 0 && is_array($incomingTables)) {
            $existingHasCoords = false;
            foreach ($existingTables as $t) {
                if (is_array($t) && (isset($t['x']) || isset($t['y']))) {
                    $existingHasCoords = true;
                    break;
                }
            }
            $incomingHasCoords = false;
            foreach ($incomingTables as $t) {
                if (is_array($t) && (isset($t['x']) || isset($t['y']))) {
                    $incomingHasCoords = true;
                    break;
                }
            }
            if ($existingHasCoords && !$incomingHasCoords) {
                $existingMeta = kvGetMeta($pdo, 'kh_floor_tables_v1');
                sendResponse([
                    'success'   => false,
                    'conflict'  => true,
                    'protected' => true,
                    'rev'       => (int)($existingMeta['rev'] ?? 1),
                    'data'      => valueFor($key, (string)$existingTablesRaw, $admin !== null),
                    'error'     => 'Se protegió el plano de mesas vigente en el servidor contra un payload sin coordenadas.',
                ], 409);
            }
        }
    }

    $data = ($key === 'kh_orders_list') ? sanitizeOrdersJson($data) : externalizeJson($data);
    $newRev = kvSet($pdo, $key, $data);
    if (function_exists('invalidatePublicCacheForKey')) {
        invalidatePublicCacheForKey($key);
    }

    broadcastRealtimeEvent($key, $key === 'kh_orders_list' ? 'new_order' : 'generic');

    if ($isServerMerged && readableFor($key, $admin !== null)) {
        sendResponse(['success' => true, 'data' => valueFor($key, $data, $admin !== null), 'rev' => $newRev]);
    }
    sendResponse(['success' => true, 'rev' => $newRev]);
}

sendResponse(['error' => 'Método no permitido'], 405);
