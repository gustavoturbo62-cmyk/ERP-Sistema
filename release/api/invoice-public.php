<?php
/**
 * Endpoint público de consulta de un único comprobante electrónico SUNAT por serie-número o ID.
 * No expone el listado completo ni datos sensibles; solo retorna el comprobante solicitado y datos públicos de la empresa.
 */
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/storage-lib.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'Método no permitido']);
    exit;
}

$ref = trim((string)($_GET['ref'] ?? $_GET['id'] ?? ''));
if ($ref === '' || strlen($ref) > 120) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Referencia de comprobante requerida']);
    exit;
}

try {
    $pdo = getDbConnection();
    kvInit($pdo);

    $rawInvoices = kvGet($pdo, 'kh_sunat_invoices_v1');
    $invoices = is_string($rawInvoices) ? json_decode($rawInvoices, true) : [];
    if (!is_array($invoices)) {
        $invoices = [];
    }

    $needle = strtolower($ref);
    $found = null;
    foreach ($invoices as $inv) {
        if (!is_array($inv)) continue;
        $sn = strtolower(trim((string)($inv['serieNumero'] ?? '')));
        $id = strtolower(trim((string)($inv['id'] ?? '')));
        if ($sn === $needle || $id === $needle) {
            $found = $inv;
            break;
        }
    }

    if ($found === null) {
        http_response_code(404);
        echo json_encode(['ok' => false, 'error' => 'Comprobante no encontrado']);
        exit;
    }

    // Buscar ítems del pedido vinculado si existe
    $items = [];
    $orderId = trim((string)($found['orderId'] ?? ''));
    $orderNumber = trim((string)($found['orderNumber'] ?? ''));
    if ($orderId !== '' || $orderNumber !== '') {
        $rawOrders = kvGet($pdo, 'kh_orders_list');
        $orders = is_string($rawOrders) ? json_decode($rawOrders, true) : [];
        if (is_array($orders)) {
            foreach ($orders as $ord) {
                if (!is_array($ord)) continue;
                $oId = trim((string)($ord['id'] ?? ''));
                $oNum = trim((string)($ord['orderNumber'] ?? ''));
                if (($orderId !== '' && $oId === $orderId) || ($orderNumber !== '' && $oNum === $orderNumber)) {
                    $rawItems = $ord['items'] ?? [];
                    if (is_array($rawItems)) {
                        foreach ($rawItems as $it) {
                            if (!is_array($it)) continue;
                            $qty = (float)($it['quantity'] ?? 1);
                            $unitPrice = (float)($it['unitPrice'] ?? $it['price'] ?? 0);
                            $lineTotal = isset($it['total']) ? (float)$it['total'] : ($qty * $unitPrice);
                            $items[] = [
                                'name' => (string)($it['productName'] ?? $it['name'] ?? 'Producto'),
                                'quantity' => $qty,
                                'unitPrice' => $unitPrice,
                                'total' => $lineTotal,
                                'notes' => (string)($it['notes'] ?? ''),
                            ];
                        }
                    }
                    break;
                }
            }
        }
    }

    // Datos públicos de la empresa
    $company = [
        'appName' => 'Pizza Khalessi',
        'legalName' => '',
        'commercialName' => '',
        'ruc' => '',
        'address' => '',
        'phone' => '',
        'email' => '',
        'logoUrl' => '',
        'primaryColor' => '#DC2626',
    ];
    $rawSettings = kvGet($pdo, 'gastro_erp_settings_v3');
    if (is_string($rawSettings) && $rawSettings !== '') {
        $settings = json_decode($rawSettings, true);
        if (is_array($settings)) {
            $cp = is_array($settings['companyInfo'] ?? null)
                ? $settings['companyInfo']
                : (is_array($settings['companyProfile'] ?? null) ? $settings['companyProfile'] : []);
            $cust = is_array($settings['customization'] ?? null) ? $settings['customization'] : [];

            // Fallback de dirección/teléfono desde la sucursal del comprobante si faltan en companyInfo
            $tenantOps = [];
            $invTenantId = trim((string)($found['tenantId'] ?? ''));
            if (is_array($settings['tenants'] ?? null)) {
                foreach ($settings['tenants'] as $t) {
                    if (!is_array($t)) continue;
                    if ($invTenantId === '' || trim((string)($t['id'] ?? '')) === $invTenantId) {
                        $tenantOps = is_array($t['operations'] ?? null) ? $t['operations'] : [];
                        break;
                    }
                }
            }

            $pickNonEmpty = static function (...$vals): string {
                foreach ($vals as $v) {
                    $s = trim((string)($v ?? ''));
                    if ($s !== '') return $s;
                }
                return '';
            };

            $company['appName'] = $pickNonEmpty($cust['appName'] ?? '', $cp['commercialName'] ?? '', $cp['legalName'] ?? '', 'Pizza Khalessi');
            $company['legalName'] = $pickNonEmpty($cp['legalName'] ?? '', $cp['businessName'] ?? '', $cp['commercialName'] ?? '', $company['appName']);
            $company['commercialName'] = $pickNonEmpty($cp['commercialName'] ?? '', $cust['appName'] ?? '', $company['appName']);
            $company['ruc'] = $pickNonEmpty($cp['taxId'] ?? '', $cp['ruc'] ?? '');
            $company['address'] = $pickNonEmpty($cp['address'] ?? '', $cp['fiscalAddress'] ?? '', $tenantOps['address'] ?? '');
            $company['phone'] = $pickNonEmpty($cp['phone'] ?? '', $tenantOps['phone'] ?? '');
            $company['email'] = $pickNonEmpty($cp['email'] ?? '');
            $company['logoUrl'] = $pickNonEmpty(
                $cust['logoLight'] ?? '',
                $cust['logoDark'] ?? '',
                $cust['storeHeaderLogo'] ?? '',
                $cust['favicon'] ?? '',
                $cust['logoUrl'] ?? '',
                $cp['logoUrl'] ?? ''
            );
            $company['primaryColor'] = $pickNonEmpty($cust['primaryColor'] ?? '', '#DC2626');
        }
    }

    echo json_encode([
        'ok' => true,
        'invoice' => $found,
        'items' => $items,
        'company' => $company,
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'No se pudo cargar el comprobante']);
}
