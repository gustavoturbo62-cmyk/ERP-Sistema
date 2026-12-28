<?php
/**
 * Métricas de visitas y conversión de la Carta WebView (/carta y /wa-menu).
 *
 *   POST /api/webview-metrics.php              -> Registro público ligero (sendBeacon / keepalive) con deduplicación por sesión
 *   GET  /api/webview-metrics.php?days=7&branchId=all -> Reporte analítico protegido (cookie HttpOnly / X-ERP-Token)
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/storage-lib.php';

header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

$pdo = getDbConnection();

function ensureWebviewMetricsTable(PDO $pdo): void {
    static $ready = false;
    if ($ready) return;
    $ready = true;

    $dbKey = defined('DB_NAME') ? (string)DB_NAME : 'default';
    $flagFile = rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'kh_schema_wv_metrics_v1_' . md5($dbKey) . '.ok';
    if (@is_file($flagFile)) {
        return;
    }

    $pdo->exec("CREATE TABLE IF NOT EXISTS webview_menu_events (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        event_type VARCHAR(32) NOT NULL,
        visitor_id VARCHAR(64) NOT NULL,
        session_id VARCHAR(64) NOT NULL,
        branch_id VARCHAR(64) NOT NULL DEFAULT '',
        source VARCHAR(48) NOT NULL DEFAULT 'direct',
        device VARCHAR(16) NOT NULL DEFAULT 'mobile',
        has_phone TINYINT(1) NOT NULL DEFAULT 0,
        product_id VARCHAR(80) NOT NULL DEFAULT '',
        product_name VARCHAR(160) NOT NULL DEFAULT '',
        order_total DECIMAL(10,2) NOT NULL DEFAULT 0.00,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_wv_created (created_at),
        KEY idx_wv_branch_created (branch_id, created_at),
        KEY idx_wv_event_created (event_type, created_at),
        KEY idx_wv_session_event (session_id, event_type)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    @file_put_contents($flagFile, (string)time());
}

ensureWebviewMetricsTable($pdo);

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// --- POST: Registrar evento público desde la Carta WebView ---
if ($method === 'POST') {
    $rawBody = file_get_contents('php://input');
    $input = json_decode($rawBody ?: '{}', true);
    if (!is_array($input)) {
        sendResponse(['success' => false, 'error' => 'Payload inválido'], 400);
    }

    $allowedEvents = [
        'page_view',
        'product_view',
        'add_to_cart',
        'checkout_start',
        'checkout_step_payment',
        'checkout_pay_clicked',
        'checkout_validation_error',
        'checkout_gps_blocked',
        'order_completed',
    ];
    $eventType = isset($input['eventType']) ? trim((string)$input['eventType']) : '';
    if (!in_array($eventType, $allowedEvents, true)) {
        sendResponse(['success' => false, 'error' => 'Evento no soportado'], 400);
    }

    $visitorId = preg_replace('/[^A-Za-z0-9_\-]/', '', (string)($input['visitorId'] ?? ''));
    $sessionId = preg_replace('/[^A-Za-z0-9_\-]/', '', (string)($input['sessionId'] ?? ''));
    if ($visitorId === '') $visitorId = 'anon_' . substr(hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . ($_SERVER['HTTP_USER_AGENT'] ?? '')), 0, 16);
    if ($sessionId === '') $sessionId = $visitorId . '_' . gmdate('YmdH');

    $visitorId = substr($visitorId, 0, 64);
    $sessionId = substr($sessionId, 0, 64);
    $branchId = substr(preg_replace('/[^A-Za-z0-9_\-]/', '', (string)($input['branchId'] ?? '')), 0, 64);
    $source = strtolower(substr(preg_replace('/[^A-Za-z0-9_\-]/', '', (string)($input['source'] ?? 'direct')), 0, 48)) ?: 'direct';
    $device = strtolower((string)($input['device'] ?? 'mobile')) === 'desktop' ? 'desktop' : 'mobile';
    $hasPhone = !empty($input['hasPhone']) ? 1 : 0;
    $productId = substr(trim((string)($input['productId'] ?? '')), 0, 80);
    $productName = substr(trim((string)($input['productName'] ?? '')), 0, 160);
    $orderTotal = max(0.0, round((float)($input['orderTotal'] ?? 0), 2));

    // Deduplicación de page_view por sesión en ventana de 30 min para no inflar por recargas
    if ($eventType === 'page_view') {
        $chk = $pdo->prepare("SELECT id FROM webview_menu_events WHERE session_id = :sid AND event_type = 'page_view' AND created_at >= (NOW() - INTERVAL 30 MINUTE) LIMIT 1");
        $chk->execute([':sid' => $sessionId]);
        if ($chk->fetchColumn() !== false) {
            sendResponse(['success' => true, 'deduplicated' => true]);
        }
    }

    $ins = $pdo->prepare("INSERT INTO webview_menu_events
        (event_type, visitor_id, session_id, branch_id, source, device, has_phone, product_id, product_name, order_total)
        VALUES (:event_type, :visitor_id, :session_id, :branch_id, :source, :device, :has_phone, :product_id, :product_name, :order_total)");
    $ins->execute([
        ':event_type'   => $eventType,
        ':visitor_id'   => $visitorId,
        ':session_id'   => $sessionId,
        ':branch_id'    => $branchId,
        ':source'       => $source,
        ':device'       => $device,
        ':has_phone'    => $hasPhone,
        ':product_id'   => $productId,
        ':product_name' => $productName,
        ':order_total'  => $orderTotal,
    ]);

    sendResponse(['success' => true]);
}

// --- GET: Consultar métricas agregadas (requiere sesión ERP) ---
if ($method !== 'GET') {
    sendResponse(['success' => false, 'error' => 'Método no permitido'], 405);
}

$token = requestToken();
if (verifyStaffToken($token) === null) {
    sendResponse(['success' => false, 'error' => 'No autorizado'], 401);
}

$days = isset($_GET['days']) ? (int)$_GET['days'] : 7;
$days = max(1, min(90, $days));
$branchId = isset($_GET['branchId']) ? trim((string)$_GET['branchId']) : 'all';
$filterBranch = ($branchId !== '' && strtolower($branchId) !== 'all' && strtolower($branchId) !== 'consolidated');

$sinceSql = $days === 1 ? "CURDATE()" : "DATE_SUB(CURDATE(), INTERVAL " . ($days - 1) . " DAY)";
$prevStartSql = $days === 1 ? "DATE_SUB(CURDATE(), INTERVAL 1 DAY)" : "DATE_SUB(CURDATE(), INTERVAL " . (($days * 2) - 1) . " DAY)";
$prevEndSql = $sinceSql;

$branchWhere = $filterBranch ? " AND branch_id = :branch_id " : "";
$params = $filterBranch ? [':branch_id' => $branchId] : [];

// 1. Resumen del período actual
$stSummary = $pdo->prepare("
    SELECT
        SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END) AS total_views,
        COUNT(DISTINCT CASE WHEN event_type = 'page_view' THEN visitor_id END) AS unique_visitors,
        COUNT(DISTINCT CASE WHEN event_type = 'page_view' THEN session_id END) AS unique_sessions,
        SUM(CASE WHEN event_type = 'product_view' THEN 1 ELSE 0 END) AS product_views,
        COUNT(DISTINCT CASE WHEN event_type = 'add_to_cart' THEN session_id END) AS add_to_cart_sessions,
        COUNT(DISTINCT CASE WHEN event_type = 'checkout_start' THEN session_id END) AS checkout_sessions,
        COUNT(DISTINCT CASE WHEN event_type = 'checkout_step_payment' THEN session_id END) AS checkout_payment_step_sessions,
        SUM(CASE WHEN event_type = 'checkout_pay_clicked' THEN 1 ELSE 0 END) AS checkout_pay_clicks,
        SUM(CASE WHEN event_type = 'checkout_validation_error' THEN 1 ELSE 0 END) AS checkout_validation_errors,
        SUM(CASE WHEN event_type = 'checkout_gps_blocked' THEN 1 ELSE 0 END) AS checkout_gps_blocks,
        SUM(CASE WHEN event_type = 'order_completed' THEN 1 ELSE 0 END) AS orders_completed,
        COALESCE(SUM(CASE WHEN event_type = 'order_completed' THEN order_total ELSE 0 END), 0) AS total_revenue
    FROM webview_menu_events
    WHERE created_at >= {$sinceSql} {$branchWhere}
");
$stSummary->execute($params);
$sumRow = $stSummary->fetch() ?: [];

// 2. Período anterior para calcular variación %
$stPrev = $pdo->prepare("
    SELECT
        SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END) AS prev_views,
        COUNT(DISTINCT CASE WHEN event_type = 'page_view' THEN visitor_id END) AS prev_visitors
    FROM webview_menu_events
    WHERE created_at >= {$prevStartSql} AND created_at < {$prevEndSql} {$branchWhere}
");
$stPrev->execute($params);
$prevRow = $stPrev->fetch() ?: [];

$totalViews = (int)($sumRow['total_views'] ?? 0);
$uniqueVisitors = (int)($sumRow['unique_visitors'] ?? 0);
$uniqueSessions = (int)($sumRow['unique_sessions'] ?? 0);
$productViews = (int)($sumRow['product_views'] ?? 0);
$addToCartSessions = (int)($sumRow['add_to_cart_sessions'] ?? 0);
$checkoutSessions = (int)($sumRow['checkout_sessions'] ?? 0);
$checkoutPaymentStepSessions = (int)($sumRow['checkout_payment_step_sessions'] ?? 0);
$checkoutPayClicks = (int)($sumRow['checkout_pay_clicks'] ?? 0);
$checkoutValidationErrors = (int)($sumRow['checkout_validation_errors'] ?? 0);
$checkoutGpsBlocks = (int)($sumRow['checkout_gps_blocks'] ?? 0);
$ordersCompleted = (int)($sumRow['orders_completed'] ?? 0);
$totalRevenue = round((float)($sumRow['total_revenue'] ?? 0), 2);
$prevViews = (int)($prevRow['prev_views'] ?? 0);
$prevVisitors = (int)($prevRow['prev_visitors'] ?? 0);

$denom = max(1, $uniqueSessions ?: $totalViews);
$conversionRate = $totalViews > 0 ? round(($ordersCompleted / $denom) * 100, 1) : 0.0;
$cartConversionRate = $totalViews > 0 ? round(($addToCartSessions / $denom) * 100, 1) : 0.0;
$viewsDeltaPct = $prevViews > 0 ? round((($totalViews - $prevViews) / $prevViews) * 100, 1) : ($totalViews > 0 ? 100.0 : 0.0);
$visitorsDeltaPct = $prevVisitors > 0 ? round((($uniqueVisitors - $prevVisitors) / $prevVisitors) * 100, 1) : ($uniqueVisitors > 0 ? 100.0 : 0.0);

// 3. Serie diaria
$stDaily = $pdo->prepare("
    SELECT
        DATE(created_at) AS day_date,
        SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END) AS views,
        COUNT(DISTINCT CASE WHEN event_type = 'page_view' THEN visitor_id END) AS unique_visitors,
        SUM(CASE WHEN event_type = 'order_completed' THEN 1 ELSE 0 END) AS orders
    FROM webview_menu_events
    WHERE created_at >= {$sinceSql} {$branchWhere}
    GROUP BY DATE(created_at)
    ORDER BY day_date ASC
");
$stDaily->execute($params);
$dailyRows = [];
foreach ($stDaily->fetchAll() as $r) {
    $dailyRows[(string)$r['day_date']] = [
        'date'           => (string)$r['day_date'],
        'views'          => (int)$r['views'],
        'uniqueVisitors' => (int)$r['unique_visitors'],
        'orders'         => (int)$r['orders'],
    ];
}
$dailySeries = [];
for ($i = $days - 1; $i >= 0; $i--) {
    $d = date('Y-m-d', strtotime("-{$i} days"));
    $dailySeries[] = $dailyRows[$d] ?? ['date' => $d, 'views' => 0, 'uniqueVisitors' => 0, 'orders' => 0];
}

// 4. Distribución por hora (0..23)
$stHourly = $pdo->prepare("
    SELECT HOUR(created_at) AS hr, COUNT(*) AS views
    FROM webview_menu_events
    WHERE event_type = 'page_view' AND created_at >= {$sinceSql} {$branchWhere}
    GROUP BY HOUR(created_at)
");
$stHourly->execute($params);
$hourMap = [];
foreach ($stHourly->fetchAll() as $r) {
    $hourMap[(int)$r['hr']] = (int)$r['views'];
}
$hourlySeries = [];
for ($h = 0; $h < 24; $h++) {
    $hourlySeries[] = ['hour' => $h, 'views' => $hourMap[$h] ?? 0];
}

// 5. Top productos (más vistos / agregados)
$stTop = $pdo->prepare("
    SELECT
        product_id,
        MAX(product_name) AS product_name,
        SUM(CASE WHEN event_type = 'product_view' THEN 1 ELSE 0 END) AS views,
        SUM(CASE WHEN event_type = 'add_to_cart' THEN 1 ELSE 0 END) AS add_to_cart
    FROM webview_menu_events
    WHERE product_id <> '' AND created_at >= {$sinceSql} {$branchWhere}
    GROUP BY product_id
    ORDER BY (SUM(CASE WHEN event_type = 'add_to_cart' THEN 1 ELSE 0 END) * 2 + SUM(CASE WHEN event_type = 'product_view' THEN 1 ELSE 0 END)) DESC
    LIMIT 10
");
$stTop->execute($params);
$topProducts = array_map(fn($r) => [
    'productId'   => (string)$r['product_id'],
    'productName' => (string)($r['product_name'] ?: $r['product_id']),
    'views'       => (int)$r['views'],
    'addToCart'   => (int)$r['add_to_cart'],
], $stTop->fetchAll());

// 6. Orígenes y dispositivos
$stSrc = $pdo->prepare("
    SELECT source, COUNT(*) AS cnt
    FROM webview_menu_events
    WHERE event_type = 'page_view' AND created_at >= {$sinceSql} {$branchWhere}
    GROUP BY source
    ORDER BY cnt DESC
    LIMIT 8
");
$stSrc->execute($params);
$sources = array_map(fn($r) => [
    'source' => (string)$r['source'],
    'count'  => (int)$r['cnt'],
], $stSrc->fetchAll());

$stDev = $pdo->prepare("
    SELECT device, COUNT(*) AS cnt
    FROM webview_menu_events
    WHERE event_type = 'page_view' AND created_at >= {$sinceSql} {$branchWhere}
    GROUP BY device
");
$stDev->execute($params);
$devices = ['mobile' => 0, 'desktop' => 0];
foreach ($stDev->fetchAll() as $r) {
    $k = $r['device'] === 'desktop' ? 'desktop' : 'mobile';
    $devices[$k] = (int)$r['cnt'];
}

// 7. Desglose por sucursal
$stBranches = $pdo->prepare("
    SELECT
        branch_id,
        SUM(CASE WHEN event_type = 'page_view' THEN 1 ELSE 0 END) AS views,
        COUNT(DISTINCT CASE WHEN event_type = 'page_view' THEN visitor_id END) AS unique_visitors,
        SUM(CASE WHEN event_type = 'order_completed' THEN 1 ELSE 0 END) AS orders
    FROM webview_menu_events
    WHERE created_at >= {$sinceSql}
    GROUP BY branch_id
    ORDER BY views DESC
");
$stBranches->execute();
$branches = array_map(fn($r) => [
    'branchId'       => (string)$r['branch_id'],
    'views'          => (int)$r['views'],
    'uniqueVisitors' => (int)$r['unique_visitors'],
    'orders'         => (int)$r['orders'],
], $stBranches->fetchAll());

sendResponse([
    'success'     => true,
    'days'        => $days,
    'branchId'    => $filterBranch ? $branchId : 'all',
    'summary'     => [
        'totalViews'         => $totalViews,
        'uniqueVisitors'     => $uniqueVisitors,
        'uniqueSessions'     => $uniqueSessions,
        'productViews'       => $productViews,
        'addToCartSessions'           => $addToCartSessions,
        'checkoutSessions'            => $checkoutSessions,
        'checkoutPaymentStepSessions' => $checkoutPaymentStepSessions,
        'checkoutPayClicks'           => $checkoutPayClicks,
        'checkoutValidationErrors'    => $checkoutValidationErrors,
        'checkoutGpsBlocks'           => $checkoutGpsBlocks,
        'ordersCompleted'             => $ordersCompleted,
        'conversionRate'     => $conversionRate,
        'cartConversionRate' => $cartConversionRate,
        'totalRevenue'       => $totalRevenue,
        'prevTotalViews'     => $prevViews,
        'prevUniqueVisitors' => $prevVisitors,
        'viewsDeltaPct'      => $viewsDeltaPct,
        'visitorsDeltaPct'   => $visitorsDeltaPct,
    ],
    'daily'       => $dailySeries,
    'hourly'      => $hourlySeries,
    'topProducts' => $topProducts,
    'sources'     => $sources,
    'devices'     => $devices,
    'branches'    => $branches,
]);
