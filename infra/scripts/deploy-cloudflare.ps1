param(
  [ValidateSet("prod", "staging")]
  [string]$Environment = "prod",
  [string]$AppUrl = "",
  [string]$PortfolioUrl = "",
  [switch]$SkipBuild,
  [switch]$RotateSecrets,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $RepoRoot
if (-not $env:CLOUDFLARE_ACCOUNT_ID) {
  $env:CLOUDFLARE_ACCOUNT_ID = "cef8ce04957df37f9ed06e8d87eeb51e"
}

$envFlags = if ($Environment -eq "staging") { @("--env", "staging") } else { @("--env=") }
$appWorkerLabel = if ($Environment -eq "staging") { "stg-app" } else { "app" }
$portfolioWorkerLabel = if ($Environment -eq "staging") { "stg" } else { "www" }

$effectiveAppUrl = if ($AppUrl) {
  $AppUrl.TrimEnd('/')
}
elseif ($Environment -eq "staging") {
  "https://stg-app.uussrir.my.id"
}
else {
  "https://app.uussrir.my.id"
}

$effectivePortfolioUrl = if ($PortfolioUrl) {
  $PortfolioUrl.TrimEnd('/')
}
elseif ($Environment -eq "staging") {
  "https://stg.uussrir.my.id"
}
else {
  "https://uussrir.my.id"
}

function Assert-LastExitCode {
  param([string]$StepName)
  if ($LASTEXITCODE -ne 0) {
    throw "$StepName gagal dengan exit code $LASTEXITCODE."
  }
}

function New-HexSecret {
  $bytes = New-Object byte[] 32
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $rng.GetBytes($bytes)
  }
  finally {
    $rng.Dispose()
  }
  return ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

function Stage-WorkerAssets {
  param(
    [string]$DistDir,
    [string]$StageDir
  )
  if (-not (Test-Path $DistDir)) {
    throw "Direktori hasil build tidak ditemukan: $DistDir"
  }
  if (Test-Path $StageDir) {
    Remove-Item -Path $StageDir -Recurse -Force
  }
  New-Item -ItemType Directory -Path $StageDir -Force | Out-Null
  Get-ChildItem -Path $DistDir -Force | Where-Object { $_.Name -ne '_redirects' } | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination (Join-Path $StageDir $_.Name) -Recurse -Force
  }
}

function Invoke-WranglerCapture {
  param(
    [string[]]$WranglerArgs,
    [string]$StepName
  )
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $lines = & npx --yes --quiet wrangler @WranglerArgs 2>&1
    $exitCode = $LASTEXITCODE
  }
  finally {
    $ErrorActionPreference = $prevEap
  }
  $text = ($lines | ForEach-Object { $_.ToString() }) -join "`n"
  Write-Host $text
  if ($exitCode -ne 0) {
    throw "$StepName gagal dengan exit code $exitCode."
  }
  return $text
}

function Get-ExistingSecretNames {
  param(
    [string]$ConfigPath,
    [string[]]$EnvArgs = @()
  )
  $names = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::Ordinal)
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $wranglerArgs = @("secret", "list", "--config", $ConfigPath) + $EnvArgs
    $lines = & npx --yes --quiet wrangler @wranglerArgs 2>$null
    $exitCode = $LASTEXITCODE
  }
  finally {
    $ErrorActionPreference = $prevEap
  }
  if ($exitCode -ne 0 -or -not $lines) {
    return ,$names
  }
  $raw = ($lines | ForEach-Object { $_.ToString() }) -join "`n"
  $startIdx = $raw.IndexOf('[')
  $endIdx = $raw.LastIndexOf(']')
  if ($startIdx -lt 0 -or $endIdx -le $startIdx) {
    return ,$names
  }
  try {
    $parsed = $raw.Substring($startIdx, $endIdx - $startIdx + 1) | ConvertFrom-Json
    foreach ($item in $parsed) {
      if ($item -and $item.name) {
        [void]$names.Add([string]$item.name)
      }
    }
  }
  catch {
    return ,$names
  }
  return ,$names
}

Write-Host "== Uus Teaching Workspace: Cloudflare Workers Option A Deploy ($Environment) =="

if (-not $SkipBuild) {
  Write-Host "[1/4] Building packages and web portal..."
  pnpm --filter @uussrir/validators --filter @uussrir/adapters --filter @uussrir/db --filter @uussrir/web run build
  Assert-LastExitCode "Build workspace & apps/web"
}

$appStageDir = Join-Path $RepoRoot "apps\api-worker\.cf-assets"
$webDistDir = Join-Path $RepoRoot "apps\web\dist"
Stage-WorkerAssets -DistDir $webDistDir -StageDir $appStageDir

$appConfigPath = Join-Path $RepoRoot "apps\api-worker\wrangler.jsonc"
$portfolioConfigPath = Join-Path $RepoRoot "apps\portfolio\wrangler.jsonc"
$filesConfigPath = Join-Path $RepoRoot "apps\files-worker\wrangler.jsonc"

