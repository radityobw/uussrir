param(
  [switch]$Full
)

$ErrorActionPreference = 'Stop'
Set-Location 'd:\Downloads\uussrir'

$totalWatch = [System.Diagnostics.Stopwatch]::StartNew()

function Run-TimedStep {
  param(
    [string]$Label,
    [scriptblock]$Action
  )
  Write-Output "==> $Label"
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  & $Action
  $code = $LASTEXITCODE
  $sw.Stop()
  if ($code -ne 0) {
    Write-Output ("    FAILED in {0:F2}s (exit {1})" -f $sw.Elapsed.TotalSeconds, $code)
    exit $code
  }
  Write-Output ("    Done in {0:F2}s" -f $sw.Elapsed.TotalSeconds)
}

Run-TimedStep '[1/3] Running Anti-AI-Slop 6/6 fail-fast audit...' {
  & 'd:\Downloads\uussrir\.agents\skills\anti-ai-slop-editorial\scripts\check_ai_slop.ps1'
}

Run-TimedStep '[2/3] Running parallel cached workspace build & typecheck...' {
  if ($Full) {
    node scripts/run-qa-build.mjs build --force
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    node scripts/run-qa-build.mjs typecheck --force
  } else {
    node scripts/run-qa-build.mjs build
  }
}

Run-TimedStep '[3/3] Running multi-threaded Vitest Phase Gate suite...' {
  node 'd:\Downloads\uussrir\node_modules\vitest\vitest.mjs' run --root apps/api-worker --config vitest.config.ts
}

$totalWatch.Stop()
Write-Output ("ALL PHASE GATE CHECKS PASSED (Total: {0:F2}s)" -f $totalWatch.Elapsed.TotalSeconds)
exit 0
