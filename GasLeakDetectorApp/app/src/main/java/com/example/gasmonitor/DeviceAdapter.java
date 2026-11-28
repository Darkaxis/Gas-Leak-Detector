package com.example.gasmonitor;

import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageButton;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import java.util.List;

public class DeviceAdapter extends RecyclerView.Adapter<DeviceAdapter.DeviceViewHolder> {
    private List<String> deviceIds;
    private OnDeviceRemoveListener listener;

    public DeviceAdapter(List<String> deviceIds, OnDeviceRemoveListener listener) {
        this.deviceIds = deviceIds;
        this.listener = listener;
    }

    public interface OnDeviceRemoveListener {
        void onDeviceRemove(String deviceId);
    }

    @NonNull
    @Override
    public DeviceViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View view = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_device, parent, false);
        return new DeviceViewHolder(view);
    }




    @Override
    public void onBindViewHolder(@NonNull DeviceViewHolder holder, int position) {
        String deviceId = deviceIds.get(position);
        holder.deviceIdText.setText(deviceId);
        holder.removeButton.setOnClickListener(v -> {
            if (listener != null) {
                listener.onDeviceRemove(deviceId);
            }
        });
    }

    @Override
    public int getItemCount() {
        return deviceIds.size();
    }

    public void updateDevices(List<String> deviceIds) {
        this.deviceIds = deviceIds;
        notifyDataSetChanged();
    }

    static class DeviceViewHolder extends RecyclerView.ViewHolder {
        TextView deviceIdText;
        ImageButton removeButton;

        DeviceViewHolder(@NonNull View itemView) {
            super(itemView);
            deviceIdText = itemView.findViewById(R.id.deviceIdText);
            removeButton = itemView.findViewById(R.id.removeDeviceButton);
        }
    }
}