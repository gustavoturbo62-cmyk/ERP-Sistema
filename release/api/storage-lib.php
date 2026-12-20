<?php
/**
 * Utilidades compartidas: almacenamiento clave/valor en MySQL + tokens de administrador.
 */

// Claves que se sincronizan con el servidor (el resto se queda solo en el navegador)
const KH_SYNC_KEYS = [
    'gastro_erp_settings_v3',
    'gastro_erp_rbac_v3',
    'gastro_erp_hr_v1',
    'gastro_erp_audit_v1',
    'gastro_erp_complaints_v1',
    'kh_store_builder_v2',
    'kh_kiosk_builder_v1',
    'kh_catalog_products',
    'kh_product_categories_v1',
    'kh_product_option_templates_v1',
    'kh_erp_benefits_v1',
    'kh_floor_tables_v1',
    'kh_floor_plan_fixtures_v1',
    'kh_floor_zones_v1',
    'kh_orders_list',
    'kh_pos_held_orders_v1',
    'kh_public_reservations_v1',
    'kh_reservation_settings_v1',
    'kh_sunat_invoices_v1',
    'kh_customers_crm_v1',
    'kh_store_customer_accounts_v1',
    'gastro_delivery_fuel_v1',
    'kh_driver_fleet_v1',
    'gastro_erp_finance_expenses_v1',
    'gastro_erp_cash_closings_v1',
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
    'kh_media_gallery_v1',
    'kh_label_config_v1',
    'kh_marketing_automations_v1',
    'kh_whatsapp_config_v1',
    'kh_agent_flows_v1',
    'kh_whatsapp_conversations_v1',
    'kh_whatsapp_logs_v1',
    'kh_inbox_tags_v1',
    'kh_inbox_quick_replies_v1',
    'kh_inbox_notes_v1',
    'kh_inbox_ops_config_v1',
    'gastro_loyalty_v1',
    'kh_facturalo_api_config_v1',
    'kh_reniec_api_config',
    'gastro_mapbox_settings_v1',
    'gastro_google_maps_settings_v1',
];

// Claves que terminales operativas y tienda pueden LEER (ajustes siempre sanitizado sin claves ni PINs)
// Nota de seguridad: kh_store_customer_accounts_v1 y kh_customers_crm_v1 requieren sesión ERP (x-erp-token);
// los clientes de tienda acceden solo a su propia cuenta autenticada vía /api/customer-auth.php.
const KH_PUBLIC_READ_KEYS = [
    'gastro_erp_settings_v3',
    'kh_store_builder_v2',
    'kh_kiosk_builder_v1',
    'kh_catalog_products',
    'kh_product_categories_v1',
    'kh_product_option_templates_v1',
    'kh_erp_benefits_v1',
    'kh_orders_list',
    'kh_floor_tables_v1',
    'kh_floor_plan_fixtures_v1',
    'kh_floor_zones_v1',
    'kh_public_reservations_v1',
    'kh_reservation_settings_v1',
    'gastro_erp_complaints_v1',
    'gastro_erp_hr_v1',
    'gastro_mapbox_settings_v1',
    'gastro_google_maps_settings_v1',
];

// Claves operativas que tienda, KDS, Delivery, Reservas y Libro de Reclamaciones pueden actualizar sin bloqueo 401
// Nota: el plano de mesas (kh_floor_tables_v1, kh_floor_plan_fixtures_v1, kh_floor_zones_v1) es solo lectura pública
// y requiere sesión ERP autenticada para escritura, evitando que un navegador sin sesión o tras recarga/actualización
// sobrescriba el plano con datos semilla por defecto.
const KH_PUBLIC_WRITE_KEYS = [
    'kh_orders_list',
    'kh_customers_crm_v1',
    'kh_public_reservations_v1',
    'gastro_erp_complaints_v1',
    'gastro_erp_hr_v1',
];

const KH_SETTINGS_KEY = 'gastro_erp_settings_v3';
const KH_RBAC_KEY = 'gastro_erp_rbac_v3';
const KH_SESSION_COOKIE = 'kh_erp_session';
const KH_TOKEN_TTL = 60 * 60 * 12; // 12 horas

