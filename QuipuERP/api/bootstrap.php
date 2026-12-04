<?php
declare(strict_types=1);

/**
 * QuipuERP Admin Backend — Bootstrap, Session, CSRF & JSON Storage Helpers
 * Zero-database cPanel architecture (PHP 7.4+ / 8.x)
 */

const QUIPU_ROOT = __DIR__ . '/..';
const QUIPU_DATA_DIR = QUIPU_ROOT . '/data';
const QUIPU_UPLOADS_DIR = QUIPU_ROOT . '/uploads';
const QUIPU_CONFIG_FILE = QUIPU_DATA_DIR . '/site-config.json';
const QUIPU_ADMIN_FILE = QUIPU_DATA_DIR . '/admin.json';

function quipuEnsureDirs(): void {
    if (!is_dir(QUIPU_DATA_DIR)) {
        @mkdir(QUIPU_DATA_DIR, 0755, true);
    }
    if (!is_dir(QUIPU_UPLOADS_DIR)) {
        @mkdir(QUIPU_UPLOADS_DIR, 0755, true);
    }
}

function quipuStartSession(): void {
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || ((int)($_SERVER['SERVER_PORT'] ?? 0) === 443)
        || (strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');

    session_name('QUIPU_ADMIN_SESS');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => $isHttps,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();

    // Auto-expire admin session after 60 minutes of inactivity
    $now = time();
    if (!empty($_SESSION['quipu_admin'])) {
        $last = (int)($_SESSION['quipu_last_activity'] ?? $now);
        if (($now - $last) > 3600) {
            $_SESSION = [];
            session_regenerate_id(true);
        } else {
            $_SESSION['quipu_last_activity'] = $now;
        }
    }

    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
}

function quipuDefaultConfig(): array {
    return [
        'og' => [
            'siteName' => 'QuipuERP',
            'pageTitle' => 'QuipuERP — Software operativo y marketing para restaurantes',
            'description' => 'QuipuERP centraliza POS, cocina KDS, facturación SUNAT, delivery, WhatsApp Bot y gestión de redes sociales para restaurantes y pizzerías desde S/ 290 al mes.',
            'ogTitle' => 'QuipuERP — Software operativo y marketing para restaurantes',
            'ogDescription' => 'Opera caja, cocina KDS, delivery y tienda online sin comisiones, o suma gestión de redes sociales en un mismo plan.',
            'ogImage' => 'share.jpg',
            'ogUrl' => '',
            'twitterCard' => 'summary_large_image',
        ],
        'texts' => [
            'brandTag' => 'v4',
            'heroEyebrow' => 'QuipuERP · POS, Cocina KDS, SUNAT y Redes en una sola plataforma',
            'heroTitle' => 'El sistema operativo para',
            'heroAccent' => 'restaurantes que escalan',
            'heroLead' => 'Unifica caja táctil, pantalla de cocina, delivery propio, tienda web sin comisiones y gestión de redes sociales. Puesta en marcha en 24 horas desde S/ 290/mes.',
            'ctaPrimary' => 'Solicitar cotización',
            'ctaSecondary' => 'Configurar mi plan',
            'modulesKicker' => 'Operación conectada',
            'modulesTitle' => 'Cada estación sincronizada al segundo',
            'modulesSubtitle' => 'Diseñado para velocidad real en hora punta: menos toques en caja, cero comandas perdidas y control exacto de insumos por sucursal.',
            'marketingKicker' => 'Crecimiento opcional',
            'marketingTitle' => 'Contrata solo QuipuERP o suma nuestro equipo de redes',
            'marketingSubtitle' => 'Conectamos contenido mensual, pauta geolocalizada y cupones directos a tu tienda online para medir ventas reales, no solo likes.',
            'plansKicker' => 'Planes transparentes',
            'plansTitle' => 'Arma tu plan QuipuERP a medida',
            'plansSubtitle' => 'Elige el tamaño de tu operación y decide si quieres sumar gestión de redes sociales o campañas pagadas. Precios referenciales en soles.',
            'quoteKicker' => 'Demo en vivo · 25 min',
            'quoteTitle' => 'Solicita tu cotización QuipuERP',
            'quoteSubtitle' => 'Respuesta el mismo día hábil con acceso a demo interactiva.',
            'footerTitle' => 'Lleva tu operación a QuipuERP',
            'footerSubtitle' => 'POS, cocina KDS, SUNAT, delivery y marketing en una sola base.',
            'whatsappNumber' => '',
            'contactEmail' => '',
        ],
        'plans' => [
            'erp' => [
                'local' => [
                    'name' => 'Local único',
                    'price' => 290,
                    'branches' => '1 sede',
                    'sub' => '1 sede · POS, KDS y web',
                    'items' => [
                        'POS táctil, mesas, división de cuentas y ticketera 80 mm',
                        'Cocina KDS con alertas SLA e inventario por receta',
                        'Tienda online 0% comisión y facturación electrónica SUNAT',
                    ],
                ],
                'crecimiento' => [
                    'name' => 'Crecimiento',
                    'price' => 490,
                    'branches' => 'Hasta 3 sedes',
                    'sub' => 'Hasta 3 sedes + Bot',
                    'items' => [
                        'Todo lo de Local único con catálogo y precios por sede',
                        'WhatsApp Bot de pedidos y bandeja omnicanal',
                        'Delivery con geocercas, app de motorizados y fidelización',
                    ],
                ],
                'cadena' => [
                    'name' => 'Cadena',
                    'price' => 890,
                    'branches' => 'Sedes ilimitadas',
                    'sub' => 'Sedes ilimitadas + APK',
                    'items' => [
                        'Todo lo de Crecimiento con consolidado financiero multisucursal',
                        'Kiosco de autoservicio, reservas online y portal RRHH',
                        'Permisos RBAC por rol y app operativa Android (APK)',
                    ],
                ],
            ],
            'marketing' => [
                'solo_erp' => [
                    'name' => 'Solo sistema QuipuERP',
                    'shortName' => 'Solo ERP',
                    'price' => 0,
                    'sub' => 'Sin gestión de redes',
                    'summary' => 'Tu equipo opera QuipuERP y gestiona sus propias redes.',
                    'items' => [
                        'Capacitación inicial y carga completa de tu carta digital',
                    ],
                ],
                'redes' => [
                    'name' => 'Con gestión de redes sociales',
                    'shortName' => 'ERP + Redes',
                    'price' => 650,
                    'sub' => '12 piezas + calendario',
                    'summary' => 'ERP + contenido mensual para Instagram, TikTok y Facebook.',
                    'items' => [
                        '12 piezas mensuales (Reels, fotos y calendario editorial)',
                        'Derivación directa de mensajes a tu tienda web o WhatsApp Bot',
                    ],
                ],
                'marketing_total' => [
                    'name' => 'Con marketing y redes completo',
                    'shortName' => 'Marketing total',
                    'price' => 1150,
                    'sub' => '16 piezas + Meta Ads',
                    'summary' => 'Contenido mensual más pauta geolocalizada enfocada en pedidos.',
                    'items' => [
                        '16 piezas mensuales + campañas Meta Ads y Google Ads por sede',
                        'Reporte mensual de ventas reales atribuidas en QuipuERP',
                    ],
                ],
            ],
        ],
    ];
}

function quipuMergePlanGroup(array $defaults, $incoming): array {
    $out = [];
    $in = is_array($incoming) ? $incoming : [];
    foreach ($defaults as $key => $def) {
        $src = is_array($in[$key] ?? null) ? $in[$key] : [];
        $merged = array_merge($def, $src);
        if (!is_array($merged['items'] ?? null)) {
            $merged['items'] = $def['items'];
        }
        $out[$key] = $merged;
    }
    return $out;
}

function quipuLoadConfig(): array {
    quipuEnsureDirs();
    $defaults = quipuDefaultConfig();
    if (!is_file(QUIPU_CONFIG_FILE)) {
        quipuWriteJson(QUIPU_CONFIG_FILE, $defaults);
        return $defaults;
    }
    $raw = @file_get_contents(QUIPU_CONFIG_FILE);
    $parsed = is_string($raw) ? json_decode($raw, true) : null;
    if (!is_array($parsed)) {
        return $defaults;
    }
    $parsedPlans = is_array($parsed['plans'] ?? null) ? $parsed['plans'] : [];
    return [
        'og' => array_merge($defaults['og'], is_array($parsed['og'] ?? null) ? $parsed['og'] : []),
        'texts' => array_merge($defaults['texts'], is_array($parsed['texts'] ?? null) ? $parsed['texts'] : []),
        'plans' => [
            'erp' => quipuMergePlanGroup($defaults['plans']['erp'], $parsedPlans['erp'] ?? []),
            'marketing' => quipuMergePlanGroup($defaults['plans']['marketing'], $parsedPlans['marketing'] ?? []),
        ],
    ];
}

function quipuLoadAdmin(): array {
    quipuEnsureDirs();
    if (!is_file(QUIPU_ADMIN_FILE)) {
        $initial = [
            'username' => 'admin',
            'passwordHash' => password_hash('QuipuAdmin2026!', PASSWORD_DEFAULT),
            'updatedAt' => gmdate('c'),
        ];
        quipuWriteJson(QUIPU_ADMIN_FILE, $initial);
        return $initial;
    }
    $raw = @file_get_contents(QUIPU_ADMIN_FILE);
    $parsed = is_string($raw) ? json_decode($raw, true) : null;
    if (!is_array($parsed) || empty($parsed['passwordHash'])) {
        $fallback = [
            'username' => 'admin',
            'passwordHash' => password_hash('QuipuAdmin2026!', PASSWORD_DEFAULT),
            'updatedAt' => gmdate('c'),
        ];
        quipuWriteJson(QUIPU_ADMIN_FILE, $fallback);
        return $fallback;
    }
    return $parsed;
}

function quipuWriteJson(string $path, array $data): bool {
    $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        return false;
    }
    $tmp = $path . '.tmp.' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, $json . "\n", LOCK_EX) === false) {
        @unlink($tmp);
        return false;
    }
    if (!@rename($tmp, $path)) {
        // Fallback for Windows/restrictive hosts where rename over existing fails
        $ok = @file_put_contents($path, $json . "\n", LOCK_EX) !== false;
        @unlink($tmp);
        return $ok;
    }
    return true;
}

