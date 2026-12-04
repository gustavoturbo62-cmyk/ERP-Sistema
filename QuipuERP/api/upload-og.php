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

// Auto-resize to standard 1200x630 Open Graph canvas when GD is available
$resized = false;
if (function_exists('imagecreatetruecolor') && function_exists('imagecopyresampled')) {
    $srcImg = null;
    if ($mime === 'image/jpeg' && function_exists('imagecreatefromjpeg')) $srcImg = @imagecreatefromjpeg($tmp);
    elseif ($mime === 'image/png' && function_exists('imagecreatefrompng')) $srcImg = @imagecreatefrompng($tmp);
    elseif ($mime === 'image/webp' && function_exists('imagecreatefromwebp')) $srcImg = @imagecreatefromwebp($tmp);

    if ($srcImg) {
        $tw = 1200;
        $th = 630;
        $sw = imagesx($srcImg);
        $sh = imagesy($srcImg);
        $scale = max($tw / max(1, $sw), $th / max(1, $sh));
        $nw = (int)round($sw * $scale);
        $nh = (int)round($sh * $scale);
        $dx = (int)round(($tw - $nw) / 2);
        $dy = (int)round(($th - $nh) / 2);

        $canvas = imagecreatetruecolor($tw, $th);
        $bg = imagecolorallocate($canvas, 9, 9, 11);
        imagefill($canvas, 0, 0, $bg);
        imagecopyresampled($canvas, $srcImg, $dx, $dy, 0, 0, $nw, $nh, $sw, $sh);

        if (function_exists('imagewebp')) {
            $filename = 'og-image.webp';
            $dest = QUIPU_UPLOADS_DIR . '/' . $filename;
            $resized = @imagewebp($canvas, $dest, 86);
        } elseif (function_exists('imagejpeg')) {
            $filename = 'og-image.jpg';
            $dest = QUIPU_UPLOADS_DIR . '/' . $filename;
            $resized = @imagejpeg($canvas, $dest, 88);
        }
        imagedestroy($canvas);
        imagedestroy($srcImg);
    }
}

if (!$resized && !move_uploaded_file($tmp, $dest)) {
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
