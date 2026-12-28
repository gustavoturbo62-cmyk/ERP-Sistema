package com.khalessi.inbox;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "InboxNative")
public class InboxNativePlugin extends Plugin {
    public static String pendingConversationId = null;
    public static String pendingTarget = null;

    private static final String KEY_NOTIF_PROMPTED = "notif_permission_prompted";
    private static final String KEY_LOC_PROMPTED_SESSION = "loc_permission_prompted_once";
    private boolean hasRequestedLocationThisSession = false;

    private boolean isAllowedServerUrl(String url) {
        if (url == null || url.trim().isEmpty()) return false;
        String lower = url.trim().toLowerCase();
        return lower.startsWith("https://")
                || lower.startsWith("http://localhost")
                || lower.startsWith("http://127.0.0.1")
                || lower.startsWith("http://10.0.2.2");
    }

    @PluginMethod
    public void setSystemBarsTheme(PluginCall call) {
        boolean isDark = Boolean.TRUE.equals(call.getBoolean("isDark", false));
        if (getActivity() instanceof MainActivity) {
            getActivity().runOnUiThread(() -> ((MainActivity) getActivity()).applySystemBarsTheme(isDark));
        }
        JSObject ret = new JSObject();
        ret.put("updated", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getPendingTarget(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("target", pendingTarget);
        pendingTarget = null;
        call.resolve(ret);
    }

    @PluginMethod
    public void startRealtimeService(PluginCall call) {
        String serverUrl = call.getString("serverUrl", "");
        String authToken = call.getString("authToken", "");
        String clientId = call.getString("clientId", "android-inbox");
        String roleScope = call.getString("roleScope", "all");
        String userId = call.getString("userId", "");
        String branchId = call.getString("branchId", "all");
        String brandName = call.getString("brandName", "QuipuERP");
        String faviconUrl = call.getString("faviconUrl", "");
        String faviconBase64 = call.getString("faviconBase64", "");

        if (serverUrl != null && !serverUrl.isEmpty() && !isAllowedServerUrl(serverUrl)) {
            call.reject("Solo se permiten conexiones HTTPS al servidor.");
            return;
        }

        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(InboxRealtimeService.PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit()
                .putString(InboxRealtimeService.KEY_SERVER_URL, serverUrl != null ? serverUrl : "")
                .putString(InboxRealtimeService.KEY_AUTH_TOKEN, authToken != null ? authToken : "")
                .putString(InboxRealtimeService.KEY_CLIENT_ID, clientId != null ? clientId : "android-inbox")
                .putString(InboxRealtimeService.KEY_ROLE_SCOPE, roleScope != null ? roleScope : "all")
                .putString(InboxRealtimeService.KEY_USER_ID, userId != null ? userId : "")
                .putString(InboxRealtimeService.KEY_BRANCH_ID, branchId != null ? branchId : "all")
                .putString(InboxRealtimeService.KEY_BRAND_NAME, brandName != null && !brandName.isEmpty() ? brandName : "QuipuERP")
                .putString(InboxRealtimeService.KEY_FAVICON_URL, faviconUrl != null ? faviconUrl : "");
        if (faviconBase64 != null && !faviconBase64.isEmpty()) {
            editor.putString(InboxRealtimeService.KEY_FAVICON_B64, faviconBase64);
        }
        editor.apply();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && getActivity() != null) {
            boolean hasNotif = ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
            boolean alreadyPrompted = prefs.getBoolean(KEY_NOTIF_PROMPTED, false);
            if (!hasNotif && !alreadyPrompted) {
                prefs.edit().putBoolean(KEY_NOTIF_PROMPTED, true).apply();
                ActivityCompat.requestPermissions(
                        getActivity(),
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        4101
                );
            }
        }

        if (authToken != null && !authToken.isEmpty() && serverUrl != null && !serverUrl.isEmpty()) {
            Intent serviceIntent = new Intent(ctx, InboxRealtimeService.class);
            ContextCompat.startForegroundService(ctx, serviceIntent);
        }

        JSObject ret = new JSObject();
        ret.put("started", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopRealtimeService(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(InboxRealtimeService.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().remove(InboxRealtimeService.KEY_AUTH_TOKEN).apply();
        ctx.stopService(new Intent(ctx, InboxRealtimeService.class));

        JSObject ret = new JSObject();
        ret.put("stopped", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getPendingConversationId(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("conversationId", pendingConversationId);
        pendingConversationId = null;
        call.resolve(ret);
    }

    @PluginMethod
    public void startDriverLocationService(PluginCall call) {
        String serverUrl = call.getString("serverUrl", "");
        String authToken = call.getString("authToken", "");
        String driverId = call.getString("driverId", "");
        String driverName = call.getString("driverName", "Motorizado");
        String tenantId = call.getString("tenantId", "tenant-1");
        String status = call.getString("status", "disponible");
        String activeOrderId = call.getString("activeOrderId", "");
        String brandName = call.getString("brandName", "");
        String faviconBase64 = call.getString("faviconBase64", "");
        boolean silentUpdate = Boolean.TRUE.equals(call.getBoolean("silentUpdate", false));

        if (serverUrl != null && !serverUrl.isEmpty() && !isAllowedServerUrl(serverUrl)) {
            call.reject("Solo se permiten conexiones HTTPS al servidor.");
            return;
        }

        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(DriverLocationService.PREFS_NAME, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit()
                .putString(DriverLocationService.KEY_SERVER_URL, serverUrl != null ? serverUrl : "")
                .putString(DriverLocationService.KEY_AUTH_TOKEN, authToken != null ? authToken : "")
                .putString(DriverLocationService.KEY_DRIVER_ID, driverId != null ? driverId : "")
                .putString(DriverLocationService.KEY_DRIVER_NAME, driverName != null ? driverName : "Motorizado")
                .putString(DriverLocationService.KEY_TENANT_ID, tenantId != null ? tenantId : "tenant-1")
                .putString(DriverLocationService.KEY_STATUS, status != null ? status : "disponible")
                .putString(DriverLocationService.KEY_ORDER_ID, activeOrderId != null ? activeOrderId : "");
        if (brandName != null && !brandName.trim().isEmpty()) {
            editor.putString(DriverLocationService.KEY_BRAND_NAME, brandName.trim());
        }
        if (faviconBase64 != null && !faviconBase64.trim().isEmpty()) {
            editor.putString(DriverLocationService.KEY_FAVICON_B64, faviconBase64.trim());
        }
        editor.apply();

        boolean hasFine = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        boolean hasCoarse = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;

        // Pedir permiso de ubicación solo si falta y solo una vez por sesión (evita el bucle molesto al cambiar de pedido/estado).
        // NOTA: NO insistir con ACCESS_BACKGROUND_LOCATION porque el ForegroundService (FOREGROUND_SERVICE_LOCATION)
        // ya opera en segundo plano con "Permitir solo mientras la app está en uso".
        if (!hasFine && !hasCoarse && !silentUpdate && !hasRequestedLocationThisSession && getActivity() != null) {
            hasRequestedLocationThisSession = true;
            prefs.edit().putBoolean(KEY_LOC_PROMPTED_SESSION, true).apply();
            ActivityCompat.requestPermissions(
                    getActivity(),
                    new String[]{
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                    },
                    4201
            );
        }

        // Solo iniciar el ForegroundService de ubicación si el permiso ya fue concedido (evita crash en Android 14+)
        boolean started = false;
        if ((hasFine || hasCoarse) && driverId != null && !driverId.isEmpty()) {
            try {
                Intent serviceIntent = new Intent(ctx, DriverLocationService.class);
                ContextCompat.startForegroundService(ctx, serviceIntent);
                started = true;
            } catch (Exception ignored) {
                started = false;
            }
        }

        JSObject ret = new JSObject();
        ret.put("started", started);
        ret.put("hasLocationPermission", hasFine || hasCoarse);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopDriverLocationService(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(DriverLocationService.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().remove(DriverLocationService.KEY_AUTH_TOKEN).apply();
        ctx.stopService(new Intent(ctx, DriverLocationService.class));
        JSObject ret = new JSObject();
        ret.put("stopped", true);
        call.resolve(ret);
    }
}
