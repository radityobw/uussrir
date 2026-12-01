$ErrorActionPreference = 'Continue'

Set-Location 'd:\Downloads\uussrir'

Write-Output '==> [1/4] Running Anti-AI-Slop & UU PDP Lint...'
& 'd:\Downloads\uussrir\.agents\skills\anti-ai-slop-editorial\scripts\check_ai_slop.ps1'
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Output '==> [2/4] Running built-in public-repo secret, PII, & isolation header audit...'
& 'd:\Downloads\uussrir\.agents\skills\uussrir-public-repo-secret-pii-guard\scripts\check_public_repo_hygiene.ps1'
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$scanErrors = @()
$scanDirs = @('d:\Downloads\uussrir\apps', 'd:\Downloads\uussrir\packages')
$secretPatterns = @(
  '-----BEGIN [A-Z ]*PRIVATE KEY-----',
  'AIzaSy[A-Za-z0-9_-]{30,}',
  'sk-live-[A-Za-z0-9]{16,}',
  'AKIA[0-9A-Z]{16}'
)
$secretRegex = '(' + ($secretPatterns -join '|') + ')'
foreach ($dir in $scanDirs) {
  Get-ChildItem -Path $dir -Recurse -File -Include *.ts,*.tsx,*.js,*.mjs,*.jsonc |
    Where-Object { $_.FullName -notmatch '\\(dist|node_modules|\.cf-assets|\.turbo|tests)\\' } |
    ForEach-Object {
      $content = [System.IO.File]::ReadAllText($_.FullName, [System.Text.Encoding]::UTF8)
      if ($content -match $secretRegex) {
        $scanErrors += "Potential secret literal matched in $($_.FullName)"
      }
    }
}

$filesWorkerPath = 'd:\Downloads\uussrir\apps\files-worker\src\worker.ts'
if (-not (Test-Path $filesWorkerPath)) {
  $scanErrors += 'Missing isolated files-worker entrypoint.'
} else {
  $fwContent = [System.IO.File]::ReadAllText($filesWorkerPath, [System.Text.Encoding]::UTF8)
  if ($fwContent -notmatch "default-src 'none'; sandbox") {
    $scanErrors += 'Isolated files-worker missing strict Content-Security-Policy sandbox header.'
  }
}

if ($scanErrors.Count -gt 0) {
  foreach ($err in $scanErrors) { Write-Output "[FAIL] $err" }
  exit 1
}
Write-Output '[PASS] Built-in secret leak & files-worker isolation header audit passed (0 issues)'

Write-Output '==> [3/4] Running Trivy filesystem secret & misconfig scan...'
$trivyCmd = Get-Command trivy -ErrorAction SilentlyContinue
if ($null -ne $trivyCmd) {
  trivy fs --scanners secret,misconfig --severity HIGH,CRITICAL --skip-dirs node_modules --skip-dirs dist --skip-dirs .turbo 'd:\Downloads\uussrir'
  if ($LASTEXITCODE -ne 0) {
    Write-Output '[WARN] Trivy found HIGH/CRITICAL findings (review above output).'
  }
} else {
  Write-Output '[SKIP] trivy not found on PATH.'
}

Write-Output '==> [4/4] Checking SIDIK / SIDIK-ML scanner...'
$sidikCmd = Get-Command sidik -ErrorAction SilentlyContinue
$sidikMlCmd = Get-Command sidik-ml -ErrorAction SilentlyContinue
if ($null -ne $sidikCmd) {
  if ($null -ne $sidikMlCmd) {
    sidik scan 'd:\Downloads\uussrir' --enable-ml
  } else {
    sidik scan 'd:\Downloads\uussrir'
  }
} else {
  Write-Output '[INFO] sidik / sidik-ml CLI is not installed in active PATH (no pip package active). Skipping SIDIK run.'
}

exit 0
