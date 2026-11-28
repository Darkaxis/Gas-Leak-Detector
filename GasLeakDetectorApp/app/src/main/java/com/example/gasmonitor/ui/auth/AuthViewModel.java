package com.example.gasmonitor.ui.auth;

import android.app.Application;

import androidx.annotation.NonNull;
import androidx.lifecycle.AndroidViewModel;
import androidx.lifecycle.LiveData;
import androidx.lifecycle.MutableLiveData;

import com.example.gasmonitor.data.local.SessionManager;
import com.example.gasmonitor.data.repository.AuthRepository;
import com.example.gasmonitor.data.repository.RepositoryCallback;
import com.example.gasmonitor.util.Event;

public class AuthViewModel extends AndroidViewModel {
    private final AuthRepository authRepository;

    private final MutableLiveData<Boolean> isLoading = new MutableLiveData<>(false);
    private final MutableLiveData<Event<Boolean>> loginSuccessEvent = new MutableLiveData<>();
    private final MutableLiveData<Event<String>> registerSuccessEvent = new MutableLiveData<>();
    private final MutableLiveData<Event<String>> errorEvent = new MutableLiveData<>();

    public AuthViewModel(@NonNull Application application) {
        super(application);
        this.authRepository = new AuthRepository(new SessionManager(application));
    }

    public LiveData<Boolean> getIsLoading() {
        return isLoading;
    }

    public LiveData<Event<Boolean>> getLoginSuccessEvent() {
        return loginSuccessEvent;
    }

    public LiveData<Event<String>> getRegisterSuccessEvent() {
        return registerSuccessEvent;
    }

    public LiveData<Event<String>> getErrorEvent() {
        return errorEvent;
    }

    public void login(String username, String password) {
        String cleanUser = username != null ? username.trim() : "";
        String cleanPass = password != null ? password : "";

        if (cleanUser.isEmpty() || cleanPass.isEmpty()) {
            errorEvent.setValue(new Event<>("Please enter your username and password"));
            return;
        }

        isLoading.setValue(true);
        authRepository.login(cleanUser, cleanPass, new RepositoryCallback<String>() {
            @Override
            public void onSuccess(String token) {
                isLoading.setValue(false);
                loginSuccessEvent.setValue(new Event<>(true));
            }

            @Override
            public void onError(String message) {
                isLoading.setValue(false);
                errorEvent.setValue(new Event<>(message));
            }
        });
    }

    public void register(String username, String password, String phoneNumber, String deviceId) {
        String cleanUser = username != null ? username.trim() : "";
        String cleanPass = password != null ? password.trim() : "";
        String cleanPhone = phoneNumber != null ? phoneNumber.trim() : "";
        String cleanDevice = deviceId != null ? deviceId.trim() : "";

        if (cleanUser.isEmpty() || cleanPass.isEmpty() || cleanPhone.isEmpty() || cleanDevice.isEmpty()) {
            errorEvent.setValue(new Event<>("Please complete all required fields"));
            return;
        }
        if (!cleanPhone.startsWith("+")) {
            errorEvent.setValue(new Event<>("Phone number must include country code (e.g. +639...)"));
            return;
        }

        isLoading.setValue(true);
        authRepository.register(cleanUser, cleanPass, cleanPhone, cleanDevice, new RepositoryCallback<String>() {
            @Override
            public void onSuccess(String message) {
                isLoading.setValue(false);
                registerSuccessEvent.setValue(new Event<>("Account created successfully"));
            }

            @Override
            public void onError(String message) {
                isLoading.setValue(false);
                errorEvent.setValue(new Event<>(message));
            }
        });
    }
}
