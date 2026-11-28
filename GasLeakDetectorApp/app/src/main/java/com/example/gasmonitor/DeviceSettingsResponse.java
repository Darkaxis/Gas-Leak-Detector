package com.example.gasmonitor;

public class DeviceSettingsResponse {
    private String device_id;
    private boolean valve;
    private boolean breaker;
    private String created_at;
    private String updated_at;

    public String getDeviceId() {
        return device_id;
    }

    public boolean isValve() {
        return valve;
    }

    public boolean isBreaker() {
        return breaker;
    }

    public String getCreatedAt() {
        return created_at;
    }

    public String getUpdatedAt() {
        return updated_at;
    }
}