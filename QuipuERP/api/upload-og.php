<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
quipuStartSession();

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    quipuApiError('METHOD_NOT_ALLOWED', 'Método no permitido.', 405);
}

quipuRequireAdmin();

if (empty($_FILES['image']) || !is_array($_FILES['image'])) {
    quipuApiError('NO_FILE', 'Selecciona una imagen JPG, PNG o WEBP.', 400, 'warning');
}

$file = $_FILES['image'];
if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
    quipuApiError('UPLOAD_ERROR', 'Error al subir el archivo.', 400, 'warning');
}
if (($file['size'] ?? 0) > 2 * 1024 * 1024) {
    quipuApiError('FILE_TOO_LARGE', 'La imagen supera el límite de 2 MB.', 400, 'warning');
}

$tmp = (string)($file['tmp_name'] ?? '');
$info = @getimagesize($tmp);
if ($info === false) {
    quipuApiError('INVALID_IMAGE', 'El archivo no es una imagen válida.', 400, 'warning');
}

$mimeMap = [
    'image/jpeg' => 'jpg',
    'image/png' => 'png',
    'image/webp' => 'webp',
];
$mime = (string)($info['mime'] ?? '');
if (!isset($mimeMap[$mime])) {
    quipuApiError('UNSUPPORTED_TYPE', 'Solo se permiten imágenes JPG, PNG o WEBP.', 400, 'warning');
}

quipuEnsureDirs();
$ext = $mimeMap[$mime];
$filename = 'og-image.' . $ext;
$dest = QUIPU_UPLOADS_DIR . '/' . $filename;

if (!move_uploaded_file($tmp, $dest)) {
    quipuApiError('MOVE_FAILED', 'No se pudo guardar la imagen en uploads/. Verifica permisos.', 500);
}

$publicPath = 'uploads/' . $filename . '?v=' . time();
$config = quipuLoadConfig();
$config['og']['ogImage'] = $publicPath;
quipuWriteJson(QUIPU_CONFIG_FILE, $config);

quipuApiOk([
    'ogImage' => $publicPath,
    'message' => 'Imagen Open Graph actualizada.',
]);
