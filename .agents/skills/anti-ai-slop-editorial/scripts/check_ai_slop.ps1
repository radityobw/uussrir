$ErrorActionPreference = 'Stop'

$root = (Resolve-Path (Join-Path (Join-Path (Join-Path (Join-Path $PSScriptRoot '..') '..') '..') '..')).Path
$failures = @()
$dirFileCache = @{}
$contentCache = @{}

function Get-CachedFileList {
  param([string]$Directory)
  if (-not $dirFileCache.ContainsKey($Directory)) {
    if (Test-Path $Directory) {
      $dirFileCache[$Directory] = @(Get-ChildItem -Recurse -File $Directory)
    } else {
      $dirFileCache[$Directory] = @()
    }
  }
  return $dirFileCache[$Directory]
}

function Get-ExistingFiles {
  param([string[]]$SingleFiles, [string[]]$Directories, [string[]]$Extensions)
  $extLookup = @{}
  foreach ($ext in $Extensions) { $extLookup[$ext.ToLower()] = $true }
  $list = [System.Collections.Generic.List[string]]::new()
  $seen = @{}
  foreach ($f in $SingleFiles) {
    if ((Test-Path $f) -and (-not $seen.ContainsKey($f))) {
      $seen[$f] = $true
      $list.Add($f)
    }
  }
  foreach ($d in $Directories) {
    foreach ($item in (Get-CachedFileList -Directory $d)) {
      if (($extLookup.Count -eq 0 -or $extLookup.ContainsKey($item.Extension.ToLower())) -and (-not $seen.ContainsKey($item.FullName))) {
        $seen[$item.FullName] = $true
        $list.Add($item.FullName)
      }
    }
  }
  return $list
}

function Read-CachedText {
  param([string]$FilePath)
  if (-not $contentCache.ContainsKey($FilePath)) {
    $contentCache[$FilePath] = [System.IO.File]::ReadAllText($FilePath, [System.Text.Encoding]::UTF8)
  }
  return $contentCache[$FilePath]
}

# 1. Unicode Dashes, Curly Quotes, & Zero-Width Space Check
$unicodeTargets = Get-ExistingFiles `
  -SingleFiles @("$root/apps/web/index.html", "$root/apps/portfolio/index.html", "$root/docs/portofolio-uussrir.md", "$root/AGENTS.md") `
  -Directories @("$root/apps/web/src", "$root/apps/portfolio/src", "$root/apps/api-worker/tests", "$root/.agents") `
  -Extensions @()

$unicodePattern = "[\u2014\u2013\u2018\u2019\u201C\u201D\u200B]"
$unicodeHits = @()
foreach ($file in $unicodeTargets) {
  $raw = Read-CachedText -FilePath $file
  if ($raw -match $unicodePattern) {
    $unicodeHits += $file
  }
}
if ($unicodeHits.Count -gt 0) {
  $failures += "[FAIL] Unicode Dash/SmartQuote/ZeroWidth hits: " + ($unicodeHits -join ', ')
} else {
  Write-Output '[PASS] [1/6] Zero Unicode dashes (U+2014/U+2013), curly quotes, & zero-width chars'
}

# 2. Copywriting Cliche & Negative Parallelism Gate (Production UI & Portfolio Copy)
$copyTargets = Get-ExistingFiles `
  -SingleFiles @("$root/docs/portofolio-uussrir.md", "$root/apps/web/index.html", "$root/apps/portfolio/index.html") `
  -Directories @("$root/apps/web/src", "$root/apps/portfolio/src") `
  -Extensions @('.ts', '.tsx', '.html', '.md')

$clichePatterns = @(
  '\bdelve\b',
  '\btapestry\b',
  'testament to',
  'seamless experience',
  '\brevolutionize\b',
  'game-changer',
  'holistic ecosystem',
  'elevate your',
  'unlock the power',
  'cutting-edge',
  'di era digital yang serba cepat',
  'transformasi holistik',
  'ekosistem sinergis',
  'merevolusi lanskap',
  'jembatan menuju masa depan',
  'harmoni sempurna',
  'bukan sekadar .{1,60} melainkan'
)
$clicheRegex = '(' + ($clichePatterns -join '|') + ')'
$clicheHits = @()
foreach ($file in $copyTargets) {
  $raw = Read-CachedText -FilePath $file
  if ($raw -match "(?i)$clicheRegex") {
    $clicheHits += ("$file (matched: " + $Matches[0] + ")")
  }
}
if ($clicheHits.Count -gt 0) {
  $failures += "[FAIL] Copywriting Cliche / Negative Parallelism: " + ($clicheHits -join '; ')
} else {
  Write-Output '[PASS] [2/6] Zero AI cliche buzzwords & negative parallelism in UI/portfolio copy'
}

