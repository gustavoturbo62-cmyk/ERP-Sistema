<?php
/**
 * Endpoint de Pedidos y Comandas (Órdenes)
 * GET /api/orders.php             -> Lista pedidos activos (requiere token ERP)
 * POST /api/orders.php            -> Crea un nuevo pedido (público solo para canal 'online' nuevo; resto requiere token)
 * PUT /api/orders.php?id={id}     -> Actualiza el estado (requiere token ERP)
 * DELETE /api/orders.php?id={id}  -> Elimina un pedido (requiere token ERP)
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/storage-lib.php';

$pdo = getDbConnection();
kvInit($pdo);
$method = $_SERVER['REQUEST_METHOD'];

$token = requestToken();
$admin = $token !== '' ? verifyStaffToken($token) : null;

const VALID_ORDER_STATUSES = ['recibido', 'en_cocina', 'en_horno', 'listo', 'en_ruta', 'entregado', 'cancelado'];
const VALID_ORDER_CHANNELS = ['online', 'pos-salon', 'pos-mostrador', 'pos-takeaway', 'pos-delivery', 'kiosco-salon', 'kiosco-takeaway'];
const VALID_ORDER_TRANSITIONS = [
    'recibido'  => ['en_cocina', 'en_horno', 'listo', 'en_ruta', 'entregado', 'cancelado'],
    'en_cocina' => ['recibido', 'en_horno', 'listo', 'en_ruta', 'entregado', 'cancelado'],
    'en_horno'  => ['en_cocina', 'listo', 'en_ruta', 'entregado', 'cancelado'],
    'listo'     => ['en_cocina', 'en_horno', 'en_ruta', 'entregado', 'cancelado'],
    'en_ruta'   => ['listo', 'entregado', 'cancelado'],
    'entregado' => ['cancelado'],
    'cancelado' => [],
];

/**
 * Asegura que la tabla orders cuente con las columnas de despacho y motorizado
 * sin requerir migración manual en instalaciones existentes.
 */
