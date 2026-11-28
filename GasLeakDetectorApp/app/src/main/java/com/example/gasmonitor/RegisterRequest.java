package com.example.gasmonitor;

    public class RegisterRequest {
        private String username;
        private String password;
        private String phone_number;
        private String device_id;

        public RegisterRequest(String username, String password, String phone_number, String device_id) {
            this.username = username;
            this.password = password;
            this.phone_number = phone_number;
            this.device_id = device_id;
        }
    }