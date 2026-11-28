package com.example.gasmonitor;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;
import androidx.lifecycle.ViewModelProvider;

import com.example.gasmonitor.databinding.ActivityLoginBinding;
import com.example.gasmonitor.ui.auth.AuthViewModel;

public class LoginActivity extends AppCompatActivity {
    private ActivityLoginBinding binding;
    private AuthViewModel viewModel;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        binding = ActivityLoginBinding.inflate(getLayoutInflater());
        setContentView(binding.getRoot());

        viewModel = new ViewModelProvider(this).get(AuthViewModel.class);

        binding.loginButton.setOnClickListener(v -> {
            String username = binding.usernameInput.getText() != null
                    ? binding.usernameInput.getText().toString() : "";
            String password = binding.passwordInput.getText() != null
                    ? binding.passwordInput.getText().toString() : "";
            viewModel.login(username, password);
        });

        binding.registerLink.setOnClickListener(v ->
                startActivity(new Intent(this, RegisterActivity.class)));

        observeViewModel();
    }

    private void observeViewModel() {
        viewModel.getIsLoading().observe(this, loading -> {
            boolean isLoading = Boolean.TRUE.equals(loading);
            binding.loginButton.setEnabled(!isLoading);
            binding.loginButton.setText(isLoading ? "" : "Sign In");
            binding.loginProgress.setVisibility(isLoading ? View.VISIBLE : View.GONE);
        });

        viewModel.getLoginSuccessEvent().observe(this, event -> {
            if (event != null && event.getContentIfNotHandled() != null) {
                startActivity(new Intent(LoginActivity.this, MainActivity.class));
                finish();
            }
        });

        viewModel.getErrorEvent().observe(this, event -> {
            String msg = event != null ? event.getContentIfNotHandled() : null;
            if (msg != null) {
                Toast.makeText(LoginActivity.this, msg, Toast.LENGTH_SHORT).show();
            }
        });
    }
}
