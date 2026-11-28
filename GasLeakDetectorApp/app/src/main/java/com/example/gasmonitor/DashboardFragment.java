package com.example.gasmonitor;

import android.app.Activity;
import android.app.Dialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.Fragment;
import androidx.lifecycle.ViewModelProvider;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import com.example.gasmonitor.databinding.FragmentDashboardBinding;
import com.example.gasmonitor.ui.dashboard.DashboardViewModel;
import com.example.gasmonitor.util.GasLevelFormatter;
import com.github.mikephil.charting.components.Legend;
import com.github.mikephil.charting.components.XAxis;
import com.github.mikephil.charting.components.YAxis;
import com.github.mikephil.charting.data.Entry;
import com.github.mikephil.charting.data.LineData;
import com.github.mikephil.charting.data.LineDataSet;
import com.github.mikephil.charting.formatter.IndexAxisValueFormatter;
import com.google.android.material.button.MaterialButton;

import java.io.IOException;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public class DashboardFragment extends Fragment {
    private FragmentDashboardBinding binding;
    private DashboardViewModel viewModel;

    private final List<String> deviceIds = new ArrayList<>();
    private ArrayAdapter<String> deviceAdapter;
    private GasHistoryAdapter historyAdapter;
    private boolean updatingSpinnerSelection = false;

    private byte[] pendingPdfBytes;
    private ActivityResultLauncher<Intent> createDocumentLauncher;

    private Dialog historyDialog;
    private SwipeRefreshLayout historySwipeRefresh;
    private TextView historyEmptyState;

    @Override
    public void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createDocumentLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(),
                result -> {
                    if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                        Uri uri = result.getData().getData();
                        if (uri != null) {
                            writePdfToUri(uri);
                        }
                    }
                });
    }

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        binding = FragmentDashboardBinding.inflate(inflater, container, false);
        viewModel = new ViewModelProvider(this).get(DashboardViewModel.class);

        historyAdapter = new GasHistoryAdapter();
        setupDeviceSelector();
        setupLineChart();
        setupListeners();
        observeViewModel();

        return binding.getRoot();
    }

    @Override
    public void onResume() {
        super.onResume();
        viewModel.refreshSelectedDevice(false);
        viewModel.startAutoRefresh();
    }

    @Override
    public void onPause() {
        super.onPause();
        viewModel.stopAutoRefresh();
    }

    private void setupDeviceSelector() {
        deviceAdapter = new ArrayAdapter<>(requireContext(), R.layout.device_spinner_item, deviceIds);
        deviceAdapter.setDropDownViewResource(R.layout.device_spinner_item);
        binding.deviceSelector.setAdapter(deviceAdapter);

        binding.deviceSelector.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                if (!updatingSpinnerSelection && position >= 0 && position < deviceIds.size()) {
                    viewModel.selectDevice(deviceIds.get(position));
                }
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {
                // No-op
            }
        });
    }

    private void setupListeners() {
        binding.swipeRefresh.setColorSchemeResources(R.color.brand_primary);
        binding.swipeRefresh.setOnRefreshListener(() -> viewModel.refreshSelectedDevice(true));
        binding.exportPdfButton.setOnClickListener(v -> viewModel.exportAllDevicesToPdf());
        binding.gasLevelChart.setOnClickListener(v -> showHistoryDialog());
        binding.viewHistoryButton.setOnClickListener(v -> showHistoryDialog());
    }

    private void observeViewModel() {
        viewModel.getDeviceIds().observe(getViewLifecycleOwner(), devices -> {
            deviceIds.clear();
            if (devices != null) {
                deviceIds.addAll(devices);
            }
            deviceAdapter.notifyDataSetChanged();
            syncSpinnerSelection(viewModel.getSelectedDeviceId().getValue());
        });

        viewModel.getSelectedDeviceId().observe(getViewLifecycleOwner(), this::syncSpinnerSelection);

        viewModel.getIsRefreshing().observe(getViewLifecycleOwner(), refreshing -> {
            boolean isRef = Boolean.TRUE.equals(refreshing);
            binding.swipeRefresh.setRefreshing(isRef);
            if (historySwipeRefresh != null) {
                historySwipeRefresh.setRefreshing(isRef);
            }
        });

        viewModel.getLatestReading().observe(getViewLifecycleOwner(), this::renderLatestReading);

        viewModel.getHistoryData().observe(getViewLifecycleOwner(), data -> {
            List<GasData> list = data != null ? data : new ArrayList<>();
            historyAdapter.updateData(new ArrayList<>(list));
            updateLineChart(list);
            if (historyEmptyState != null) {
                historyEmptyState.setVisibility(list.isEmpty() ? View.VISIBLE : View.GONE);
            }
        });

        viewModel.getShowResetAlertEvent().observe(getViewLifecycleOwner(), event -> {
            if (event != null && event.getContentIfNotHandled() != null) {
                showResetInstructionsDialog();
            }
        });

        viewModel.getPdfReadyEvent().observe(getViewLifecycleOwner(), event -> {
            byte[] bytes = event != null ? event.getContentIfNotHandled() : null;
            if (bytes != null) {
                pendingPdfBytes = bytes;
                launchFileSaver();
            }
        });

        viewModel.getMessageEvent().observe(getViewLifecycleOwner(), event -> {
            String msg = event != null ? event.getContentIfNotHandled() : null;
            if (msg != null && getContext() != null) {
                Toast.makeText(getContext(), msg, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void syncSpinnerSelection(@Nullable String selectedId) {
        if (selectedId == null || deviceIds.isEmpty() || binding == null) return;
        int index = deviceIds.indexOf(selectedId);
        if (index >= 0 && binding.deviceSelector.getSelectedItemPosition() != index) {
            updatingSpinnerSelection = true;
            binding.deviceSelector.setSelection(index);
            updatingSpinnerSelection = false;
        }
    }

    private void renderLatestReading(@Nullable GasData data) {
        if (binding == null || getContext() == null) return;

        if (data == null) {
            binding.currentGasLevel.setText("--");
            binding.currentGasLevel.setTextColor(ContextCompat.getColor(requireContext(), R.color.text_primary));
            binding.statusBadge.setText("No Data");
            binding.statusBadge.setTextColor(ContextCompat.getColor(requireContext(), R.color.text_secondary));
            binding.statusBadge.setBackgroundTintList(
                    ColorStateList.valueOf(ContextCompat.getColor(requireContext(), R.color.surface_subtle)));
            binding.gasLevelGauge.setProgressCompat(0, true);
            binding.lastUpdated.setText("Waiting for sensor readings...");
            return;
        }

        double level = data.getGasLevel();
        int accentColor = GasLevelFormatter.getStatusTextColor(requireContext(), level);
        int pillBgColor = GasLevelFormatter.getStatusContainerColor(requireContext(), level);

        binding.currentGasLevel.setText(GasLevelFormatter.formatPpmValue(level));
        binding.currentGasLevel.setTextColor(accentColor);

        binding.statusBadge.setText(GasLevelFormatter.getSeverityLabel(level));
        binding.statusBadge.setTextColor(accentColor);
        binding.statusBadge.setBackgroundTintList(ColorStateList.valueOf(pillBgColor));

        binding.gasLevelGauge.setIndicatorColor(accentColor);
        binding.gasLevelGauge.setProgressCompat(GasLevelFormatter.getGaugeProgress(level), true);

        String formattedTime = GasLevelFormatter.formatDisplayDate(data.getDate());
        binding.lastUpdated.setText(formattedTime.isEmpty()
                ? "Updated just now"
                : "Last reading: " + formattedTime);
    }

    private void setupLineChart() {
        int cardBg = ContextCompat.getColor(requireContext(), R.color.surface_card);
        int axisText = ContextCompat.getColor(requireContext(), R.color.text_secondary);
        int gridColor = ContextCompat.getColor(requireContext(), R.color.outline_subtle);

        binding.gasLevelChart.setViewPortOffsets(88f, 28f, 28f, 56f);
        binding.gasLevelChart.setBackgroundColor(cardBg);
        binding.gasLevelChart.getDescription().setEnabled(false);
        binding.gasLevelChart.setTouchEnabled(true);
        binding.gasLevelChart.setDragEnabled(false);
        binding.gasLevelChart.setScaleEnabled(false);
        binding.gasLevelChart.setDoubleTapToZoomEnabled(false);
        binding.gasLevelChart.setHighlightPerTapEnabled(false);
        binding.gasLevelChart.setClickable(true);
        binding.gasLevelChart.setPinchZoom(false);
        binding.gasLevelChart.setDrawGridBackground(false);
        binding.gasLevelChart.setDrawBorders(false);
        binding.gasLevelChart.setNoDataText("No readings yet");
        binding.gasLevelChart.setNoDataTextColor(axisText);

        XAxis xAxis = binding.gasLevelChart.getXAxis();
        xAxis.setPosition(XAxis.XAxisPosition.BOTTOM);
        xAxis.setDrawAxisLine(false);
        xAxis.setDrawGridLines(false);
        xAxis.setGranularity(1f);
        xAxis.setGranularityEnabled(true);
        xAxis.setTextColor(axisText);
        xAxis.setTextSize(11f);
        xAxis.setYOffset(8f);

        YAxis leftAxis = binding.gasLevelChart.getAxisLeft();
        leftAxis.setAxisMinimum(0f);
        leftAxis.setAxisMaximum(1200f);
        leftAxis.setLabelCount(5, true);
        leftAxis.setTextColor(axisText);
        leftAxis.setTextSize(11f);
        leftAxis.setDrawAxisLine(false);
        leftAxis.setGridColor(gridColor);
        leftAxis.setGridLineWidth(1f);
        leftAxis.setXOffset(8f);

        binding.gasLevelChart.getAxisRight().setEnabled(false);
        Legend legend = binding.gasLevelChart.getLegend();
        legend.setEnabled(false);
    }

    private void updateLineChart(List<GasData> data) {
        if (binding == null || getContext() == null) return;
        if (data == null || data.isEmpty()) {
            binding.gasLevelChart.clear();
            binding.gasLevelChart.invalidate();
            return;
        }

        int count = Math.min(data.size(), 10);
        List<Entry> entries = new ArrayList<>();
        List<String> xLabels = new ArrayList<>();
        for (int i = count - 1, index = 0; i >= 0; i--, index++) {
            float value = (float) Math.max(0, Math.min(1200, data.get(i).getGasLevel()));
            entries.add(new Entry(index, value));
            xLabels.add(GasLevelFormatter.formatChartTime(data.get(i).getDate()));
        }

        int curveColor = GasLevelFormatter.getStatusTextColor(requireContext(), data.get(0).getGasLevel());

        LineDataSet dataSet = new LineDataSet(entries, "Gas level");
        dataSet.setColor(curveColor);
        dataSet.setLineWidth(2.8f);
        dataSet.setDrawCircles(true);
        dataSet.setCircleColor(curveColor);
        dataSet.setCircleRadius(3.2f);
        dataSet.setDrawCircleHole(false);
        dataSet.setMode(LineDataSet.Mode.CUBIC_BEZIER);
        dataSet.setDrawValues(false);
        dataSet.setHighlightEnabled(false);
        dataSet.setDrawFilled(true);
        dataSet.setFillColor(curveColor);
        dataSet.setFillAlpha(45);

        binding.gasLevelChart.setData(new LineData(dataSet));
        binding.gasLevelChart.getXAxis().setValueFormatter(new IndexAxisValueFormatter(xLabels));
        binding.gasLevelChart.getXAxis().setLabelCount(Math.min(5, xLabels.size()), true);
        binding.gasLevelChart.invalidate();
    }

    private void showResetInstructionsDialog() {
        if (!isAdded() || getContext() == null) return;
        Dialog dialog = new Dialog(requireContext());
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        dialog.setContentView(R.layout.dialog_device_reset);
        if (dialog.getWindow() != null) {
            dialog.getWindow().setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            dialog.getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        }
        dialog.setCancelable(false);

        MaterialButton gotItButton = dialog.findViewById(R.id.gotItButton);
        gotItButton.setOnClickListener(v -> dialog.dismiss());
        dialog.show();
    }

    private void showHistoryDialog() {
        if (!isAdded() || getContext() == null) return;

        if (historyDialog == null) {
            historyDialog = new Dialog(requireContext());
            historyDialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
            historyDialog.setContentView(R.layout.dialog_history);
            historyDialog.setCanceledOnTouchOutside(true);

            Window window = historyDialog.getWindow();
            if (window != null) {
                window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
                window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
            }

            historySwipeRefresh = historyDialog.findViewById(R.id.historySwipeRefresh);
            RecyclerView historyRecyclerView = historyDialog.findViewById(R.id.historyRecyclerView);
            historyEmptyState = historyDialog.findViewById(R.id.historyEmptyState);
            MaterialButton closeButton = historyDialog.findViewById(R.id.closeHistoryButton);

            historyRecyclerView.setLayoutManager(new LinearLayoutManager(getContext()));
            historyRecyclerView.setAdapter(historyAdapter);

            historySwipeRefresh.setColorSchemeResources(R.color.brand_primary);
            historySwipeRefresh.setOnRefreshListener(() -> viewModel.refreshSelectedDevice(true));
            closeButton.setOnClickListener(v -> historyDialog.dismiss());

            historyDialog.setOnDismissListener(d -> {
                if (historySwipeRefresh != null) {
                    historySwipeRefresh.setRefreshing(false);
                }
            });
        }

        List<GasData> current = viewModel.getHistoryData().getValue();
        if (historyEmptyState != null) {
            historyEmptyState.setVisibility(current == null || current.isEmpty() ? View.VISIBLE : View.GONE);
        }
        historyDialog.show();
    }

    private void launchFileSaver() {
        String timeStamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.getDefault()).format(new Date());
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/pdf");
        intent.putExtra(Intent.EXTRA_TITLE, "smartgas_report_" + timeStamp + ".pdf");
        createDocumentLauncher.launch(intent);
    }

    private void writePdfToUri(Uri uri) {
        if (!isAdded() || getContext() == null || pendingPdfBytes == null) return;
        try (OutputStream out = requireContext().getContentResolver().openOutputStream(uri)) {
            if (out != null) {
                out.write(pendingPdfBytes);
                Toast.makeText(getContext(), "PDF report saved", Toast.LENGTH_LONG).show();

                Intent openIntent = new Intent(Intent.ACTION_VIEW);
                openIntent.setDataAndType(uri, "application/pdf");
                openIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try {
                    startActivity(openIntent);
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(getContext(), "No PDF viewer app installed", Toast.LENGTH_SHORT).show();
                }
            }
        } catch (IOException e) {
            Toast.makeText(getContext(), "Error saving PDF: " + e.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public void onDestroyView() {
        super.onDestroyView();
        if (historyDialog != null) {
            if (historyDialog.isShowing()) {
                historyDialog.dismiss();
            }
            historyDialog = null;
        }
        historySwipeRefresh = null;
        historyEmptyState = null;
        binding = null;
    }
}
