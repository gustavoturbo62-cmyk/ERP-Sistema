package com.khalessi.inbox;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.IBinder;
import android.util.Base64;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;

public class InboxRealtimeService extends Service {
    public static final String PREFS_NAME = "kh_inbox_native";
    public static final String KEY_SERVER_URL = "server_url";
    public static final String KEY_AUTH_TOKEN = "auth_token";
    public static final String KEY_CLIENT_ID = "client_id";
    public static final String KEY_LAST_TS = "last_notified_ts";
    public static final String KEY_ROLE_SCOPE = "role_scope";
    public static final String KEY_USER_ID = "user_id";
    public static final String KEY_BRANCH_ID = "branch_id";
    public static final String KEY_BRAND_NAME = "brand_name";
    public static final String KEY_FAVICON_URL = "favicon_url";
    public static final String KEY_FAVICON_B64 = "favicon_b64";

    private static final String CHANNEL_SYNC = "kh_inbox_sync";
    private static final String CHANNEL_MESSAGES = "kh_inbox_messages";
    private static final String CHANNEL_ORDERS = "kh_erp_orders";
    private static final int FOREGROUND_ID = 41001;

    private final AtomicBoolean running = new AtomicBoolean(false);
    private final Set<String> notifiedMessageIds = new HashSet<>();
    private final Map<String, String> orderSnapshots = new HashMap<>(); // orderId -> status|assignedDriverId
    private volatile boolean ordersBaselineLoaded = false;
    private volatile Bitmap cachedFavicon = null;
    private volatile String cachedFaviconKey = "";

