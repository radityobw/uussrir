$ErrorActionPreference = 'Stop'

$ScriptDir = $PSScriptRoot
$RepoRoot = (Resolve-Path (Join-Path $ScriptDir '..\..\..\..')).Path
Set-Location $RepoRoot

Write-Output '==> [1/4] Checking for forbidden secret, key, backup dump, and local state files...'
$forbiddenFileErrors = @()
$ignoredRelDirs = @(
  'node_modules',
  '.git',
  'dist',
  '.turbo',
  '.wrangler',
  '.cf-assets',
  'coverage'
)

$allFiles = Get-ChildItem -Path $RepoRoot -Recurse -File -Force | Where-Object {
  $rel = $_.FullName.Substring($RepoRoot.Length).TrimStart('\', '/').Replace('\', '/')
  $topOrSegmentBlocked = $false
  foreach ($seg in $ignoredRelDirs) {
    if ($rel -eq $seg -or $rel -like "$seg/*" -or $rel -like "*/$seg/*") {
      $topOrSegmentBlocked = $true
      break
    }
  }
  -not $topOrSegmentBlocked
}

foreach ($file in $allFiles) {
  $rel = $file.FullName.Substring($RepoRoot.Length).TrimStart('\', '/').Replace('\', '/')
  $name = $file.Name

  if (
    $name -eq '.env' -or
    ($name -like '.env.*' -and $name -ne '.env.example') -or
    $name -like '*.cf-secrets*' -or
    $name -like '*.pem' -or
    $name -like '*.key' -or
    $name -like '*.p12' -or
    $name -like '*.pfx' -or
    $name -like '*.dump' -or
    $name -like '*.dump.enc' -or
    $name -like '*.backup.sql' -or
    $name -like 'backup-*.json' -or
    $name -like 'backup-*.enc.json' -or
    $name -like '*.sqlite' -or
    $name -like '*.sqlite3' -or
    $name -like '*.db'
  ) {
    $forbiddenFileErrors += "Forbidden secret/dump/state file present: $rel"
  }

  if ($name -like '.local-demo-state.json*') {
    $tracked = & git ls-files -- $rel 2>$null
    if ($tracked) {
      $forbiddenFileErrors += "Local demo state file must never be tracked by Git: $rel"
    }
  }

  if (
    ($name -like '*.csv' -or $name -like '*.xlsx') -and
    ($rel -notlike 'tests/*' -and $rel -notlike 'apps/api-worker/tests/*')
  ) {
    $forbiddenFileErrors += "Potential real tabular data file outside test fixtures: $rel"
  }
}

if ($forbiddenFileErrors.Count -gt 0) {
  foreach ($err in $forbiddenFileErrors) { Write-Output "[FAIL] $err" }
  exit 1
}
Write-Output '[PASS] [1/4] Zero forbidden secret, key, backup dump, or tabular data files'

Write-Output '==> [2/4] Scanning repository sources & docs for real secret literals...'
$secretErrors = @()
$textExtensions = @('.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.jsonc', '.md', '.yml', '.yaml', '.ps1', '.sh', '.sql', '.html', '.txt', '.toml', '.env', '.example')

$secretPatterns = @(
  @{ Name = 'Private key header'; Regex = '-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----' },
  @{ Name = 'Brevo API key'; Regex = '(?<![A-Za-z0-9_])xkeysib-(?!secret-test-key)[A-Za-z0-9]{24,}' },
  @{ Name = 'Resend API key'; Regex = '(?<![A-Za-z0-9_])re_[A-Za-z0-9]{24,}(?![A-Za-z0-9_])' },
  @{ Name = 'Google Gemini API key'; Regex = '(?<![A-Za-z0-9_])AIza[0-9A-Za-z_-]{30,}' },
  @{ Name = 'OpenAI project/live key'; Regex = '(?<![A-Za-z0-9_])sk-(?:proj|live|svcacct)-[A-Za-z0-9_-]{20,}' },
  @{ Name = 'Anthropic API key'; Regex = '(?<![A-Za-z0-9_])sk-ant-[A-Za-z0-9_-]{20,}' },
  @{ Name = 'OpenRouter API key'; Regex = '(?<![A-Za-z0-9_])sk-or-v1-[A-Za-z0-9_-]{20,}' },
  @{ Name = 'GitHub token'; Regex = '(?<![A-Za-z0-9_])(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|(?<![A-Za-z0-9_])github_pat_[A-Za-z0-9_]{30,}' },
  @{ Name = 'AWS/R2 Access Key ID'; Regex = '(?<![A-Za-z0-9_])AKIA[0-9A-Z]{16}(?![A-Za-z0-9_])' },
  @{ Name = 'Stripe live secret'; Regex = '(?<![A-Za-z0-9_])sk_live_[A-Za-z0-9]{16,}' },
  @{ Name = 'Remote PostgreSQL connection string with credentials'; Regex = 'postgres(?:ql)?://(?!postgres:postgres@(?:localhost|127\.0\.0\.1|postgres)(?:[:/]|$))[^:\s''"`<>]+:[^@\s''"`<>]+@(?!localhost\b|127\.0\.0\.1\b|postgres\b|db\.internal\b)[A-Za-z0-9.-]+' }
)

foreach ($file in $allFiles) {
  $rel = $file.FullName.Substring($RepoRoot.Length).TrimStart('\', '/').Replace('\', '/')
  if ($rel -like 'apps/api-worker/tests/*' -or $rel -like 'tests/*' -or $rel -eq 'pnpm-lock.yaml' -or $file.Name -like '.local-demo-state.json*') {
    continue
  }
  $ext = [System.IO.Path]::GetExtension($file.Name).ToLowerInvariant()
  if ($ext -notin $textExtensions -and $file.Name -ne '.env.example') {
    continue
  }
  $content = [System.IO.File]::ReadAllText($file.FullName, [System.Text.Encoding]::UTF8)
  foreach ($pat in $secretPatterns) {
    if ($content -match $pat.Regex) {
      $secretErrors += "$($pat.Name) detected in $rel"
    }
  }
}

if ($secretErrors.Count -gt 0) {
  foreach ($err in $secretErrors) { Write-Output "[FAIL] $err" }
  exit 1
}
Write-Output '[PASS] [2/4] Zero real secret or remote credential literals'

Write-Output '==> [3/4] Scanning non-test files for real NIP/NIK personal identifier numbers (UU PDP)...'
$piiErrors = @()
foreach ($file in $allFiles) {
  $rel = $file.FullName.Substring($RepoRoot.Length).TrimStart('\', '/').Replace('\', '/')
  if (
    $rel -like 'apps/api-worker/tests/*' -or
    $rel -like 'tests/*' -or
    $rel -eq 'pnpm-lock.yaml' -or
    $rel -like 'docs/logo/*'
  ) {
    continue
  }
  $ext = [System.IO.Path]::GetExtension($file.Name).ToLowerInvariant()
  if ($ext -notin $textExtensions) {
    continue
  }
  $content = [System.IO.File]::ReadAllText($file.FullName, [System.Text.Encoding]::UTF8)
  if ($content -match '\b19[6-9]\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])20[0-2]\d(?:0[1-9]|1[0-2])[12]\d{3}\b') {
    $piiErrors += "Potential 18-digit ASN NIP literal detected in $rel"
  }
}

if ($piiErrors.Count -gt 0) {
  foreach ($err in $piiErrors) { Write-Output "[FAIL] $err" }
  exit 1
}
Write-Output '[PASS] [3/4] Zero UU PDP NIP/sensitive identity leaks outside tests'

Write-Output '==> [4/4] Verifying .gitignore blocks secret & backup artifacts...'
$gitignorePath = Join-Path $RepoRoot '.gitignore'
$gitignoreRaw = [System.IO.File]::ReadAllText($gitignorePath, [System.Text.Encoding]::UTF8)
$requiredIgnorePatterns = @(
  '.env',
  '.env.cf.secrets',
  '.env.files.secrets',
  '*.cf-secrets*',
  '*.dump',
  '*.dump.enc',
  '*.pem',
  '*.key',
  'backup-*.json',
  '.local-demo-state.json*'
)
$missingIgnores = @()
foreach ($pat in $requiredIgnorePatterns) {
  if ($gitignoreRaw -notmatch [regex]::Escape($pat)) {
    $missingIgnores += $pat
  }
}
if ($missingIgnores.Count -gt 0) {
  Write-Output "[FAIL] .gitignore missing required public-repo guard patterns: $($missingIgnores -join ', ')"
  exit 1
}
Write-Output '[PASS] [4/4] .gitignore protection verified cleanly'
Write-Output 'ALL PUBLIC REPO SECRET & PII HYGIENE CHECKS PASSED (0 issues)'
exit 0
