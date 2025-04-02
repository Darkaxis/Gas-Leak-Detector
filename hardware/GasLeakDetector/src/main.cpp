
#include "Arduino.h"

#define GAS_SENSOR_PIN 13
#define BUZZER_PIN 12

unsigned long previousMillis = 0;
const long buzzerInterval = 100;  // Buzzer on/off interval
bool buzzerState = false;

void setup() {
    pinMode(GAS_SENSOR_PIN, INPUT);
    pinMode(BUZZER_PIN, OUTPUT);
    Serial.begin(115200);
}

void loop() {
    int gas_level = analogRead(GAS_SENSOR_PIN);
    Serial.println(gas_level);
    delay(1000);
    handleBuzzer(gas_level);
}

void handleBuzzer(int gas_level) {
    if (gas_level > 1000) {
        unsigned long currentMillis = millis();
        if (currentMillis - previousMillis >= buzzerInterval) {
            previousMillis = currentMillis;
            buzzerState = !buzzerState; // Toggle buzzer state
            digitalWrite(BUZZER_PIN, buzzerState);
        }
    } else {
        digitalWrite(BUZZER_PIN, LOW);  // Turn off buzzer if gas level is safe
    }
}
