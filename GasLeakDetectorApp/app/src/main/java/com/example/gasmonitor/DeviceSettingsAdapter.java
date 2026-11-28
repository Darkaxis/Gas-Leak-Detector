package com.example.gasmonitor;

import android.content.Context;
import android.content.res.ColorStateList;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.recyclerview.widget.RecyclerView;

import com.google.android.material.materialswitch.MaterialSwitch;

import java.util.List;

public class DeviceSettingsAdapter extends RecyclerView.Adapter<DeviceSettingsAdapter.ViewHolder> {
    private List<DeviceStatus> devices;
    private final DeviceSettingsListener listener;
    private boolean globalSettingsEnabled;

    public interface DeviceSettingsListener {
        void onDeviceSettingsChanged(String deviceId, boolean valve, boolean breaker);
    }

    public DeviceSettingsAdapter(List<DeviceStatus> devices, DeviceSettingsListener listener) {
        this.devices = devices;
        this.listener = listener;
        this.globalSettingsEnabled = false;
    }

    @NonNull
    @Override
    public ViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View view = LayoutInflater.from(parent.getContext())
                .inflate(R.layout.item_device_settings, parent, false);
        return new ViewHolder(view);
    }

    @Override
    public void onBindViewHolder(@NonNull ViewHolder holder, int position) {
        DeviceStatus device = devices.get(position);
        Context context = holder.itemView.getContext();
        holder.deviceIdText.setText(device.getDeviceId());

        bindStatusPill(context, holder.deviceStatusPill, device.getStatus());

        holder.valveSwitch.setOnCheckedChangeListener(null);
        holder.breakerSwitch.setOnCheckedChangeListener(null);

        holder.valveSwitch.setChecked(device.isValve());
        holder.breakerSwitch.setChecked(device.isBreaker());
        holder.valveSwitch.setEnabled(!globalSettingsEnabled);
        holder.breakerSwitch.setEnabled(!globalSettingsEnabled);

        if (!globalSettingsEnabled) {
            holder.valveSwitch.setOnCheckedChangeListener((buttonView, isChecked) -> {
                if (buttonView.isPressed()) {
                    listener.onDeviceSettingsChanged(
                            device.getDeviceId(),
                            isChecked,
                            holder.breakerSwitch.isChecked()
                    );
                }
            });

            holder.breakerSwitch.setOnCheckedChangeListener((buttonView, isChecked) -> {
                if (buttonView.isPressed()) {
                    listener.onDeviceSettingsChanged(
                            device.getDeviceId(),
                            holder.valveSwitch.isChecked(),
                            isChecked
                    );
                }
            });
        }
    }

    private void bindStatusPill(Context context, TextView pill, String status) {
        String normalized = status != null ? status.toLowerCase() : "offline";
        int textColor;
        int bgColor;
        String label;

        switch (normalized) {
            case "alert":
                label = "Alert";
                textColor = ContextCompat.getColor(context, R.color.status_danger);
                bgColor = ContextCompat.getColor(context, R.color.status_danger_bg);
                break;
            case "warning":
                label = "Moderate";
                textColor = ContextCompat.getColor(context, R.color.status_warning);
                bgColor = ContextCompat.getColor(context, R.color.status_warning_bg);
                break;
            case "normal":
                label = "Safe";
                textColor = ContextCompat.getColor(context, R.color.status_safe);
                bgColor = ContextCompat.getColor(context, R.color.status_safe_bg);
                break;
            default:
                label = "Offline";
                textColor = ContextCompat.getColor(context, R.color.text_secondary);
                bgColor = ContextCompat.getColor(context, R.color.outline_subtle);
                break;
        }

        pill.setText(label);
        pill.setTextColor(textColor);
        pill.setBackgroundTintList(ColorStateList.valueOf(bgColor));
    }

    @Override
    public int getItemCount() {
        return devices.size();
    }

    public void updateDevices(List<DeviceStatus> devices) {
        this.devices = devices;
        notifyDataSetChanged();
    }

    public void setGlobalSettingsEnabled(boolean enabled) {
        this.globalSettingsEnabled = enabled;
        notifyDataSetChanged();
    }

    static class ViewHolder extends RecyclerView.ViewHolder {
        final TextView deviceIdText;
        final TextView deviceStatusPill;
        final MaterialSwitch valveSwitch;
        final MaterialSwitch breakerSwitch;

        ViewHolder(View itemView) {
            super(itemView);
            deviceIdText = itemView.findViewById(R.id.deviceIdText);
            deviceStatusPill = itemView.findViewById(R.id.deviceStatusPill);
            valveSwitch = itemView.findViewById(R.id.valveSwitch);
            breakerSwitch = itemView.findViewById(R.id.breakerSwitch);
        }
    }
}
