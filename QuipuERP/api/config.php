<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
quipuStartSession();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    quipuApiOk(['config' => quipuLoadConfig()]);
}

if ($method !== 'POST') {
    quipuApiError('METHOD_NOT_ALLOWED', 'Método no permitido.', 405);
}

quipuRequireAdmin();

$body = quipuReadJsonBody();
$current = quipuLoadConfig();
$inOg = is_array($body['og'] ?? null) ? $body['og'] : [];
$inTexts = is_array($body['texts'] ?? null) ? $body['texts'] : [];
$inPlans = is_array($body['plans'] ?? null) ? $body['plans'] : [];

function quipuCleanItems($raw, array $fallback): array {
    if (is_string($raw)) {
        $raw = preg_split('/\r\n|\r|\n/', $raw) ?: [];
    }
    if (!is_array($raw)) {
        return $fallback;
    }
    $out = [];
    foreach ($raw as $line) {
        $c = quipuCleanText($line, 180);
        if ($c !== '') {
            $out[] = $c;
        }
        if (count($out) >= 8) {
            break;
        }
    }
    return count($out) > 0 ? $out : $fallback;
}

$nextErpPlans = [];
foreach ($current['plans']['erp'] as $k => $cur) {
    $src = is_array($inPlans['erp'][$k] ?? null) ? $inPlans['erp'][$k] : [];
    $price = isset($src['price']) ? max(0, min(99999, (int)$src['price'])) : (int)$cur['price'];
    $nextErpPlans[$k] = [
        'name' => quipuCleanText($src['name'] ?? $cur['name'], 48) ?: $cur['name'],
        'price' => $price,
        'branches' => quipuCleanText($src['branches'] ?? $cur['branches'], 40) ?: $cur['branches'],
        'sub' => quipuCleanText($src['sub'] ?? $cur['sub'], 80) ?: $cur['sub'],
        'items' => quipuCleanItems($src['items'] ?? null, $cur['items']),
    ];
}

$nextMktPlans = [];
foreach ($current['plans']['marketing'] as $k => $cur) {
    $src = is_array($inPlans['marketing'][$k] ?? null) ? $inPlans['marketing'][$k] : [];
    $price = isset($src['price']) ? max(0, min(99999, (int)$src['price'])) : (int)$cur['price'];
    $nextMktPlans[$k] = [
        'name' => quipuCleanText($src['name'] ?? $cur['name'], 64) ?: $cur['name'],
        'shortName' => quipuCleanText($src['shortName'] ?? $cur['shortName'], 32) ?: $cur['shortName'],
        'price' => $price,
        'sub' => quipuCleanText($src['sub'] ?? $cur['sub'], 80) ?: $cur['sub'],
        'summary' => quipuCleanText($src['summary'] ?? $cur['summary'], 180) ?: $cur['summary'],
        'items' => quipuCleanItems($src['items'] ?? null, $cur['items']),
    ];
}

$allowedCards = ['summary_large_image', 'summary'];
$twitterCard = (string)($inOg['twitterCard'] ?? $current['og']['twitterCard']);
if (!in_array($twitterCard, $allowedCards, true)) {
    $twitterCard = 'summary_large_image';
}

