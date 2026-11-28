package com.example.gasmonitor;

        import com.google.gson.annotations.SerializedName;

        public class DeviceStatus {
            @SerializedName("device_id")
            private String deviceId;
            private String username;
            @SerializedName("latest_reading")
            private LatestReading latestReading;

            @SerializedName("valve")
            private boolean valve;

            @SerializedName("breaker")
            private boolean breaker;
            private String status;
            public boolean isValve() { return valve; }
            public boolean isBreaker() { return breaker; }


            public static class LatestReading {
                private String date;
                @SerializedName("device_id")
                private String deviceId;
                @SerializedName("gas_level")
                private String gasLevel;







                public String getDate() {
                    return date;
                }

                public String getDeviceId() {
                    return deviceId;
                }

                public String getGasLevel() {
                    return gasLevel;
                }
            }



            // Getters
            public String getDeviceId() {
                return deviceId;
            }

            public String getUsername() {
                return username;
            }

            public LatestReading getLatestReading() {
                return latestReading;
            }



            public String getStatus() {
                return status;
            }
        }