function ensureOrderDeliveryColumns(PDO $pdo): void {
    static $checked = false;
    if ($checked) return;
    $checked = true;
    $dbKey = defined('DB_NAME') ? (string)DB_NAME : 'default';
    $flagFile = rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'kh_schema_orders_deliv_v1_' . md5($dbKey) . '.ok';
    if (@is_file($flagFile)) {
        return;
    }
    try {
        $colCheck = $pdo->query("SHOW COLUMNS FROM orders LIKE 'assigned_driver_id'");
        if ($colCheck && $colCheck->fetch() === false) {
            $pdo->exec("
                ALTER TABLE orders
                ADD COLUMN assigned_driver_id VARCHAR(64) NULL AFTER notes,
                ADD COLUMN assigned_driver_name VARCHAR(120) NULL AFTER assigned_driver_id,
                ADD COLUMN dispatched_at DATETIME NULL AFTER assigned_driver_name,
                ADD COLUMN delivered_at DATETIME NULL AFTER dispatched_at
            ");
        }
        @file_put_contents($flagFile, (string)time());
    } catch (Throwable $e) {
        error_log('[GastroERP orders.php] ensureOrderDeliveryColumns: ' . $e->getMessage());
    }
}

/**
 * Asegura que la tabla orders cuente con columnas de contacto y pago sin requerir migración manual.
 */
function ensureOrderExtendedColumns(PDO $pdo): bool {
    static $hasExtended = null;
    if ($hasExtended !== null) return $hasExtended;
    $dbKey = defined('DB_NAME') ? (string)DB_NAME : 'default';
    $flagFile = rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'kh_schema_orders_ext_v2_' . md5($dbKey) . '.ok';
    if (@is_file($flagFile)) {
        $hasExtended = true;
        return true;
    }
    try {
        $colsStmt = $pdo->query("SHOW COLUMNS FROM orders");
        $existingCols = $colsStmt ? array_column($colsStmt->fetchAll(), 'Field') : [];
        $needed = [
            'customer_phone'     => "ADD COLUMN customer_phone VARCHAR(40) NULL AFTER customer_name",
            'delivery_address'   => "ADD COLUMN delivery_address TEXT NULL AFTER customer_phone",
            'delivery_reference' => "ADD COLUMN delivery_reference VARCHAR(500) NULL AFTER delivery_address",
            'delivery_lat'       => "ADD COLUMN delivery_lat DECIMAL(10,7) NULL AFTER delivery_reference",
            'delivery_lng'       => "ADD COLUMN delivery_lng DECIMAL(10,7) NULL AFTER delivery_lat",
            'payment_method'     => "ADD COLUMN payment_method VARCHAR(40) NULL AFTER delivery_lng",
            'payment_status'     => "ADD COLUMN payment_status VARCHAR(30) NULL AFTER payment_method",
        ];
        $alters = [];
        foreach ($needed as $col => $sqlPart) {
            if (!in_array($col, $existingCols, true)) {
                $alters[] = $sqlPart;
            }
        }
        if (!empty($alters)) {
            $pdo->exec("ALTER TABLE orders " . implode(', ', $alters));
        }
        $hasExtended = true;
        @file_put_contents($flagFile, (string)time());
    } catch (Throwable $e) {
        error_log('[GastroERP orders.php] ensureOrderExtendedColumns: ' . $e->getMessage());
        $hasExtended = false;
    }
    return $hasExtended;
}

/**
 * Fusiona un pedido individual directamente en `kh_orders_list` (kv_storage) para garantizar
 * visibilidad inmediata en Cocina KDS, Pedidos y Delivery incluso si el cliente móvil cerró la pestaña
 * antes de completar el guardado masivo en /api/storage/kh_orders_list.
 */
function mergeOrderIntoKvStorage(PDO $pdo, array $orderObj): ?string {
    try {
        if (empty($orderObj['id'])) return null;
        $orderId = (string)$orderObj['id'];
        $existingRaw = kvGet($pdo, 'kh_orders_list');
        $existing = $existingRaw ? json_decode($existingRaw, true) : [];
        if (!is_array($existing)) $existing = [];

        $orderMap = [];
        $usedOrderNumbers = [];
        $maxOrderNum = 1020;
        foreach ($existing as $ord) {
            if (!is_array($ord) || empty($ord['id'])) continue;
            $oid = (string)$ord['id'];
            $orderMap[$oid] = $ord;
            $numStr = (string)($ord['orderNumber'] ?? '');
            if ($numStr !== '') {
                $usedOrderNumbers[$numStr] = $oid;
                $digits = (int)preg_replace('/\D+/', '', $numStr);
                if ($digits > $maxOrderNum) $maxOrderNum = $digits;
            }
        }

        if (!isset($orderMap[$orderId])) {
            $numStr = (string)($orderObj['orderNumber'] ?? '');
            if ($numStr !== '' && isset($usedOrderNumbers[$numStr]) && $usedOrderNumbers[$numStr] !== $orderId) {
                $maxOrderNum++;
                $orderObj['orderNumber'] = '#KH-' . $maxOrderNum;
            }
            $orderMap[$orderId] = stripHeavyDataUris($orderObj);
            $merged = array_values($orderMap);
            usort($merged, function ($a, $b) {
                return strcmp((string)($b['createdAt'] ?? ''), (string)($a['createdAt'] ?? ''));
            });
            if (count($merged) > 300) {
                $merged = array_slice($merged, 0, 300);
            }
            kvSet($pdo, 'kh_orders_list', json_encode($merged, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
            khOrdersBroadcastChange();
            return (string)($orderObj['orderNumber'] ?? '');
        }
        return (string)($orderMap[$orderId]['orderNumber'] ?? '');
    } catch (Throwable $e) {
        error_log('[GastroERP orders.php] mergeOrderIntoKvStorage: ' . $e->getMessage());
    }
    return null;
}

/**
 * Avisa al bus en tiempo real (Node SSE) que kh_orders_list cambió, para que Central de Pedidos,
 * Cocina KDS y Delivery reciban el pedido público (Carta WhatsApp / Tienda) al instante.
 */
function khOrdersBroadcastChange(): void {
    $secret = defined('ERP_REALTIME_SECRET')
        ? (string)ERP_REALTIME_SECRET
        : (string)(getenv('ERP_REALTIME_SECRET') ?: '');
    $targets = [];
    if (!empty($_SERVER['HTTP_HOST'])) {
        $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
        $targets[] = $scheme . '://' . $_SERVER['HTTP_HOST'] . '/realtime/broadcast';
    }
    $targets[] = 'http://127.0.0.1:3000/broadcast';
    $targets[] = 'http://127.0.0.1:3000/realtime/broadcast';
    $targets[] = 'http://127.0.0.1:3001/broadcast';
    $body = json_encode([
        'key'       => 'kh_orders_list',
        'action'    => 'set',
        'large'     => true,
        'eventHint' => 'new_order',
        'type'      => 'new_order',
        'ts'        => round(microtime(true) * 1000),
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $headers = ['Content-Type: application/json'];
    if ($secret !== '') $headers[] = 'X-ERP-Token: ' . $secret;
    if (!function_exists('curl_init')) return;
    foreach ($targets as $url) {
        $isLoopback = (strpos($url, 'http://127.0.0.1') === 0 || strpos($url, 'http://localhost') === 0);
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST              => true,
            CURLOPT_POSTFIELDS        => $body,
            CURLOPT_HTTPHEADER        => $headers,
            CURLOPT_RETURNTRANSFER    => true,
            CURLOPT_CONNECTTIMEOUT_MS => 600,
            CURLOPT_TIMEOUT_MS        => 900,
            CURLOPT_SSL_VERIFYPEER    => !$isLoopback,
            CURLOPT_SSL_VERIFYHOST    => $isLoopback ? 0 : 2,
        ]);
        $resp = @curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($resp !== false && $code >= 200 && $code < 300) break;
    }
}

switch ($method) {
    case 'GET':
        if (isset($_GET['public_order']) && trim((string)$_GET['public_order']) !== '') {
            $rawOrderNum = trim((string)$_GET['public_order']);
            $normTarget = strtoupper(ltrim($rawOrderNum, '#'));
            $kParam = isset($_GET['k']) ? preg_replace('/\D+/', '', (string)$_GET['k']) : '';

            $foundOrder = null;
            try {
                $rawKv = kvGet($pdo, 'kh_orders_list');
                $list = $rawKv ? json_decode($rawKv, true) : [];
                if (is_array($list)) {
                    foreach ($list as $ord) {
                        if (!is_array($ord)) continue;
                        $num = strtoupper(ltrim((string)($ord['orderNumber'] ?? ''), '#'));
                        $oid = strtoupper((string)($ord['id'] ?? ''));
                        if ($num === $normTarget || $oid === $normTarget) {
                            $foundOrder = $ord;
                            break;
                        }
                    }
                }
            } catch (Throwable $e) {
                error_log('[GastroERP orders.php] public_order kvGet: ' . $e->getMessage());
            }

            // Sincronizar estado y motorizado en vivo desde tabla SQL orders si existe
            try {
                $sqlStmt = $pdo->prepare(
                    "SELECT id, order_number, tenant_id, channel, status, customer_name, customer_phone, delivery_address, payment_method, payment_status, total, assigned_driver_name, dispatched_at, delivered_at, created_at
                     FROM orders
                     WHERE UPPER(REPLACE(order_number, '#', '')) = :num OR UPPER(id) = :oid
                     ORDER BY created_at DESC LIMIT 1"
                );
                $sqlStmt->execute([':num' => $normTarget, ':oid' => $normTarget]);
                $sqlRow = $sqlStmt->fetch();
                if ($sqlRow) {
                    if ($foundOrder === null) {
                        $itemsStmt = $pdo->prepare("SELECT * FROM order_items WHERE order_id = ?");
                        $itemsStmt->execute([$sqlRow['id']]);
                        $sqlItems = $itemsStmt->fetchAll() ?: [];
                        $foundOrder = [
                            'id' => $sqlRow['id'],
                            'orderNumber' => $sqlRow['order_number'],
                            'tenantId' => $sqlRow['tenant_id'],
                            'channel' => $sqlRow['channel'],
                            'status' => $sqlRow['status'],
                            'customerName' => $sqlRow['customer_name'],
                            'customerPhone' => $sqlRow['customer_phone'],
                            'deliveryAddress' => $sqlRow['delivery_address'],
                            'paymentMethod' => $sqlRow['payment_method'],
                            'paymentStatus' => $sqlRow['payment_status'],
                            'total' => (float)$sqlRow['total'],
                            'assignedDriverName' => $sqlRow['assigned_driver_name'] ?? null,
                            'createdAt' => $sqlRow['created_at'],
                            'items' => array_map(function ($it) {
                                return [
                                    'productId' => $it['product_id'] ?? '',
                                    'productName' => $it['product_name'] ?? 'Producto',
                                    'quantity' => (int)($it['quantity'] ?? 1),
                                    'unitPrice' => (float)($it['unit_price'] ?? 0),
                                    'totalPrice' => (float)($it['unit_price'] ?? 0) * (int)($it['quantity'] ?? 1),
                                ];
                            }, $sqlItems),
                        ];
                    } else {
                        if (!empty($sqlRow['status'])) $foundOrder['status'] = $sqlRow['status'];
                        if (!empty($sqlRow['payment_status'])) $foundOrder['paymentStatus'] = $sqlRow['payment_status'];
                        if (!empty($sqlRow['assigned_driver_name'])) $foundOrder['assignedDriverName'] = $sqlRow['assigned_driver_name'];
                        if (!empty($sqlRow['dispatched_at'])) $foundOrder['dispatchedAt'] = $sqlRow['dispatched_at'];
                        if (!empty($sqlRow['delivered_at'])) $foundOrder['deliveredAt'] = $sqlRow['delivered_at'];
                    }
                }
            } catch (Throwable $e) {
                error_log('[GastroERP orders.php] public_order sql: ' . $e->getMessage());
            }

            if ($foundOrder === null) {
                sendResponse(['success' => false, 'error' => 'Pedido no encontrado'], 404);
            }

            $phoneDigits = preg_replace('/\D+/', '', (string)($foundOrder['customerPhone'] ?? ''));
            $last4 = strlen($phoneDigits) >= 4 ? substr($phoneDigits, -4) : $phoneDigits;
            $hasValidKey = $kParam !== '' && $last4 !== '' && hash_equals($last4, substr($kParam, -4));
            if (!$hasValidKey) {
                if ($phoneDigits !== '') {
                    $foundOrder['customerPhone'] = '••••' . $last4;
                }
                if (!empty($foundOrder['deliveryAddress'])) {
                    $foundOrder['deliveryAddress'] = 'Dirección registrada (oculta por privacidad)';
                }
                unset($foundOrder['deliveryReference']);
            }

            sendResponse(['success' => true, 'data' => $foundOrder]);
        }

        if ($admin === null) {
            sendResponse(['success' => false, 'error' => 'No autorizado'], 401);
        }

        $tenantId = isset($_GET['tenant_id']) ? trim((string)$_GET['tenant_id']) : null;
        $status = isset($_GET['status']) ? trim((string)$_GET['status']) : null;

        if ($status !== null && $status !== '' && !in_array($status, VALID_ORDER_STATUSES, true)) {
            sendResponse(['success' => false, 'error' => 'Estado inválido'], 400);
        }

        $sql = "SELECT * FROM orders WHERE 1=1";
        $params = [];

        if ($tenantId) {
            $sql .= " AND tenant_id = :tenant_id";
            $params[':tenant_id'] = $tenantId;
        }
        if ($status) {
            $sql .= " AND status = :status";
            $params[':status'] = $status;
        }

        $sql .= " ORDER BY created_at DESC LIMIT 100";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $orders = $stmt->fetchAll();

        if (!empty($orders)) {
            $orderIds = array_column($orders, 'id');
            $inClause = implode(',', array_fill(0, count($orderIds), '?'));
            $itemsStmt = $pdo->prepare("SELECT * FROM order_items WHERE order_id IN ($inClause)");
            $itemsStmt->execute($orderIds);
            $allItems = $itemsStmt->fetchAll();

            $itemsByOrder = [];
            foreach ($allItems as $item) {
                $itemsByOrder[$item['order_id']][] = $item;
            }

            foreach ($orders as &$ord) {
                $ord['items'] = $itemsByOrder[$ord['id']] ?? [];
            }
        }

        sendResponse(['success' => true, 'data' => $orders]);
        break;

    case 'POST':
        $input = json_decode(file_get_contents('php://input'), true);
        if (!is_array($input)) {
            sendResponse(['success' => false, 'error' => 'Cuerpo JSON inválido'], 400);
        }

        $rawId = isset($input['id']) && is_string($input['id']) ? preg_replace('/[^A-Za-z0-9_\-]/', '', $input['id']) : '';
        $orderId = $rawId !== '' ? substr($rawId, 0, 64) : ('ord-' . bin2hex(random_bytes(8)));
        $tenantId = isset($input['tenant_id']) && is_string($input['tenant_id']) ? substr(trim($input['tenant_id']), 0, 64) : 'tenant-1';
        $orderNumber = isset($input['order_number']) && is_string($input['order_number'])
            ? substr(trim($input['order_number']), 0, 32)
            : ('#' . random_int(1000, 9999));
        $channel = isset($input['channel']) && is_string($input['channel']) ? trim($input['channel']) : 'pos-salon';
        $customerName = isset($input['customer_name']) && is_string($input['customer_name']) ? substr(trim($input['customer_name']), 0, 120) : 'Cliente General';
        $customerPhone = isset($input['customer_phone']) && is_string($input['customer_phone']) ? substr(trim($input['customer_phone']), 0, 40) : '';
        $deliveryAddress = isset($input['delivery_address']) && is_string($input['delivery_address']) ? substr(trim($input['delivery_address']), 0, 500) : '';
        $deliveryReference = isset($input['delivery_reference']) && is_string($input['delivery_reference'])
            ? substr(trim($input['delivery_reference']), 0, 500)
            : (isset($input['order']['deliveryReference']) && is_string($input['order']['deliveryReference'])
                ? substr(trim($input['order']['deliveryReference']), 0, 500)
                : '');
        $rawLat = $input['delivery_lat'] ?? ($input['order']['deliveryLat'] ?? null);
        $rawLng = $input['delivery_lng'] ?? ($input['order']['deliveryLng'] ?? null);
        $deliveryLat = (is_numeric($rawLat) && abs((float)$rawLat) <= 90 && abs((float)$rawLat) > 0.0001) ? round((float)$rawLat, 6) : null;
        $deliveryLng = (is_numeric($rawLng) && abs((float)$rawLng) <= 180 && abs((float)$rawLng) > 0.0001) ? round((float)$rawLng, 6) : null;
        $paymentMethod = isset($input['payment_method']) && is_string($input['payment_method']) ? substr(trim($input['payment_method']), 0, 40) : 'efectivo';
        $paymentStatus = isset($input['payment_status']) && is_string($input['payment_status']) ? substr(trim($input['payment_status']), 0, 30) : 'pendiente';
        $total = isset($input['total']) ? max(0.0, floatval($input['total'])) : 0.00;
        $status = isset($input['status']) && is_string($input['status']) ? trim($input['status']) : 'recibido';

        if (!in_array($channel, VALID_ORDER_CHANNELS, true)) {
            sendResponse(['success' => false, 'error' => 'Canal de pedido inválido'], 400);
        }
        if (!in_array($status, VALID_ORDER_STATUSES, true)) {
            sendResponse(['success' => false, 'error' => 'Estado de pedido inválido'], 400);
        }

        // Sin token ERP solo se permite registrar pedidos nuevos del storefront público ('online' / 'recibido')
        // con precios recalculados en servidor y sin aceptar payment_status='pagado' sin cobro verificado.
        $validatedItems = is_array($input['items'] ?? null) ? $input['items'] : [];
        if ($admin === null) {
            if ($channel !== 'online' || $status !== 'recibido') {
                sendResponse(['success' => false, 'error' => 'No autorizado'], 401);
            }
            if (empty($validatedItems)) {
                sendResponse(['success' => false, 'error' => 'El pedido debe contener al menos un producto válido'], 400);
            }
            $existsStmt = $pdo->prepare("SELECT 1 FROM orders WHERE id = :id LIMIT 1");
            $existsStmt->execute([':id' => $orderId]);
            if ($existsStmt->fetchColumn() !== false) {
                sendResponse(['success' => false, 'error' => 'No autorizado para modificar pedido existente'], 401);
            }

            $clientDeliveryFee = isset($input['order']['deliveryFee']) ? (float)$input['order']['deliveryFee'] : 0.0;
            $clientDiscount = isset($input['order']['discount']) ? (float)$input['order']['discount'] : 0.0;
            $pricing = khValidatePublicOrderPricing($pdo, $validatedItems, $clientDeliveryFee, $clientDiscount);
            if (empty($pricing['items'])) {
                sendResponse(['success' => false, 'error' => 'Productos del pedido inválidos'], 400);
            }
            $validatedItems = $pricing['items'];
            $total = $pricing['total'];

            // Nunca confiar en payment_status='pagado' enviado por cliente sin referencia verificada por el servidor
            $verifiedRef = trim((string)($input['order']['flowReference'] ?? $input['order']['mercadoPagoReference'] ?? $input['order']['culqiReference'] ?? $input['culqi_reference'] ?? ''));
            if ($paymentStatus === 'pagado' && !khIsVerifiedPayment($pdo, $verifiedRef, $total)) {
                $paymentStatus = 'pendiente';
            }
        }

        $hasExtCols = ensureOrderExtendedColumns($pdo);
        $pdo->beginTransaction();
        try {
            if ($hasExtCols) {
                if ($admin !== null) {
                    $stmt = $pdo->prepare("
                        INSERT INTO orders (id, tenant_id, order_number, channel, status, customer_name, customer_phone, delivery_address, delivery_reference, delivery_lat, delivery_lng, payment_method, payment_status, total, created_at)
                        VALUES (:id, :tenant_id, :order_number, :channel, :status, :customer_name, :customer_phone, :delivery_address, :delivery_reference, :delivery_lat, :delivery_lng, :payment_method, :payment_status, :total, NOW())
                        ON DUPLICATE KEY UPDATE status = VALUES(status), payment_status = VALUES(payment_status), delivery_lat = COALESCE(VALUES(delivery_lat), delivery_lat), delivery_lng = COALESCE(VALUES(delivery_lng), delivery_lng), total = VALUES(total), updated_at = NOW()
                    ");
                } else {
                    $stmt = $pdo->prepare("
                        INSERT INTO orders (id, tenant_id, order_number, channel, status, customer_name, customer_phone, delivery_address, delivery_reference, delivery_lat, delivery_lng, payment_method, payment_status, total, created_at)
                        VALUES (:id, :tenant_id, :order_number, :channel, :status, :customer_name, :customer_phone, :delivery_address, :delivery_reference, :delivery_lat, :delivery_lng, :payment_method, :payment_status, :total, NOW())
                    ");
                }
                $stmt->execute([
                    ':id'                 => $orderId,
                    ':tenant_id'          => $tenantId,
                    ':order_number'       => $orderNumber,
                    ':channel'            => $channel,
                    ':status'             => $status,
                    ':customer_name'      => $customerName,
                    ':customer_phone'     => $customerPhone,
                    ':delivery_address'   => $deliveryAddress,
                    ':delivery_reference' => $deliveryReference !== '' ? $deliveryReference : null,
                    ':delivery_lat'       => $deliveryLat,
                    ':delivery_lng'       => $deliveryLng,
                    ':payment_method'     => $paymentMethod,
                    ':payment_status'     => $paymentStatus,
                    ':total'              => $total,
                ]);
            } else {
                if ($admin !== null) {
                    $stmt = $pdo->prepare("
                        INSERT INTO orders (id, tenant_id, order_number, channel, status, customer_name, total, created_at)
                        VALUES (:id, :tenant_id, :order_number, :channel, :status, :customer_name, :total, NOW())
                        ON DUPLICATE KEY UPDATE status = VALUES(status), total = VALUES(total), updated_at = NOW()
                    ");
                } else {
                    $stmt = $pdo->prepare("
                        INSERT INTO orders (id, tenant_id, order_number, channel, status, customer_name, total, created_at)
                        VALUES (:id, :tenant_id, :order_number, :channel, :status, :customer_name, :total, NOW())
                    ");
                }
                $stmt->execute([
                    ':id'            => $orderId,
                    ':tenant_id'     => $tenantId,
                    ':order_number'  => $orderNumber,
                    ':channel'       => $channel,
                    ':status'        => $status,
                    ':customer_name' => $customerName,
                    ':total'         => $total,
                ]);
            }

            if (!empty($validatedItems)) {
                $itemStmt = $pdo->prepare("
                    INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, total_price)
                    VALUES (:order_id, :product_id, :product_name, :quantity, :unit_price, :total_price)
                ");
                foreach (array_slice($validatedItems, 0, 200) as $it) {
                    if (!is_array($it)) continue;
                    $qty = max(1, min(50, intval($it['quantity'] ?? 1)));
                    $unitPrice = max(0.0, floatval($it['unitPrice'] ?? $it['price'] ?? 0));
                    $totalPrice = isset($it['totalPrice']) ? max(0.0, floatval($it['totalPrice'])) : round($unitPrice * $qty, 2);
                    $itemStmt->execute([
                        ':order_id'     => $orderId,
                        ':product_id'   => substr((string)($it['productId'] ?? $it['id'] ?? 'prod-0'), 0, 64),
                        ':product_name' => substr((string)($it['productName'] ?? $it['name'] ?? 'Producto'), 0, 160),
                        ':quantity'     => $qty,
                        ':unit_price'   => $unitPrice,
                        ':total_price'  => $totalPrice,
                    ]);
                }
            }

            $pdo->commit();

            // Garantizar presencia inmediata en kh_orders_list (bus en tiempo real del ERP)
            $kvOrder = (isset($input['order']) && is_array($input['order'])) ? $input['order'] : [
                'id'              => $orderId,
                'orderNumber'     => $orderNumber,
                'tenantId'        => $tenantId,
                'channel'         => $channel,
                'status'          => $status,
                'customerName'    => $customerName,
                'customerPhone'   => $customerPhone,
                'deliveryAddress' => $deliveryAddress,
                'paymentMethod'   => $paymentMethod,
                'paymentStatus'   => $paymentStatus,
                'items'           => array_map(function ($it) {
                    $qty = max(1, min(50, intval($it['quantity'] ?? 1)));
                    $unit = max(0.0, floatval($it['unitPrice'] ?? $it['price'] ?? 0));
                    return [
                        'itemId'       => 'item-' . uniqid(),
                        'productId'    => (string)($it['productId'] ?? $it['id'] ?? 'prod-0'),
                        'productName'  => (string)($it['productName'] ?? $it['name'] ?? 'Producto'),
                        'productImage' => '',
                        'quantity'     => $qty,
                        'unitPrice'    => $unit,
                        'totalPrice'   => isset($it['totalPrice']) ? max(0.0, floatval($it['totalPrice'])) : round($unit * $qty, 2),
                    ];
                }, array_slice($validatedItems, 0, 200)),
                'subtotal'        => $total,
                'deliveryFee'     => 0,
                'discount'        => 0,
                'total'           => $total,
                'createdAt'       => gmdate('c'),
                'updatedAt'       => gmdate('c'),
            ];
            $kvOrder['id'] = $orderId;
            if ($deliveryLat !== null && $deliveryLng !== null) {
                $kvOrder['deliveryLat'] = $deliveryLat;
                $kvOrder['deliveryLng'] = $deliveryLng;
            }
            if ($deliveryReference !== '' && empty($kvOrder['deliveryReference'])) {
                $kvOrder['deliveryReference'] = $deliveryReference;
            }
            if ($admin === null) {
                $kvOrder['channel'] = 'online';
                $kvOrder['status'] = 'recibido';
                $kvOrder['paymentStatus'] = $paymentStatus;
                $kvOrder['total'] = $total;
                if (isset($pricing)) {
                    $kvOrder['subtotal'] = $pricing['subtotal'];
                    $kvOrder['deliveryFee'] = $pricing['deliveryFee'];
                    $kvOrder['discount'] = $pricing['discount'];
                    $kvOrder['items'] = $pricing['items'];
                }
            }
            $finalOrderNumber = mergeOrderIntoKvStorage($pdo, $kvOrder);

            sendResponse([
                'success'        => true,
                'order_id'       => $orderId,
                'order_number'   => $finalOrderNumber ?: $orderNumber,
                'payment_status' => $paymentStatus,
                'message'        => 'Orden registrada',
            ]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[GastroERP orders.php] POST error: ' . $e->getMessage());
            // Respaldo de emergencia: si falla la tabla relacional, guardar igual en kh_orders_list para no perder el pedido
            if (isset($input['order']) && is_array($input['order'])) {
                $kvOrder = $input['order'];
                $kvOrder['id'] = $orderId;
            if ($deliveryLat !== null && $deliveryLng !== null) {
                $kvOrder['deliveryLat'] = $deliveryLat;
                $kvOrder['deliveryLng'] = $deliveryLng;
            }
            if ($deliveryReference !== '' && empty($kvOrder['deliveryReference'])) {
                $kvOrder['deliveryReference'] = $deliveryReference;
            }
                if ($admin === null) {
                    $kvOrder['channel'] = 'online';
                    $kvOrder['status'] = 'recibido';
                }
                $finalOrderNumber = mergeOrderIntoKvStorage($pdo, $kvOrder);
                sendResponse([
                    'success'      => true,
                    'order_id'     => $orderId,
                    'order_number' => $finalOrderNumber ?: $orderNumber,
                    'message'      => 'Orden registrada en bus en vivo',
                ]);
            }
            sendResponse(['success' => false, 'error' => 'Error al registrar la orden'], 500);
        }
        break;

    case 'PUT':
        if ($admin === null) {
            sendResponse(['success' => false, 'error' => 'No autorizado'], 401);
        }

        $id = isset($_GET['id']) ? trim((string)$_GET['id']) : '';
        if ($id === '') {
            sendResponse(['success' => false, 'error' => 'Falta el parámetro id'], 400);
        }
        $input = json_decode(file_get_contents('php://input'), true);
        if (!is_array($input)) {
            sendResponse(['success' => false, 'error' => 'Cuerpo JSON inválido'], 400);
        }
        $newStatus = isset($input['status']) ? trim((string)$input['status']) : '';

        if (!in_array($newStatus, VALID_ORDER_STATUSES, true)) {
            sendResponse(['success' => false, 'error' => 'Estado de pedido inválido o vacío'], 400);
        }

        ensureOrderDeliveryColumns($pdo);

        $driverId = '';
        if (isset($input['assignedDriverId']) && is_string($input['assignedDriverId'])) {
            $driverId = substr(trim($input['assignedDriverId']), 0, 64);
        } elseif (isset($admin['uid']) || isset($admin['id']) || isset($admin['sub']) || isset($admin['username'])) {
            $driverId = substr(trim((string)($admin['uid'] ?? $admin['id'] ?? $admin['sub'] ?? $admin['username'])), 0, 64);
        }

        $driverName = '';
        if (isset($input['assignedDriverName']) && is_string($input['assignedDriverName'])) {
            $driverName = substr(trim($input['assignedDriverName']), 0, 120);
        } elseif (isset($admin['name']) || isset($admin['username'])) {
            $driverName = substr(trim((string)($admin['name'] ?? $admin['username'])), 0, 120);
        }

        $pdo->beginTransaction();
        try {
            $lockStmt = $pdo->prepare("SELECT status, assigned_driver_id FROM orders WHERE id = :id FOR UPDATE");
            $lockStmt->execute([':id' => $id]);
            $currentRow = $lockStmt->fetch();

            if ($currentRow) {
                $currentStatus = (string)($currentRow['status'] ?? '');
                $currentDriver = trim((string)($currentRow['assigned_driver_id'] ?? ''));

                if ($currentStatus !== $newStatus) {
                    $allowedNext = VALID_ORDER_TRANSITIONS[$currentStatus] ?? [];
                    if (!in_array($newStatus, $allowedNext, true)) {
                        $pdo->rollBack();
                        sendResponse([
                            'success' => false,
                            'error'   => "Transición de estado inválida: '$currentStatus' → '$newStatus'",
                        ], 409);
                    }
                }

                if ($newStatus === 'en_ruta') {
                    if ($currentDriver !== '' && $driverId !== '' && $currentDriver !== $driverId) {
                        $pdo->rollBack();
                        sendResponse([
                            'success'            => false,
                            'error'              => 'El pedido ya fue tomado por otro motorizado',
                            'assigned_driver_id' => $currentDriver,
                        ], 409);
                    }

                    $upd = $pdo->prepare("
                        UPDATE orders
                        SET status = :status,
                            assigned_driver_id = COALESCE(NULLIF(:driver_id, ''), assigned_driver_id),
                            assigned_driver_name = COALESCE(NULLIF(:driver_name, ''), assigned_driver_name),
                            dispatched_at = COALESCE(dispatched_at, NOW()),
                            updated_at = NOW()
                        WHERE id = :id
                    ");
                    $upd->execute([
                        ':status'          => $newStatus,
                        ':driver_id'       => $driverId,
                        ':driver_name'     => $driverName,
                        ':id'              => $id,
                    ]);
                } elseif ($newStatus === 'entregado') {
                    $upd = $pdo->prepare("
                        UPDATE orders
                        SET status = :status,
                            delivered_at = COALESCE(delivered_at, NOW()),
                            updated_at = NOW()
                        WHERE id = :id
                    ");
                    $upd->execute([':status' => $newStatus, ':id' => $id]);
                } else {
                    $upd = $pdo->prepare("UPDATE orders SET status = :status, updated_at = NOW() WHERE id = :id");
                    $upd->execute([':status' => $newStatus, ':id' => $id]);
                }
            }

            $pdo->commit();
            sendResponse([
                'success'  => true,
                'message'  => "Estado actualizado a $newStatus",
                'order_id' => $id,
                'status'   => $newStatus,
            ]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('[GastroERP orders.php] PUT error: ' . $e->getMessage());
            sendResponse(['success' => false, 'error' => 'Error al actualizar el estado del pedido'], 500);
        }
        break;

    case 'DELETE':
        if ($admin === null) {
            sendResponse(['success' => false, 'error' => 'No autorizado'], 401);
        }

        $id = isset($_GET['id']) ? trim((string)$_GET['id']) : '';
        if ($id === '') {
            sendResponse(['success' => false, 'error' => 'Falta el parámetro id'], 400);
        }
        try {
            $pdo->prepare("DELETE FROM order_items WHERE order_id = :id")->execute([':id' => $id]);
            $pdo->prepare("DELETE FROM orders WHERE id = :id")->execute([':id' => $id]);
        } catch (Throwable $e) {
            // Ignorar si las tablas relacionales no contienen el registro
        }
        $existingRaw = kvGet($pdo, 'kh_orders_list');
        if ($existingRaw !== null) {
            $list = json_decode($existingRaw, true);
            if (is_array($list)) {
                $filtered = array_values(array_filter($list, function ($o) use ($id) {
                    return !is_array($o) || ($o['id'] ?? '') !== $id;
                }));
                kvSet($pdo, 'kh_orders_list', json_encode($filtered, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
            }
        }
        sendResponse(['success' => true, 'deleted' => $id]);
        break;

    default:
        sendResponse(['success' => false, 'error' => 'Método no permitido'], 405);
        break;
}
