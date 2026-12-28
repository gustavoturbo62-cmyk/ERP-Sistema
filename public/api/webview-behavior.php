<?php
/**
 * Mapa de Calor (Heatmap) y Grabación de Sesiones (Session Replay / rrweb)
 * para la Carta WebView (/carta y /wa-menu).
 *
 *   POST   /api/webview-behavior.php?action=heatmap      -> Lote de clics/scroll (público, sendBeacon/keepalive)
 *   POST   /api/webview-behavior.php?action=record       -> Chunk de grabación rrweb + metadata de sesión (público)
 *   GET    /api/webview-behavior.php?action=heatmap      -> Puntos de calor, profundidad de scroll y zonas más tocadas (ERP auth)
 *   GET    /api/webview-behavior.php?action=recordings   -> Listado de sesiones grabadas (ERP auth)
 *   GET    /api/webview-behavior.php?action=recording    -> Eventos completos de una sesión para reproducción (ERP auth)
 *   DELETE /api/webview-behavior.php?action=recording    -> Eliminar una sesión grabada (ERP auth)
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/storage-lib.php';

header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

$pdo = getDbConnection();

function ensureWebviewBehaviorTables(PDO $pdo): void {
    static $ready = false;
    if ($ready) return;
    $ready = true;

    // Evitar ejecutar 3 DDL (CREATE TABLE IF NOT EXISTS) con metadata locks en MySQL en cada request
    $dbKey = defined('DB_NAME') ? (string)DB_NAME : 'default';
    $flagFile = rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'kh_schema_wv_behavior_v1_' . md5($dbKey) . '.ok';
    if (@is_file($flagFile)) {
        return;
    }

    $pdo->exec("CREATE TABLE IF NOT EXISTS webview_heatmap_points (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        session_id VARCHAR(64) NOT NULL,
        visitor_id VARCHAR(64) NOT NULL,
        branch_id VARCHAR(64) NOT NULL DEFAULT '',
        device VARCHAR(16) NOT NULL DEFAULT 'mobile',
        event_kind VARCHAR(16) NOT NULL DEFAULT 'click',
        x_pct DECIMAL(5,2) NOT NULL DEFAULT 0.00,
        y_pct DECIMAL(5,2) NOT NULL DEFAULT 0.00,
        y_px INT UNSIGNED NOT NULL DEFAULT 0,
        viewport_w SMALLINT UNSIGNED NOT NULL DEFAULT 390,
        viewport_h SMALLINT UNSIGNED NOT NULL DEFAULT 844,
        scroll_h INT UNSIGNED NOT NULL DEFAULT 0,
        element_label VARCHAR(160) NOT NULL DEFAULT '',
        element_tag VARCHAR(24) NOT NULL DEFAULT '',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_hm_created (created_at),
        KEY idx_hm_branch_dev_kind (branch_id, device, event_kind, created_at),
        KEY idx_hm_session (session_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    $pdo->exec("CREATE TABLE IF NOT EXISTS webview_session_recordings (
        session_id VARCHAR(64) NOT NULL,
        visitor_id VARCHAR(64) NOT NULL,
        branch_id VARCHAR(64) NOT NULL DEFAULT '',
        source VARCHAR(48) NOT NULL DEFAULT 'direct',
        device VARCHAR(16) NOT NULL DEFAULT 'mobile',
        viewport_w SMALLINT UNSIGNED NOT NULL DEFAULT 390,
        viewport_h SMALLINT UNSIGNED NOT NULL DEFAULT 844,
        started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        duration_ms INT UNSIGNED NOT NULL DEFAULT 0,
        events_count INT UNSIGNED NOT NULL DEFAULT 0,
        clicks_count INT UNSIGNED NOT NULL DEFAULT 0,
        max_scroll_pct TINYINT UNSIGNED NOT NULL DEFAULT 0,
        added_to_cart TINYINT(1) NOT NULL DEFAULT 0,
        completed_order TINYINT(1) NOT NULL DEFAULT 0,
        user_agent VARCHAR(220) NOT NULL DEFAULT '',
        PRIMARY KEY (session_id),
        KEY idx_rec_updated (updated_at),
        KEY idx_rec_branch_updated (branch_id, updated_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    $pdo->exec("CREATE TABLE IF NOT EXISTS webview_session_chunks (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        session_id VARCHAR(64) NOT NULL,
        chunk_index INT UNSIGNED NOT NULL DEFAULT 0,
        events_json MEDIUMTEXT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uniq_session_chunk (session_id, chunk_index),
        KEY idx_chunk_session (session_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    @file_put_contents($flagFile, (string)time());
}

function maybePruneOldBehaviorData(PDO $pdo): void {
    // Limpieza acotada como máximo 1 vez cada 30 minutos (evita bloquear MySQL en hora pico)
    $dbKey = defined('DB_NAME') ? (string)DB_NAME : 'default';
    $pruneStamp = rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'kh_prune_wv_behavior_' . md5($dbKey) . '.ts';
    $lastRun = @filemtime($pruneStamp);
    if ($lastRun !== false && (time() - $lastRun) < 1800) {
        return;
    }
    @touch($pruneStamp);
    try {
        $pdo->exec("DELETE FROM webview_heatmap_points WHERE created_at < (NOW() - INTERVAL 90 DAY) LIMIT 500");
        $oldSessions = $pdo->query("SELECT session_id FROM webview_session_recordings WHERE updated_at < (NOW() - INTERVAL 30 DAY) LIMIT 25")->fetchAll(PDO::FETCH_COLUMN);
        if (!empty($oldSessions)) {
            $placeholders = implode(',', array_fill(0, count($oldSessions), '?'));
            $pdo->prepare("DELETE FROM webview_session_chunks WHERE session_id IN ({$placeholders})")->execute($oldSessions);
            $pdo->prepare("DELETE FROM webview_session_recordings WHERE session_id IN ({$placeholders})")->execute($oldSessions);
        }
        // Mantener máximo 250 grabaciones más recientes
        $excess = $pdo->query("SELECT session_id FROM webview_session_recordings ORDER BY updated_at DESC LIMIT 25 OFFSET 250")->fetchAll(PDO::FETCH_COLUMN);
        if (!empty($excess)) {
            $placeholders = implode(',', array_fill(0, count($excess), '?'));
            $pdo->prepare("DELETE FROM webview_session_chunks WHERE session_id IN ({$placeholders})")->execute($excess);
            $pdo->prepare("DELETE FROM webview_session_recordings WHERE session_id IN ({$placeholders})")->execute($excess);
        }
    } catch (Throwable $e) {
        // Nunca bloquear la escritura principal por limpieza
    }
}

function sanitizeId(string $val, int $maxLen = 64): string {
    return substr(preg_replace('/[^A-Za-z0-9_\-]/', '', $val), 0, $maxLen);
}

ensureWebviewBehaviorTables($pdo);

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = isset($_GET['action']) ? trim((string)$_GET['action']) : '';

// =========================================================================
// POST: Captura pública desde /carta (heatmap y chunks rrweb)
// =========================================================================
if ($method === 'POST') {
    $rawBody = file_get_contents('php://input');
    if ($rawBody === false || strlen($rawBody) > 900 * 1024) {
        sendResponse(['success' => false, 'error' => 'Payload excede el límite permitido'], 413);
    }
    $input = json_decode($rawBody ?: '{}', true);
    if (!is_array($input)) {
        sendResponse(['success' => false, 'error' => 'JSON inválido'], 400);
    }

    if ($action === '' && isset($input['action'])) {
        $action = trim((string)$input['action']);
    }

    $visitorId = sanitizeId((string)($input['visitorId'] ?? ''));
    $sessionId = sanitizeId((string)($input['sessionId'] ?? ''));
    if ($visitorId === '') {
        $visitorId = 'anon_' . substr(hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . ($_SERVER['HTTP_USER_AGENT'] ?? '')), 0, 16);
    }
    if ($sessionId === '') {
        $sessionId = $visitorId . '_' . gmdate('YmdH');
    }
    $branchId = sanitizeId((string)($input['branchId'] ?? ''));
    $device = strtolower((string)($input['device'] ?? 'mobile')) === 'desktop' ? 'desktop' : 'mobile';

    // --- POST action=heatmap ---
    if ($action === 'heatmap') {
        $points = isset($input['points']) && is_array($input['points']) ? $input['points'] : [];
        if (empty($points)) {
            sendResponse(['success' => true, 'saved' => 0]);
        }
        $points = array_slice($points, 0, 60);

        // Un solo INSERT multi-fila dentro de transacción en lugar de hasta 60 commits individuales
        $rowsSql = [];
        $params = [];
        $saved = 0;
        foreach ($points as $pt) {
            if (!is_array($pt)) continue;
            $kind = (isset($pt['kind']) && $pt['kind'] === 'scroll') ? 'scroll' : 'click';
            $xPct = max(0.0, min(100.0, round((float)($pt['xPct'] ?? 0), 2)));
            $yPct = max(0.0, min(100.0, round((float)($pt['yPct'] ?? 0), 2)));
            $yPx = max(0, min(50000, (int)($pt['yPx'] ?? 0)));
            $vw = max(200, min(4000, (int)($pt['viewportW'] ?? 390)));
            $vh = max(200, min(4000, (int)($pt['viewportH'] ?? 844)));
            $sh = max(200, min(60000, (int)($pt['scrollH'] ?? 0)));
            $label = mb_substr(trim((string)($pt['elementLabel'] ?? '')), 0, 160);
            $tag = substr(preg_replace('/[^a-zA-Z0-9_-]/', '', (string)($pt['elementTag'] ?? '')), 0, 24);

            $rowsSql[] = '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
            array_push(
                $params,
                $sessionId,
                $visitorId,
                $branchId,
                $device,
                $kind,
                $xPct,
                $yPct,
                $yPx,
                $vw,
                $vh,
                $sh,
                $label,
                $tag
            );
            $saved++;
        }

        if (!empty($rowsSql)) {
            $sql = "INSERT INTO webview_heatmap_points
                (session_id, visitor_id, branch_id, device, event_kind, x_pct, y_pct, y_px, viewport_w, viewport_h, scroll_h, element_label, element_tag)
                VALUES " . implode(', ', $rowsSql);
            $pdo->prepare($sql)->execute($params);
        }

        maybePruneOldBehaviorData($pdo);
        sendResponse(['success' => true, 'saved' => $saved]);
    }

    // --- POST action=record ---
    if ($action === 'record') {
        $events = isset($input['events']) && is_array($input['events']) ? $input['events'] : [];
        $chunkIndex = max(0, min(120, (int)($input['chunkIndex'] ?? 0)));
        $source = strtolower(sanitizeId((string)($input['source'] ?? 'direct'), 48)) ?: 'direct';
        $vw = max(200, min(4000, (int)($input['viewportW'] ?? 390)));
        $vh = max(200, min(4000, (int)($input['viewportH'] ?? 844)));
        $durationMs = max(0, min(3600000, (int)($input['durationMs'] ?? 0)));
        $clicksCount = max(0, min(5000, (int)($input['clicksCount'] ?? 0)));
        $maxScrollPct = max(0, min(100, (int)($input['maxScrollPct'] ?? 0)));
        $addedToCart = !empty($input['addedToCart']) ? 1 : 0;
        $completedOrder = !empty($input['completedOrder']) ? 1 : 0;
        $ua = substr(trim((string)($_SERVER['HTTP_USER_AGENT'] ?? '')), 0, 220);

        $eventsCount = count($events);
        $eventsJson = $eventsCount > 0 ? json_encode($events, JSON_UNESCAPED_UNICODE) : '';
        if ($eventsJson !== '' && strlen($eventsJson) > 750 * 1024) {
            sendResponse(['success' => false, 'error' => 'Chunk demasiado grande'], 413);
        }

        // Upsert metadata de la sesión
        $upsert = $pdo->prepare("INSERT INTO webview_session_recordings
            (session_id, visitor_id, branch_id, source, device, viewport_w, viewport_h, started_at, updated_at, duration_ms, events_count, clicks_count, max_scroll_pct, added_to_cart, completed_order, user_agent)
            VALUES (:sid, :vid, :bid, :src, :dev, :vw, :vh, NOW(), NOW(), :dur, :ecnt, :ccnt, :mscr, :cart, :ord, :ua)
            ON DUPLICATE KEY UPDATE
                branch_id = IF(VALUES(branch_id) <> '', VALUES(branch_id), branch_id),
                updated_at = NOW(),
                duration_ms = GREATEST(duration_ms, VALUES(duration_ms)),
                events_count = events_count + VALUES(events_count),
                clicks_count = GREATEST(clicks_count, VALUES(clicks_count)),
                max_scroll_pct = GREATEST(max_scroll_pct, VALUES(max_scroll_pct)),
                added_to_cart = GREATEST(added_to_cart, VALUES(added_to_cart)),
                completed_order = GREATEST(completed_order, VALUES(completed_order))");

        $upsert->execute([
            ':sid'  => $sessionId,
            ':vid'  => $visitorId,
            ':bid'  => $branchId,
            ':src'  => $source,
            ':dev'  => $device,
            ':vw'   => $vw,
            ':vh'   => $vh,
            ':dur'  => $durationMs,
            ':ecnt' => $eventsCount,
            ':ccnt' => $clicksCount,
            ':mscr' => $maxScrollPct,
            ':cart' => $addedToCart,
            ':ord'  => $completedOrder,
            ':ua'   => $ua,
        ]);

        if ($eventsCount > 0 && $eventsJson !== false && $eventsJson !== '') {
            $insChunk = $pdo->prepare("INSERT INTO webview_session_chunks (session_id, chunk_index, events_json)
                VALUES (:sid, :cidx, :ejson)
                ON DUPLICATE KEY UPDATE events_json = VALUES(events_json)");
            $insChunk->execute([
                ':sid'   => $sessionId,
                ':cidx'  => $chunkIndex,
                ':ejson' => $eventsJson,
            ]);
        }

        maybePruneOldBehaviorData($pdo);
        sendResponse(['success' => true, 'chunkIndex' => $chunkIndex, 'eventsSaved' => $eventsCount]);
    }

    sendResponse(['success' => false, 'error' => 'Acción POST no soportada'], 400);
}

// =========================================================================
// Rutas protegidas (GET / DELETE) -> Requieren sesión ERP autenticada
// =========================================================================
$token = requestToken();
if (verifyStaffToken($token) === null) {
    sendResponse(['success' => false, 'error' => 'No autorizado'], 401);
}

if ($method === 'DELETE') {
    if ($action === 'recording') {
        $sid = sanitizeId((string)($_GET['sessionId'] ?? ''));
        if ($sid === '') {
            sendResponse(['success' => false, 'error' => 'sessionId requerido'], 400);
        }
        $pdo->prepare("DELETE FROM webview_session_chunks WHERE session_id = :sid")->execute([':sid' => $sid]);
        $pdo->prepare("DELETE FROM webview_session_recordings WHERE session_id = :sid")->execute([':sid' => $sid]);
        sendResponse(['success' => true]);
    }
    sendResponse(['success' => false, 'error' => 'Acción DELETE no soportada'], 400);
}

if ($method !== 'GET') {
    sendResponse(['success' => false, 'error' => 'Método no permitido'], 405);
}

$days = isset($_GET['days']) ? max(1, min(90, (int)$_GET['days'])) : 7;
$branchId = isset($_GET['branchId']) ? trim((string)$_GET['branchId']) : 'all';
$filterBranch = ($branchId !== '' && strtolower($branchId) !== 'all' && strtolower($branchId) !== 'consolidated');
$deviceFilter = isset($_GET['device']) ? strtolower(trim((string)$_GET['device'])) : 'all';
$sinceSql = $days === 1 ? "CURDATE()" : "DATE_SUB(CURDATE(), INTERVAL " . ($days - 1) . " DAY)";

// --- GET action=heatmap ---
if ($action === 'heatmap') {
    $where = ["created_at >= {$sinceSql}"];
    $params = [];
    if ($filterBranch) {
        $where[] = "branch_id = :branch_id";
        $params[':branch_id'] = $branchId;
    }
    if ($deviceFilter === 'mobile' || $deviceFilter === 'desktop') {
        $where[] = "device = :device";
        $params[':device'] = $deviceFilter;
    }
    $whereSql = implode(' AND ', $where);

    // 1. Puntos de clic (máx 2500 recientes)
    $stPts = $pdo->prepare("
        SELECT x_pct, y_pct, y_px, viewport_w, viewport_h, scroll_h, element_label, element_tag
        FROM webview_heatmap_points
        WHERE event_kind = 'click' AND {$whereSql}
        ORDER BY id DESC
        LIMIT 2500
    ");
    $stPts->execute($params);
    $points = array_map(fn($r) => [
        'xPct'         => (float)$r['x_pct'],
        'yPct'         => (float)$r['y_pct'],
        'yPx'          => (int)$r['y_px'],
        'viewportW'    => (int)$r['viewport_w'],
        'viewportH'    => (int)$r['viewport_h'],
        'scrollH'      => (int)$r['scroll_h'],
        'elementLabel' => (string)$r['element_label'],
        'elementTag'   => (string)$r['element_tag'],
    ], $stPts->fetchAll());

    // 2. Top zonas/elementos más tocados
    $stTop = $pdo->prepare("
        SELECT element_label, MAX(element_tag) AS element_tag, COUNT(*) AS cnt
        FROM webview_heatmap_points
        WHERE event_kind = 'click' AND element_label <> '' AND {$whereSql}
        GROUP BY element_label
        ORDER BY cnt DESC
        LIMIT 12
    ");
    $stTop->execute($params);
    $totalClicks = count($points);
    $topElements = array_map(fn($r) => [
        'label' => (string)$r['element_label'],
        'tag'   => (string)$r['element_tag'],
        'count' => (int)$r['cnt'],
        'pct'   => $totalClicks > 0 ? round(((int)$r['cnt'] / $totalClicks) * 100, 1) : 0.0,
    ], $stTop->fetchAll());

    // 3. Profundidad de scroll por sesión
    $stScroll = $pdo->prepare("
        SELECT session_id, MAX(y_pct) AS max_y
        FROM webview_heatmap_points
        WHERE event_kind = 'scroll' AND {$whereSql}
        GROUP BY session_id
    ");
    $stScroll->execute($params);
    $scrollRows = $stScroll->fetchAll();
    $scrollSessions = count($scrollRows);
    $r25 = 0; $r50 = 0; $r75 = 0; $r90 = 0; $sumMax = 0.0;
    foreach ($scrollRows as $sr) {
        $my = (float)$sr['max_y'];
        $sumMax += $my;
        if ($my >= 25) $r25++;
        if ($my >= 50) $r50++;
        if ($my >= 75) $r75++;
        if ($my >= 90) $r90++;
    }
    $scrollDepth = [
        'totalSessions' => $scrollSessions,
        'avgMaxScroll'  => $scrollSessions > 0 ? round($sumMax / $scrollSessions, 1) : 0.0,
        'reach25'       => $scrollSessions > 0 ? round(($r25 / $scrollSessions) * 100, 1) : 0.0,
        'reach50'       => $scrollSessions > 0 ? round(($r50 / $scrollSessions) * 100, 1) : 0.0,
        'reach75'       => $scrollSessions > 0 ? round(($r75 / $scrollSessions) * 100, 1) : 0.0,
        'reach90'       => $scrollSessions > 0 ? round(($r90 / $scrollSessions) * 100, 1) : 0.0,
    ];

    sendResponse([
        'success'     => true,
        'days'        => $days,
        'branchId'    => $filterBranch ? $branchId : 'all',
        'device'      => $deviceFilter,
        'totalClicks' => $totalClicks,
        'points'      => $points,
        'topElements' => $topElements,
        'scrollDepth' => $scrollDepth,
    ]);
}

// --- GET action=recordings ---
if ($action === 'recordings') {
    $where = ["updated_at >= {$sinceSql}", "events_count > 0"];
    $params = [];
    if ($filterBranch) {
        $where[] = "branch_id = :branch_id";
        $params[':branch_id'] = $branchId;
    }
    if ($deviceFilter === 'mobile' || $deviceFilter === 'desktop') {
        $where[] = "device = :device";
        $params[':device'] = $deviceFilter;
    }
    $whereSql = implode(' AND ', $where);

    $stList = $pdo->prepare("
        SELECT session_id, visitor_id, branch_id, source, device, viewport_w, viewport_h,
               started_at, updated_at, duration_ms, events_count, clicks_count,
               max_scroll_pct, added_to_cart, completed_order
        FROM webview_session_recordings
        WHERE {$whereSql}
        ORDER BY updated_at DESC
        LIMIT 50
    ");
    $stList->execute($params);
    $recordings = array_map(fn($r) => [
        'sessionId'      => (string)$r['session_id'],
        'visitorId'      => (string)$r['visitor_id'],
        'branchId'       => (string)$r['branch_id'],
        'source'         => (string)$r['source'],
        'device'         => (string)$r['device'],
        'viewportW'      => (int)$r['viewport_w'],
        'viewportH'      => (int)$r['viewport_h'],
        'startedAt'      => (string)$r['started_at'],
        'updatedAt'      => (string)$r['updated_at'],
        'durationMs'     => (int)$r['duration_ms'],
        'eventsCount'    => (int)$r['events_count'],
        'clicksCount'    => (int)$r['clicks_count'],
        'maxScrollPct'   => (int)$r['max_scroll_pct'],
        'addedToCart'    => (bool)$r['added_to_cart'],
        'completedOrder' => (bool)$r['completed_order'],
    ], $stList->fetchAll());

    sendResponse([
        'success'    => true,
        'recordings' => $recordings,
    ]);
}

// --- GET action=recording&sessionId=... ---
if ($action === 'recording') {
    $sid = sanitizeId((string)($_GET['sessionId'] ?? ''));
    if ($sid === '') {
        sendResponse(['success' => false, 'error' => 'sessionId requerido'], 400);
    }

    $stMeta = $pdo->prepare("
        SELECT session_id, visitor_id, branch_id, source, device, viewport_w, viewport_h,
               started_at, updated_at, duration_ms, events_count, clicks_count,
               max_scroll_pct, added_to_cart, completed_order
        FROM webview_session_recordings
        WHERE session_id = :sid
        LIMIT 1
    ");
    $stMeta->execute([':sid' => $sid]);
    $meta = $stMeta->fetch();
    if (!$meta) {
        sendResponse(['success' => false, 'error' => 'Grabación no encontrada'], 404);
    }

    $stChunks = $pdo->prepare("
        SELECT events_json
        FROM webview_session_chunks
        WHERE session_id = :sid
        ORDER BY chunk_index ASC
    ");
    $stChunks->execute([':sid' => $sid]);

    $allEvents = [];
    foreach ($stChunks->fetchAll() as $row) {
        $decoded = json_decode((string)$row['events_json'], true);
        if (is_array($decoded)) {
            foreach ($decoded as $ev) {
                $allEvents[] = $ev;
            }
        }
    }

    sendResponse([
        'success'   => true,
        'recording' => [
            'sessionId'      => (string)$meta['session_id'],
            'visitorId'      => (string)$meta['visitor_id'],
            'branchId'       => (string)$meta['branch_id'],
            'source'         => (string)$meta['source'],
            'device'         => (string)$meta['device'],
            'viewportW'      => (int)$meta['viewport_w'],
            'viewportH'      => (int)$meta['viewport_h'],
            'startedAt'      => (string)$meta['started_at'],
            'updatedAt'      => (string)$meta['updated_at'],
            'durationMs'     => (int)$meta['duration_ms'],
            'eventsCount'    => count($allEvents),
            'clicksCount'    => (int)$meta['clicks_count'],
            'maxScrollPct'   => (int)$meta['max_scroll_pct'],
            'addedToCart'    => (bool)$meta['added_to_cart'],
            'completedOrder' => (bool)$meta['completed_order'],
        ],
        'events'    => $allEvents,
    ]);
}

sendResponse(['success' => false, 'error' => 'Acción GET no soportada'], 400);
