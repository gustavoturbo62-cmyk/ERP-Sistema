<?php
/**
 * Endpoint público cacheable de tokens de marca/tema (DESIGN.md §9.1).
 * Alimenta PWA manifest, OG cards, Google Wallet y prehidratación sin FOUC.
 * GET /api/theme-tokens.php
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/storage-lib.php';

header('Cache-Control: public, max-age=60, stale-while-revalidate=120');

try {
    $pdo = getDbConnection();
    kvInit($pdo);
    $tokens = khBrandThemeTokens($pdo);
    sendResponse([
        'ok'     => true,
        'tokens' => $tokens,
    ]);
} catch (Throwable $e) {
    khApiError(
        'THEME_TOKENS_UNAVAILABLE',
        'No se pudieron cargar los tokens de marca en este momento.',
        503,
        'warning',
        [],
        true
    );
}
