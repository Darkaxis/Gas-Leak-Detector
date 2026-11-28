package com.example.gasmonitor;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;

import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.example.gasmonitor.data.local.SessionManager;
import com.example.gasmonitor.util.GasLevelFormatter;

import java.util.List;
import java.util.Locale;

import retrofit2.Call;
import retrofit2.Callback;
import retrofit2.Response;

public class GasMonitorService extends Service {
    private static final String TAG = "GasMonitorService";
    private static final int FOREGROUND_NOTIFICATION_ID = 1000;
    private static final int ALERT_NOTIFICATION_ID = 1001;
    private static final String MONITORING_CHANNEL_ID = "gas_monitor_status_channel";
    private static final String ALERT_CHANNEL_ID = "gas_monitor_alert_channel";
    private static final long CHECK_INTERVAL_MS = 60_000L;
    private static final long INITIAL_DELAY_MS = 15_000L;
    private static final long ALERT_COOLDOWN_MS = 120_000L;

    private Handler handler;
    private ApiService apiService;
    private SessionManager sessionManager;
    private long lastAlertTimeMs = 0L;

    private final Runnable checkRunnable = new Runnable() {
        @Override
        public void run() {
            checkGasLevels();
            handler.postDelayed(this, CHECK_INTERVAL_MS);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        sessionManager = new SessionManager(this);
        apiService = RetrofitClient.getClient().create(ApiService.class);
        handler = new Handler(Looper.getMainLooper());
        createNotificationChannels();
        startAsForegroundService();
        handler.postDelayed(checkRunnable, INITIAL_DELAY_MS);
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager == null) return;

            NotificationChannel statusChannel = new NotificationChannel(
                    MONITORING_CHANNEL_ID,
                    "SmartGas Background Status",
                    NotificationManager.IMPORTANCE_LOW
            );
            statusChannel.setDescription("Ongoing background gas safety monitoring");
            manager.createNotificationChannel(statusChannel);

            NotificationChannel alertChannel = new NotificationChannel(
                    ALERT_CHANNEL_ID,
                    "SmartGas Leak Alerts",
                    NotificationManager.IMPORTANCE_HIGH
            );
            alertChannel.setDescription("Critical alerts for high gas levels");
            alertChannel.enableVibration(true);
            alertChannel.setVibrationPattern(new long[]{0, 500, 250, 500});
            alertChannel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
            manager.createNotificationChannel(alertChannel);
        }
    }

    private void startAsForegroundService() {
        Intent openIntent = new Intent(this, MainActivity.class);
        PendingIntent pendingIntent = PendingIntent.getActivity(
                this,
                0,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification notification = new NotificationCompat.Builder(this, MONITORING_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_logo)
                .setContentTitle("SmartGas Active")
                .setContentText("Monitoring your gas sensors in the background")
                .setOngoing(true)
                .setContentIntent(pendingIntent)
                .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                    FOREGROUND_NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            );
        } else {
            startForeground(FOREGROUND_NOTIFICATION_ID, notification);
        }
    }

    private void checkGasLevels() {
        if (!sessionManager.isLoggedIn()) {
            stopSelf();
            return;
        }

        apiService.getUserData(sessionManager.getBearerToken()).enqueue(new Callback<List<GasData>>() {
            @Override
            public void onResponse(Call<List<GasData>> call, Response<List<GasData>> response) {
                if (response.isSuccessful() && response.body() != null && !response.body().isEmpty()) {
                    for (GasData reading : response.body()) {
                        if (reading.getGasLevel() >= GasLevelFormatter.HIGH_THRESHOLD) {
                            long now = System.currentTimeMillis();
                            if (now - lastAlertTimeMs >= ALERT_COOLDOWN_MS) {
                                lastAlertTimeMs = now;
                                showAlertNotification(reading.getGasLevel());
                            }
                            break;
                        }
                    }
                }
            }

            @Override
            public void onFailure(Call<List<GasData>> call, Throwable t) {
                Log.e(TAG, "Failed to check gas levels", t);
            }
        });
    }

    private void showAlertNotification(double gasLevel) {
        Intent intent = new Intent(this, MainActivity.class);
        intent.putExtra(MainActivity.EXTRA_SHOW_RESET_DIALOG, true);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);

        PendingIntent pendingIntent = PendingIntent.getActivity(
                this,
                1,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, ALERT_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_logo)
                .setContentTitle("DANGER: HIGH GAS LEVELS")
                .setContentText(String.format(Locale.getDefault(),
                        "Detected %.0f PPM. Tap for safety and reset instructions.", gasLevel))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent)
                .setVibrate(new long[]{0, 500, 250, 500})
                .setLights(Color.RED, 3000, 3000);

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
                ActivityCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                        == PackageManager.PERMISSION_GRANTED) {
            NotificationManagerCompat.from(this).notify(ALERT_NOTIFICATION_ID, builder.build());
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        if (handler != null) {
            handler.removeCallbacksAndMessages(null);
        }
    }
}
