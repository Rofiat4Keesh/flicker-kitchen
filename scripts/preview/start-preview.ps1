# Flicker Kitchen - LOCAL PREVIEW for Windows (development/testing only, never production).
#
# What it does, all inside this project folder (.preview\):
#   1. Checks Node.js 20.9+.
#   2. Gets PostgreSQL: a portable copy is downloaded once (no installer), or an installed
#      PostgreSQL in "C:\Program Files\PostgreSQL" is used. A private preview database is created
#      in .preview\pgdata. It only listens on this PC (localhost) and holds test data only.
#   3. Installs packages, applies migrations, asks once for an admin login, builds both apps.
#   4. Starts the website and opens it: shop at http://localhost:3000 and Admin Portal at
#      http://localhost:3000/admin (the admin app runs internally on port 3001).
#      Press Enter in this window to stop everything.
#
# Options:  -Rebuild   rebuild the apps (use after downloading a newer version of the code)
param([switch]$Rebuild)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # makes downloads much faster in Windows PowerShell

$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Work = Join-Path $Root '.preview'
$PgPort = 55433
$PgVersion = '16.4-1'
$PgZipUrl = "https://get.enterprisedb.com/postgresql/postgresql-$PgVersion-windows-x64-binaries.zip"

function Step($text) { Write-Host ""; Write-Host "==> $text" -ForegroundColor Green }
function Fail($text) { Write-Host ""; Write-Host "PROBLEM: $text" -ForegroundColor Red; exit 1 }
function Run($exe, [string[]]$argList) {
  & $exe @argList
  if ($LASTEXITCODE -ne 0) { Fail "'$exe $($argList -join ' ')' failed (exit code $LASTEXITCODE). See the messages above." }
}

Set-Location $Root
New-Item -ItemType Directory -Force -Path $Work | Out-Null

# --- 1. Node.js -------------------------------------------------------------
Step 'Checking Node.js'
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Fail 'Node.js was not found. Install the LTS version from https://nodejs.org, then close and re-open this window.' }
$nodeVersion = (& node -v).TrimStart('v')
if ([version]$nodeVersion -lt [version]'20.9.0') { Fail "Node.js $nodeVersion is too old. Install the LTS version (20.9 or newer) from https://nodejs.org." }
Write-Host "Node.js $nodeVersion OK"
$npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
if (-not $npm) { Fail 'npm was not found. Re-install Node.js from https://nodejs.org (npm is included).' }

