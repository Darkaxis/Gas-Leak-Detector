package com.example.gasmonitor;
public class DeviceIdRequest {
    private String device_id;

    public DeviceIdRequest(String device_id) {
        this.device_id = device_id;
    }

    public String getDeviceId() {
        return device_id;
    }

    public void setDeviceId(String device_id) {
        this.device_id = device_id;
    }
}