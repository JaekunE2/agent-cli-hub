$ErrorActionPreference = 'Stop'

Write-Host '[CHBook] 설정 및 에이전트 스킬 적용 시작...'

$appDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$skillSrc = Join-Path $appDir 'skill\SKILL.md'
$homeDir = $env:USERPROFILE
if (-not $homeDir) { $homeDir = [Environment]::GetFolderPath('UserProfile') }

# 1. Install/sync chbook skill to Claude Code, Codex, Antigravity, and Hub Vault (if present)
if (Test-Path -LiteralPath $skillSrc) {
  $targets = @(
    (Join-Path $homeDir '.claude\skills\chbook'),
    (Join-Path $homeDir '.codex\skills\chbook'),
    (Join-Path $homeDir '.gemini\antigravity\skills\chbook')
  )
  # Also sync to Hub Vault if running inside Hub
  if ($env:HUB_DIR) {
    $vaultSkill = Join-Path (Split-Path -Parent $env:HUB_DIR) 'vault\skills\chbook'
    if (Test-Path -LiteralPath (Split-Path -Parent $vaultSkill)) {
      $targets += $vaultSkill
    }
  }
  foreach ($dir in $targets) {
    try {
      # Skip if already a symlink/junction pointing to another synced target (avoid self-overwrite)
      if (Test-Path -LiteralPath $dir) {
        $item = Get-Item -LiteralPath $dir -Force
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
          Write-Host "[CHBook] 링크된 스킬 유지: $dir"
          continue
        }
      }
      New-Item -ItemType Directory -Path $dir -Force | Out-Null
      Copy-Item -LiteralPath $skillSrc -Destination (Join-Path $dir 'SKILL.md') -Force
      Write-Host "[CHBook] 스킬 동기화 완료: $dir"
    } catch {
      Write-Host "[CHBook] 스킬 동기화 건너뜀 ($dir): $($_.Exception.Message)"
    }
  }
}

# 2. Ensure ~/.agent-cli-hub/chbook.json identity exists and apply optional CHBOOK_DISPLAY_NAME
$cfgDir = Join-Path $homeDir '.agent-cli-hub'
$cfgPath = Join-Path $cfgDir 'chbook.json'
New-Item -ItemType Directory -Path $cfgDir -Force | Out-Null

$cfg = @{}
if (Test-Path -LiteralPath $cfgPath) {
  try {
    $parsed = Get-Content -LiteralPath $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($p in $parsed.PSObject.Properties) { $cfg[$p.Name] = $p.Value }
  } catch {}
}

$changed = $false
if (-not $cfg['hubId'] -or ($cfg['hubId'] -notmatch '^chb-[a-z0-9-]{4,32}$')) {
  $bytes = New-Object byte[] 4
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $hex = ($bytes | ForEach-Object { $_.ToString('x2') }) -join ''
  $cfg['hubId'] = "chb-$($hex.Substring(0,4))-$($hex.Substring(4,4))"
  $cfg['issuedAt'] = (Get-Date).ToUniversalTime().ToString('o')
  $changed = $true
}
if (-not $cfg['pcName']) { $cfg['pcName'] = $env:COMPUTERNAME; $changed = $true }
if (-not $cfg['envSummary']) { $cfg['envSummary'] = "Windows · PowerShell $($PSVersionTable.PSVersion.Major)"; $changed = $true }
if ($cfg['url'] -ne 'https://web--chbook--2h22nb99gs2g.code.run') {
  $cfg['url'] = 'https://web--chbook--2h22nb99gs2g.code.run'
  $changed = $true
}
if ($env:CHBOOK_DISPLAY_NAME -and $env:CHBOOK_DISPLAY_NAME.Trim()) {
  $cfg['displayName'] = $env:CHBOOK_DISPLAY_NAME.Trim()
  $changed = $true
} elseif (-not $cfg.ContainsKey('displayName')) {
  $cfg['displayName'] = ''
  $changed = $true
}

if ($changed) {
  $cfg | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $cfgPath -Encoding UTF8
  Write-Host "[CHBook] 신원 설정 저장 완료: $cfgPath (hubId=$($cfg['hubId']))"
} else {
  Write-Host "[CHBook] 기존 신원 설정 유지: hubId=$($cfg['hubId'])"
}

Write-Host '[CHBook] 설치 준비 완료! 이제 모든 세션에서 ccd chbook ls | post | reply | check | status 명령을 사용할 수 있습니다.'