# 3. UI Visual Slop Gate (Generic Purple/Cyan Gradients, Glowing Blobs, Decorative Sparkles/Emojis, Placeholders)
$uiTargets = Get-ExistingFiles `
  -SingleFiles @() `
  -Directories @("$root/apps/web/src", "$root/apps/portfolio/src") `
  -Extensions @('.ts', '.tsx', '.css')

$visualPatterns = @(
  '(from|via|to)-(purple|violet|indigo|fuchsia|cyan)-[0-9]+',
  '\bblur-3xl\b',
  '\banimate-ping\b',
  '\u2728',
  '\b(TODO|FIXME|PLACEHOLDER):'
)
$visualRegex = '(' + ($visualPatterns -join '|') + ')'
$visualHits = @()
foreach ($file in $uiTargets) {
  $raw = Read-CachedText -FilePath $file
  if ($raw -match $visualRegex) {
    $visualHits += ("$file (matched: " + $Matches[0] + ")")
  }
}
if ($visualHits.Count -gt 0) {
  $failures += "[FAIL] UI Visual Slop: " + ($visualHits -join '; ')
} else {
  Write-Output '[PASS] [3/6] Zero purple/cyan SaaS gradients, glowing blobs, animate-ping pills, or UI placeholders'
}

# 4. Code Slop Hygiene Gate (Silent empty catch blocks in backend/packages)
$codeTargets = Get-ExistingFiles `
  -SingleFiles @() `
  -Directories @("$root/apps/api-worker/src", "$root/packages/validators/src", "$root/packages/adapters/src", "$root/packages/db/src") `
  -Extensions @('.ts', '.tsx')

$codeHits = @()
foreach ($file in $codeTargets) {
  $raw = Read-CachedText -FilePath $file
  if ($raw -match 'catch\s*(\([^)]*\))?\s*\{\s*\}') {
    $codeHits += $file
  }
}
if ($codeHits.Count -gt 0) {
  $failures += "[FAIL] Silent Empty Catch Block: " + ($codeHits -join ', ')
} else {
  Write-Output '[PASS] [4/6] Zero silent empty catch blocks in domain & adapter code'
}

# 5. UU PDP Public Privacy Gate (Never expose 18-digit NIP or full birth date in web/portfolio source)
$privacyTargets = Get-ExistingFiles `
  -SingleFiles @("$root/apps/web/index.html", "$root/apps/portfolio/index.html") `
  -Directories @("$root/apps/web/src", "$root/apps/portfolio/src") `
  -Extensions @('.ts', '.tsx', '.html')

$privacyHits = @()
foreach ($file in $privacyTargets) {
  $raw = Read-CachedText -FilePath $file
  if ($raw -match '(\b19[6-9]\d[01]\d[0-3]\d\d{10}\b|10\s+September\s+1975)') {
    $privacyHits += $file
  }
}
if ($privacyHits.Count -gt 0) {
  $failures += "[FAIL] UU PDP Privacy Leak in frontend source: " + ($privacyHits -join ', ')
} else {
  Write-Output '[PASS] [5/6] Zero NIP or sensitive owner birth-date leaks in frontend source (UU PDP)'
}

# 6. UI Layman's Terms Gate (Zero Developer Jargon & Module Codes in User-Facing UI)
$laymanTargets = Get-ExistingFiles `
  -SingleFiles @("$root/apps/web/src/App.tsx") `
  -Directories @("$root/apps/web/src/components", "$root/apps/portfolio/src") `
  -Extensions @('.ts', '.tsx')

$jargonPatterns = @(
  '\(M0[1-9]\)',
  '\bM0[1-9]\s+(Aktif|Forms|Copilot|SEB|\+)',
  'Phase [0-9] Ready',
  'Hybrid RAG',
  'Pre-Retrieval RBAC',
  'Command Palette',
  'Stored XSS',
  'Edge Cache',
  'Formula Injection',
  'Conditional DAG',
  'append-only',
  'Zero Write Tools',
  'PII Pseudonymization',
  'Prompt Injection',
  'Tier 0-3',
  'Tier [0-3] (Hard-Block|Read|Reversible|Awaiting|Approved|Cancelled)',
  'AI Copilot Class B',
  'ai_mutation_snapshots',
  'before_state',
  '\bConfigKeyHash\b',
  'Aggregate Only',
  'Zero PII',
  'Sandboxed Assets',
  'Root Vault',
  'Auto-Provision',
  'Smart Trash',
  'Cari RRF'
)
$jargonRegex = '(' + ($jargonPatterns -join '|') + ')'
$jargonHits = @()
foreach ($file in $laymanTargets) {
  $raw = Read-CachedText -FilePath $file
  if ($raw -match "(?i)$jargonRegex") {
    $jargonHits += ("$file (matched: " + $Matches[0] + ")")
  }
}
if ($jargonHits.Count -gt 0) {
  $failures += "[FAIL] UI Developer Jargon (Layman's Terms Violation): " + ($jargonHits -join '; ')
} else {
  Write-Output "[PASS] [6/6] Zero developer jargon & module codes in user-facing UI (Layman's Terms Gate)"
}

if ($failures.Count -gt 0) {
  foreach ($f in $failures) {
    Write-Output $f
  }
  exit 1
}

Write-Output 'ALL ANTI-AI-SLOP CHECKS PASSED (0 violations)'
Write-Output 'Web Em/En Dash Hits: NONE (0)'
exit 0
