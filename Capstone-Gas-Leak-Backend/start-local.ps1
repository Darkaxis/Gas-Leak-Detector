param(
    [switch]$Seed,
    [switch]$InstallFirebaseCli
)

$ErrorActionPreference = "Stop"
$BackendDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $BackendDir

# 1. Ensure .env exists for local emulator mode
if (-not (Test-Path ".env")) {
    if (Test-Path ".env.example") {
        Copy-Item ".env.example" ".env"
        Write-Host "[OK] Created .env from .env.example" -ForegroundColor Green
    } else {
        Write-Error ".env.example not found in $BackendDir"
    }
}

# 2. Ensure node_modules is installed
if (-not (Test-Path "node_modules")) {
    Write-Host "[..] Installing backend dependencies..." -ForegroundColor Cyan
    npm install
}

# 3. Ensure firebase-tools CLI is available
if (-not (Get-Command "firebase" -ErrorAction SilentlyContinue)) {
    if ($InstallFirebaseCli) {
        Write-Host "[..] Installing firebase-tools globally..." -ForegroundColor Cyan
        npm install -g firebase-tools
    } else {
        Write-Host "[!] 'firebase' CLI not found. Run: npm install -g firebase-tools" -ForegroundColor Yellow
        Write-Host "    Or re-run this script with: .\start-local.ps1 -InstallFirebaseCli" -ForegroundColor Yellow
        exit 1
    }
}

# 4. Pick a compatible JDK (17 or 21) for the Firestore Emulator if JAVA_HOME isn't set
if (-not $env:JAVA_HOME) {
    $jdk21 = "C:\Program Files\Eclipse Adoptium\jdk-21.0.11.10-hotspot"
    if (Test-Path $jdk21) {
        $env:JAVA_HOME = $jdk21
        $env:PATH = "$jdk21\bin;$env:PATH"
    }
}

function Wait-ForPort {
    param([string]$TargetHost, [int]$Port, [int]$TimeoutSeconds = 30)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $client = New-Object System.Net.Sockets.TcpClient
            $async = $client.BeginConnect($TargetHost, $Port, $null, $null)
            if ($async.AsyncWaitHandle.WaitOne(500, $false)) {
                $client.EndConnect($async)
                $client.Close()
                return $true
            }
            $client.Close()
        } catch {}
        Start-Sleep -Milliseconds 500
    }
    return $false
}

# 5. Start Firestore Emulator in a new PowerShell window if port 8080 isn't already active
if (-not (Wait-ForPort -TargetHost "127.0.0.1" -Port 8080 -TimeoutSeconds 1)) {
    Write-Host "[..] Starting Firebase Firestore Emulator..." -ForegroundColor Cyan
    $emuCmd = "Set-Location '$BackendDir'; npm run emulator"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", $emuCmd

    if (-not (Wait-ForPort -TargetHost "127.0.0.1" -Port 8080 -TimeoutSeconds 45)) {
        Write-Error "Firestore Emulator did not start on 127.0.0.1:8080 within 45 seconds."
    }
    Write-Host "[OK] Firestore Emulator is up at 127.0.0.1:8080" -ForegroundColor Green
    Write-Host "[OK] Emulator Web UI: http://127.0.0.1:4000" -ForegroundColor Green
} else {
    Write-Host "[OK] Firestore Emulator already running on 127.0.0.1:8080" -ForegroundColor Green
}

# 6. Optionally seed 24h of sample readings once backend is up
if ($Seed) {
    Write-Host "[..] Starting backend in new window and seeding 24h of data..." -ForegroundColor Cyan
    $devCmd = "Set-Location '$BackendDir'; npm run dev"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", $devCmd

    if (Wait-ForPort -TargetHost "127.0.0.1" -Port 3000 -TimeoutSeconds 20) {
        Start-Sleep -Seconds 1
        node seed.js
        Write-Host "[OK] Seed complete. Backend running at http://localhost:3000" -ForegroundColor Green
    } else {
        Write-Warning "Backend did not respond on port 3000 within 20s; run 'node seed.js' manually."
    }
} else {
    Write-Host "[..] Starting backend server (Ctrl+C to stop)..." -ForegroundColor Cyan
    Write-Host "     API:         http://localhost:3000" -ForegroundColor White
    Write-Host "     Emulator UI: http://127.0.0.1:4000" -ForegroundColor White
    npm run dev
}
