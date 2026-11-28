package com.example.gasmonitor.data.repository;

import com.example.gasmonitor.ApiService;
import com.example.gasmonitor.LoginRequest;
import com.example.gasmonitor.LoginResponse;
import com.example.gasmonitor.RegisterRequest;
import com.example.gasmonitor.RetrofitClient;
import com.example.gasmonitor.data.local.SessionManager;

import retrofit2.Call;
import retrofit2.Callback;
import retrofit2.Response;

public class AuthRepository {
    private final ApiService apiService;
    private final SessionManager sessionManager;

    public AuthRepository(SessionManager sessionManager) {
        this.apiService = RetrofitClient.getClient().create(ApiService.class);
        this.sessionManager = sessionManager;
    }

    public void login(String username, String password, RepositoryCallback<String> callback) {
        apiService.login(new LoginRequest(username, password)).enqueue(new Callback<LoginResponse>() {
            @Override
            public void onResponse(Call<LoginResponse> call, Response<LoginResponse> response) {
                if (response.isSuccessful() && response.body() != null && response.body().getToken() != null) {
                    String token = response.body().getToken();
                    sessionManager.saveToken(token);
                    callback.onSuccess(token);
                } else {
                    callback.onError("Invalid username or password");
                }
            }

            @Override
            public void onFailure(Call<LoginResponse> call, Throwable t) {
                callback.onError("Network error: " + t.getMessage());
            }
        });
    }

    public void register(String username, String password, String phoneNumber, String deviceId,
                         RepositoryCallback<String> callback) {
        RegisterRequest request = new RegisterRequest(username, password, phoneNumber, deviceId);
        apiService.registerUser(request).enqueue(new Callback<String>() {
            @Override
            public void onResponse(Call<String> call, Response<String> response) {
                if (response.isSuccessful()) {
                    callback.onSuccess(response.body() != null ? response.body() : "Registration successful");
                } else if (response.code() == 409) {
                    callback.onError("Username already exists");
                } else {
                    callback.onError("Registration failed (" + response.code() + ")");
                }
            }

            @Override
            public void onFailure(Call<String> call, Throwable t) {
                callback.onError("Network error: " + t.getMessage());
            }
        });
    }
}
