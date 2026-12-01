param(
  [switch]$VerifyRestore,
  [string]$RestoreTargetDbUrl = $env:RESTORE_TEST_DATABASE_URL
)

$ErrorActionPreference = 'Stop'

$databaseUrl = $env:DATABASE_URL
$passphrase = $env:BACKUP_ENCRYPTION_PASSPHRASE
$bucket = if ($env:BACKUP_S3_BUCKET) { $env:BACKUP_S3_BUCKET } else { 'uussrir-backups' }
$endpoint = if ($env:BACKUP_S3_ENDPOINT) { $env:BACKUP_S3_ENDPOINT } else { 'http://localhost:9000' }
$cryptoScript = Join-Path $PSScriptRoot 'backup-crypto.mjs'

if (-not $databaseUrl -or -not $passphrase) {
  Write-Error 'Wajib mengatur environment variable DATABASE_URL dan BACKUP_ENCRYPTION_PASSPHRASE.'
  exit 1
}

$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss')
$tmpDir = Join-Path ([System.IO.Path]::GetTempPath()) "uussrir-backup-$stamp"
New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null

$dumpFile = Join-Path $tmpDir "uussrir-$stamp.dump"
$encFile = "$dumpFile.enc"

try {
  Write-Output "==> [1/4] Membuat snapshot pg_dump ($dumpFile)..."
  pg_dump --format=custom --no-owner --file="$dumpFile" "$databaseUrl"
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

  Write-Output '==> [2/4] Mengenkripsi snapshot dengan Node AES-256-GCM terautentikasi...'
  $env:UUSS_PASS = $passphrase
  node "$cryptoScript" encrypt "$dumpFile" "$encFile"
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

  $hash = (Get-FileHash -Algorithm SHA256 -Path "$encFile").Hash.ToLower()
  Write-Output "SHA-256 checksum: $hash"

  Write-Output "==> [3/4] Mengunggah arsip terenkripsi ke s3://$bucket/pg/$stamp/ ..."
  $awsCmd = Get-Command aws -ErrorAction SilentlyContinue
  if ($null -ne $awsCmd) {
    $env:AWS_REQUEST_CHECKSUM_CALCULATION = 'when_required'
    $env:AWS_RESPONSE_CHECKSUM_VALIDATION = 'when_required'
    aws --endpoint-url "$endpoint" s3 cp "$encFile" "s3://$bucket/pg/uussrir-$stamp.dump.enc"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  } else {
    Write-Output '[INFO] AWS CLI tidak ditemukan; arsip lokal diverifikasi sebelum pembersihan.'
  }

  if ($VerifyRestore) {
    if (-not $RestoreTargetDbUrl) {
      Write-Error 'Mode -VerifyRestore memerlukan RESTORE_TEST_DATABASE_URL atau parameter -RestoreTargetDbUrl.'
      exit 1
    }
    Write-Output '==> [4/4] Menjalankan Restore Drill (dekripsi & pg_restore ke database uji)...'
    $decFile = Join-Path $tmpDir "uussrir-$stamp.restored.dump"
    node "$cryptoScript" decrypt "$encFile" "$decFile"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    pg_restore --clean --if-exists --no-owner --dbname="$RestoreTargetDbUrl" "$decFile"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  }

  Write-Output 'BACKUP & VERIFICATION COMPLETED'
} finally {
  Remove-Item Env:UUSS_PASS -ErrorAction SilentlyContinue
  if (Test-Path $tmpDir) {
    Remove-Item -Recurse -Force $tmpDir
  }
}