$next = [
    'og' => [
        'siteName' => quipuCleanText($inOg['siteName'] ?? $current['og']['siteName'], 80) ?: 'QuipuERP',
        'pageTitle' => quipuCleanText($inOg['pageTitle'] ?? $current['og']['pageTitle'], 140) ?: $current['og']['pageTitle'],
        'description' => quipuCleanText($inOg['description'] ?? $current['og']['description'], 320),
        'ogTitle' => quipuCleanText($inOg['ogTitle'] ?? $current['og']['ogTitle'], 140) ?: $current['og']['ogTitle'],
        'ogDescription' => quipuCleanText($inOg['ogDescription'] ?? $current['og']['ogDescription'], 320),
        'ogImage' => quipuCleanUrl($inOg['ogImage'] ?? $current['og']['ogImage']) ?: 'share.jpg',
        'ogUrl' => quipuCleanUrl($inOg['ogUrl'] ?? $current['og']['ogUrl']),
        'twitterCard' => $twitterCard,
    ],
    'texts' => [
        'brandTag' => quipuCleanText($inTexts['brandTag'] ?? $current['texts']['brandTag'], 16),
        'heroEyebrow' => quipuCleanText($inTexts['heroEyebrow'] ?? $current['texts']['heroEyebrow'], 140),
        'heroTitle' => quipuCleanText($inTexts['heroTitle'] ?? $current['texts']['heroTitle'], 100),
        'heroAccent' => quipuCleanText($inTexts['heroAccent'] ?? $current['texts']['heroAccent'], 100),
        'heroLead' => quipuCleanText($inTexts['heroLead'] ?? $current['texts']['heroLead'], 340),
        'ctaPrimary' => quipuCleanText($inTexts['ctaPrimary'] ?? $current['texts']['ctaPrimary'], 48) ?: 'Solicitar cotización',
        'ctaSecondary' => quipuCleanText($inTexts['ctaSecondary'] ?? $current['texts']['ctaSecondary'], 48) ?: 'Configurar mi plan',
        'modulesKicker' => quipuCleanText($inTexts['modulesKicker'] ?? $current['texts']['modulesKicker'], 60),
        'modulesTitle' => quipuCleanText($inTexts['modulesTitle'] ?? $current['texts']['modulesTitle'], 120),
        'modulesSubtitle' => quipuCleanText($inTexts['modulesSubtitle'] ?? $current['texts']['modulesSubtitle'], 280),
        'marketingKicker' => quipuCleanText($inTexts['marketingKicker'] ?? $current['texts']['marketingKicker'], 60),
        'marketingTitle' => quipuCleanText($inTexts['marketingTitle'] ?? $current['texts']['marketingTitle'], 120),
        'marketingSubtitle' => quipuCleanText($inTexts['marketingSubtitle'] ?? $current['texts']['marketingSubtitle'], 280),
        'plansKicker' => quipuCleanText($inTexts['plansKicker'] ?? $current['texts']['plansKicker'], 60),
        'plansTitle' => quipuCleanText($inTexts['plansTitle'] ?? $current['texts']['plansTitle'], 120),
        'plansSubtitle' => quipuCleanText($inTexts['plansSubtitle'] ?? $current['texts']['plansSubtitle'], 280),
        'quoteKicker' => quipuCleanText($inTexts['quoteKicker'] ?? $current['texts']['quoteKicker'], 60),
        'quoteTitle' => quipuCleanText($inTexts['quoteTitle'] ?? $current['texts']['quoteTitle'], 120),
        'quoteSubtitle' => quipuCleanText($inTexts['quoteSubtitle'] ?? $current['texts']['quoteSubtitle'], 220),
        'footerTitle' => quipuCleanText($inTexts['footerTitle'] ?? $current['texts']['footerTitle'], 120),
        'footerSubtitle' => quipuCleanText($inTexts['footerSubtitle'] ?? $current['texts']['footerSubtitle'], 220),
        'whatsappNumber' => preg_replace('/[^0-9+]/', '', (string)($inTexts['whatsappNumber'] ?? $current['texts']['whatsappNumber'])) ?? '',
        'contactEmail' => quipuCleanText($inTexts['contactEmail'] ?? $current['texts']['contactEmail'], 120),
    ],
    'plans' => [
        'erp' => $nextErpPlans,
        'marketing' => $nextMktPlans,
    ],
];

if (!quipuWriteJson(QUIPU_CONFIG_FILE, $next)) {
    quipuApiError('WRITE_FAILED', 'No se pudo guardar data/site-config.json. Verifica permisos de escritura en data/.', 500);
}

quipuApiOk([
    'config' => $next,
    'message' => 'Configuración guardada y publicada en vivo.',
]);
