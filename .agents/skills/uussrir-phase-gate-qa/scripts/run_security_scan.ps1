$ErrorActionPreference = 'Continue'

Set-Location 'd:\Downloads\uussrir'

Write-Output '==> [1/3] Running Anti-AI-Slop & UU PDP Lint...'
& 'd:\Downloads\uussrir\.agents\skills\anti-ai-slop-editorial\scripts\check_ai_slop.ps1'
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Output '==> [2/3] Running Trivy filesystem secret & misconfig scan...'
$trivyCmd = Get-Command trivy -ErrorAction SilentlyContinue
if ($null -ne $trivyCmd) {
  trivy fs --scanners secret,misconfig --severity HIGH,CRITICAL --skip-dirs node_modules --skip-dirs dist --skip-dirs .turbo 'd:\Downloads\uussrir'
  if ($LASTEXITCODE -ne 0) {
    Write-Output '[WARN] Trivy found HIGH/CRITICAL findings (review above output).'
  }
} else {
  Write-Output '[SKIP] trivy not found on PATH.'
}

Write-Output '==> [3/3] Checking SIDIK / SIDIK-ML scanner...'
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