# --- 2. PostgreSQL ----------------------------------------------------------
Step 'Preparing the preview database (PostgreSQL)'
$PgBin = Join-Path $Work 'pgsql\bin'
if (-not (Test-Path (Join-Path $PgBin 'pg_ctl.exe'))) {
  $installed = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\pg_ctl.exe' -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
  if ($installed) {
    $PgBin = $installed.DirectoryName
    Write-Host "Using installed PostgreSQL at $PgBin"
  } else {
    $zip = Join-Path $Work 'pgsql.zip'
    Write-Host "Downloading portable PostgreSQL $PgVersion (about 300 MB, one time only)..."
    try {
      [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
      Invoke-WebRequest -Uri $PgZipUrl -OutFile $zip -UseBasicParsing
      Write-Host 'Unpacking...'
      Expand-Archive -Path $zip -DestinationPath $Work -Force
      Remove-Item $zip -Force
    } catch {
      Fail "Could not download PostgreSQL ($($_.Exception.Message)). Install PostgreSQL from https://www.postgresql.org/download/windows/ (default options), then run this again."
    }
  }
}
$pgctl = Join-Path $PgBin 'pg_ctl.exe'
$psql = Join-Path $PgBin 'psql.exe'
$PgData = Join-Path $Work 'pgdata'
$PgLog = Join-Path $Work 'postgres.log'

if (-not (Test-Path (Join-Path $PgData 'PG_VERSION'))) {
  Write-Host 'Creating the private preview database (first run only)...'
  # Local-only, password-free access for this private test database on this PC.
  Run (Join-Path $PgBin 'initdb.exe') @('-D', $PgData, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--locale=C')
}
# Always (re)start on 127.0.0.1: on Windows "localhost" can mean IPv6 (::1) for one tool and IPv4 for
# another (Prisma), which makes migrations fail with P1001 although psql connects. A copy left running
# by an earlier run (possibly on ::1 only) is stopped first.
& $pgctl status -D $PgData *> $null
if ($LASTEXITCODE -eq 0) { & $pgctl stop -D $PgData -m fast -w *> $null }
Run $pgctl @('start', '-D', $PgData, '-l', $PgLog, '-w', '-t', '120', '-o', "-p $PgPort -h 127.0.0.1")
$ready = $false
foreach ($i in 1..30) {
  & (Join-Path $PgBin 'pg_isready.exe') -h 127.0.0.1 -p $PgPort *> $null
  if ($LASTEXITCODE -eq 0) { $ready = $true; break }
  Start-Sleep -Seconds 1
}
if (-not $ready) { Fail "The preview database did not start on 127.0.0.1:$PgPort. See $PgLog (another program may be using port $PgPort: restart the PC and try again)." }
$exists = & $psql -h 127.0.0.1 -p $PgPort -U postgres -tAc "select 1 from pg_database where datname='flicker_preview'"
if ($exists -ne '1') { Run $psql @('-h', '127.0.0.1', '-p', $PgPort, '-U', 'postgres', '-qc', 'create database flicker_preview') }
Write-Host "Database ready on 127.0.0.1:$PgPort"

# Environment for every command below (inherited by the apps). Nothing is written to .env files.
$env:DATABASE_URL = "postgresql://postgres@127.0.0.1:$PgPort/flicker_preview"
$env:UPLOAD_DIR = Join-Path $Work 'uploads'
$env:NEXT_PUBLIC_SITE_URL = 'http://localhost:3000'
$env:ADMIN_COOKIE_SECURE = 'false'   # plain http://localhost preview only
$env:NEXT_TELEMETRY_DISABLED = '1'
New-Item -ItemType Directory -Force -Path $env:UPLOAD_DIR | Out-Null

# --- 3. Packages, migrations, admin login, build ----------------------------
if (-not (Test-Path (Join-Path $Root 'node_modules\next'))) {
  Step 'Installing packages (first run takes a few minutes)'
  Run $npm @('ci', '--no-audit', '--no-fund')
}

Step 'Applying database migrations'
Run $npm @('run', 'db:deploy')

$products = & $psql -h 127.0.0.1 -p $PgPort -U postgres -d flicker_preview -tAc 'select count(*) from "Product"'
if ($products -eq '0') {
  Step 'Adding demo products so the shop has something to click (marked DEMO-, delete them any time in the Admin Portal)'
  Run $npm @('run', 'db:seed:demo')
}

$admins = & $psql -h 127.0.0.1 -p $PgPort -U postgres -d flicker_preview -tAc 'select count(*) from "AdminUser"'
if ($admins -eq '0') {
  Step 'Create your Admin Portal login (stored only in this preview database)'
  $email = Read-Host 'Your email'
  do {
    $secure = Read-Host 'Choose a password (at least 12 characters)' -AsSecureString
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
    if ($plain.Length -lt 12) { Write-Host 'Too short - please use at least 12 characters.' -ForegroundColor Yellow }
  } while ($plain.Length -lt 12)
  $env:ADMIN_BOOTSTRAP_EMAIL = $email
  $env:ADMIN_BOOTSTRAP_PASSWORD = $plain
  $env:ADMIN_BOOTSTRAP_NAME = 'Owner'
  Run $npm @('run', 'admin:bootstrap')
  Remove-Item Env:ADMIN_BOOTSTRAP_PASSWORD; $plain = $null
}

$built = (Test-Path (Join-Path $Root 'apps\storefront\.next\BUILD_ID')) -and (Test-Path (Join-Path $Root 'apps\admin\.next\BUILD_ID'))
if ($Rebuild -or -not $built) {
  Step 'Building the Storefront and Admin Portal (a few minutes)'
  Run $npm @('run', 'build:storefront')
  Run $npm @('run', 'build:admin')
}

# --- 4. Start ---------------------------------------------------------------
Step 'Starting the website'
$nextBin = Join-Path $Root 'node_modules\next\dist\bin\next'
$sf = Start-Process -FilePath 'node' -ArgumentList "`"$nextBin`" start -p 3000" -WorkingDirectory (Join-Path $Root 'apps\storefront') `
  -RedirectStandardOutput (Join-Path $Work 'storefront.log') -RedirectStandardError (Join-Path $Work 'storefront-error.log') -WindowStyle Hidden -PassThru
$ad = Start-Process -FilePath 'node' -ArgumentList "`"$nextBin`" start -p 3001" -WorkingDirectory (Join-Path $Root 'apps\admin') `
  -RedirectStandardOutput (Join-Path $Work 'admin.log') -RedirectStandardError (Join-Path $Work 'admin-error.log') -WindowStyle Hidden -PassThru

function Stop-All {
  foreach ($p in @($sf, $ad)) { if ($p -and -not $p.HasExited) { & taskkill /PID $p.Id /T /F *> $null } }
  & $pgctl stop -D $PgData -m fast *> $null
}

try {
  foreach ($url in @('http://localhost:3000/', 'http://localhost:3001/admin/login', 'http://localhost:3000/admin/login')) {
    $ok = $false
    for ($i = 0; $i -lt 60 -and -not $ok; $i++) {
      try { Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2 | Out-Null; $ok = $true } catch { Start-Sleep -Milliseconds 500 }
    }
    if (-not $ok) { Fail "The site at $url did not start. Check the log files in $Work." }
  }
  Start-Process 'http://localhost:3000/'
  Start-Process 'http://localhost:3000/admin'
  Write-Host ''
  Write-Host 'Flicker Kitchen preview is running:' -ForegroundColor Green
  Write-Host '  Shop:          http://localhost:3000'
  Write-Host '  Admin Portal:  http://localhost:3000/admin'
  Write-Host ''
  Write-Host 'Tip: in the Admin Portal create a product, set it to Active and upload a photo,'
  Write-Host '     then refresh the shop to see it.'
  Write-Host ''
  Read-Host 'Press Enter here to STOP the preview'
} finally {
  Stop-All
  Write-Host 'Preview stopped. Your test data is kept in .preview\ for next time.'
}