if ($DryRun) {
  Write-Host "[2/5] Dry-run bundling apps/api-worker ($appWorkerLabel)..."
  Invoke-WranglerCapture -WranglerArgs (@("deploy", "--config", $appConfigPath) + $envFlags + @("--dry-run")) -StepName "Wrangler dry-run $appWorkerLabel" | Out-Null

  if (-not $SkipBuild) {
    pnpm --filter @uussrir/portfolio run build
    Assert-LastExitCode "Build apps/portfolio"
  }
  $portfolioStageDir = Join-Path $RepoRoot "apps\portfolio\.cf-assets"
  $portfolioDistDir = Join-Path $RepoRoot "apps\portfolio\dist"
  Stage-WorkerAssets -DistDir $portfolioDistDir -StageDir $portfolioStageDir

  Write-Host "[3/5] Dry-run bundling apps/portfolio ($portfolioWorkerLabel)..."
  Invoke-WranglerCapture -WranglerArgs (@("deploy", "--config", $portfolioConfigPath) + $envFlags + @("--dry-run")) -StepName "Wrangler dry-run $portfolioWorkerLabel" | Out-Null

  if ($Environment -eq "prod" -and (Test-Path $filesConfigPath)) {
    Write-Host "[4/5] Dry-run bundling apps/files-worker (files)..."
    Invoke-WranglerCapture -WranglerArgs @("deploy", "--config", $filesConfigPath, "--dry-run") -StepName "Wrangler dry-run files" | Out-Null
  }

  Write-Host "Dry-run ($Environment) selesai sukses tanpa error."
  exit 0
}

