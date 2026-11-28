package com.example.gasmonitor.ui.dashboard;

import android.app.Application;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.lifecycle.AndroidViewModel;
import androidx.lifecycle.LiveData;
import androidx.lifecycle.MutableLiveData;

import com.example.gasmonitor.GasData;
import com.example.gasmonitor.UserProfile;
import com.example.gasmonitor.data.local.SessionManager;
import com.example.gasmonitor.data.repository.GasRepository;
import com.example.gasmonitor.data.repository.RepositoryCallback;
import com.example.gasmonitor.util.Event;
import com.example.gasmonitor.util.GasLevelFormatter;
import com.example.gasmonitor.util.GasReportPdfGenerator;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class DashboardViewModel extends AndroidViewModel {
    private static final long REFRESH_INTERVAL_MS = 5000L;
    private static final long ALERT_COOLDOWN_MS = 10_000L;

    private final SessionManager sessionManager;
    private final GasRepository gasRepository;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService pdfExecutor = Executors.newSingleThreadExecutor();

    private final MutableLiveData<List<String>> deviceIds = new MutableLiveData<>(new ArrayList<>());
    private final MutableLiveData<String> selectedDeviceId = new MutableLiveData<>();
    private final MutableLiveData<List<GasData>> historyData = new MutableLiveData<>(new ArrayList<>());
    private final MutableLiveData<GasData> latestReading = new MutableLiveData<>();
    private final MutableLiveData<Boolean> isRefreshing = new MutableLiveData<>(false);
    private final MutableLiveData<Event<String>> messageEvent = new MutableLiveData<>();
    private final MutableLiveData<Event<Boolean>> showResetAlertEvent = new MutableLiveData<>();
    private final MutableLiveData<Event<byte[]>> pdfReadyEvent = new MutableLiveData<>();

    private boolean isAlertDialogShown = false;
    private boolean isCooldownActive = false;

    private final Runnable refreshRunnable = new Runnable() {
        @Override
        public void run() {
            refreshSelectedDevice(false);
            handler.postDelayed(this, REFRESH_INTERVAL_MS);
        }
    };

    public DashboardViewModel(@NonNull Application application) {
        super(application);
        this.sessionManager = new SessionManager(application);
        this.gasRepository = new GasRepository(sessionManager);
        loadDevices();
    }

    public LiveData<List<String>> getDeviceIds() {
        return deviceIds;
    }

    public LiveData<String> getSelectedDeviceId() {
        return selectedDeviceId;
    }

    public LiveData<List<GasData>> getHistoryData() {
        return historyData;
    }

    public LiveData<GasData> getLatestReading() {
        return latestReading;
    }

    public LiveData<Boolean> getIsRefreshing() {
        return isRefreshing;
    }

    public LiveData<Event<String>> getMessageEvent() {
        return messageEvent;
    }

    public LiveData<Event<Boolean>> getShowResetAlertEvent() {
        return showResetAlertEvent;
    }

    public LiveData<Event<byte[]>> getPdfReadyEvent() {
        return pdfReadyEvent;
    }

    public void loadDevices() {
        gasRepository.getUserProfile(new RepositoryCallback<UserProfile>() {
            @Override
            public void onSuccess(UserProfile profile) {
                List<String> devices = profile.getDeviceIds();
                if (devices == null) {
                    devices = new ArrayList<>();
                }
                deviceIds.setValue(new ArrayList<>(devices));

                if (!devices.isEmpty()) {
                    String saved = sessionManager.getSelectedDeviceId(devices.get(0));
                    String active = devices.contains(saved) ? saved : devices.get(0);
                    selectDevice(active);
                } else {
                    selectedDeviceId.setValue(null);
                    historyData.setValue(new ArrayList<>());
                    latestReading.setValue(null);
                }
            }

            @Override
            public void onError(String message) {
                messageEvent.setValue(new Event<>(message));
            }
        });
    }

    public void selectDevice(String deviceId) {
        if (deviceId == null || deviceId.isEmpty()) return;
        String current = selectedDeviceId.getValue();
        sessionManager.saveSelectedDeviceId(deviceId);
        if (!deviceId.equals(current)) {
            selectedDeviceId.setValue(deviceId);
        }
        refreshSelectedDevice(true);
    }

    public void refreshSelectedDevice(boolean showSpinner) {
        String activeId = selectedDeviceId.getValue();
        if (activeId == null || activeId.isEmpty()) {
            isRefreshing.setValue(false);
            return;
        }
        if (showSpinner) {
            isRefreshing.setValue(true);
        }

        gasRepository.getDeviceData(activeId, new RepositoryCallback<List<GasData>>() {
            @Override
            public void onSuccess(List<GasData> data) {
                isRefreshing.setValue(false);
                historyData.setValue(data);
                if (!data.isEmpty()) {
                    GasData latest = data.get(0);
                    latestReading.setValue(latest);
                    evaluateAlertState(latest.getGasLevel());
                } else {
                    latestReading.setValue(null);
                }
            }

            @Override
            public void onError(String message) {
                isRefreshing.setValue(false);
                if (showSpinner) {
                    messageEvent.setValue(new Event<>(message));
                }
            }
        });
    }

    private void evaluateAlertState(double gasLevel) {
        if (gasLevel >= GasLevelFormatter.HIGH_THRESHOLD) {
            if (!isAlertDialogShown && !isCooldownActive) {
                isAlertDialogShown = true;
                isCooldownActive = true;
                showResetAlertEvent.setValue(new Event<>(true));
                handler.postDelayed(() -> isCooldownActive = false, ALERT_COOLDOWN_MS);
            }
        } else {
            isAlertDialogShown = false;
        }
    }

    public void startAutoRefresh() {
        handler.removeCallbacks(refreshRunnable);
        handler.postDelayed(refreshRunnable, REFRESH_INTERVAL_MS);
    }

    public void stopAutoRefresh() {
        handler.removeCallbacks(refreshRunnable);
    }

    public void exportAllDevicesToPdf() {
        isRefreshing.setValue(true);
        gasRepository.getUserProfile(new RepositoryCallback<UserProfile>() {
            @Override
            public void onSuccess(UserProfile profile) {
                List<String> devices = profile.getDeviceIds();
                if (devices == null || devices.isEmpty()) {
                    isRefreshing.setValue(false);
                    messageEvent.setValue(new Event<>("No devices available to export"));
                    return;
                }

                gasRepository.fetchAllDevicesData(devices, new RepositoryCallback<Map<String, List<GasData>>>() {
                    @Override
                    public void onSuccess(Map<String, List<GasData>> allData) {
                        pdfExecutor.execute(() -> {
                            try {
                                byte[] bytes = GasReportPdfGenerator.generate(allData);
                                isRefreshing.postValue(false);
                                pdfReadyEvent.postValue(new Event<>(bytes));
                            } catch (IOException e) {
                                isRefreshing.postValue(false);
                                messageEvent.postValue(new Event<>("Error creating PDF: " + e.getMessage()));
                            }
                        });
                    }

                    @Override
                    public void onError(String message) {
                        isRefreshing.setValue(false);
                        messageEvent.setValue(new Event<>(message));
                    }
                });
            }

            @Override
            public void onError(String message) {
                isRefreshing.setValue(false);
                messageEvent.setValue(new Event<>(message));
            }
        });
    }

    @Override
    protected void onCleared() {
        super.onCleared();
        handler.removeCallbacksAndMessages(null);
        pdfExecutor.shutdownNow();
    }
}
