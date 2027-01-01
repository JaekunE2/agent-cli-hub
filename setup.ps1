# Install Hub guidance and skills for Claude and Codex. Research skills go to Claude.
$ErrorActionPreference = 'Stop'
$repo = $PSScriptRoot
$hub = Join-Path $repo 'hub'
$ccd = @('runtime\ccd.exe', 'dist\native-target\release\ccd.exe', 'dist\native-target\debug\ccd.exe') |
  ForEach-Object { Join-Path $repo $_ } |
  Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
  Select-Object -First 1
if (-not $ccd) { $ccd = Join-Path $repo 'runtime\ccd.exe' }
$enc = [Text.UTF8Encoding]::new($false, $true)
function Fill([string]$t) { $t.Replace('{{CCD}}', $ccd).Replace('{{HUB}}', $hub).Replace('{{REPO}}', $repo) }

$claude = Join-Path $env:USERPROFILE '.claude'
# Keep local instructions when migrating an older Hub skill.
$codex = Join-Path $env:USERPROFILE '.codex'
$template = Fill ([IO.File]::ReadAllText((Join-Path $repo 'skills\agent-cli-hub\SKILL.md'), $enc))
foreach ($base in @($claude, $codex)) {
  $file = Join-Path $base 'skills\agent-cli-hub\SKILL.md'
  if (Test-Path -LiteralPath $file) {
    $old = $enc.GetString([IO.File]::ReadAllBytes($file))
    if ($old -notmatch '(?m)^name:\s*agent-cli-hub\s*$') { continue }
    $cmdLine = '(?im)^(?:&\s*)?(?:(?:"[^"\r\n]*node\.exe"|node)\s+"[^"\r\n]*[\\/]ccd\.js"|"[^"\r\n]*[\\/]ccd\.exe")(?= <command>)'
    $new = [regex]::Replace($old, $cmdLine, [Text.RegularExpressions.MatchEvaluator]{param($m) '& "' + $ccd + '"'})
    $new = [regex]::Replace($new, '(?im)^  - \*\*Solution\*\*: Run [^\r\n]*ccd\.js[^\r\n]*via Node\.', '  - **Solution**: Run `ccd up` using the native command above.')
    # Refresh all paths when a pristine native installation moves.
    if ($old -match '(?m)^& "(([^"\r\n]+)\\(?:runtime|dist\\native-target\\(?:debug|release))\\ccd\.exe)" <command>') {
      $moved = $old.Replace($Matches[1],$ccd).Replace($Matches[2] + '\hub',$hub)
      if ($moved.Equals($template)) { $new = $template }
    }
    if ($old.Equals($new)) { continue }
  } else {
    [void][IO.Directory]::CreateDirectory((Split-Path $file))
    $new = $template
  }
  [IO.File]::WriteAllText($file, $new, $enc)
}
Get-ChildItem -LiteralPath (Join-Path $repo 'skills') -Directory | Where-Object Name -ne 'agent-cli-hub' | ForEach-Object {
  $src = $_.FullName
  $dst = Join-Path $claude ('skills\' + $_.Name)
  Get-ChildItem -LiteralPath $src -File -Recurse | ForEach-Object {
    $to = Join-Path $dst $_.FullName.Substring($src.Length + 1)
    if (Test-Path -LiteralPath $to) { return }
    [void][IO.Directory]::CreateDirectory((Split-Path $to))
    [IO.File]::WriteAllText($to, (Fill ([IO.File]::ReadAllText($_.FullName, $enc))), $enc)
  }
}

& (Join-Path $repo 'scripts\setup-guidance.ps1') -Ccd $ccd
[void][IO.Directory]::CreateDirectory((Join-Path $repo 'research'))
"setup ok: Hub skill and guidance -> Claude + Codex"
