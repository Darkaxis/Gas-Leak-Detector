#include <WiFi.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <Preferences.h>

// Hardware pin assignments
#define GAS_SENSOR_PIN 34
#define BUZZER_PIN 14
#define RESET_PIN 12
#define VALVE_PIN 2
#define BREAKER_PIN 15
#define STATUS_LED 27

// Device & backend configuration
#define DEVICE_ID "DEV-001"
#define AP_SSID "GASMONITOR-DEV-001"
const char* SERVER_DATA_URL = "http://192.168.100.12:3000/monitor/data";
const char* SERVER_SETTINGS_URL = "http://192.168.100.12:3000/monitor/settings";

// Timing intervals (ms)
const unsigned long GAS_SAMPLE_INTERVAL = 3000;
const unsigned long SETTINGS_CHECK_INTERVAL = 15000;
const unsigned long WIFI_RECONNECT_INTERVAL = 30000;
const unsigned long BUZZER_INTERVAL = 100;
const unsigned long BLINK_CONFIG = 500;
const unsigned long BLINK_NORMAL = 1000;
const unsigned long BLINK_ERROR = 200;
const unsigned long SEND_BLINK_DURATION = 50;
const unsigned long LONG_PRESS_TIME = 5000; // Hold 5s to wipe saved WiFi credentials
const unsigned long DEBOUNCE_TIME = 50;
const unsigned long CAPTIVE_PORTAL_CONNECT_DELAY = 3000;

const int GAS_LEAK_THRESHOLD = 1000;

Preferences preferences;
WebServer server(80);
DNSServer dnsServer;

String wifiSsid = "";
String wifiPass = "";

bool configMode = false;
bool wifiConfigured = false;
bool pendingWifiConnect = false;
unsigned long pendingConnectAt = 0;

bool valveState = true;
bool breakerState = true;
bool leakLatched = false;
bool buzzerState = false;
bool ledState = false;
bool sendBlinkActive = false;
int baselineGasLevel = 0;

unsigned long lastGasSampleMillis = 0;
unsigned long lastSettingsCheckMillis = 0;
unsigned long lastWifiReconnectMillis = 0;
unsigned long lastBuzzerMillis = 0;
unsigned long lastLedMillis = 0;
unsigned long sendBlinkEndMillis = 0;

bool resetButtonPressed = false;
bool longPressHandled = false;
unsigned long resetPressStartTime = 0;

void saveWifiCredentials(const String& ssid, const String& pass) {
  preferences.begin("gasmonitor", false);
  preferences.putString("ssid", ssid);
  preferences.putString("pass", pass);
  preferences.end();
}

void loadWifiCredentials() {
  preferences.begin("gasmonitor", true);
  wifiSsid = preferences.getString("ssid", "");
  wifiPass = preferences.getString("pass", "");
  preferences.end();
}

void clearWifiCredentials() {
  preferences.begin("gasmonitor", false);
  preferences.remove("ssid");
  preferences.remove("pass");
  preferences.end();
  wifiSsid = "";
  wifiPass = "";
}

void applySafetyOutputs() {
  if (leakLatched) {
    digitalWrite(VALVE_PIN, valveState ? HIGH : LOW);
    digitalWrite(BREAKER_PIN, breakerState ? HIGH : LOW);
  } else {
    digitalWrite(VALVE_PIN, LOW);
    digitalWrite(BREAKER_PIN, LOW);
    buzzerState = false;
    digitalWrite(BUZZER_PIN, LOW);
  }
}

void clearLatchedAlarm() {
  Serial.println("Alarm reset requested (preserving WiFi & sensor baseline)");
  leakLatched = false;
  applySafetyOutputs();
}

void performHardWifiReset() {
  Serial.println("Hard reset (5s hold): clearing saved WiFi credentials and restarting...");
  clearWifiCredentials();

  // Visual + audible feedback so user knows they can release the button
  for (int i = 0; i < 6; i++) {
    digitalWrite(STATUS_LED, i % 2 == 0 ? HIGH : LOW);
    digitalWrite(BUZZER_PIN, i % 2 == 0 ? HIGH : LOW);
    delay(80);
  }
  digitalWrite(BUZZER_PIN, LOW);
  digitalWrite(STATUS_LED, LOW);
  delay(150);
  ESP.restart();
}

