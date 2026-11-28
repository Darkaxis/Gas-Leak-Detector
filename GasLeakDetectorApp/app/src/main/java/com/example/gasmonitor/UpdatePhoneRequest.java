package com.example.gasmonitor;

import com.google.gson.annotations.SerializedName;

public class UpdatePhoneRequest {
    @SerializedName("phone_number")
    private String phoneNumber;

    public UpdatePhoneRequest(String phoneNumber) {
        this.phoneNumber = phoneNumber;
    }

    public String getPhoneNumber() {
        return phoneNumber;
    }

    public void setPhoneNumber(String phoneNumber) {
        this.phoneNumber = phoneNumber;
    }
}
