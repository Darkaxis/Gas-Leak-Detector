package com.example.gasmonitor.util;

import android.content.Context;

import androidx.core.content.ContextCompat;

import com.example.gasmonitor.R;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

public final class GasLevelFormatter {
    public static final double MODERATE_THRESHOLD = 500.0;
    public static final double HIGH_THRESHOLD = 1000.0;
    public static final double GAUGE_MAX_PPM = 1200.0;

    public enum Severity {
        NORMAL,
        MODERATE,
        HIGH
    }

    private GasLevelFormatter() {
    }

    public static Severity getSeverity(double gasLevel) {
        if (gasLevel >= HIGH_THRESHOLD) {
            return Severity.HIGH;
        }
        if (gasLevel >= MODERATE_THRESHOLD) {
            return Severity.MODERATE;
        }
        return Severity.NORMAL;
    }

    public static String getSeverityLabel(double gasLevel) {
        switch (getSeverity(gasLevel)) {
            case HIGH:
                return "High Risk";
            case MODERATE:
                return "Moderate";
            default:
                return "Safe";
        }
    }

    public static int getStatusTextColor(Context context, double gasLevel) {
        switch (getSeverity(gasLevel)) {
            case HIGH:
                return ContextCompat.getColor(context, R.color.status_danger);
            case MODERATE:
                return ContextCompat.getColor(context, R.color.status_warning);
            default:
                return ContextCompat.getColor(context, R.color.status_safe);
        }
    }

    public static int getStatusContainerColor(Context context, double gasLevel) {
        switch (getSeverity(gasLevel)) {
            case HIGH:
                return ContextCompat.getColor(context, R.color.status_danger_bg);
            case MODERATE:
                return ContextCompat.getColor(context, R.color.status_warning_bg);
            default:
                return ContextCompat.getColor(context, R.color.status_safe_bg);
        }
    }

    public static int getGaugeProgress(double gasLevel) {
        double clamped = Math.max(0.0, Math.min(GAUGE_MAX_PPM, gasLevel));
        return (int) Math.round((clamped / GAUGE_MAX_PPM) * 100.0);
    }

    public static String formatPpmValue(double gasLevel) {
        return String.format(Locale.getDefault(), "%.1f", gasLevel);
    }

    public static String formatDisplayDate(String isoDate) {
        Date parsed = parseIsoDate(isoDate);
        if (parsed == null) {
            return isoDate != null ? isoDate : "";
        }
        return new SimpleDateFormat("MMM dd, hh:mm a", Locale.getDefault()).format(parsed);
    }

    public static String formatChartTime(String isoDate) {
        Date parsed = parseIsoDate(isoDate);
        if (parsed == null) {
            return "";
        }
        return new SimpleDateFormat("hh:mm a", Locale.getDefault()).format(parsed);
    }

    private static Date parseIsoDate(String isoDate) {
        if (isoDate == null || isoDate.isEmpty()) {
            return null;
        }
        try {
            SimpleDateFormat isoFormat = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
            isoFormat.setTimeZone(TimeZone.getTimeZone("UTC"));
            return isoFormat.parse(isoDate);
        } catch (ParseException e) {
            return null;
        }
    }
}