void handleResetButton(unsigned long currentMillis) {
  bool isLow = (digitalRead(RESET_PIN) == LOW);

  if (isLow && !resetButtonPressed) {
    resetButtonPressed = true;
    longPressHandled = false;
    resetPressStartTime = currentMillis;
  } else if (isLow && resetButtonPressed && !longPressHandled) {
    if (currentMillis - resetPressStartTime >= LONG_PRESS_TIME) {
      longPressHandled = true;
      performHardWifiReset();
    }
  } else if (!isLow && resetButtonPressed) {
    unsigned long pressDuration = currentMillis - resetPressStartTime;
    resetButtonPressed = false;
    if (!longPressHandled && pressDuration >= DEBOUNCE_TIME) {
      clearLatchedAlarm();
    }
    longPressHandled = false;
  }
}

String escapeJsonString(const String& input) {
  String out;
  out.reserve(input.length() + 8);
  for (size_t i = 0; i < input.length(); i++) {
    char c = input[i];
    if (c == '\\') out += "\\\\";
    else if (c == '"') out += "\\\"";
    else if (c == '\n') out += "\\n";
    else if (c == '\r') out += "\\r";
    else if (c == '\t') out += "\\t";
    else out += c;
  }
  return out;
}

bool parseJsonBool(const String& json, const char* key, bool fallback) {
  String pattern = String("\"") + key + "\"";
  int keyIndex = json.indexOf(pattern);
  if (keyIndex == -1) return fallback;

  int colonIndex = json.indexOf(':', keyIndex + pattern.length());
  if (colonIndex == -1) return fallback;

  int valIndex = colonIndex + 1;
  while (valIndex < (int)json.length() && (json[valIndex] == ' ' || json[valIndex] == '\t')) {
    valIndex++;
  }

  if (json.startsWith("true", valIndex)) return true;
  if (json.startsWith("false", valIndex)) return false;
  return fallback;
}

bool connectToSavedWifi() {
  if (wifiSsid.length() == 0) {
    return false;
  }

  WiFi.persistent(false);
  WiFi.setAutoReconnect(true);
  WiFi.mode(WIFI_STA);
  WiFi.begin(wifiSsid.c_str(), wifiPass.c_str());

  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 20) {
    delay(500);
    attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    configMode = false;
    wifiConfigured = true;
    Serial.print("Connected to WiFi. IP: ");
    Serial.println(WiFi.localIP());
    return true;
  }
  return false;
}