$secretsFile = Join-Path $RepoRoot ".env.cf.secrets"
$filesSecretsFile = Join-Path $RepoRoot ".env.files.secrets"
try {
  Write-Host "[2/5] Preparing runtime secrets and deploying $appWorkerLabel ($effectiveAppUrl)..."
  $existingSecrets = Get-ExistingSecretNames -ConfigPath $appConfigPath -EnvArgs $envFlags
  $secretPayload = @{}

  if ($env:AUTH_SECRET -and $env:AUTH_SECRET.Length -ge 32) {
    $secretPayload.AUTH_SECRET = $env:AUTH_SECRET
  }
  elseif ($RotateSecrets -or -not $existingSecrets.Contains("AUTH_SECRET")) {
    $secretPayload.AUTH_SECRET = New-HexSecret
  }

  if ($env:ENCRYPTION_MASTER_KEY -and $env:ENCRYPTION_MASTER_KEY.Length -ge 32) {
    $secretPayload.ENCRYPTION_MASTER_KEY = $env:ENCRYPTION_MASTER_KEY
  }
  elseif ($RotateSecrets -or -not $existingSecrets.Contains("ENCRYPTION_MASTER_KEY")) {
    $secretPayload.ENCRYPTION_MASTER_KEY = New-HexSecret
  }

  $sharedFilesSigningSecret = $null
  if ($env:FILES_SIGNING_SECRET -and $env:FILES_SIGNING_SECRET.Length -ge 32) {
    $sharedFilesSigningSecret = $env:FILES_SIGNING_SECRET
    $secretPayload.FILES_SIGNING_SECRET = $sharedFilesSigningSecret
  }
  elseif ($Environment -eq "prod") {
    $existingFilesSecrets = if (Test-Path $filesConfigPath) {
      Get-ExistingSecretNames -ConfigPath $filesConfigPath -EnvArgs @()
    }
    else {
      New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::Ordinal)
    }
    $hasAppFilesSecret = ($null -ne $existingSecrets) -and $existingSecrets.Contains("FILES_SIGNING_SECRET")
    $hasFilesWorkerSecret = ($null -ne $existingFilesSecrets) -and $existingFilesSecrets.Contains("FILES_SIGNING_SECRET")
    if ($RotateSecrets -or -not $hasAppFilesSecret -or -not $hasFilesWorkerSecret) {
      $sharedFilesSigningSecret = New-HexSecret
      $secretPayload.FILES_SIGNING_SECRET = $sharedFilesSigningSecret
    }
  }

  $optionalSecretNames = @(
    "DATABASE_URL",
    "S3_ACCESS_KEY_ID",
    "S3_SECRET_ACCESS_KEY",
    "CF_API_TOKEN",
    "EMAIL_API_KEY",
    "CAPTCHA_SECRET_KEY",
    "DEMO_OWNER_PASSWORD",
    "DEMO_STUDENT_PASSWORD"
  )
  foreach ($secName in $optionalSecretNames) {
    $secVal = [System.Environment]::GetEnvironmentVariable($secName)
    if ($secVal) {
      $secretPayload[$secName] = $secVal
    }
  }

  $appVarFlags = @(
    "--var", "APP_BASE_URL:$effectiveAppUrl",
    "--var", "PUBLIC_PORTFOLIO_URL:$effectivePortfolioUrl"
  )
  $optionalVarNames = @(
    "STORE_DRIVER",
    "STORAGE_DRIVER",
    "CACHE_DRIVER",
    "S3_ENDPOINT",
    "S3_REGION",
    "S3_BUCKET",
    "S3_FORCE_PATH_STYLE",
    "ASSET_PUBLIC_BASE_URL",
    "CAPTCHA_DRIVER",
    "CAPTCHA_SITE_KEY",
    "CAPTCHA_EXPECTED_HOSTNAMES",
    "EDGE_CACHE_DRIVER",
    "CF_ZONE_ID",
    "EMAIL_DRIVER",
    "EMAIL_FROM"
  )
  foreach ($varName in $optionalVarNames) {
    $varVal = [System.Environment]::GetEnvironmentVariable($varName)
    if ($varVal) {
      $appVarFlags += @("--var", "${varName}:${varVal}")
    }
  }

  $appArgs = @("deploy", "--config", $appConfigPath) + $envFlags + $appVarFlags
  Invoke-WranglerCapture -WranglerArgs $appArgs -StepName "Deploy $appWorkerLabel" | Out-Null

  if ($secretPayload.Count -gt 0) {
    $secretsJson = $secretPayload | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText($secretsFile, $secretsJson, [System.Text.UTF8Encoding]::new($false))
    Invoke-WranglerCapture -WranglerArgs (@("secret", "bulk", $secretsFile, "--config", $appConfigPath) + $envFlags) -StepName "Upload secrets $appWorkerLabel" | Out-Null
  }
  else {
    Write-Host "Preserving existing AUTH_SECRET and ENCRYPTION_MASTER_KEY on $appWorkerLabel."
  }

  Write-Host "[3/4] Building apps/portfolio targeting $effectiveAppUrl..."
  $env:VITE_APP_BASE_URL = $effectiveAppUrl
  $env:VITE_API_BASE_URL = $effectiveAppUrl
  try {
    pnpm --filter @uussrir/portfolio run build
    Assert-LastExitCode "Build apps/portfolio with domain URL"
  }
  finally {
    Remove-Item Env:\VITE_APP_BASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:\VITE_API_BASE_URL -ErrorAction SilentlyContinue
  }

  $portfolioStageDir = Join-Path $RepoRoot "apps\portfolio\.cf-assets"
  $portfolioDistDir = Join-Path $RepoRoot "apps\portfolio\dist"
  Stage-WorkerAssets -DistDir $portfolioDistDir -StageDir $portfolioStageDir

  Write-Host "[4/5] Deploying $portfolioWorkerLabel ($effectivePortfolioUrl)..."
  Invoke-WranglerCapture -WranglerArgs (@("deploy", "--config", $portfolioConfigPath) + $envFlags + @("--var", "APP_BASE_URL:$effectiveAppUrl")) -StepName "Deploy $portfolioWorkerLabel" | Out-Null

  if ($Environment -eq "prod" -and (Test-Path $filesConfigPath)) {
    Write-Host "[5/5] Deploying isolated files asset Worker (https://files.uussrir.my.id)..."
    Invoke-WranglerCapture -WranglerArgs @("deploy", "--config", $filesConfigPath) -StepName "Deploy files" | Out-Null
    if ($sharedFilesSigningSecret) {
      $filesSecretsJson = @{ FILES_SIGNING_SECRET = $sharedFilesSigningSecret } | ConvertTo-Json -Compress
      [System.IO.File]::WriteAllText($filesSecretsFile, $filesSecretsJson, [System.Text.UTF8Encoding]::new($false))
      Invoke-WranglerCapture -WranglerArgs @("secret", "bulk", $filesSecretsFile, "--config", $filesConfigPath) -StepName "Upload secrets files" | Out-Null
    }
    else {
      Write-Host "Preserving existing FILES_SIGNING_SECRET on files."
    }
  }

  Write-Host ""
  Write-Host "Deploy Cloudflare Workers ($Environment) selesai:"
  Write-Host "  Portal & API ($appWorkerLabel) : $effectiveAppUrl"
  Write-Host "  Portofolio ($portfolioWorkerLabel) : $effectivePortfolioUrl"
  if ($Environment -eq "prod" -and (Test-Path $filesConfigPath)) {
    Write-Host "  Domain Berkas (files) : https://files.uussrir.my.id"
  }
  Write-Host ""
  if ($Environment -eq "prod") {
    $effectiveStoreMode = if ($env:STORE_DRIVER) { $env:STORE_DRIVER } else { "postgres (permanen)" }
    $effectiveStorageMode = if ($env:STORAGE_DRIVER) { $env:STORAGE_DRIVER } else { "s3 (Cloudflare R2)" }
    Write-Host "Mode aktif produksi: STORE_DRIVER=$effectiveStoreMode, STORAGE_DRIVER=$effectiveStorageMode."
  }
  else {
    Write-Host "Catatan: Staging memakai STORE_DRIVER=memory (pratinjau aman), atau aktifkan PostgreSQL lewat env STORE_DRIVER=postgres."
  }
}
finally {
  if (Test-Path $secretsFile) {
    Remove-Item -Path $secretsFile -Force -ErrorAction SilentlyContinue
  }
  if (Test-Path $filesSecretsFile) {
    Remove-Item -Path $filesSecretsFile -Force -ErrorAction SilentlyContinue
  }
}