function kvInit(PDO $pdo): void {
    static $initialized = false;
    if ($initialized) return;
    $initialized = true;

    // Evitar ejecutar CREATE TABLE + SHOW COLUMNS en cada petición PHP (genera metadata locks en hora pico)
    $dbKey = defined('DB_NAME') ? (string)DB_NAME : 'default';
    $flagFile = rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'kh_schema_kv_v1_' . md5($dbKey) . '.ok';
    if (@is_file($flagFile)) {
        return;
    }

    $pdo->exec("CREATE TABLE IF NOT EXISTS kv_storage (
        k VARCHAR(190) NOT NULL,
        v LONGTEXT NOT NULL,
        rev BIGINT UNSIGNED NOT NULL DEFAULT 1,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (k)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

    // Migración no destructiva: agregar columna rev si la tabla ya existía sin ella
    try {
        $colCheck = $pdo->query("SHOW COLUMNS FROM kv_storage LIKE 'rev'");
        if (!$colCheck || $colCheck->fetch() === false) {
            $pdo->exec("ALTER TABLE kv_storage ADD COLUMN rev BIGINT UNSIGNED NOT NULL DEFAULT 1 AFTER v");
        }
    } catch (Throwable $e) {
        // Ignorar si ya existe o sin permisos de ALTER
    }

    @file_put_contents($flagFile, (string)time());
}

function kvInitBackups(PDO $pdo): void {
    $pdo->exec("CREATE TABLE IF NOT EXISTS kv_storage_backups (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        label VARCHAR(120) NOT NULL,
        build_id VARCHAR(64) DEFAULT '',
        keys_count INT UNSIGNED NOT NULL DEFAULT 0,
        payload LONGTEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_kv_backups_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
}

function kvGet(PDO $pdo, string $key): ?string {
    $st = $pdo->prepare("SELECT v FROM kv_storage WHERE k = :k");
    $st->execute([':k' => $key]);
    $v = $st->fetchColumn();
    return $v === false ? null : (string)$v;
}

function kvGetMeta(PDO $pdo, string $key): ?array {
    try {
        $st = $pdo->prepare("SELECT v, rev, updated_at FROM kv_storage WHERE k = :k");
        $st->execute([':k' => $key]);
        $row = $st->fetch();
        if (!$row) return null;
        return [
            'v'          => (string)$row['v'],
            'rev'        => (int)($row['rev'] ?? 1),
            'updated_at' => (string)($row['updated_at'] ?? ''),
        ];
    } catch (Throwable $e) {
        $v = kvGet($pdo, $key);
        return $v === null ? null : ['v' => $v, 'rev' => 1, 'updated_at' => ''];
    }
}

function kvSet(PDO $pdo, string $key, string $value): int {
    try {
        $st = $pdo->prepare("INSERT INTO kv_storage (k, v, rev) VALUES (:k, :v, 1) ON DUPLICATE KEY UPDATE v = VALUES(v), rev = rev + 1");
        $st->execute([':k' => $key, ':v' => $value]);
        $revSt = $pdo->prepare("SELECT rev FROM kv_storage WHERE k = :k");
        $revSt->execute([':k' => $key]);
        $rev = $revSt->fetchColumn();
        return $rev === false ? 1 : (int)$rev;
    } catch (Throwable $e) {
        $st = $pdo->prepare("INSERT INTO kv_storage (k, v) VALUES (:k, :v) ON DUPLICATE KEY UPDATE v = VALUES(v)");
        $st->execute([':k' => $key, ':v' => $value]);
        return 1;
    }
}

function kvCreateBackup(PDO $pdo, string $label, string $buildId = ''): array {
    kvInit($pdo);
    kvInitBackups($pdo);

    $rows = $pdo->query("SELECT k, v, rev, updated_at FROM kv_storage ORDER BY k")->fetchAll();
    $snapshot = [];
    foreach ($rows as $r) {
        $snapshot[(string)$r['k']] = [
            'v'          => (string)$r['v'],
            'rev'        => (int)($r['rev'] ?? 1),
            'updated_at' => (string)($r['updated_at'] ?? ''),
        ];
    }

    $payload = json_encode($snapshot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '{}';
    $keysCount = count($snapshot);
    $st = $pdo->prepare("INSERT INTO kv_storage_backups (label, build_id, keys_count, payload) VALUES (:label, :build_id, :keys_count, :payload)");
    $st->execute([
        ':label'      => substr($label, 0, 120),
        ':build_id'   => substr($buildId, 0, 64),
        ':keys_count' => $keysCount,
        ':payload'    => $payload,
    ]);
    $backupId = (int)$pdo->lastInsertId();

    // Conservar los últimos 15 respaldos para no inflar la base de datos
    try {
        $pdo->exec("DELETE FROM kv_storage_backups WHERE id NOT IN (SELECT id FROM (SELECT id FROM kv_storage_backups ORDER BY id DESC LIMIT 15) t)");
    } catch (Throwable $e) {
        // Ignorar si la limpieza falla
    }

    return [
        'id'         => $backupId,
        'label'      => $label,
        'build_id'   => $buildId,
        'keys_count' => $keysCount,
        'created_at' => gmdate('c'),
    ];
}

function kvListBackups(PDO $pdo, int $limit = 15): array {
    kvInit($pdo);
    kvInitBackups($pdo);
    $safeLimit = max(1, min(50, $limit));
    $st = $pdo->prepare("SELECT id, label, build_id, keys_count, OCTET_LENGTH(payload) AS size_bytes, created_at FROM kv_storage_backups ORDER BY id DESC LIMIT :lim");
    $st->bindValue(':lim', $safeLimit, PDO::PARAM_INT);
    $st->execute();
    $rows = $st->fetchAll();
    $list = [];
    foreach ($rows as $r) {
        $list[] = [
            'id'         => (int)$r['id'],
            'label'      => (string)$r['label'],
            'build_id'   => (string)($r['build_id'] ?? ''),
            'keys_count' => (int)($r['keys_count'] ?? 0),
            'size_bytes' => (int)($r['size_bytes'] ?? 0),
            'created_at' => (string)($r['created_at'] ?? ''),
        ];
    }
    return $list;
}

function kvGetBackupById(PDO $pdo, int $backupId): ?array {
    kvInit($pdo);
    kvInitBackups($pdo);
    $st = $pdo->prepare("SELECT id, label, build_id, keys_count, payload, created_at FROM kv_storage_backups WHERE id = :id LIMIT 1");
    $st->execute([':id' => $backupId]);
    $row = $st->fetch();
    if (!$row) {
        return null;
    }
    $decoded = json_decode((string)$row['payload'], true);
    return [
        'id'         => (int)$row['id'],
        'label'      => (string)$row['label'],
        'build_id'   => (string)($row['build_id'] ?? ''),
        'keys_count' => (int)($row['keys_count'] ?? 0),
        'created_at' => (string)($row['created_at'] ?? ''),
        'snapshot'   => is_array($decoded) ? $decoded : [],
    ];
}

function kvExportLiveSnapshot(PDO $pdo): array {
    kvInit($pdo);
    $rows = $pdo->query("SELECT k, v, rev, updated_at FROM kv_storage ORDER BY k")->fetchAll();
    $snapshot = [];
    foreach ($rows as $r) {
        $snapshot[(string)$r['k']] = [
            'v'          => (string)$r['v'],
            'rev'        => (int)($r['rev'] ?? 1),
            'updated_at' => (string)($r['updated_at'] ?? ''),
        ];
    }
    return $snapshot;
}

function kvRestoreBackupSnapshot(PDO $pdo, array $snapshot, string $currentBuildId = ''): array {
    kvInit($pdo);
    kvInitBackups($pdo);

    // Normalizar y validar claves antes de tocar kv_storage
    $normalized = [];
    foreach ($snapshot as $key => $entry) {
        $k = is_string($key) ? $key : '';
        if (!validKey($k)) {
            continue;
        }
        $val = null;
        if (is_array($entry) && array_key_exists('v', $entry)) {
            $rawV = $entry['v'];
            $val = is_string($rawV) ? $rawV : (json_encode($rawV, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '');
        } elseif (is_string($entry)) {
            $val = $entry;
        } elseif (is_array($entry) || is_object($entry)) {
            $val = json_encode($entry, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '';
        }
        if ($val !== null) {
            $normalized[$k] = $val;
        }
    }

    if (empty($normalized)) {
        throw new RuntimeException('La copia de seguridad no contiene claves válidas para restaurar.');
    }

    // Crear respaldo automático de seguridad antes de sobrescribir datos
    $safetyBackup = kvCreateBackup($pdo, 'pre-restore', $currentBuildId);

    $pdo->beginTransaction();
    try {
        $restoredCount = 0;
        foreach ($normalized as $k => $v) {
            kvSet($pdo, $k, $v);
            $restoredCount++;
        }
        $pdo->commit();
        return [
            'restored_keys' => $restoredCount,
            'safety_backup' => $safetyBackup,
        ];
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}

function kvDeleteBackup(PDO $pdo, int $backupId): bool {
    kvInitBackups($pdo);
    $st = $pdo->prepare("DELETE FROM kv_storage_backups WHERE id = :id");
    $st->execute([':id' => $backupId]);
    return $st->rowCount() > 0;
}

function kvDelete(PDO $pdo, string $key): void {
    $st = $pdo->prepare("DELETE FROM kv_storage WHERE k = :k");
    $st->execute([':k' => $key]);
}

function validKey(?string $key): bool {
    return $key !== null && preg_match('/^[A-Za-z0-9_\-]{1,120}$/', $key) === 1;
}

/** Quita de los ajustes todo dato sensible antes de entregarlos a visitantes anónimos. */
function sanitizeSettingsForPublic(string $json): string {
    $data = json_decode($json, true);
    if (!is_array($data)) return $json;
    unset($data['users'], $data['driveConfig'], $data['geminiConfig']);
    if (isset($data['companyInfo']) && is_array($data['companyInfo'])) {
        if (isset($data['companyInfo']['culqiConfig']) && is_array($data['companyInfo']['culqiConfig'])) {
            unset(
                $data['companyInfo']['culqiConfig']['secretKey'],
                $data['companyInfo']['culqiConfig']['testSecretKey'],
                $data['companyInfo']['culqiConfig']['liveSecretKey'],
                $data['companyInfo']['culqiConfig']['webhookSecret']
            );
        }
        if (isset($data['companyInfo']['facturaloConfig']) && is_array($data['companyInfo']['facturaloConfig'])) {
            unset(
                $data['companyInfo']['facturaloConfig']['apiToken'],
                $data['companyInfo']['facturaloConfig']['secretKey'],
                $data['companyInfo']['facturaloConfig']['testSecretKey'],
                $data['companyInfo']['facturaloConfig']['liveSecretKey'],
                $data['companyInfo']['facturaloConfig']['multiCompanyToken'],
                $data['companyInfo']['facturaloConfig']['token']
            );
        }
    }
    if (isset($data['customization']) && is_array($data['customization']) && isset($data['customization']['securityConfig']) && is_array($data['customization']['securityConfig'])) {
        // Nunca exponer la ruta personalizada del panel ERP ni el subdominio interno a visitantes anónimos
        unset(
            $data['customization']['securityConfig']['adminPath'],
            $data['customization']['securityConfig']['adminSubdomain'],
            $data['customization']['securityConfig']['cloudflareAccessTeamDomain']
        );
    }
    $data['__public'] = true;
    return json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

function sanitizeHrForPublic(string $json): string {
    $data = json_decode($json, true);
    if (!is_array($data)) return $json;
    $publicPayload = [
        'jobPostings' => isset($data['jobPostings']) && is_array($data['jobPostings'])
            ? $data['jobPostings']
            : [],
        '__public' => true,
    ];
    return json_encode($publicPayload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '{}';
}

/**
 * Oculta PII (teléfono, dirección, email, DNI) de pedidos a visitantes anónimos sin sesión ERP.
 * Mantiene campos operativos necesarios para tracking público y enlace /pagar/:orderId.
 */
function sanitizeOrdersForPublic(string $json): string {
    $orders = json_decode($json, true);
    if (!is_array($orders)) return $json;
    foreach ($orders as &$ord) {
        if (!is_array($ord)) continue;
        if (!empty($ord['customerPhone'])) {
            $d = preg_replace('/\D+/', '', (string)$ord['customerPhone']);
            $ord['customerPhone'] = strlen($d) >= 4 ? ('***' . substr($d, -3)) : '';
        }
        if (!empty($ord['deliveryAddress'])) {
            $ord['deliveryAddress'] = '';
        }
        if (!empty($ord['customerEmail'])) {
            $ord['customerEmail'] = '';
        }
        if (!empty($ord['customerDni'])) {
            $ord['customerDni'] = '';
        }
        if (!empty($ord['deliveryReference'])) {
            $ord['deliveryReference'] = '';
        }
    }
    unset($ord);
    return json_encode($orders, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '[]';
}

/** Registra una referencia de pago real verificada en servidor (Culqi/Yape) para impedir pagos falsificados. */
function khRecordVerifiedPayment(PDO $pdo, string $reference, int $amountCents): void {
    if ($reference === '' || $amountCents <= 0) return;
    $raw = kvGet($pdo, 'kh_verified_payments_v1');
    $list = $raw ? json_decode($raw, true) : [];
    if (!is_array($list)) $list = [];
    $list[$reference] = [
        'amountCents' => $amountCents,
        'ts'          => time(),
    ];
    // Conservar solo pagos verificados de los últimos 7 días (máx. 500)
    $cutoff = time() - (86400 * 7);
    foreach ($list as $ref => $meta) {
        if (!is_array($meta) || (int)($meta['ts'] ?? 0) < $cutoff) {
            unset($list[$ref]);
        }
    }
    if (count($list) > 500) {
        $list = array_slice($list, -500, 500, true);
    }
    kvSet($pdo, 'kh_verified_payments_v1', json_encode($list, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
}

/** Verifica si una referencia de pago fue realmente cobrada por el servidor PHP. */
function khIsVerifiedPayment(PDO $pdo, string $reference, float $expectedTotalSoles = 0.0): bool {
    if ($reference === '') return false;
    $raw = kvGet($pdo, 'kh_verified_payments_v1');
    $list = $raw ? json_decode($raw, true) : [];
    if (!is_array($list) || !isset($list[$reference]) || !is_array($list[$reference])) return false;
    $paidCents = (int)($list[$reference]['amountCents'] ?? 0);
    if ($paidCents <= 0) return false;
    if ($expectedTotalSoles > 0) {
        $expectedCents = (int)round($expectedTotalSoles * 100);
        // Tolerancia de S/ 0.10 por redondeos
        if ($paidCents + 10 < $expectedCents) return false;
    }
    return true;
}

/**
 * Recalcula precios y cantidades de un pedido público contra el catálogo real del servidor (`kh_catalog_products`).
 * Evita manipulación de precios (ej. S/ 0.00), cantidades negativas (-1) o descuentos ilimitados desde el navegador.
 */
function khValidatePublicOrderPricing(PDO $pdo, array $items, float $clientDeliveryFee = 0.0, float $clientDiscount = 0.0): array {
    $catalogRaw = kvGet($pdo, 'kh_catalog_products');
    $catalog = $catalogRaw ? json_decode($catalogRaw, true) : [];
    $catalogMap = [];
    if (is_array($catalog)) {
        foreach ($catalog as $prod) {
            if (is_array($prod) && !empty($prod['id'])) {
                $catalogMap[(string)$prod['id']] = $prod;
            }
        }
    }

    $sanitizedItems = [];
    $subtotal = 0.0;
    foreach (array_slice($items, 0, 100) as $it) {
        if (!is_array($it)) continue;
        $qty = (int)($it['quantity'] ?? 1);
        if ($qty < 1) $qty = 1;
        if ($qty > 50) $qty = 50;

        $prodId = (string)($it['productId'] ?? $it['id'] ?? 'prod-0');
        $clientUnit = max(0.0, (float)($it['unitPrice'] ?? $it['price'] ?? 0));

        // Calcular precio mínimo autoritativo desde el catálogo del servidor
        $minCatalogPrice = 0.0;
        if (isset($catalogMap[$prodId])) {
            $p = $catalogMap[$prodId];
            $candidates = [];
            if (isset($p['price']) && is_numeric($p['price']) && (float)$p['price'] > 0) {
                $candidates[] = (float)$p['price'];
            }
            if (isset($p['promoPrice']) && is_numeric($p['promoPrice']) && (float)$p['promoPrice'] > 0) {
                $candidates[] = (float)$p['promoPrice'];
            }
            if (!empty($p['sizes']) && is_array($p['sizes'])) {
                foreach ($p['sizes'] as $sz) {
                    if (is_array($sz) && isset($sz['price']) && is_numeric($sz['price']) && (float)$sz['price'] > 0) {
                        $candidates[] = (float)$sz['price'];
                    }
                }
            }
            if (!empty($candidates)) {
                $minCatalogPrice = min($candidates);
            }
        }

        $unitPrice = max($clientUnit, $minCatalogPrice);
        $lineTotal = round($unitPrice * $qty, 2);
        $subtotal += $lineTotal;

        $it['quantity'] = $qty;
        $it['unitPrice'] = round($unitPrice, 2);
        $it['price'] = round($unitPrice, 2);
        $it['totalPrice'] = $lineTotal;
        $sanitizedItems[] = $it;
    }

    $subtotal = round($subtotal, 2);
    $deliveryFee = max(0.0, round($clientDeliveryFee, 2));
    // Tope de seguridad para descuentos no validados en servidor (nunca permitir totales negativos ni descuento > subtotal)
    $discount = max(0.0, min(round($clientDiscount, 2), $subtotal));
    $total = round(max(0.0, $subtotal + $deliveryFee - $discount), 2);

    return [
        'items'       => $sanitizedItems,
        'subtotal'    => $subtotal,
        'deliveryFee' => $deliveryFee,
        'discount'    => $discount,
        'total'       => $total,
    ];
}

// ----------------------------- Tokens -----------------------------

function tokenSecret(): string {
    if (defined('TOKEN_SECRET') && TOKEN_SECRET !== '') {
        return (string)TOKEN_SECRET;
    }
    $envSecret = getenv('TOKEN_SECRET');
    if ($envSecret !== false && $envSecret !== '') {
        return $envSecret;
    }
    $secretFile = __DIR__ . '/.token_secret.php';
    if (is_file($secretFile)) {
        $loaded = @include $secretFile;
        if (is_string($loaded) && strlen($loaded) >= 32) {
            return $loaded;
        }
    }
    $generated = bin2hex(random_bytes(32));
    if (@file_put_contents($secretFile, "<?php\nreturn " . var_export($generated, true) . ";\n", LOCK_EX) === false) {
        // Sin permiso de escritura: secreto estable derivado de las credenciales de BD (evita tokens que nunca validan)
        $seed = (defined('DB_NAME') ? DB_NAME : '') . '|' . (defined('DB_USER') ? DB_USER : '') . '|' . (defined('DB_PASS') ? DB_PASS : '');
        if ($seed !== '||') return hash_hmac('sha256', 'gastro-token-v1', $seed);
    }
    return $generated;
}

function b64u(string $s): string {
    return rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
}

function b64uDecode(string $s): string {
    return (string)base64_decode(strtr($s, '-_', '+/'));
}

function createToken(string $userId, string $name, string $roleId = 'role-admin'): array {
    $exp = time() + KH_TOKEN_TTL;
    $payload = b64u(json_encode([
        'typ'    => 'staff',
        'uid'    => $userId,
        'name'   => $name,
        'roleId' => $roleId,
        'exp'    => $exp,
    ]));
    $sig = b64u(hash_hmac('sha256', $payload, tokenSecret(), true));
    return ['token' => $payload . '.' . $sig, 'expires' => $exp];
}

function isHttpsRequest(): bool {
    if (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') {
        return true;
    }
    if (!empty($_SERVER['HTTP_X_FORWARDED_PROTO']) && strtolower((string)$_SERVER['HTTP_X_FORWARDED_PROTO']) === 'https') {
        return true;
    }
    if (!empty($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443) {
        return true;
    }
    return false;
}

function setErpSessionCookie(string $token, int $expires): void {
    $isSecure = isHttpsRequest();
    setcookie(KH_SESSION_COOKIE, $token, [
        'expires'  => $expires,
        'path'     => '/',
        'secure'   => $isSecure,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
}

function clearErpSessionCookie(): void {
    $isSecure = isHttpsRequest();
    setcookie(KH_SESSION_COOKIE, '', [
        'expires'  => time() - 3600,
        'path'     => '/',
        'secure'   => $isSecure,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
}

function requestToken(): string {
    if (!empty($_COOKIE[KH_SESSION_COOKIE]) && is_string($_COOKIE[KH_SESSION_COOKIE])) {
        $cookieTok = trim($_COOKIE[KH_SESSION_COOKIE]);
        if ($cookieTok !== '') {
            return $cookieTok;
        }
    }
    if (!empty($_SERVER['HTTP_X_ERP_TOKEN'])) {
        return trim((string)$_SERVER['HTTP_X_ERP_TOKEN']);
    }
    if (!empty($_SERVER['REDIRECT_HTTP_X_ERP_TOKEN'])) {
        return trim((string)$_SERVER['REDIRECT_HTTP_X_ERP_TOKEN']);
    }
    if (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $hk => $hv) {
                if (strtolower((string)$hk) === 'x-erp-token' && trim((string)$hv) !== '') {
                    return trim((string)$hv);
                }
            }
        }
    }
    return '';
}

function khNormalizeAdminPath(string $raw): string {
    $trimmed = strtolower(trim($raw));
    $trimmed = preg_replace('/[^a-z0-9\/_-]/', '', $trimmed) ?? '';
    $trimmed = '/' . trim($trimmed, '/');
    if ($trimmed === '/' || strlen($trimmed) < 2) {
        return '/admin';
    }
    $reserved = ['/api', '/assets', '/producto', '/p', '/trabaja', '/reservas', '/pagar', '/kiosk', '/inbox', '/install', '/webview', '/realtime', '/uploads'];
    foreach ($reserved as $prefix) {
        if ($trimmed === $prefix || strpos($trimmed, $prefix . '/') === 0) {
            return '/admin';
        }
    }
    return $trimmed;
}

function khGetSecurityConfig(PDO $pdo): array {
    $defaults = [
        'adminPath'                  => '/admin',
        'blockDefaultAdminPath'      => false,
        'adminSubdomain'             => '',
        'restrictAdminToSubdomain'   => false,
        'requireAdminTotp'           => false,
        'loginMaxAttempts'           => 5,
        'loginLockoutMinutes'        => 15,
        'cloudflareAccessEnabled'    => false,
        'cloudflareAccessTeamDomain' => '',
    ];

    // Permitir sobrescritura vía variable de entorno ADMIN_PATH si se definió en el servidor
    $envAdminPath = getenv('ERP_ADMIN_PATH');
    if (is_string($envAdminPath) && trim($envAdminPath) !== '') {
        $defaults['adminPath'] = khNormalizeAdminPath($envAdminPath);
    }

    try {
        $raw = kvGet($pdo, KH_SETTINGS_KEY);
        if ($raw !== null) {
            $parsed = json_decode($raw, true);
            $sec = is_array($parsed) && isset($parsed['customization']['securityConfig']) && is_array($parsed['customization']['securityConfig'])
                ? $parsed['customization']['securityConfig']
                : [];
            if (!empty($sec['adminPath']) && is_string($sec['adminPath'])) {
                $defaults['adminPath'] = khNormalizeAdminPath($sec['adminPath']);
            }
            if (isset($sec['blockDefaultAdminPath'])) {
                $defaults['blockDefaultAdminPath'] = (bool)$sec['blockDefaultAdminPath'];
            }
            if (isset($sec['adminSubdomain']) && is_string($sec['adminSubdomain'])) {
                $defaults['adminSubdomain'] = strtolower(trim(preg_replace('/^https?:\/\//i', '', $sec['adminSubdomain'])));
                $defaults['adminSubdomain'] = rtrim($defaults['adminSubdomain'], '/');
            }
            if (isset($sec['restrictAdminToSubdomain'])) {
                $defaults['restrictAdminToSubdomain'] = (bool)$sec['restrictAdminToSubdomain'];
            }
            if (isset($sec['requireAdminTotp'])) {
                $defaults['requireAdminTotp'] = (bool)$sec['requireAdminTotp'];
            }
            if (isset($sec['loginMaxAttempts']) && is_numeric($sec['loginMaxAttempts'])) {
                $defaults['loginMaxAttempts'] = max(3, min(20, (int)$sec['loginMaxAttempts']));
            }
            if (isset($sec['loginLockoutMinutes']) && is_numeric($sec['loginLockoutMinutes'])) {
                $defaults['loginLockoutMinutes'] = max(1, min(120, (int)$sec['loginLockoutMinutes']));
            }
            if (isset($sec['cloudflareAccessEnabled'])) {
                $defaults['cloudflareAccessEnabled'] = (bool)$sec['cloudflareAccessEnabled'];
            }
            if (isset($sec['cloudflareAccessTeamDomain']) && is_string($sec['cloudflareAccessTeamDomain'])) {
                $defaults['cloudflareAccessTeamDomain'] = strtolower(trim($sec['cloudflareAccessTeamDomain']));
            }
        }
    } catch (Throwable $e) {
        // Usar defaults seguros si la tabla aún no está lista
    }

    return $defaults;
}

/** Decodifica Base32 RFC 4648 para verificación TOTP en servidor. */
function khBase32Decode(string $secret): string {
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $cleaned = strtoupper(preg_replace('/[^A-Z2-7]/i', '', $secret) ?? '');
    if ($cleaned === '') return '';
    $bits = '';
    $len = strlen($cleaned);
    for ($i = 0; $i < $len; $i++) {
        $idx = strpos($alphabet, $cleaned[$i]);
        if ($idx === false) continue;
        $bits .= str_pad(decbin($idx), 5, '0', STR_PAD_LEFT);
    }
    $bytes = '';
    $bitLen = strlen($bits);
    for ($i = 0; $i + 8 <= $bitLen; $i += 8) {
        $bytes .= chr(bindec(substr($bits, $i, 8)));
    }
    return $bytes;
}

/** Verifica código TOTP RFC 6238 (6 dígitos, 30s) con ventana de tolerancia +-1 paso. */
function khVerifyTotpCode(string $base32Secret, string $code, int $window = 1, int $stepSeconds = 30, int $digits = 6): bool {
    $cleanCode = preg_replace('/\D/', '', $code) ?? '';
    if (strlen($cleanCode) !== $digits) return false;
    $key = khBase32Decode($base32Secret);
    if ($key === '') return false;

    $currentStep = (int)floor(time() / $stepSeconds);
    for ($offset = -$window; $offset <= $window; $offset++) {
        $counter = $currentStep + $offset;
        if ($counter < 0) continue;
        $binCounter = pack('N*', 0) . pack('N*', $counter);
        $hash = hash_hmac('sha1', $binCounter, $key, true);
        $pos = ord($hash[19]) & 0x0f;
        $binary =
            ((ord($hash[$pos]) & 0x7f) << 24) |
            ((ord($hash[$pos + 1]) & 0xff) << 16) |
            ((ord($hash[$pos + 2]) & 0xff) << 8) |
            (ord($hash[$pos + 3]) & 0xff);
        $otp = str_pad((string)($binary % (10 ** $digits)), $digits, '0', STR_PAD_LEFT);
        if (hash_equals($otp, $cleanCode)) {
            return true;
        }
    }
    return false;
}

/** Devuelve el payload del token si es válido; null si no. */
function verifyToken(string $token): ?array {
    if ($token === '' || strpos($token, '.') === false) return null;
    [$payload, $sig] = explode('.', $token, 2);
    $expected = b64u(hash_hmac('sha256', $payload, tokenSecret(), true));
    if (!hash_equals($expected, $sig)) return null;
    $data = json_decode(b64uDecode($payload), true);
    if (!is_array($data) || !isset($data['exp']) || $data['exp'] < time()) return null;
    return $data;
}

/**
 * Verifica estrictamente que el token pertenezca a personal ERP autenticado.
 * Impide que tokens de clientes de tienda (role='customer') o OTP escalen privilegios.
 */
function verifyStaffToken(string $token): ?array {
    $data = verifyToken($token);
    if ($data === null) return null;
    if (($data['typ'] ?? '') !== 'staff') return null;
    if (($data['role'] ?? '') === 'customer') return null;
    if (trim((string)($data['roleId'] ?? '')) === '') return null;
    return $data;
}

/**
 * Muta una clave de `kv_storage` dentro de una transacción InnoDB con bloqueo `FOR UPDATE`
 * para eliminar condiciones de carrera (lost updates) en pedidos y conversaciones concurrentes.
 *
 * El mutador recibe (?string $currentValue) y debe devolver:
 *   ['save' => bool, 'value' => ?string, 'result' => mixed]
 */
function kvMutateAtomic(PDO $pdo, string $key, callable $mutator): array {
    kvInit($pdo);
    $startedTx = false;
    if (!$pdo->inTransaction()) {
        $pdo->beginTransaction();
        $startedTx = true;
    }
    try {
        $st = $pdo->prepare('SELECT v, rev FROM kv_storage WHERE k = :k FOR UPDATE');
        $st->execute([':k' => $key]);
        $row = $st->fetch();
        $currentVal = $row ? (string)$row['v'] : null;
        $currentRev = $row ? (int)$row['rev'] : 0;

        $outcome = $mutator($currentVal, $currentRev);
        $shouldSave = !empty($outcome['save']);
        $newVal = $outcome['value'] ?? null;
        $newRev = $currentRev;

        if ($shouldSave && is_string($newVal)) {
            $up = $pdo->prepare(
                'INSERT INTO kv_storage (k, v, rev) VALUES (:k, :v, 1)
                 ON DUPLICATE KEY UPDATE v = VALUES(v), rev = rev + 1'
            );
            $up->execute([':k' => $key, ':v' => $newVal]);
            $newRev = $row ? ($currentRev + 1) : 1;
        }

        if ($startedTx && $pdo->inTransaction()) {
            $pdo->commit();
        }
        return [
            'saved'  => $shouldSave,
            'rev'    => $newRev,
            'result' => $outcome['result'] ?? null,
        ];
    } catch (Throwable $e) {
        if ($startedTx && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}

// ----------------------------- Saneamiento de pedidos -----------------------------

/** Elimina recursivamente imagenes base64 pesadas (data:...) de un valor decodificado. */
function stripHeavyDataUris($value) {
    if (is_string($value)) {
        return (strncmp($value, 'data:', 5) === 0 && strlen($value) > 300) ? '' : $value;
    }
    if (is_array($value)) {
        foreach ($value as $k => $v) {
            $value[$k] = stripHeavyDataUris($v);
        }
    }
    return $value;
}

/** Devuelve el JSON de pedidos sin base64 pesado (o el original si ya esta limpio / no es JSON). */
function sanitizeOrdersJson(string $json): string {
    if (strpos($json, 'data:') === false) return $json;
    $arr = json_decode($json, true);
    if (!is_array($arr)) return $json;
    return json_encode(stripHeavyDataUris($arr), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

/** Devuelve mapa [clave => rev] para control optimista de versiones en el cliente. */
function kvGetAllRevs(PDO $pdo, array $keys): array {
    if (!$keys) return [];
    $in = implode(',', array_fill(0, count($keys), '?'));
    try {
        $st = $pdo->prepare("SELECT k, rev FROM kv_storage WHERE k IN ($in)");
        $st->execute(array_values($keys));
        $revs = [];
        foreach ($st->fetchAll() as $r) {
            $revs[(string)$r['k']] = (int)($r['rev'] ?? 1);
        }
        return $revs;
    } catch (Throwable $e) {
        return [];
    }
}

/** Huella barata (sin leer los valores) de las claves compartidas, para el latido de sincronizacion. */
function kvFingerprint(PDO $pdo, array $keys, bool $isAuth): string {
    if (!$keys) return md5('empty');
    $in = implode(',', array_fill(0, count($keys), '?'));
    try {
        $st = $pdo->prepare("SELECT k, rev, updated_at, LENGTH(v) AS n FROM kv_storage WHERE k IN ($in) ORDER BY k");
        $st->execute(array_values($keys));
        $acc = $isAuth ? 'a' : 'p';
        foreach ($st->fetchAll() as $r) {
            $acc .= '|' . $r['k'] . ':' . ($r['rev'] ?? 1) . ':' . $r['updated_at'] . ':' . $r['n'];
        }
        return md5($acc);
    } catch (Throwable $e) {
        $st = $pdo->prepare("SELECT k, updated_at, LENGTH(v) AS n FROM kv_storage WHERE k IN ($in) ORDER BY k");
        $st->execute(array_values($keys));
        $acc = $isAuth ? 'a' : 'p';
        foreach ($st->fetchAll() as $r) {
            $acc .= '|' . $r['k'] . ':' . $r['updated_at'] . ':' . $r['n'];
        }
        return md5($acc);
    }
}

/** Lee pedidos; si el valor guardado aun trae base64 pesado lo limpia y lo persiste (autocuracion unica). */
function kvGetOrdersClean(PDO $pdo): ?string {
    $v = kvGet($pdo, 'kh_orders_list');
    if ($v === null) return null;
    $clean = sanitizeOrdersJson($v);
    if (strlen($clean) < strlen($v)) {
        kvSet($pdo, 'kh_orders_list', $clean);
    }
    return $clean;
}
// ----------------------------- Imagenes base64 -> archivos -----------------------------

/** Convierte una imagen data:image/...;base64 en archivo /uploads/ y devuelve su URL (o el original si falla). */
function externalizeDataUri(string $value): string {
    if (strlen($value) < 2000 || strncmp($value, 'data:image/', 11) !== 0) return $value;
    if (!preg_match('#^data:image/(png|jpe?g|webp|gif);base64,(.+)$#s', $value, $m)) return $value;
    // Límite de 5 MB en binario decodificado (~6.8 MB base64)
    if (strlen($m[2]) > 7 * 1024 * 1024) return $value;
    $bin = base64_decode($m[2], true);
    if ($bin === false || $bin === '' || strlen($bin) > 5 * 1024 * 1024) return $value;

    // Validar magic bytes reales de imagen (evita guardar payloads arbitrarios con extensión .png/.jpg)
    $imgInfo = @getimagesizefromstring($bin);
    if (!is_array($imgInfo) || empty($imgInfo['mime'])) return $value;
    $mimeToExt = [
        'image/png'  => 'png',
        'image/jpeg' => 'jpg',
        'image/webp' => 'webp',
        'image/gif'  => 'gif',
    ];
    if (!isset($mimeToExt[$imgInfo['mime']])) return $value;
    $ext = $mimeToExt[$imgInfo['mime']];

    $dir = dirname(__DIR__) . '/uploads';
    if (!is_dir($dir) && !@mkdir($dir, 0755, true)) return $value;
    $name = 'kh-' . sha1($bin) . '.' . $ext;
    $path = $dir . '/' . $name;
    if (!file_exists($path) && @file_put_contents($path, $bin) === false) return $value;
    return '/uploads/' . $name;
}

function externalizeDataUris($value) {
    if (is_string($value)) return externalizeDataUri($value);
    if (is_array($value)) {
        foreach ($value as $k => $v) $value[$k] = externalizeDataUris($v);
    }
    return $value;
}

function externalizeJson(string $json): string {
    if (strpos($json, 'data:image/') === false) return $json;
    $arr = json_decode($json, true);
    if (!is_array($arr)) return $json;
    return json_encode(externalizeDataUris($arr), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

/** Lee una clave compartida; si trae imagenes base64 las externaliza y persiste (autocuracion unica). */
function kvGetClean(PDO $pdo, string $key): ?string {
    if ($key === 'kh_orders_list') return kvGetOrdersClean($pdo);
    $v = kvGet($pdo, $key);
    if ($v === null) return null;
    $clean = externalizeJson($v);
    if (strlen($clean) < strlen($v)) {
        kvSet($pdo, $key, $clean);
    }
    return $clean;
}

// ----------------------------- DESIGN.md Backend Contract (Tokens & API Errors) -----------------------------

function khValidHex($value, string $fallback): string {
    if (!is_string($value)) return $fallback;
    $v = trim($value);
    return preg_match('/^#[0-9a-fA-F]{6}$/', $v) ? strtolower($v) : $fallback;
}

/**
 * Sanitiza y valida el bloque `customization` de `gastro_erp_settings_v3`
 * para evitar que un color o enum malformado rompa la UI multisucursal vía SSE.
 */
function khSanitizeCustomizationTokens(array $cust): array {
    $hexDefaults = [
        'primaryColor'      => '#f97316',
        'accentColorLight'  => '#ea580c',
        'accentColorDark'   => '#f97316',
        'lightBgColor'      => '#f4f4f5',
        'lightSurfaceColor' => '#ffffff',
        'darkBgColor'       => '#09090b',
        'darkSurfaceColor'  => '#18181c',
    ];
    foreach ($hexDefaults as $field => $fallback) {
        if (array_key_exists($field, $cust) && $cust[$field] !== '' && $cust[$field] !== null) {
            $cust[$field] = khValidHex($cust[$field], $fallback);
        }
    }

    $enums = [
        'themePreference' => ['light', 'dark', 'system'],
        'contrastLevel'   => ['standard', 'high', 'ultra'],
        'borderRadius'    => ['sm', 'md', 'lg', 'full'],
        'systemScale'     => ['xs', 'sm', 'md', 'lg', 'xl'],
    ];
    foreach ($enums as $field => $allowed) {
        if (isset($cust[$field]) && !in_array($cust[$field], $allowed, true)) {
            $cust[$field] = $allowed[0];
        }
    }

    return $cust;
}

/**
 * Fuente única de verdad de tokens públicos de marca/tema para Favicon, OG, Wallet y Boot.
 */
function khBrandThemeTokens(PDO $pdo): array {
    $defaults = [
        'brandName'         => 'Khalessi Pizza',
        'themePreference'   => 'dark',
        'accentColorLight'  => '#ea580c',
        'accentColorDark'   => '#f97316',
        'lightBgColor'      => '#f5f0e8',
        'lightSurfaceColor' => '#fffdf9',
        'darkBgColor'       => '#120e0c',
        'darkSurfaceColor'  => '#1b1512',
        'contrastLevel'     => 'standard',
        'borderRadius'      => 'lg',
        'fontFamily'        => 'Inter',
        'favicon'           => '',
        'logoLight'         => '',
        'logoDark'          => '',
    ];

    try {
        $raw = kvGet($pdo, KH_SETTINGS_KEY);
        if (!$raw) return $defaults;
        $settings = json_decode($raw, true);
        if (!is_array($settings)) return $defaults;

        $cust = isset($settings['customization']) && is_array($settings['customization'])
            ? khSanitizeCustomizationTokens($settings['customization'])
            : [];
        $company = isset($settings['companyInfo']) && is_array($settings['companyInfo'])
            ? $settings['companyInfo']
            : [];

        $brandName = trim((string)($company['commercialName'] ?? $company['businessName'] ?? ''));
        if ($brandName !== '') $defaults['brandName'] = $brandName;

        $primary = khValidHex($cust['primaryColor'] ?? '', $defaults['accentColorDark']);
        $defaults['themePreference']   = (string)($cust['themePreference'] ?? $defaults['themePreference']);
        $defaults['accentColorLight']  = khValidHex($cust['accentColorLight'] ?? '', $primary);
        $defaults['accentColorDark']   = khValidHex($cust['accentColorDark'] ?? '', $primary);
        $defaults['lightBgColor']      = khValidHex($cust['lightBgColor'] ?? '', $defaults['lightBgColor']);
        $defaults['lightSurfaceColor'] = khValidHex($cust['lightSurfaceColor'] ?? '', $defaults['lightSurfaceColor']);
        $defaults['darkBgColor']       = khValidHex($cust['darkBgColor'] ?? '', $defaults['darkBgColor']);
        $defaults['darkSurfaceColor']  = khValidHex($cust['darkSurfaceColor'] ?? '', $defaults['darkSurfaceColor']);
        $defaults['contrastLevel']     = (string)($cust['contrastLevel'] ?? $defaults['contrastLevel']);
        $defaults['borderRadius']      = (string)($cust['borderRadius'] ?? $defaults['borderRadius']);
        $defaults['fontFamily']        = trim((string)($cust['fontFamily'] ?? '')) ?: $defaults['fontFamily'];
        $defaults['favicon']           = trim((string)($cust['favicon'] ?? $cust['storeHeaderLogo'] ?? ''));
        $defaults['logoLight']         = trim((string)($cust['logoLight'] ?? ''));
        $defaults['logoDark']          = trim((string)($cust['logoDark'] ?? ''));
    } catch (Throwable $e) {
        // Retorna defaults seguros si la tabla aún no existe
    }

    return $defaults;
}

/**
 * Respuesta de error estructurada (DESIGN.md §9.1) mapeable directo a ToastContainer / SystemNoticeModal.
 * Mantiene `error` por retrocompatibilidad con clientes existentes.
 */
function khApiError(
    string $code,
    string $message,
    int $httpStatus = 400,
    string $severity = 'error',
    array $fieldErrors = [],
    bool $retryable = false
): void {
    $payload = [
        'ok'        => false,
        'error'     => $message,
        'code'      => $code,
        'message'   => $message,
        'severity'  => in_array($severity, ['info', 'warning', 'error'], true) ? $severity : 'error',
        'retryable' => $retryable,
    ];
    if (!empty($fieldErrors)) {
        $payload['fieldErrors'] = $fieldErrors;
    }
    sendResponse($payload, $httpStatus);
}