const char PORTAL_ROOT_HTML[] PROGMEM = R"rawliteral(<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>SmartGas WiFi Setup</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{
  font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;
  min-height:100vh;
  background:linear-gradient(135deg,#64C9E1 0%,#52C277 100%);
  color:#0F172A;
  padding:28px 18px 36px;
  display:flex;
  flex-direction:column;
  align-items:center;
  justify-content:center;
}
.hero{text-align:center;margin-bottom:22px}
.badge{
  width:64px;height:64px;border-radius:50%;
  background:rgba(255,255,255,0.22);
  display:flex;align-items:center;justify-content:center;
  margin:0 auto 12px;
}
.hero h1{color:#FFF;font-size:26px;font-weight:700;letter-spacing:-0.3px}
.hero p{color:#F0FDF4;font-size:13px;margin-top:4px}
.card{
  width:100%;max-width:400px;
  background:#FFF;border-radius:24px;
  padding:24px;
  box-shadow:0 14px 34px rgba(15,23,42,0.16);
}
.card-title{font-size:20px;font-weight:700;color:#0F172A}
.card-sub{font-size:13px;color:#64748B;margin:4px 0 18px}
.field{margin-bottom:14px}
.field label{display:block;font-size:12px;font-weight:600;color:#64748B;margin-bottom:6px}
.input-wrap{position:relative}
input[type=text],input[type=password]{
  width:100%;padding:13px 14px;
  border:1.5px solid #E2E8F0;border-radius:14px;
  background:#F8FAFC;color:#0F172A;font-size:15px;
  outline:none;transition:border-color .15s,background .15s;
}
input:focus{border-color:#0F766E;background:#FFF}
.toggle-pw{
  position:absolute;right:12px;top:50%;transform:translateY(-50%);
  background:none;border:none;color:#0F766E;font-size:12px;font-weight:600;
  cursor:pointer;padding:4px 6px;width:auto;margin:0;
}
.btn{
  width:100%;height:50px;border:none;border-radius:14px;
  font-size:15px;font-weight:700;cursor:pointer;
  transition:opacity .15s,transform .08s;
}
.btn:active{transform:scale(0.99)}
.btn:disabled{opacity:.6;cursor:not-allowed}
.btn-primary{background:#0F766E;color:#FFF;margin-top:4px}
.btn-tonal{background:#CCFBF1;color:#0F3F3C;margin-top:10px}
.status{text-align:center;font-size:12px;color:#64748B;margin-top:12px;min-height:16px}
.net-list{list-style:none;margin:0 0 14px;max-height:200px;overflow-y:auto}
.net-item{
  display:flex;align-items:center;justify-content:space-between;
  padding:11px 14px;margin-bottom:8px;
  background:#F1F5F9;border:1.5px solid transparent;border-radius:12px;
  cursor:pointer;font-size:14px;font-weight:600;color:#0F172A;
}
.net-item.selected{background:#CCFBF1;border-color:#0F766E;color:#0F3F3C}
.net-meta{font-size:11px;font-weight:600;color:#64748B}
.pill{
  display:inline-block;padding:3px 10px;border-radius:999px;
  background:rgba(255,255,255,0.22);color:#FFF;
  font-size:11px;font-weight:700;margin-top:8px;
}
</style>
</head>
<body>
<div class="hero">
  <div class="badge">
    <svg width="34" height="34" viewBox="0 0 24 24" fill="#FFFFFF">
      <path d="M12,2L4,5v6.09c0,5.05 3.41,9.76 8,10.91 4.59,-1.15 8,-5.86 8,-10.91V5l-8,-3zM12,17c-2.21,0 -4,-1.79 -4,-4 0,-2.13 1.94,-4.45 3.45,-6.1 0.29,-0.32 0.81,-0.32 1.1,0C14.06,8.55 16,10.87 16,13c0,2.21 -1.79,4 -4,4z"/>
    </svg>
  </div>
  <h1>SmartGas</h1>
  <p>Real-time gas leak detection &amp; auto-shutoff</p>
  <span class="pill">)rawliteral" DEVICE_ID R"rawliteral(</span>
</div>
<div class="card">
  <div class="card-title">WiFi Setup</div>
  <div class="card-sub">Connect your sensor to a 2.4 GHz WiFi network</div>
  <div id="networks"></div>
  <form action="/connect" method="POST">
    <div class="field">
      <label for="ssid">WiFi Name (SSID)</label>
      <input id="ssid" type="text" name="ssid" placeholder="Select or enter WiFi name" maxlength="32" required>
    </div>
    <div class="field">
      <label for="pass">WiFi Password</label>
      <div class="input-wrap">
        <input id="pass" type="password" name="pass" placeholder="Enter password" maxlength="64" style="padding-right:58px">
        <button type="button" class="toggle-pw" onclick="togglePw(this)">Show</button>
      </div>
    </div>
    <button type="submit" class="btn btn-primary">Save &amp; Connect</button>
  </form>
  <button type="button" id="scanBtn" class="btn btn-tonal" onclick="scanNetworks()">Scan Nearby Networks</button>
  <p class="status" id="scanStatus"></p>
</div>
<script>
function togglePw(btn){
  const p=document.getElementById('pass');
  const show=p.type==='password';
  p.type=show?'text':'password';
  btn.textContent=show?'Hide':'Show';
}
function scanNetworks(){
  const btn=document.getElementById('scanBtn');
  const status=document.getElementById('scanStatus');
  const container=document.getElementById('networks');
  btn.disabled=true;btn.textContent='Scanning...';
  status.textContent='Searching for 2.4 GHz networks...';
  fetch('/scan').then(r=>r.json()).then(data=>{
    container.textContent='';
    if(!data.length){
      status.textContent='No networks found. Try again.';
    } else {
      const ul=document.createElement('ul');
      ul.className='net-list';
      data.forEach(item=>{
        const ssid=typeof item==='string'?item:item.ssid;
        if(!ssid)return;
        const li=document.createElement('li');
        li.className='net-item';
        const nameSpan=document.createElement('span');
        nameSpan.textContent=ssid;
        const metaSpan=document.createElement('span');
        metaSpan.className='net-meta';
        if(typeof item==='object'){
          const lock=item.secure?'Secured':'Open';
          metaSpan.textContent=lock+' ('+item.rssi+' dBm)';
        }
        li.appendChild(nameSpan);
        li.appendChild(metaSpan);
        li.onclick=()=>{
          document.querySelectorAll('.net-item').forEach(el=>el.classList.remove('selected'));
          li.classList.add('selected');
          document.getElementById('ssid').value=ssid;
          document.getElementById('pass').focus();
        };
        ul.appendChild(li);
      });
      container.appendChild(ul);
      status.textContent=data.length+' network'+(data.length===1?'':'s')+' found';
    }
    btn.disabled=false;btn.textContent='Scan Nearby Networks';
  }).catch(()=>{
    status.textContent='Scan failed. Please try again.';
    btn.disabled=false;btn.textContent='Scan Nearby Networks';
  });
}
</script>
</body>
</html>)rawliteral";

const char PORTAL_SUCCESS_HTML[] PROGMEM = R"rawliteral(<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>SmartGas — Connecting</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{
  font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;
  min-height:100vh;
  background:linear-gradient(135deg,#64C9E1 0%,#52C277 100%);
  color:#0F172A;
  padding:28px 18px;
  display:flex;flex-direction:column;align-items:center;justify-content:center;
}
.hero{text-align:center;margin-bottom:22px}
.badge{
  width:64px;height:64px;border-radius:50%;
  background:rgba(255,255,255,0.22);
  display:flex;align-items:center;justify-content:center;
  margin:0 auto 12px;
}
.hero h1{color:#FFF;font-size:26px;font-weight:700}
.card{
  width:100%;max-width:400px;background:#FFF;border-radius:24px;
  padding:28px 24px;text-align:center;
  box-shadow:0 14px 34px rgba(15,23,42,0.16);
}
.pill{
  display:inline-block;padding:5px 14px;border-radius:999px;
  background:#D1FAE5;color:#059669;font-size:12px;font-weight:700;
  margin-bottom:14px;
}
.card h2{font-size:20px;font-weight:700;color:#0F172A;margin-bottom:8px}
.card p{font-size:14px;color:#64748B;line-height:1.5}
.spinner{
  width:42px;height:42px;margin:20px auto;
  border:4px solid #CCFBF1;border-top-color:#0F766E;
  border-radius:50%;animation:spin .9s linear infinite;
}
@keyframes spin{to{transform:rotate(360deg)}}
</style>
</head>
<body>
<div class="hero">
  <div class="badge">
    <svg width="34" height="34" viewBox="0 0 24 24" fill="#FFFFFF">
      <path d="M12,2L4,5v6.09c0,5.05 3.41,9.76 8,10.91 4.59,-1.15 8,-5.86 8,-10.91V5l-8,-3zM12,17c-2.21,0 -4,-1.79 -4,-4 0,-2.13 1.94,-4.45 3.45,-6.1 0.29,-0.32 0.81,-0.32 1.1,0C14.06,8.55 16,10.87 16,13c0,2.21 -1.79,4 -4,4z"/>
    </svg>
  </div>
  <h1>SmartGas</h1>
</div>
<div class="card">
  <span class="pill">SETTINGS RECEIVED</span>
  <h2>Connecting to WiFi...</h2>
  <div class="spinner"></div>
  <p>Your sensor is connecting and saving credentials to flash memory. Once the status LED blinks slowly, you may close this page and open the SmartGas app.</p>
</div>
</body>
</html>)rawliteral";

void handleRoot() {
  server.send_P(200, "text/html", PORTAL_ROOT_HTML);
}

void handleScan() {
  int n = WiFi.scanNetworks();
  String networks = "[";
  for (int i = 0; i < n; ++i) {
    if (i > 0) networks += ",";
    networks += "{\"ssid\":\"" + escapeJsonString(WiFi.SSID(i)) +
                "\",\"rssi\":" + String(WiFi.RSSI(i)) +
                ",\"secure\":" + (WiFi.encryptionType(i) == WIFI_AUTH_OPEN ? "false" : "true") + "}";
  }
  networks += "]";
  WiFi.scanDelete();
  server.send(200, "application/json", networks);
}

void handleSuccess() {
  server.send_P(200, "text/html", PORTAL_SUCCESS_HTML);
}

void handleConnect() {
  wifiSsid = server.arg("ssid");
  wifiPass = server.arg("pass");

  if (wifiSsid.length() == 0) {
    server.send(400, "text/plain", "SSID is required");
    return;
  }

  // Send response BEFORE switching off AP mode; credentials are saved to NVS once verified
  handleSuccess();
  pendingWifiConnect = true;
  pendingConnectAt = millis() + CAPTIVE_PORTAL_CONNECT_DELAY;
}

void startConfigMode() {
  dnsServer.stop();
  server.stop();

  WiFi.disconnect(true);
  WiFi.mode(WIFI_AP);
  WiFi.softAP(AP_SSID);

  dnsServer.start(53, "*", WiFi.softAPIP());

  server.on("/", HTTP_GET, handleRoot);
  server.on("/scan", HTTP_GET, handleScan);
  server.on("/connect", HTTP_POST, handleConnect);
  server.on("/success", HTTP_GET, handleSuccess);
  server.onNotFound(handleRoot);

  server.begin();
  configMode = true;
  wifiConfigured = false;
  Serial.println("Configuration mode started. Connect to " AP_SSID);
}

void calibrateSensor() {
  Serial.println("Calibrating sensor in clean air...");
  long sum = 0;
  for (int i = 0; i < 100; i++) {
    sum += analogRead(GAS_SENSOR_PIN);
    delay(50);
  }
  baselineGasLevel = sum / 100;
  Serial.print("Calibration complete. Baseline: ");
  Serial.println(baselineGasLevel);
}

void updateStatusLed(unsigned long currentMillis) {
  if (sendBlinkActive) {
    if (currentMillis >= sendBlinkEndMillis) {
      sendBlinkActive = false;
      ledState = LOW;
      digitalWrite(STATUS_LED, ledState);
      lastLedMillis = currentMillis;
    }
    return;
  }

  unsigned long blinkInterval;
  if (configMode) {
    blinkInterval = BLINK_CONFIG;
  } else if (WiFi.status() == WL_CONNECTED) {
    blinkInterval = BLINK_NORMAL;
  } else {
    blinkInterval = BLINK_ERROR;
  }

  if (currentMillis - lastLedMillis >= blinkInterval) {
    lastLedMillis = currentMillis;
    ledState = !ledState;
    digitalWrite(STATUS_LED, ledState);
  }
}

void updateBuzzer(unsigned long currentMillis) {
  if (!leakLatched) {
    if (buzzerState) {
      buzzerState = false;
      digitalWrite(BUZZER_PIN, LOW);
    }
    return;
  }

  if (currentMillis - lastBuzzerMillis >= BUZZER_INTERVAL) {
    lastBuzzerMillis = currentMillis;
    buzzerState = !buzzerState;
    digitalWrite(BUZZER_PIN, buzzerState);
  }
}

void sendGasLevel(int gas) {
  if (WiFi.status() != WL_CONNECTED) {
    return;
  }

  HTTPClient http;
  http.setTimeout(3000);
  http.begin(SERVER_DATA_URL);
  http.addHeader("Content-Type", "application/json");

  digitalWrite(STATUS_LED, HIGH);
  sendBlinkActive = true;
  sendBlinkEndMillis = millis() + SEND_BLINK_DURATION;

  String payload = "{\"device_id\":\"" + String(DEVICE_ID) + "\",\"gas_level\":" + String(gas) + "}";
  int httpResponseCode = http.POST(payload);

  if (httpResponseCode > 0) {
    Serial.print("POST /monitor/data -> ");
    Serial.println(httpResponseCode);
  } else {
    Serial.print("Error sending gas data: ");
    Serial.println(httpResponseCode);
  }
  http.end();
}

void checkDeviceSettings() {
  if (WiFi.status() != WL_CONNECTED) {
    return;
  }

  HTTPClient http;
  http.setTimeout(3000);
  http.begin(SERVER_SETTINGS_URL);
  http.addHeader("Content-Type", "application/json");

  String payload = "{\"device_id\":\"" + String(DEVICE_ID) + "\"}";
  int httpResponseCode = http.POST(payload);

  if (httpResponseCode == 200) {
    String response = http.getString();
    valveState = parseJsonBool(response, "valve", valveState);
    breakerState = parseJsonBool(response, "breaker", breakerState);
    applySafetyOutputs();
    Serial.println("Settings synced");
  }
  http.end();
}

void setup() {
  Serial.begin(115200);

  pinMode(VALVE_PIN, OUTPUT);
  pinMode(BREAKER_PIN, OUTPUT);
  pinMode(STATUS_LED, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(GAS_SENSOR_PIN, INPUT);
  pinMode(RESET_PIN, INPUT_PULLUP);

  leakLatched = false;
  applySafetyOutputs();
  digitalWrite(STATUS_LED, HIGH);

  // Calibrate once on power-up only (never on short-press alarm reset)
  calibrateSensor();

  loadWifiCredentials();
  if (wifiSsid.length() == 0) {
    // No saved credentials (first boot or after 5s hard reset) -> start setup AP
    startConfigMode();
  } else {
    // Saved credentials exist in NVS -> stay in STA mode and retry if router is temporarily down
    wifiConfigured = true;
    configMode = false;
    if (connectToSavedWifi()) {
      checkDeviceSettings();
    } else {
      Serial.println("Saved WiFi unreachable on boot; will keep retrying in background");
      lastWifiReconnectMillis = millis();
    }
  }
}

void loop() {
  unsigned long currentMillis = millis();

  // Shared button: short tap resets gas alarm; 5s hold wipes WiFi credentials & restarts
  handleResetButton(currentMillis);

  // Keep captive portal responsive without blocking
  if (configMode && !wifiConfigured) {
    dnsServer.processNextRequest();
    server.handleClient();

    if (pendingWifiConnect && currentMillis >= pendingConnectAt) {
      pendingWifiConnect = false;
      dnsServer.stop();
      server.stop();
      if (connectToSavedWifi()) {
        saveWifiCredentials(wifiSsid, wifiPass);
        Serial.println("Verified WiFi credentials saved to NVS flash");
        checkDeviceSettings();
      } else {
        Serial.println("WiFi connection failed; returning to setup AP mode");
        wifiSsid = "";
        wifiPass = "";
        startConfigMode();
      }
    }
  } else if (wifiConfigured && WiFi.status() != WL_CONNECTED) {
    // Periodic WiFi reconnect attempt if connection drops or router was offline at boot
    if (currentMillis - lastWifiReconnectMillis >= WIFI_RECONNECT_INTERVAL) {
      lastWifiReconnectMillis = currentMillis;
      Serial.println("WiFi disconnected, attempting reconnect to saved network...");
      WiFi.begin(wifiSsid.c_str(), wifiPass.c_str());
    }
  }

  // Non-blocking status LED and alarm buzzer
  updateStatusLed(currentMillis);
  updateBuzzer(currentMillis);

  // Gas sensor sampling (runs even while offline or in config mode for safety)
  if (currentMillis - lastGasSampleMillis >= GAS_SAMPLE_INTERVAL) {
    lastGasSampleMillis = currentMillis;

    int gasLevel = analogRead(GAS_SENSOR_PIN) - baselineGasLevel;
    if (gasLevel < 0) gasLevel = 0;

    Serial.print("Gas Level: ");
    Serial.println(gasLevel);

    if (gasLevel >= GAS_LEAK_THRESHOLD) {
      leakLatched = true;
    }

    applySafetyOutputs();

    if (!configMode && WiFi.status() == WL_CONNECTED) {
      sendGasLevel(gasLevel);
    }
  }

  // Periodic settings sync (served from backend RAM cache)
  if (!configMode && WiFi.status() == WL_CONNECTED &&
      (currentMillis - lastSettingsCheckMillis >= SETTINGS_CHECK_INTERVAL)) {
    lastSettingsCheckMillis = currentMillis;
    checkDeviceSettings();
  }
}
