package com.example.gasmonitor;

import android.app.Dialog;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.appcompat.app.AppCompatActivity;
import androidx.lifecycle.ViewModelProvider;

import com.example.gasmonitor.databinding.ActivityRegisterBinding;
import com.example.gasmonitor.ui.auth.AuthViewModel;
import com.google.android.material.button.MaterialButton;
import com.journeyapps.barcodescanner.ScanContract;
import com.journeyapps.barcodescanner.ScanOptions;

public class RegisterActivity extends AppCompatActivity {
    private ActivityRegisterBinding binding;
    private AuthViewModel viewModel;

    private final ActivityResultLauncher<ScanOptions> qrCodeLauncher = registerForActivityResult(
            new ScanContract(),
            result -> {
                if (result.getContents() != null) {
                    binding.deviceIdInput.setText(result.getContents().trim());
                }
            }
    );

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        binding = ActivityRegisterBinding.inflate(getLayoutInflater());
        setContentView(binding.getRoot());

        viewModel = new ViewModelProvider(this).get(AuthViewModel.class);

        binding.phoneInput.setText("+63");
        binding.phoneInput.setOnFocusChangeListener((v, hasFocus) -> {
            if (hasFocus && binding.phoneInput.getText() != null) {
                String current = binding.phoneInput.getText().toString();
                if (current.equals("+63")) {
                    binding.phoneInput.setSelection(current.length());
                }
            }
        });

        binding.setupGuideButton.setOnClickListener(v -> showDeviceSetupDialog());

        binding.scanQrButton.setOnClickListener(v -> {
            ScanOptions options = new ScanOptions()
                    .setPrompt("Scan device QR code")
                    .setBeepEnabled(true)
                    .setOrientationLocked(true)
                    .setCaptureActivity(PortraitCaptureActivity.class);
            qrCodeLauncher.launch(options);
        });

        binding.registerButton.setOnClickListener(v -> {
            String username = binding.usernameInput.getText() != null
                    ? binding.usernameInput.getText().toString() : "";
            String password = binding.passwordInput.getText() != null
                    ? binding.passwordInput.getText().toString() : "";
            String phone = binding.phoneInput.getText() != null
                    ? binding.phoneInput.getText().toString() : "";
            String deviceId = binding.deviceIdInput.getText() != null
                    ? binding.deviceIdInput.getText().toString() : "";
            viewModel.register(username, password, phone, deviceId);
        });

        binding.loginLink.setOnClickListener(v -> {
            startActivity(new Intent(RegisterActivity.this, LoginActivity.class));
            finish();
        });

        observeViewModel();
    }

    private void observeViewModel() {
        viewModel.getIsLoading().observe(this, loading -> {
            boolean isLoading = Boolean.TRUE.equals(loading);
            binding.registerButton.setEnabled(!isLoading);
            binding.registerButton.setText(isLoading ? "" : "Create Account");
            binding.registerProgress.setVisibility(isLoading ? View.VISIBLE : View.GONE);
        });

        viewModel.getRegisterSuccessEvent().observe(this, event -> {
            String msg = event != null ? event.getContentIfNotHandled() : null;
            if (msg != null) {
                Toast.makeText(RegisterActivity.this, msg, Toast.LENGTH_SHORT).show();
                startActivity(new Intent(RegisterActivity.this, LoginActivity.class));
                finish();
            }
        });

        viewModel.getErrorEvent().observe(this, event -> {
            String msg = event != null ? event.getContentIfNotHandled() : null;
            if (msg != null) {
                Toast.makeText(RegisterActivity.this, msg, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void showDeviceSetupDialog() {
        Dialog dialog = new Dialog(this);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        dialog.setContentView(R.layout.dialog_device_setup);
        if (dialog.getWindow() != null) {
            dialog.getWindow().setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            dialog.getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        }

        MaterialButton wifiButton = dialog.findViewById(R.id.openWifiSettingsButton);
        wifiButton.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS)));

        MaterialButton gotItButton = dialog.findViewById(R.id.gotItButton);
        gotItButton.setOnClickListener(v -> dialog.dismiss());

        dialog.show();
    }
}
