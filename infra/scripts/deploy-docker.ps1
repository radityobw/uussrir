$ErrorActionPreference = 'Stop'

$RootDir = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $RootDir

Write-Output '==> [1/5] Memeriksa Docker Engine...'
docker info | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Error 'Docker Desktop belum berjalan. Nyalakan Docker Desktop terlebih dahulu lalu jalankan skrip ini ulang.'
  exit 1
}

Write-Output '==> [2/5] Membangun seluruh paket & aset web...'
pnpm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Output '==> [3/5] Menjalankan stack penuh Docker Compose (Postgres, Valkey, MinIO, API Worker, Caddy)...'
docker compose -f infra/docker/docker-compose.yml --profile full up -d --build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Output '==> [4/5] Menunggu PostgreSQL sehat & menjalankan migrasi + seed awal...'
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
  docker exec uussrir-postgres pg_isready -U postgres -d uussrir | Out-Null
  if ($LASTEXITCODE -eq 0) {
    $ready = $true
    break
  }
  Start-Sleep -Seconds 2
}
if (-not $ready) {
  Write-Error 'PostgreSQL belum siap dalam batas waktu 60 detik.'
  exit 1
}

$env:DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:5432/uussrir'
pnpm run db:migrate
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

pnpm run db:seed
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Output '==> [5/5] Memverifikasi endpoint kesehatan & portal lokal...'
$health = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8080/healthz' -TimeoutSec 10
$web = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1/' -TimeoutSec 10
Write-Output ("API healthz: HTTP " + $health.StatusCode)
Write-Output ("Web portal:  HTTP " + $web.StatusCode)
Write-Output 'DEPLOYMENT DOCKER LOKAL BERHASIL'
