package com.example.gasmonitor;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class DeviceSettingsRequest {
    private String device_id;
    private boolean valve;
    private boolean breaker;
    private String created_at;
    private String updated_at;

    public DeviceSettingsRequest(String device_id, boolean valve, boolean breaker) {
        this.device_id = device_id;
        this.valve = valve;
        this.breaker = breaker;
        this.created_at = getCurrentTimestamp();
        this.updated_at = getCurrentTimestamp();
    }

    private String getCurrentTimestamp() {
        return new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.getDefault()).format(new Date());
    }

    // Getters and setters
    public String getDeviceId() {
        return device_id;
    }

    public void setDeviceId(String device_id) {
        this.device_id = device_id;
    }

    public boolean isValve() {
        return valve;
    }

    public void setValve(boolean valve) {
        this.valve = valve;
    }

    public boolean isBreaker() {
        return breaker;
    }

    public void setBreaker(boolean breaker) {
        this.breaker = breaker;
    }

    public String getCreatedAt() {
        return created_at;
    }

    public void setCreatedAt(String created_at) {
        this.created_at = created_at;
    }

    public String getUpdatedAt() {
        return updated_at;
    }

    public void setUpdatedAt(String updated_at) {
        this.updated_at = updated_at;
    }
}