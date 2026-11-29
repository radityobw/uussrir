param(
  [ValidateSet("prod", "staging")]
  [string]$Environment = "prod",
  [string]$AppUrl = "",
  [string]$PortfolioUrl = "",
  [switch]$SkipBuild,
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
} elseif ($Environment -eq "staging") {
  "https://stg-app.uussrir.my.id"
} else {
  "https://app.uussrir.my.id"
}

$effectivePortfolioUrl = if ($PortfolioUrl) {
  $PortfolioUrl.TrimEnd('/')
} elseif ($Environment -eq "staging") {
  "https://stg.uussrir.my.id"
} else {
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
  } finally {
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
  } finally {
    $ErrorActionPreference = $prevEap
  }
  $text = ($lines | ForEach-Object { $_.ToString() }) -join "`n"
  Write-Host $text
  if ($exitCode -ne 0) {
    throw "$StepName gagal dengan exit code $exitCode."
  }
  return $text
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

if ($DryRun) {
  Write-Host "[2/4] Dry-run bundling apps/api-worker ($appWorkerLabel)..."
  Invoke-WranglerCapture -WranglerArgs (@("deploy", "--config", $appConfigPath) + $envFlags + @("--dry-run")) -StepName "Wrangler dry-run $appWorkerLabel" | Out-Null

  if (-not $SkipBuild) {
    pnpm --filter @uussrir/portfolio run build
    Assert-LastExitCode "Build apps/portfolio"
  }
  $portfolioStageDir = Join-Path $RepoRoot "apps\portfolio\.cf-assets"
  $portfolioDistDir = Join-Path $RepoRoot "apps\portfolio\dist"
  Stage-WorkerAssets -DistDir $portfolioDistDir -StageDir $portfolioStageDir

  Write-Host "[3/4] Dry-run bundling apps/portfolio ($portfolioWorkerLabel)..."
  Invoke-WranglerCapture -WranglerArgs (@("deploy", "--config", $portfolioConfigPath) + $envFlags + @("--dry-run")) -StepName "Wrangler dry-run $portfolioWorkerLabel" | Out-Null
  Write-Host "Dry-run ($Environment) selesai sukses tanpa error."
  exit 0
}

$secretsFile = Join-Path $RepoRoot ".env.cf.secrets"
try {
  Write-Host "[2/4] Uploading runtime secrets and deploying $appWorkerLabel ($effectiveAppUrl)..."
  $authSecret = if ($env:AUTH_SECRET -and $env:AUTH_SECRET.Length -ge 32) { $env:AUTH_SECRET } else { New-HexSecret }
  $masterKey = if ($env:ENCRYPTION_MASTER_KEY -and $env:ENCRYPTION_MASTER_KEY.Length -ge 32) { $env:ENCRYPTION_MASTER_KEY } else { New-HexSecret }

  $secretsJson = @{
    AUTH_SECRET = $authSecret
    ENCRYPTION_MASTER_KEY = $masterKey
  } | ConvertTo-Json -Compress
  [System.IO.File]::WriteAllText($secretsFile, $secretsJson, [System.Text.UTF8Encoding]::new($false))

  $appArgs = @("deploy", "--config", $appConfigPath) + $envFlags + @(
    "--var", "APP_BASE_URL:$effectiveAppUrl",
    "--var", "PUBLIC_PORTFOLIO_URL:$effectivePortfolioUrl"
  )

  Invoke-WranglerCapture -WranglerArgs $appArgs -StepName "Deploy $appWorkerLabel" | Out-Null
  Invoke-WranglerCapture -WranglerArgs (@("secret", "bulk", $secretsFile, "--config", $appConfigPath) + $envFlags) -StepName "Upload secrets $appWorkerLabel" | Out-Null

  Write-Host "[3/4] Building apps/portfolio targeting $effectiveAppUrl..."
  $env:VITE_APP_BASE_URL = $effectiveAppUrl
  $env:VITE_API_BASE_URL = $effectiveAppUrl
  try {
    pnpm --filter @uussrir/portfolio run build
    Assert-LastExitCode "Build apps/portfolio with domain URL"
  } finally {
    Remove-Item Env:\VITE_APP_BASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:\VITE_API_BASE_URL -ErrorAction SilentlyContinue
  }

  $portfolioStageDir = Join-Path $RepoRoot "apps\portfolio\.cf-assets"
  $portfolioDistDir = Join-Path $RepoRoot "apps\portfolio\dist"
  Stage-WorkerAssets -DistDir $portfolioDistDir -StageDir $portfolioStageDir

  Write-Host "[4/4] Deploying $portfolioWorkerLabel ($effectivePortfolioUrl)..."
  Invoke-WranglerCapture -WranglerArgs (@("deploy", "--config", $portfolioConfigPath) + $envFlags + @("--var", "APP_BASE_URL:$effectiveAppUrl")) -StepName "Deploy $portfolioWorkerLabel" | Out-Null

  Write-Host ""
  Write-Host "Deploy Cloudflare Workers ($Environment) selesai:"
  Write-Host "  Portal & API ($appWorkerLabel) : $effectiveAppUrl"
  Write-Host "  Portofolio ($portfolioWorkerLabel) : $effectivePortfolioUrl"
  Write-Host ""
  Write-Host "Catatan: Saat ini STORE_DRIVER=memory (mode demo/pratinjau). Untuk persistensi penuh, hubungkan DATABASE_URL PostgreSQL dan jalankan db:migrate."
} finally {
  if (Test-Path $secretsFile) {
    Remove-Item -Path $secretsFile -Force -ErrorAction SilentlyContinue
  }
}
