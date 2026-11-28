package com.example.gasmonitor;

import com.google.gson.annotations.SerializedName;

import java.util.List;

public class UserProfile {
    private String username;

    @SerializedName("phone_number")
    private String phoneNumber;

    @SerializedName("device_ids")
    private List<String> deviceIds;

    public UserProfile(String username, String phoneNumber, List<String> deviceIds) {
        this.username = username;
        this.phoneNumber = phoneNumber;
        this.deviceIds = deviceIds;
    }

    public String getUsername() {
        return username;
    }

    public String getPhoneNumber() {
        return phoneNumber;
    }

    public List<String> getDeviceIds() {
        return deviceIds;
    }
}
