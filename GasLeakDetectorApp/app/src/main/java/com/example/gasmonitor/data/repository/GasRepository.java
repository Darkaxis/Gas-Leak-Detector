package com.example.gasmonitor.data.repository;

import com.example.gasmonitor.ApiService;
import com.example.gasmonitor.DeviceIdRequest;
import com.example.gasmonitor.DeviceSettingsRequest;
import com.example.gasmonitor.DeviceStatus;
import com.example.gasmonitor.GasData;
import com.example.gasmonitor.RetrofitClient;
import com.example.gasmonitor.UserProfile;
import com.example.gasmonitor.data.local.SessionManager;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import retrofit2.Call;
import retrofit2.Callback;
import retrofit2.Response;

public class GasRepository {
    private final ApiService apiService;
    private final SessionManager sessionManager;

    public GasRepository(SessionManager sessionManager) {
        this.apiService = RetrofitClient.getClient().create(ApiService.class);
        this.sessionManager = sessionManager;
    }

    public void getUserProfile(RepositoryCallback<UserProfile> callback) {
        apiService.getUserProfile(sessionManager.getBearerToken()).enqueue(new Callback<UserProfile>() {
            @Override
            public void onResponse(Call<UserProfile> call, Response<UserProfile> response) {
                if (response.isSuccessful() && response.body() != null) {
                    callback.onSuccess(response.body());
                } else {
                    callback.onError("Failed to load user profile");
                }
            }

            @Override
            public void onFailure(Call<UserProfile> call, Throwable t) {
                callback.onError("Network error: " + t.getMessage());
            }
        });
    }

    public void getDeviceData(String deviceId, RepositoryCallback<List<GasData>> callback) {
        apiService.getDeviceData(sessionManager.getBearerToken(), deviceId).enqueue(new Callback<List<GasData>>() {
            @Override
            public void onResponse(Call<List<GasData>> call, Response<List<GasData>> response) {
                if (response.isSuccessful() && response.body() != null) {
                    callback.onSuccess(response.body());
                } else {
                    callback.onError("Failed to load readings");
                }
            }

            @Override
            public void onFailure(Call<List<GasData>> call, Throwable t) {
                callback.onError("Network error: " + t.getMessage());
            }
        });
    }

    public void fetchAllDevicesData(List<String> deviceIds, RepositoryCallback<Map<String, List<GasData>>> callback) {
        Map<String, List<GasData>> result = new LinkedHashMap<>();
        if (deviceIds == null || deviceIds.isEmpty()) {
            callback.onSuccess(result);
            return;
        }

        final int[] processed = {0};
        String bearer = sessionManager.getBearerToken();

        for (String deviceId : deviceIds) {
            result.put(deviceId, new ArrayList<>());
            apiService.getDeviceData(bearer, deviceId).enqueue(new Callback<List<GasData>>() {
                @Override
                public void onResponse(Call<List<GasData>> call, Response<List<GasData>> response) {
                    if (response.isSuccessful() && response.body() != null) {
                        result.put(deviceId, response.body());
                    }
                    processed[0]++;
                    if (processed[0] == deviceIds.size()) {
                        callback.onSuccess(result);
                    }
                }

                @Override
                public void onFailure(Call<List<GasData>> call, Throwable t) {
                    processed[0]++;
                    if (processed[0] == deviceIds.size()) {
                        callback.onSuccess(result);
                    }
                }
            });
        }
    }

    public void getDevicesStatus(RepositoryCallback<List<DeviceStatus>> callback) {
        apiService.getDevicesStatus(sessionManager.getBearerToken()).enqueue(new Callback<List<DeviceStatus>>() {
            @Override
            public void onResponse(Call<List<DeviceStatus>> call, Response<List<DeviceStatus>> response) {
                if (response.isSuccessful() && response.body() != null) {
                    callback.onSuccess(response.body());
                } else {
                    callback.onError("Failed to load device status");
                }
            }

            @Override
            public void onFailure(Call<List<DeviceStatus>> call, Throwable t) {
                callback.onError("Network error: " + t.getMessage());
            }
        });
    }

    public void addDevice(String deviceId, RepositoryCallback<String> callback) {
        apiService.addUserDevice(sessionManager.getBearerToken(), new DeviceIdRequest(deviceId))
                .enqueue(new Callback<String>() {
                    @Override
                    public void onResponse(Call<String> call, Response<String> response) {
                        if (response.isSuccessful()) {
                            callback.onSuccess("Device added");
                        } else {
                            callback.onError("Failed to add device");
                        }
                    }

                    @Override
                    public void onFailure(Call<String> call, Throwable t) {
                        callback.onError("Network error: " + t.getMessage());
                    }
                });
    }

    public void removeDevice(String deviceId, RepositoryCallback<String> callback) {
        apiService.removeUserDevice(sessionManager.getBearerToken(), new DeviceIdRequest(deviceId))
                .enqueue(new Callback<String>() {
                    @Override
                    public void onResponse(Call<String> call, Response<String> response) {
                        if (response.isSuccessful()) {
                            callback.onSuccess("Device removed");
                        } else {
                            callback.onError("Failed to remove device");
                        }
                    }

                    @Override
                    public void onFailure(Call<String> call, Throwable t) {
                        callback.onError("Network error: " + t.getMessage());
                    }
                });
    }

    public void updateDeviceSettings(String deviceId, boolean valve, boolean breaker,
                                     RepositoryCallback<String> callback) {
        DeviceSettingsRequest request = new DeviceSettingsRequest(deviceId, valve, breaker);
        apiService.updateDeviceSettings(sessionManager.getBearerToken(), request)
                .enqueue(new Callback<String>() {
                    @Override
                    public void onResponse(Call<String> call, Response<String> response) {
                        if (response.isSuccessful()) {
                            callback.onSuccess("Settings updated");
                        } else {
                            callback.onError("Failed to update settings");
                        }
                    }

                    @Override
                    public void onFailure(Call<String> call, Throwable t) {
                        callback.onError("Network error: " + t.getMessage());
                    }
                });
    }

    public void updateGlobalSettings(List<DeviceStatus> devices, boolean valve, boolean breaker,
                                     RepositoryCallback<String> callback) {
        List<DeviceSettingsRequest> requests = new ArrayList<>();
        if (devices != null) {
            for (DeviceStatus device : devices) {
                requests.add(new DeviceSettingsRequest(device.getDeviceId(), valve, breaker));
            }
        }

        apiService.updateGlobalSettings(sessionManager.getBearerToken(), requests)
                .enqueue(new Callback<String>() {
                    @Override
                    public void onResponse(Call<String> call, Response<String> response) {
                        if (response.isSuccessful()) {
                            callback.onSuccess("Global settings updated");
                        } else {
                            callback.onError("Failed to update global settings");
                        }
                    }

                    @Override
                    public void onFailure(Call<String> call, Throwable t) {
                        callback.onError("Network error: " + t.getMessage());
                    }
                });
    }
}
