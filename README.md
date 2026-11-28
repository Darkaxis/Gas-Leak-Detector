# SmartGas — IoT Gas Leak Detection & Auto-Shutoff System

An end-to-end IoT safety system that monitors ambient gas levels via an ESP32 sensor node, automatically shuts off gas valves and circuit breakers during a leak, sends SMS and mobile push alerts, and visualizes historical readings in a Material 3 Android app.

## Project Structure

```text
GasLeak/
├── Hardware/sketch_feb5a.ino        # ESP32 firmware (sensor, relays, buzzer, WiFi captive portal)
├── IoT-Emulator/                    # Standalone static web app emulating the ESP32 hardware
│   └── index.html                   # Open directly in browser (talks to backend via CORS)
├── Capstone-Gas-Leak-Backend/       # Node.js + Express + Firebase Firestore API & SMS alert server
│   ├── index.js                     # Express entrypoint
│   ├── middleware/user.js           # JWT signature verification middleware
│   ├── routes/                      # /users and /monitor REST endpoints
│   ├── services/                    # Firestore data access, caching, write throttling & auth logic
│   ├── utils/                       # scrypt/AES crypto, Firestore client, Semaphore SMS sender
│   ├── __tests__/                   # Jest unit tests (mocked Firestore + Axios)
│   ├── start-local.ps1              # One-command local Firestore Emulator + Backend launcher
│   ├── seed.js                      # Seeds 24h of sample readings for DEV-001..DEV-003
│   └── firebase.json                # Local Firebase Firestore Emulator config
└── GasLeakDetectorApp/              # Android mobile app (Java, MVVM, ViewBinding, Material 3)
    └── app/src/main/java/com/example/gasmonitor/
        ├── data/                    # SessionManager, AuthRepository, GasRepository
        ├── ui/                      # AuthViewModel, DashboardViewModel, ProfileViewModel
        ├── util/                    # Event, GasLevelFormatter, GasReportPdfGenerator
        └── ...                      # Activities, Fragments, Adapters, GasMonitorService
```

---

## System Architecture

```mermaid
flowchart LR
    ESP32["ESP32 Sensor Node\n(sketch_feb5a.ino)"] -->|POST /monitor/data\nPOST /monitor/settings| API["Node.js Backend\n(Express + RAM Cache)"]
    API -->|Throttled Writes\n& Cold Reads| FS["Firebase Firestore\n(Cloud or Local Emulator)"]
    API -->|SMS Alert\n5m Cooldown| SMS["Semaphore SMS API"]
    APP["Android App\n(MVVM + Material 3)"] -->|JWT Bearer API| API
```

### Severity Thresholds

| Gas Level (PPM) | Status | Action |
| :--- | :--- | :--- |
| `< 500` | **Safe** | Normal monitoring |
| `500 – 999` | **Moderate** | Visual warning indicator in app |
| `>= 1000` | **High Risk** | ESP32 triggers buzzer + valve/breaker shutoff; backend sends SMS (5-min cooldown); Android foreground service raises high-priority alarm notification |

---

## 1. Backend Setup (`Capstone-Gas-Leak-Backend`)

### Prerequisites
- **Node.js** 18+
- **Java JDK 17 or 21** (for the local Firebase Firestore Emulator)
- **Firebase CLI** (`npm install -g firebase-tools`) for local testing

### Quick Start (Local Firestore Emulator — Free & Unlimited)
No Firebase cloud project or credentials are required for local testing:

```powershell
cd Capstone-Gas-Leak-Backend

# First time (if firebase CLI isn't installed yet):
.\start-local.ps1 -InstallFirebaseCli

# Start Firestore Emulator + Backend (auto-creates .env from .env.example)
.\start-local.ps1

# Or start and seed 24h of sample readings for DEV-001, DEV-002, DEV-003:
.\start-local.ps1 -Seed
```

- **Backend API**: `http://localhost:3000` (`GET /health`)
- **Virtual ESP32 IoT Simulator**: open `IoT-Emulator/index.html` in your browser
- **Firestore Emulator Web UI**: `http://127.0.0.1:4000`