function quipuClientIp(): string {
    $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
    return preg_replace('/[^0-9a-fA-F:.,]/', '', (string)$ip) ?: '0.0.0.0';
}

function quipuJsonHeader(): void {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');
}

function quipuApiOk(array $payload = [], int $status = 200): void {
    http_response_code($status);
    quipuJsonHeader();
    echo json_encode(array_merge(['ok' => true], $payload), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function quipuApiError(string $code, string $message, int $status = 400, string $severity = 'error'): void {
    http_response_code($status);
    quipuJsonHeader();
    echo json_encode([
        'ok' => false,
        'code' => $code,
        'message' => $message,
        'severity' => $severity,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function quipuIsAdmin(): bool {
    return !empty($_SESSION['quipu_admin']) && ($_SESSION['quipu_admin_user'] ?? '') === 'admin';
}

function quipuRequireAdmin(): void {
    if (!quipuIsAdmin()) {
        quipuApiError('UNAUTHORIZED', 'Acceso restringido solo al usuario admin.', 401, 'warning');
    }
    $token = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($_POST['csrf_token'] ?? '');
    if (!is_string($token) || !hash_equals($_SESSION['csrf_token'] ?? '', $token)) {
        quipuApiError('INVALID_CSRF', 'Sesión expirada. Recarga el panel e intenta de nuevo.', 403, 'warning');
    }
}

function quipuReadJsonBody(): array {
    $raw = file_get_contents('php://input');
    if (!is_string($raw) || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function quipuCleanText($value, int $maxLen = 300): string {
    if (!is_string($value)) {
        return '';
    }
    $clean = trim(strip_tags($value));
    $clean = preg_replace('/\s+/u', ' ', $clean) ?? $clean;
    if (function_exists('mb_substr')) {
        return mb_substr($clean, 0, $maxLen, 'UTF-8');
    }
    return substr($clean, 0, $maxLen);
}

function quipuCleanUrl($value): string {
    if (!is_string($value)) {
        return '';
    }
    $v = trim($value);
    if ($v === '') {
        return '';
    }
    if (preg_match('#^(https?://|uploads/|share\.jpg)#i', $v)) {
        return substr($v, 0, 500);
    }
    return '';
}

function quipuEsc(string $value): string {
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}
