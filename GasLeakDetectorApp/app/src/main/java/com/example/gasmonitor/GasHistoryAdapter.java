package com.example.gasmonitor;

import android.content.Context;
import android.content.res.ColorStateList;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.example.gasmonitor.util.GasLevelFormatter;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public class GasHistoryAdapter extends RecyclerView.Adapter<GasHistoryAdapter.ViewHolder> {
    private List<GasData> gasDataList;

    public GasHistoryAdapter() {
        this.gasDataList = new ArrayList<>();
    }

    @NonNull
    @Override
    public ViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View view = LayoutInflater.from(parent.getContext())
                .inflate(R.layout.item_gas_history, parent, false);
        return new ViewHolder(view);
    }

    @Override
    public void onBindViewHolder(@NonNull ViewHolder holder, int position) {
        GasData data = gasDataList.get(position);
        Context context = holder.itemView.getContext();
        double gasLevel = data.getGasLevel();

        int textColor = GasLevelFormatter.getStatusTextColor(context, gasLevel);
        int bgColor = GasLevelFormatter.getStatusContainerColor(context, gasLevel);

        holder.severityIndicator.setBackgroundColor(textColor);
        holder.gasLevel.setText(String.format(Locale.getDefault(), "%.1f PPM", gasLevel));
        holder.timestamp.setText(GasLevelFormatter.formatDisplayDate(data.getDate()));
        holder.severityPill.setText(GasLevelFormatter.getSeverityLabel(gasLevel));
        holder.severityPill.setTextColor(textColor);
        holder.severityPill.setBackgroundTintList(ColorStateList.valueOf(bgColor));
    }

    @Override
    public int getItemCount() {
        return gasDataList.size();
    }

    public void updateData(List<GasData> newData) {
        this.gasDataList = newData != null ? newData : new ArrayList<>();
        notifyDataSetChanged();
    }

    static class ViewHolder extends RecyclerView.ViewHolder {
        final View severityIndicator;
        final TextView gasLevel;
        final TextView timestamp;
        final TextView severityPill;

        ViewHolder(View view) {
            super(view);
            severityIndicator = view.findViewById(R.id.severityIndicator);
            gasLevel = view.findViewById(R.id.gasLevel);
            timestamp = view.findViewById(R.id.timestamp);
            severityPill = view.findViewById(R.id.severityPill);
        }
    }
}