### Production / Cloud Firebase Setup
1. Copy `.env.example` to `.env` and remove `FIRESTORE_EMULATOR_HOST` / set `NODE_ENV=production`.
2. Add your Firebase Admin service account variables (`FIREBASE_TYPE`, `FIREBASE_PROJECT_ID`, `FIREBASE_PRIVATE_KEY_ID`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_CLIENT_ID`, `FIREBASE_AUTH_URI`, `FIREBASE_TOKEN_URI`, `FIREBASE_AUTH_PROVIDER_X509_CERT_URL`, `FIREBASE_CLIENT_X509_CERT_URL`).
3. Set strong values for `JWT_SECRET`, `ENCRYPTION_KEY` (64-character hex string / 32 bytes), and `SEMAPHORE_API_KEY`.
4. Run `npm start`.

### Firestore Free-Tier Quota Protection
To prevent exhausting Firestore's Spark free tier (20k writes / 50k reads per day):
- **Live readings & settings** are served from in-memory caches in `services/monitorServices.js`.
- **Historical Firestore writes** are throttled to once every `PERSIST_INTERVAL_MS` (default `10 min`) unless gas changes by `>= PERSIST_DELTA_PPM` (default `50 PPM`) or crosses a severity band (`500` / `1000 PPM`), in which case it persists immediately.
- **24-hour history queries** are cached for 60s and capped at 200 documents.
- **High-gas leak incidents** are tracked in RAM and persisted to `leakIncidents` with hysteresis (`>= 1000 PPM` opens, 2 consecutive readings `< 800 PPM` closes), using ~2 Firestore writes per leak while recording start/end time, duration, peak PPM, shutoff state, and SMS status.
- **SMS alerts** enforce a per-device `SMS_COOLDOWN_MS` (default `5 min`).

### API Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Health check |
| `POST` | `/users/register` | Public | Create account (`username`, `password`, `phone_number`, `device_id`) |
| `POST` | `/users/login` | Public | Authenticate & receive signed JWT (`30d`) |
| `GET` | `/users/profile` | Bearer JWT | Get user profile & paired `device_ids` |
| `PUT` | `/users/update/number` | Bearer JWT | Update encrypted SMS alert number |
| `PUT` | `/users/update/password` | Bearer JWT | Update password (salted `scrypt` hash) |
| `POST` | `/users/device/add` | Bearer JWT | Pair a device ID |
| `POST` | `/users/device/remove` | Bearer JWT | Unpair a device ID |
| `POST` | `/monitor/data` | Device | Ingest ESP32 gas reading (`device_id`, `gas_level`, optional `date`) |
| `POST` | `/monitor/settings` | Device | Fetch cached valve/breaker settings (`device_id`) |
| `GET` | `/monitor/data/device?device_id=...` | Bearer JWT | Live + 24h hourly readings for an owned device |
| `GET` | `/monitor/data/user` | Bearer JWT | Readings across user's devices (used by background monitor) |
| `GET` | `/monitor/devices/status` | Bearer JWT | Live status + valve/breaker states for all owned devices |
| `GET` | `/monitor/incidents` | Bearer JWT | Leak incident audit log (optional `?device_id=...&limit=20`) |
| `POST` | `/monitor/settings/update` | Bearer JWT | Update valve/breaker auto-shutoff for a device |
| `POST` | `/monitor/settings/global` | Bearer JWT | Apply valve/breaker settings across all owned devices |

### Run Backend Tests
```bash
cd Capstone-Gas-Leak-Backend
npm test
```

---

## 2. Android App Setup (`GasLeakDetectorApp`)

### Highlights
- **Architecture**: Java MVVM (`ViewModel`, `LiveData`, `Repository`, `SessionManager`, `ViewBinding`)
- **UI**: Material 3 with Light/Dark support, live PPM concentration gauge, cubic Bezier trend chart, QR code pairing, auto-shutoff `MaterialSwitch` controls, foreground monitoring service, and off-thread PDF report export.

### Configure & Build
1. Set your backend server IP in `GasLeakDetectorApp/app/build.gradle`:
   ```groovy
   buildConfigField "String", "BASE_URL", "\"http://<YOUR_PC_IP>:3000/\""
   ```
   *(Use `http://10.0.2.2:3000/` when running on the Android Emulator against localhost.)*
2. Open `GasLeakDetectorApp` in Android Studio (uses **JDK 21**, pinned in `gradle.properties`), or build from CLI:
   ```powershell
   cd GasLeakDetectorApp
   .\gradlew.bat testDebugUnitTest assembleDebug --no-daemon
   ```

---

## 3. ESP32 Firmware (`Hardware/sketch_feb5a.ino`)

### Pinout

| Component | ESP32 GPIO |
| :--- | :--- |
| Gas Sensor (Analog Out) | `GPIO 34` |
| Buzzer | `GPIO 14` |
| Gas Valve Relay | `GPIO 2` |
| Circuit Breaker Relay | `GPIO 15` |
| Reset Button (`INPUT_PULLUP`) | `GPIO 12` |
| Status LED | `GPIO 27` |

### Configuration & Controls
1. Update `DEVICE_ID`, `SERVER_DATA_URL`, and `SERVER_SETTINGS_URL` at the top of `Hardware/sketch_feb5a.ino`, then flash via Arduino IDE (ESP32 board package).
2. **First-Time WiFi Setup**: If no WiFi credentials are saved in flash (`Preferences` NVS), the ESP32 starts a captive portal AP named `GASMONITOR-DEV-001`. Connect on your phone, open `http://192.168.4.1`, pick your network, and save. Once verified, credentials persist in flash across power cycles and router outages until a hard reset.
3. **Reset Button (`GPIO 12`)**:
   - **Short press (`< 5s`)**: Clears a latched leak alarm and turns off buzzer/relays **without** wiping WiFi or recalibrating the baseline in gas-filled air.
   - **Long press (hold `>= 5s`)**: Triggers immediate LED/buzzer confirmation, wipes saved WiFi credentials from NVS, and restarts into AP setup mode.
4. **Status LED**: Slow blink (`1s`) = connected; medium blink (`500ms`) = WiFi setup AP mode; fast blink (`200ms`) = WiFi disconnected.
