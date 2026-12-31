<?php
/**
 * Caché estática atómica en disco para lecturas públicas masivas (scope=carta y scope=catalog).
 * Permite servir la tienda virtual y la carta WhatsApp con 0 consultas MySQL y soporte ETag / 304.
 */

const KH_PUBLIC_CACHE_SCOPES = ['carta', 'catalog'];

const KH_PUBLIC_CACHE_INVALIDATION_KEYS = [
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

function publicCacheDir(): string {
    return __DIR__ . DIRECTORY_SEPARATOR . 'cache';
}

function publicCachePaths(string $scope): array {
    $safe = preg_replace('/[^a-z0-9_-]/i', '', $scope);
    $dir = publicCacheDir();
    return [
        'dir'  => $dir,
        'json' => $dir . DIRECTORY_SEPARATOR . 'public_' . $safe . '.json',
        'etag' => $dir . DIRECTORY_SEPARATOR . 'public_' . $safe . '.etag',
    ];
}

function ensurePublicCacheDir(string $dir): bool {
    if (is_dir($dir)) {
        return is_writable($dir);
    }
    if (!@mkdir($dir, 0755, true) && !is_dir($dir)) {
        return false;
    }
    $htaccess = $dir . DIRECTORY_SEPARATOR . '.htaccess';
    if (!is_file($htaccess)) {
        @file_put_contents($htaccess, "Options -Indexes\n<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n");
    }
    return is_writable($dir);
}

/**
 * Intenta servir directamente el snapshot en disco para `carta` o `catalog`
 * sin abrir conexión a MySQL. Retorna true si ya envió respuesta y terminó.
 */
function tryServePublicCacheSnapshot(string $scope): bool {
    if (!in_array($scope, KH_PUBLIC_CACHE_SCOPES, true)) {
        return false;
    }
    $paths = publicCachePaths($scope);
    if (!is_file($paths['json']) || !is_file($paths['etag'])) {
        return false;
    }

    $etag = trim((string)@file_get_contents($paths['etag']));
    if ($etag === '') {
        return false;
    }

    // Seguridad: expirar snapshot si tiene más de 10 minutos para evitar desincronización si hubo edición directa en BD
    $mtime = @filemtime($paths['json']);
    if ($mtime === false || (time() - $mtime) > 600) {
        return false;
    }

    header('Content-Type: application/json; charset=UTF-8');
    header('X-Content-Hash: ' . $etag);
    header('ETag: "' . $etag . '"');
    header('X-Cache: HIT-DISK');

    if (isset($_GET['h']) && hash_equals($etag, (string)$_GET['h'])) {
        header('Cache-Control: no-store, no-cache, must-revalidate');
        echo '{"unchanged":true}';
        return true;
    }

    $ifNoneMatch = isset($_SERVER['HTTP_IF_NONE_MATCH']) ? trim((string)$_SERVER['HTTP_IF_NONE_MATCH']) : '';
    $normalizedIfNoneMatch = trim($ifNoneMatch, "\"' \t\r\n");
    if (strncmp($normalizedIfNoneMatch, 'W/', 2) === 0) {
        $normalizedIfNoneMatch = trim(substr($normalizedIfNoneMatch, 2), "\"' ");
    }
    if ($normalizedIfNoneMatch !== '' && hash_equals($etag, $normalizedIfNoneMatch)) {
        header('Cache-Control: public, max-age=15, stale-while-revalidate=30');
        http_response_code(304);
        return true;
    }

    $body = @file_get_contents($paths['json']);
    if ($body === false || $body === '') {
        return false;
    }

    header('Cache-Control: public, max-age=15, stale-while-revalidate=30');
    echo $body;
    return true;
}

/**
 * Escribe de forma atómica el snapshot JSON + ETag en disco.
 */
function writePublicCacheSnapshot(string $scope, string $etag, string $jsonBody): void {
    if (!in_array($scope, KH_PUBLIC_CACHE_SCOPES, true)) {
        return;
    }
    if ($etag === '' || $jsonBody === '') {
        return;
    }
    $paths = publicCachePaths($scope);
    if (!ensurePublicCacheDir($paths['dir'])) {
        return;
    }
    $suffix = '.' . getmypid() . '.' . mt_rand(1000, 9999) . '.tmp';
    $tmpJson = $paths['json'] . $suffix;
    $tmpEtag = $paths['etag'] . $suffix;

    if (@file_put_contents($tmpJson, $jsonBody, LOCK_EX) !== false) {
        @rename($tmpJson, $paths['json']);
    } else {
        @unlink($tmpJson);
    }
    if (@file_put_contents($tmpEtag, $etag, LOCK_EX) !== false) {
        @rename($tmpEtag, $paths['etag']);
    } else {
        @unlink($tmpEtag);
    }
}

/**
 * Invalida snapshots públicos cuando se modifica cualquier clave de catálogo, tienda o ajustes.
 */
function invalidatePublicCacheForKey(string $key): void {
    if (!in_array($key, KH_PUBLIC_CACHE_INVALIDATION_KEYS, true)) {
        return;
    }
    foreach (KH_PUBLIC_CACHE_SCOPES as $scope) {
        $paths = publicCachePaths($scope);
        if (is_file($paths['json'])) {
            @unlink($paths['json']);
        }
        if (is_file($paths['etag'])) {
            @unlink($paths['etag']);
        }
    }
}
