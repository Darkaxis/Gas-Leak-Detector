package com.example.gasmonitor.data.local;

import android.content.Context;
import android.content.SharedPreferences;

public class SessionManager {
    private static final String PREFS_NAME = "GasMonitor";
    private static final String KEY_TOKEN = "token";
    private static final String KEY_SELECTED_DEVICE_ID = "selected_device_id";
    private static final String KEY_GLOBAL_SETTINGS = "globalSettingsSwitchState";
    private static final String KEY_GLOBAL_VALVE = "globalValveSwitchState";
    private static final String KEY_GLOBAL_BREAKER = "globalBreakerSwitchState";

    private final SharedPreferences prefs;

    public SessionManager(Context context) {
        this.prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public String getToken() {
        return prefs.getString(KEY_TOKEN, "");
    }

    public String getBearerToken() {
        String token = getToken();
        return token.isEmpty() ? "" : "Bearer " + token;
    }

    public boolean isLoggedIn() {
        String token = getToken();
        return token != null && !token.isEmpty();
    }

    public void saveToken(String token) {
        prefs.edit().putString(KEY_TOKEN, token).apply();
    }

    public String getSelectedDeviceId(String fallback) {
        return prefs.getString(KEY_SELECTED_DEVICE_ID, fallback);
    }

    public void saveSelectedDeviceId(String deviceId) {
        prefs.edit().putString(KEY_SELECTED_DEVICE_ID, deviceId).apply();
    }

    public boolean isGlobalSettingsEnabled() {
        return prefs.getBoolean(KEY_GLOBAL_SETTINGS, false);
    }

    public void setGlobalSettingsEnabled(boolean enabled) {
        prefs.edit().putBoolean(KEY_GLOBAL_SETTINGS, enabled).apply();
    }

    public boolean isGlobalValveEnabled() {
        return prefs.getBoolean(KEY_GLOBAL_VALVE, true);
    }

    public void setGlobalValveEnabled(boolean enabled) {
        prefs.edit().putBoolean(KEY_GLOBAL_VALVE, enabled).apply();
    }

    public boolean isGlobalBreakerEnabled() {
        return prefs.getBoolean(KEY_GLOBAL_BREAKER, true);
    }

    public void setGlobalBreakerEnabled(boolean enabled) {
        prefs.edit().putBoolean(KEY_GLOBAL_BREAKER, enabled).apply();
    }

    public void clearSession() {
        prefs.edit().clear().apply();
    }
}
