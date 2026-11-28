package com.example.gasmonitor;

import android.content.Intent;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AlertDialog;
import androidx.fragment.app.Fragment;
import androidx.lifecycle.ViewModelProvider;
import androidx.recyclerview.widget.LinearLayoutManager;

import com.example.gasmonitor.databinding.FragmentProfileBinding;
import com.example.gasmonitor.ui.profile.ProfileViewModel;
import com.journeyapps.barcodescanner.ScanContract;
import com.journeyapps.barcodescanner.ScanOptions;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public class ProfileFragment extends Fragment
        implements DeviceAdapter.OnDeviceRemoveListener, DeviceSettingsAdapter.DeviceSettingsListener {

    private FragmentProfileBinding binding;
    private ProfileViewModel viewModel;

    private DeviceAdapter deviceAdapter;
    private DeviceSettingsAdapter deviceSettingsAdapter;
    private final List<String> deviceIds = new ArrayList<>();
    private final List<DeviceStatus> devices = new ArrayList<>();

    private final ActivityResultLauncher<ScanOptions> qrCodeLauncher = registerForActivityResult(
            new ScanContract(),
            result -> {
                if (result.getContents() != null && binding != null) {
                    String scanned = result.getContents().trim();
                    binding.newDeviceIdInput.setText(scanned);
                    if (getContext() != null) {
                        Toast.makeText(getContext(), "Scanned: " + scanned, Toast.LENGTH_SHORT).show();
                    }
                }
            }
    );

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        binding = FragmentProfileBinding.inflate(inflater, container, false);
        viewModel = new ViewModelProvider(this).get(ProfileViewModel.class);

        setupRecyclerViews();
        setupListeners();
        observeViewModel();

        return binding.getRoot();
    }

    private void setupRecyclerViews() {
        deviceAdapter = new DeviceAdapter(deviceIds, this);
        binding.deviceRecyclerView.setLayoutManager(new LinearLayoutManager(getContext()));
        binding.deviceRecyclerView.setAdapter(deviceAdapter);

        deviceSettingsAdapter = new DeviceSettingsAdapter(devices, this);
        binding.deviceSettingsRecyclerView.setLayoutManager(new LinearLayoutManager(getContext()));
        binding.deviceSettingsRecyclerView.setAdapter(deviceSettingsAdapter);
    }

    private void setupListeners() {
        binding.globalSettingsSwitch.setOnCheckedChangeListener((buttonView, isChecked) -> {
            if (buttonView.isPressed()) {
                viewModel.setGlobalSettingsEnabled(isChecked);
            }
        });

        binding.globalValveSwitch.setOnCheckedChangeListener((buttonView, isChecked) -> {
            if (buttonView.isPressed()) {
                viewModel.updateGlobalSettings(isChecked, binding.globalBreakerSwitch.isChecked());
            }
        });

        binding.globalBreakerSwitch.setOnCheckedChangeListener((buttonView, isChecked) -> {
            if (buttonView.isPressed()) {
                viewModel.updateGlobalSettings(binding.globalValveSwitch.isChecked(), isChecked);
            }
        });

        binding.addDeviceButton.setOnClickListener(v -> confirmAddDevice());

        binding.scanQrButton.setOnClickListener(v -> {
            ScanOptions options = new ScanOptions()
                    .setPrompt("Scan Device QR Code")
                    .setBeepEnabled(true)
                    .setOrientationLocked(true)
                    .setCaptureActivity(PortraitCaptureActivity.class);
            qrCodeLauncher.launch(options);
        });

        binding.logoutButton.setOnClickListener(v -> new AlertDialog.Builder(requireContext())
                .setTitle("Sign out")
                .setMessage("Are you sure you want to sign out of SmartGas?")
                .setPositiveButton("Sign out", (dialog, which) -> viewModel.logout())
                .setNegativeButton("Cancel", null)
                .show());
    }

    private void observeViewModel() {
        viewModel.getUserProfile().observe(getViewLifecycleOwner(), profile -> {
            if (profile == null || binding == null) return;
            String username = profile.getUsername() != null ? profile.getUsername() : "User";
            binding.usernameText.setText(username);
            binding.phoneText.setText(profile.getPhoneNumber() != null ? profile.getPhoneNumber() : "--");
            binding.avatarInitials.setText(username.isEmpty()
                    ? "U" : username.substring(0, 1).toUpperCase(Locale.getDefault()));

            deviceIds.clear();
            if (profile.getDeviceIds() != null) {
                deviceIds.addAll(profile.getDeviceIds());
            }
            deviceAdapter.notifyDataSetChanged();
        });

        viewModel.getDevicesStatus().observe(getViewLifecycleOwner(), statusList -> {
            devices.clear();
            if (statusList != null) {
                devices.addAll(statusList);
            }
            deviceSettingsAdapter.notifyDataSetChanged();
        });

        viewModel.getGlobalSettingsEnabled().observe(getViewLifecycleOwner(), enabled -> {
            boolean isGlobal = Boolean.TRUE.equals(enabled);
            binding.globalSettingsSwitch.setChecked(isGlobal);
            binding.globalControlsLayout.setVisibility(isGlobal ? View.VISIBLE : View.GONE);
            deviceSettingsAdapter.setGlobalSettingsEnabled(isGlobal);
        });

        viewModel.getGlobalValveEnabled().observe(getViewLifecycleOwner(), enabled ->
                binding.globalValveSwitch.setChecked(Boolean.TRUE.equals(enabled)));

        viewModel.getGlobalBreakerEnabled().observe(getViewLifecycleOwner(), enabled ->
                binding.globalBreakerSwitch.setChecked(Boolean.TRUE.equals(enabled)));

        viewModel.getToastEvent().observe(getViewLifecycleOwner(), event -> {
            String msg = event != null ? event.getContentIfNotHandled() : null;
            if (msg != null && getContext() != null) {
                Toast.makeText(getContext(), msg, Toast.LENGTH_SHORT).show();
            }
        });

        viewModel.getLoggedOutEvent().observe(getViewLifecycleOwner(), event -> {
            if (event != null && event.getContentIfNotHandled() != null && getActivity() != null) {
                requireContext().stopService(new Intent(requireContext(), GasMonitorService.class));
                Intent intent = new Intent(requireActivity(), LoginActivity.class);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                startActivity(intent);
                requireActivity().finish();
            }
        });
    }

    private void confirmAddDevice() {
        String newDeviceId = binding.newDeviceIdInput.getText() != null
                ? binding.newDeviceIdInput.getText().toString().trim() : "";
        if (newDeviceId.isEmpty()) {
            Toast.makeText(getContext(), "Please enter a device ID", Toast.LENGTH_SHORT).show();
            return;
        }

        new AlertDialog.Builder(requireContext())
                .setTitle("Add sensor")
                .setMessage("Pair device \"" + newDeviceId + "\" to your account?")
                .setPositiveButton("Add", (dialog, which) -> {
                    binding.newDeviceIdInput.setText("");
                    viewModel.addDevice(newDeviceId);
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    @Override
    public void onDeviceRemove(String deviceId) {
        new AlertDialog.Builder(requireContext())
                .setTitle("Remove sensor")
                .setMessage("Remove device \"" + deviceId + "\" from your account?")
                .setPositiveButton("Remove", (dialog, which) -> viewModel.removeDevice(deviceId))
                .setNegativeButton("Cancel", null)
                .show();
    }

    @Override
    public void onDeviceSettingsChanged(String deviceId, boolean valve, boolean breaker) {
        viewModel.updateDeviceSettings(deviceId, valve, breaker);
    }

    @Override
    public void onDestroyView() {
        super.onDestroyView();
        binding = null;
    }
}
