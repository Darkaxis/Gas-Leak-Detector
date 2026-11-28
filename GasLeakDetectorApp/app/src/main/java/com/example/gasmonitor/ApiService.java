package com.example.gasmonitor;

import retrofit2.Call;
import retrofit2.http.Body;
import retrofit2.http.GET;
import retrofit2.http.Header;
import retrofit2.http.POST;
import retrofit2.http.PUT;
import retrofit2.http.Query;

import java.util.List;

public interface ApiService {
    @POST("users/login")
    Call<LoginResponse> login(@Body LoginRequest loginRequest);

    @POST("users/register")
    Call<String> registerUser(@Body RegisterRequest registerRequest);

    @PUT("users/update/number")
    Call<String> updatePhoneNumber(@Header("Authorization") String token, @Body UpdatePhoneRequest request);

    @PUT("users/update/password")
    Call<String> updatePassword(@Header("Authorization") String token, @Body UpdatePasswordRequest request);

    @GET("users/logout")
    Call<String> logout(@Header("Authorization") String token);

    @GET("users/profile")
    Call<UserProfile> getUserProfile(@Header("Authorization") String token);

    @POST("users/device/add")
    Call<String> addUserDevice(@Header("Authorization") String token, @Body DeviceIdRequest request);

    @POST("users/device/remove")
    Call<String> removeUserDevice(@Header("Authorization") String token, @Body DeviceIdRequest request);

    @GET("monitor/data/user")
    Call<List<GasData>> getUserData(@Header("Authorization") String token);

    @GET("monitor/data/device")
    Call<List<GasData>> getDeviceData(@Header("Authorization") String token, @Query("device_id") String deviceId);

    @GET("monitor/devices/status")
    Call<List<DeviceStatus>> getDevicesStatus(@Header("Authorization") String token);

    @POST("monitor/settings")
    Call<DeviceSettingsResponse> getDeviceSettings(@Body DeviceIdRequest request);

    @POST("monitor/settings/update")
    Call<String> updateDeviceSettings(@Header("Authorization") String token, @Body DeviceSettingsRequest request);

    @POST("monitor/settings/global")
    Call<String> updateGlobalSettings(@Header("Authorization") String token, @Body List<DeviceSettingsRequest> requests);
}
