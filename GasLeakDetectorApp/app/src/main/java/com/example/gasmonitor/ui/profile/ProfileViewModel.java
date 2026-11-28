package com.example.gasmonitor.ui.profile;

import android.app.Application;

import androidx.annotation.NonNull;
import androidx.lifecycle.AndroidViewModel;
import androidx.lifecycle.LiveData;
import androidx.lifecycle.MutableLiveData;

import com.example.gasmonitor.DeviceStatus;
import com.example.gasmonitor.UserProfile;
import com.example.gasmonitor.data.local.SessionManager;
import com.example.gasmonitor.data.repository.GasRepository;
import com.example.gasmonitor.data.repository.RepositoryCallback;
import com.example.gasmonitor.util.Event;

import java.util.ArrayList;
import java.util.List;

public class ProfileViewModel extends AndroidViewModel {
    private final SessionManager sessionManager;
    private final GasRepository gasRepository;

    private final MutableLiveData<UserProfile> userProfile = new MutableLiveData<>();
    private final MutableLiveData<List<DeviceStatus>> devicesStatus = new MutableLiveData<>(new ArrayList<>());
    private final MutableLiveData<Boolean> isLoading = new MutableLiveData<>(false);
    private final MutableLiveData<Boolean> globalSettingsEnabled = new MutableLiveData<>();
    private final MutableLiveData<Boolean> globalValveEnabled = new MutableLiveData<>();
    private final MutableLiveData<Boolean> globalBreakerEnabled = new MutableLiveData<>();
    private final MutableLiveData<Event<String>> toastEvent = new MutableLiveData<>();
    private final MutableLiveData<Event<Boolean>> loggedOutEvent = new MutableLiveData<>();

    public ProfileViewModel(@NonNull Application application) {
        super(application);
        this.sessionManager = new SessionManager(application);
        this.gasRepository = new GasRepository(sessionManager);

        globalSettingsEnabled.setValue(sessionManager.isGlobalSettingsEnabled());
        globalValveEnabled.setValue(sessionManager.isGlobalValveEnabled());
        globalBreakerEnabled.setValue(sessionManager.isGlobalBreakerEnabled());

        loadProfileAndDevices();
    }

    public LiveData<UserProfile> getUserProfile() {
        return userProfile;
    }

    public LiveData<List<DeviceStatus>> getDevicesStatus() {
        return devicesStatus;
    }

    public LiveData<Boolean> getIsLoading() {
        return isLoading;
    }

    public LiveData<Boolean> getGlobalSettingsEnabled() {
        return globalSettingsEnabled;
    }

    public LiveData<Boolean> getGlobalValveEnabled() {
        return globalValveEnabled;
    }

    public LiveData<Boolean> getGlobalBreakerEnabled() {
        return globalBreakerEnabled;
    }

    public LiveData<Event<String>> getToastEvent() {
        return toastEvent;
    }

    public LiveData<Event<Boolean>> getLoggedOutEvent() {
        return loggedOutEvent;
    }

    public void loadProfileAndDevices() {
        isLoading.setValue(true);
        gasRepository.getUserProfile(new RepositoryCallback<UserProfile>() {
            @Override
            public void onSuccess(UserProfile profile) {
                userProfile.setValue(profile);
            }

            @Override
            public void onError(String message) {
                toastEvent.setValue(new Event<>(message));
            }
        });

        gasRepository.getDevicesStatus(new RepositoryCallback<List<DeviceStatus>>() {
            @Override
            public void onSuccess(List<DeviceStatus> statusList) {
                isLoading.setValue(false);
                devicesStatus.setValue(statusList);
            }

            @Override
            public void onError(String message) {
                isLoading.setValue(false);
                toastEvent.setValue(new Event<>(message));
            }
        });
    }

    public void addDevice(String deviceId) {
        String cleanId = deviceId != null ? deviceId.trim() : "";
        if (cleanId.isEmpty()) {
            toastEvent.setValue(new Event<>("Please enter a device ID"));
            return;
        }

        isLoading.setValue(true);
        gasRepository.addDevice(cleanId, new RepositoryCallback<String>() {
            @Override
            public void onSuccess(String data) {
                toastEvent.setValue(new Event<>("Device added successfully"));
                loadProfileAndDevices();
            }

            @Override
            public void onError(String message) {
                isLoading.setValue(false);
                toastEvent.setValue(new Event<>(message));
            }
        });
    }

    public void removeDevice(String deviceId) {
        isLoading.setValue(true);
        gasRepository.removeDevice(deviceId, new RepositoryCallback<String>() {
            @Override
            public void onSuccess(String data) {
                toastEvent.setValue(new Event<>("Device removed successfully"));
                loadProfileAndDevices();
            }

            @Override
            public void onError(String message) {
                isLoading.setValue(false);
                toastEvent.setValue(new Event<>(message));
            }
        });
    }

    public void updateDeviceSettings(String deviceId, boolean valve, boolean breaker) {
        gasRepository.updateDeviceSettings(deviceId, valve, breaker, new RepositoryCallback<String>() {
            @Override
            public void onSuccess(String data) {
                toastEvent.setValue(new Event<>("Settings updated"));
            }

            @Override
            public void onError(String message) {
                toastEvent.setValue(new Event<>(message));
                loadProfileAndDevices();
            }
        });
    }

    public void setGlobalSettingsEnabled(boolean enabled) {
        sessionManager.setGlobalSettingsEnabled(enabled);
        globalSettingsEnabled.setValue(enabled);
    }

    public void updateGlobalSettings(boolean valve, boolean breaker) {
        sessionManager.setGlobalValveEnabled(valve);
        sessionManager.setGlobalBreakerEnabled(breaker);
        globalValveEnabled.setValue(valve);
        globalBreakerEnabled.setValue(breaker);

        if (Boolean.TRUE.equals(globalSettingsEnabled.getValue())) {
            gasRepository.updateGlobalSettings(devicesStatus.getValue(), valve, breaker, new RepositoryCallback<String>() {
                @Override
                public void onSuccess(String data) {
                    toastEvent.setValue(new Event<>("Global settings updated"));
                    loadProfileAndDevices();
                }

                @Override
                public void onError(String message) {
                    toastEvent.setValue(new Event<>(message));
                }
            });
        }
    }

    public void logout() {
        sessionManager.clearSession();
        loggedOutEvent.setValue(new Event<>(true));
    }
}