    private Thread workerThread;
    private Thread pollThread;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannels();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // Actualizar favicon en segundo plano si cambió el dominio/branding
        new Thread(() -> {
            Bitmap bmp = resolveFaviconBitmap();
            if (bmp != null) {
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) {
                    nm.notify(FOREGROUND_ID, buildForegroundNotification());
                }
            }
        }, "FaviconLoaderThread").start();

        Notification fgNotification = buildForegroundNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(FOREGROUND_ID, fgNotification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(FOREGROUND_ID, fgNotification);
        }

        if (running.compareAndSet(false, true)) {
            startLoops();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running.set(false);
        if (workerThread != null) workerThread.interrupt();
        if (pollThread != null) pollThread.interrupt();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel syncChannel = new NotificationChannel(
                CHANNEL_SYNC,
                "Conexión en segundo plano",
                NotificationManager.IMPORTANCE_MIN
        );
        syncChannel.setDescription("Mantiene la app conectada para recibir pedidos y mensajes en tiempo real.");
        syncChannel.setShowBadge(false);
        nm.createNotificationChannel(syncChannel);

        NotificationChannel msgChannel = new NotificationChannel(
                CHANNEL_MESSAGES,
                "Mensajes de clientes",
                NotificationManager.IMPORTANCE_HIGH
        );
        msgChannel.setDescription("Notificaciones en tiempo real de nuevos mensajes en la bandeja.");
        msgChannel.enableVibration(true);
        msgChannel.enableLights(true);
        nm.createNotificationChannel(msgChannel);

        NotificationChannel ordersChannel = new NotificationChannel(
                CHANNEL_ORDERS,
                "Pedidos y operaciones en tiempo real",
                NotificationManager.IMPORTANCE_HIGH
        );
        ordersChannel.setDescription("Alertas en tiempo real para Cocina, Motorizado, POS y Administración.");
        ordersChannel.enableVibration(true);
        ordersChannel.enableLights(true);
        nm.createNotificationChannel(ordersChannel);
    }

    private Notification buildForegroundNotification() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String brandName = prefs.getString(KEY_BRAND_NAME, "Khalessi ERP");
        String roleScope = prefs.getString(KEY_ROLE_SCOPE, "all");

        String statusSubtitle = "Escuchando alertas en tiempo real";
        if ("delivery".equals(roleScope)) statusSubtitle = "Motorizado · Esperando pedidos asignados";
        else if ("kds".equals(roleScope)) statusSubtitle = "Cocina KDS · Escuchando nuevas comandas";
        else if ("pos".equals(roleScope)) statusSubtitle = "POS / Caja · Escuchando pedidos en tiempo real";
        else if ("inbox".equals(roleScope)) statusSubtitle = "Bandeja · Escuchando mensajes en tiempo real";
        else if ("superadmin".equals(roleScope) || "all".equals(roleScope)) statusSubtitle = "Pedidos y mensajes en tiempo real activos";

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
                this,
                0,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_SYNC)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(brandName)
                .setContentText(statusSubtitle)
                .setOngoing(true)
                .setSilent(true)
                .setPriority(NotificationCompat.PRIORITY_MIN)
                .setContentIntent(pendingIntent);

        if (cachedFavicon != null) {
            builder.setLargeIcon(cachedFavicon);
        }
        return builder.build();
    }

    private boolean wantsMessages(String roleScope) {
        return "inbox".equals(roleScope) || "superadmin".equals(roleScope) || "all".equals(roleScope);
    }

    private boolean wantsOrders(String roleScope) {
        return !"inbox".equals(roleScope);
    }

    private void startLoops() {
        // Hilo 1: SSE en tiempo real contra /realtime/stream
        workerThread = new Thread(() -> {
            int backoffMs = 3000;
            while (running.get()) {
                SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                String serverUrl = prefs.getString(KEY_SERVER_URL, "");
                String token = prefs.getString(KEY_AUTH_TOKEN, "");
                String clientId = prefs.getString(KEY_CLIENT_ID, "android-inbox");

                if (serverUrl == null || serverUrl.isEmpty() || token == null || token.isEmpty()) {
                    sleepQuietly(5000);
                    continue;
                }

                HttpURLConnection conn = null;
                try {
                    String cleanBase = serverUrl.replaceAll("/+$", "");
                    URL url = new URL(cleanBase + "/realtime/stream?clientId=" + clientId);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(65000);
                    conn.setRequestProperty("Accept", "text/event-stream");
                    conn.setRequestProperty("Authorization", "Bearer " + token);
                    conn.setRequestProperty("X-ERP-Token", token);
                    conn.setRequestProperty("X-Client-Id", clientId);

                    int code = conn.getResponseCode();
                    if (code >= 200 && code < 300) {
                        backoffMs = 3000;
                        BufferedReader reader = new BufferedReader(
                                new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)
                        );
                        String line;
                        while (running.get() && (line = reader.readLine()) != null) {
                            if (line.startsWith("data:")) {
                                String json = line.substring(5).trim();
                                String roleScope = prefs.getString(KEY_ROLE_SCOPE, "all");
                                if (wantsMessages(roleScope) &&
                                        (json.contains("kh_whatsapp_conversations_v1") || json.contains("whatsapp_message"))) {
                                    fetchAndCheckConversations(serverUrl, token, clientId);
                                }
                                if (wantsOrders(roleScope) &&
                                        (json.contains("kh_orders_list") || json.contains("whatsapp_order_created") || json.contains("order"))) {
                                    fetchAndCheckOrders(serverUrl, token, clientId);
                                }
                            }
                        }
                    }
                } catch (Exception ignored) {
                } finally {
                    if (conn != null) conn.disconnect();
                }

                sleepQuietly(backoffMs);
                backoffMs = Math.min(backoffMs * 2, 20000);
            }
        }, "InboxSseThread");
        workerThread.start();

        // Hilo 2: Respaldo periódico cada 15s por si el proxy cPanel/CDN almacena en búfer el SSE
        pollThread = new Thread(() -> {
            while (running.get()) {
                SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                String serverUrl = prefs.getString(KEY_SERVER_URL, "");
                String token = prefs.getString(KEY_AUTH_TOKEN, "");
                String clientId = prefs.getString(KEY_CLIENT_ID, "android-inbox");
                String roleScope = prefs.getString(KEY_ROLE_SCOPE, "all");

                if (serverUrl != null && !serverUrl.isEmpty() && token != null && !token.isEmpty()) {
                    if (wantsMessages(roleScope)) {
                        fetchAndCheckConversations(serverUrl, token, clientId);
                    }
                    if (wantsOrders(roleScope)) {
                        fetchAndCheckOrders(serverUrl, token, clientId);
                    }
                }
                sleepQuietly(15000);
            }
        }, "InboxPollThread");
        pollThread.start();
    }

    private synchronized void fetchAndCheckConversations(String serverUrl, String token, String clientId) {
        HttpURLConnection conn = null;
        try {
            String cleanBase = serverUrl.replaceAll("/+$", "");
            URL url = new URL(cleanBase + "/api/storage/kh_whatsapp_conversations_v1?t=" + System.currentTimeMillis());
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(12000);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("Authorization", "Bearer " + token);
            conn.setRequestProperty("X-ERP-Token", token);
            conn.setRequestProperty("X-Client-Id", clientId);

            if (conn.getResponseCode() != 200) return;

            BufferedReader reader = new BufferedReader(
                    new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)
            );
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) sb.append(line);

            JSONObject wrapper = new JSONObject(sb.toString());
            Object rawVal = wrapper.has("data") ? wrapper.opt("data") : wrapper.opt("value");
            JSONArray conversations;
            if (rawVal instanceof String) {
                conversations = new JSONArray((String) rawVal);
            } else if (rawVal instanceof JSONArray) {
                conversations = (JSONArray) rawVal;
            } else {
                return;
            }

            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            long lastNotifiedTs = prefs.getLong(KEY_LAST_TS, 0L);
            long maxSeenTs = lastNotifiedTs;
            boolean isInitialBaseline = (lastNotifiedTs == 0L);

            for (int i = 0; i < conversations.length(); i++) {
                JSONObject conv = conversations.optJSONObject(i);
                if (conv == null) continue;
                String convId = conv.optString("id", "");
                String customerName = conv.optString("customerName", "Cliente");
                String channel = conv.optString("channel", "whatsapp");
                JSONArray msgs = conv.optJSONArray("messages");
                if (msgs == null || msgs.length() == 0) continue;

                for (int j = Math.max(0, msgs.length() - 5); j < msgs.length(); j++) {
                    JSONObject msg = msgs.optJSONObject(j);
                    if (msg == null) continue;
                    String sender = msg.optString("sender", "");
                    if (!"customer".equals(sender)) continue;

                    String msgId = msg.optString("id", "");
                    String tsStr = msg.optString("timestamp", "");
                    long msgTs = parseIsoMillis(tsStr);
                    if (msgTs > maxSeenTs) maxSeenTs = msgTs;

                    if (!isInitialBaseline && msgTs > lastNotifiedTs && !notifiedMessageIds.contains(msgId)) {
                        notifiedMessageIds.add(msgId);
                        if (notifiedMessageIds.size() > 200) notifiedMessageIds.clear();
                        String text = msg.optString("text", "Nuevo mensaje recibido");
                        if (text.isEmpty()) text = "Archivo adjunto o audio";
                        showMessageNotification(convId, customerName, channel, text);
                    }
                }
            }

            if (isInitialBaseline && maxSeenTs == 0L) {
                maxSeenTs = System.currentTimeMillis();
            }
            if (maxSeenTs > lastNotifiedTs) {
                prefs.edit().putLong(KEY_LAST_TS, maxSeenTs).apply();
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private synchronized void fetchAndCheckOrders(String serverUrl, String token, String clientId) {
        HttpURLConnection conn = null;
        try {
            String cleanBase = serverUrl.replaceAll("/+$", "");
            URL url = new URL(cleanBase + "/api/storage/kh_orders_list?t=" + System.currentTimeMillis());
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(12000);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("Authorization", "Bearer " + token);
            conn.setRequestProperty("X-ERP-Token", token);
            conn.setRequestProperty("X-Client-Id", clientId);

            if (conn.getResponseCode() != 200) return;

            BufferedReader reader = new BufferedReader(
                    new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)
            );
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) sb.append(line);

            JSONObject wrapper = new JSONObject(sb.toString());
            Object rawVal = wrapper.has("data") ? wrapper.opt("data") : wrapper.opt("value");
            JSONArray orders;
            if (rawVal instanceof String) {
                orders = new JSONArray((String) rawVal);
            } else if (rawVal instanceof JSONArray) {
                orders = (JSONArray) rawVal;
            } else {
                return;
            }

            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            String roleScope = prefs.getString(KEY_ROLE_SCOPE, "all");
            String userId = prefs.getString(KEY_USER_ID, "");
            String branchId = prefs.getString(KEY_BRANCH_ID, "all");

            // Evaluar hasta los 60 pedidos más recientes para mantener memoria y CPU muy ligeros
            int limit = Math.min(orders.length(), 60);
            for (int i = 0; i < limit; i++) {
                JSONObject order = orders.optJSONObject(i);
                if (order == null) continue;

                String orderId = order.optString("id", "");
                if (orderId.isEmpty()) continue;

                String orderTenant = order.optString("tenantId", "");
                if (branchId != null && !branchId.isEmpty() && !"all".equals(branchId) && !"consolidated".equals(branchId)) {
                    if (!orderTenant.isEmpty() && !branchId.equals(orderTenant)) {
                        continue;
                    }
                }

                String status = order.optString("status", "").toLowerCase();
                String assignedDriverId = order.optString("assignedDriverId", "");
                String sig = status + "|" + assignedDriverId;
                String prevSig = orderSnapshots.get(orderId);
                orderSnapshots.put(orderId, sig);

                if (!ordersBaselineLoaded) {
                    continue;
                }

                String orderNum = order.optString("orderNumber", orderId);
                String customerName = order.optString("customerName", "Cliente");
                String channel = order.optString("channel", "online").toLowerCase();
                String address = order.optString("deliveryAddress", "");
                double total = order.optDouble("total", 0.0);
                String totalStr = String.format(java.util.Locale.US, "S/ %.2f", total);
                boolean isDeliveryOrder = "online".equals(channel) || "pos-delivery".equals(channel)
                        || (address != null && !address.isEmpty() && !address.toLowerCase().contains("recojo"));

                // Caso A: Pedido completamente nuevo
                if (prevSig == null) {
                    if ("cancelado".equals(status) || "entregado".equals(status)) continue;

                    if ("kds".equals(roleScope)) {
                        showOrderNotification(
                                orderId + "_new",
                                "🔥 Nueva comanda #" + orderNum,
                                customerName + " · " + totalStr + " — Lista para preparar en cocina"
                        );
                    } else if ("pos".equals(roleScope)) {
                        showOrderNotification(
                                orderId + "_new",
                                "🧾 Nuevo pedido #" + orderNum,
                                customerName + " (" + channel + ") · Total " + totalStr
                        );
                    } else if ("superadmin".equals(roleScope) || "all".equals(roleScope)) {
                        showOrderNotification(
                                orderId + "_new",
                                "🛒 Nuevo pedido #" + orderNum,
                                customerName + " · " + totalStr + (address.isEmpty() ? "" : " · " + address)
                        );
                    } else if ("delivery".equals(roleScope)) {
                        if (!userId.isEmpty() && userId.equals(assignedDriverId)) {
                            showOrderNotification(
                                    orderId + "_assigned",
                                    "🛵 Nuevo pedido asignado #" + orderNum,
                                    customerName + (address.isEmpty() ? "" : " · " + address) + " · " + totalStr
                            );
                        }
                    }
                    continue;
                }

                // Caso B: Cambio de estado o de motorizado asignado
                if (!sig.equals(prevSig)) {
                    String[] prevParts = prevSig.split("\\|", -1);
                    String prevStatus = prevParts.length > 0 ? prevParts[0] : "";
                    String prevDriver = prevParts.length > 1 ? prevParts[1] : "";

                    // 1) Motorizado asignado
                    if ("delivery".equals(roleScope) && !userId.isEmpty()
                            && userId.equals(assignedDriverId) && !userId.equals(prevDriver)) {
                        showOrderNotification(
                                orderId + "_assigned",
                                "🛵 Te asignaron el pedido #" + orderNum,
                                customerName + (address.isEmpty() ? "" : " · " + address) + " · " + totalStr
                        );
                    }

                    // 2) Pedido listo en cocina
                    if ("listo".equals(status) && !"listo".equals(prevStatus)) {
                        if ("delivery".equals(roleScope) && isDeliveryOrder
                                && (assignedDriverId.isEmpty() || userId.equals(assignedDriverId))) {
                            showOrderNotification(
                                    orderId + "_ready",
                                    "✅ Pedido listo para recoger #" + orderNum,
                                    customerName + (address.isEmpty() ? "" : " · " + address)
                            );
                        } else if ("pos".equals(roleScope) || "superadmin".equals(roleScope) || "all".equals(roleScope)) {
                            showOrderNotification(
                                    orderId + "_ready",
                                    "✅ Pedido listo #" + orderNum,
                                    customerName + " · " + totalStr + " listo para entregar/despachar"
                            );
                        }
                    }
                }
            }

            if (orderSnapshots.size() > 300) {
                orderSnapshots.clear();
                ordersBaselineLoaded = false;
            } else {
                ordersBaselineLoaded = true;
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void showMessageNotification(String convId, String customerName, String channel, String body) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        String channelLabel = "whatsapp".equals(channel) ? "WhatsApp"
                : "facebook".equals(channel) ? "Messenger"
                : "instagram".equals(channel) ? "Instagram" : "Bandeja";

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra("openConversationId", convId);

        int notifId = (convId.hashCode() & 0x0FFFFFFF) + 1000;
        PendingIntent pendingIntent = PendingIntent.getActivity(
                this,
                notifId,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Bitmap favicon = resolveFaviconBitmap();
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_MESSAGES)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(customerName + " · " + channelLabel)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setContentIntent(pendingIntent);

        if (favicon != null) {
            builder.setLargeIcon(favicon);
        }

        nm.notify(notifId, builder.build());
    }

    private void showOrderNotification(String key, String title, String body) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        int notifId = (key.hashCode() & 0x0FFFFFFF) + 20000;
        PendingIntent pendingIntent = PendingIntent.getActivity(
                this,
                notifId,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Bitmap favicon = resolveFaviconBitmap();
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ORDERS)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setContentIntent(pendingIntent);

        if (favicon != null) {
            builder.setLargeIcon(favicon);
        }

        nm.notify(notifId, builder.build());
    }

    /**
     * Obtiene y cachea el favicon del dominio registrado como Bitmap (128x128) para mostrarlo
     * en todas las notificaciones nativas Android (LargeIcon).
     */
    @Nullable
    private synchronized Bitmap resolveFaviconBitmap() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String serverUrl = prefs.getString(KEY_SERVER_URL, "");
        String faviconUrl = prefs.getString(KEY_FAVICON_URL, "");
        String faviconB64 = prefs.getString(KEY_FAVICON_B64, "");
        String cacheKey = serverUrl + "|" + faviconUrl + "|" + (faviconB64 != null ? faviconB64.hashCode() : 0);

        if (cachedFavicon != null && cacheKey.equals(cachedFaviconKey)) {
            return cachedFavicon;
        }

        // 1) Base64 rasterizado enviado desde la app (soporta incluso favicons SVG convertidos a PNG)
        if (faviconB64 != null && !faviconB64.isEmpty()) {
            Bitmap fromB64 = decodeBase64Bitmap(faviconB64);
            if (fromB64 != null) {
                cachedFavicon = scaleFavicon(fromB64);
                cachedFaviconKey = cacheKey;
                saveFaviconCacheFile(cachedFavicon);
                return cachedFavicon;
            }
        }

        // 2) Descargar desde URL explícita o {serverUrl}/api/favicon.php / /favicon.png / /favicon.ico
        String cleanBase = serverUrl != null ? serverUrl.replaceAll("/+$", "") : "";
        String[] candidates = new String[]{
                faviconUrl,
                cleanBase.isEmpty() ? "" : cleanBase + "/api/favicon.php",
                cleanBase.isEmpty() ? "" : cleanBase + "/favicon.png",
                cleanBase.isEmpty() ? "" : cleanBase + "/favicon.ico"
        };

        for (String candidate : candidates) {
            if (candidate == null || candidate.trim().isEmpty()) continue;
            if (candidate.startsWith("data:image/")) {
                Bitmap fromData = decodeBase64Bitmap(candidate);
                if (fromData != null) {
                    cachedFavicon = scaleFavicon(fromData);
                    cachedFaviconKey = cacheKey;
                    saveFaviconCacheFile(cachedFavicon);
                    return cachedFavicon;
                }
                continue;
            }
            if (!candidate.startsWith("http://") && !candidate.startsWith("https://")) continue;
            Bitmap downloaded = downloadBitmap(candidate);
            if (downloaded != null) {
                cachedFavicon = scaleFavicon(downloaded);
                cachedFaviconKey = cacheKey;
                saveFaviconCacheFile(cachedFavicon);
                return cachedFavicon;
            }
        }

        // 3) Respaldo desde caché en disco si no hay red en este instante
        File cacheFile = new File(getCacheDir(), "domain_favicon.png");
        if (cacheFile.exists()) {
            Bitmap fromDisk = BitmapFactory.decodeFile(cacheFile.getAbsolutePath());
            if (fromDisk != null) {
                cachedFavicon = scaleFavicon(fromDisk);
                cachedFaviconKey = cacheKey;
                return cachedFavicon;
            }
        }

        return null;
    }

    @Nullable
    private Bitmap decodeBase64Bitmap(String raw) {
        try {
            String clean = raw.trim();
            int commaIdx = clean.indexOf(',');
            if (commaIdx >= 0) {
                clean = clean.substring(commaIdx + 1);
            }
            byte[] bytes = Base64.decode(clean, Base64.DEFAULT);
            if (bytes == null || bytes.length == 0) return null;
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (Exception ignored) {
            return null;
        }
    }

    @Nullable
    private Bitmap downloadBitmap(String urlStr) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(6000);
            conn.setReadTimeout(8000);
            if (conn.getResponseCode() != 200) return null;
            String contentType = conn.getContentType();
            if (contentType != null && contentType.toLowerCase().contains("svg")) {
                return null; // BitmapFactory no decodifica SVG crudo
            }
            try (InputStream is = conn.getInputStream();
                 ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
                byte[] buf = new byte[4096];
                int n;
                int total = 0;
                while ((n = is.read(buf)) > 0 && total < 2 * 1024 * 1024) {
                    baos.write(buf, 0, n);
                    total += n;
                }
                byte[] data = baos.toByteArray();
                if (data.length == 0) return null;
                return BitmapFactory.decodeByteArray(data, 0, data.length);
            }
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private Bitmap scaleFavicon(Bitmap src) {
        int size = 128;
        if (src.getWidth() == size && src.getHeight() == size) return src;
        return Bitmap.createScaledBitmap(src, size, size, true);
    }

    private void saveFaviconCacheFile(Bitmap bmp) {
        try {
            File cacheFile = new File(getCacheDir(), "domain_favicon.png");
            try (FileOutputStream fos = new FileOutputStream(cacheFile)) {
                bmp.compress(Bitmap.CompressFormat.PNG, 92, fos);
            }
        } catch (Exception ignored) {
        }
    }

    private long parseIsoMillis(String iso) {
        if (iso == null || iso.isEmpty()) return 0L;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                return java.time.Instant.parse(iso).toEpochMilli();
            }
        } catch (Exception ignored) {
        }
        return System.currentTimeMillis();
    }

    private void sleepQuietly(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ignored) {
        }
    }
}
