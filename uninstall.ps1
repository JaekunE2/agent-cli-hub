# Removes what setup.ps1 installed: the skills, the guidance blocks and autostart. The folder itself stays.
$ErrorActionPreference = 'Stop'
$enc = [Text.UTF8Encoding]::new($false, $true)
$claude = Join-Path $env:USERPROFILE '.claude'
# Only remove an unmodified Hub template installed from this repository.
$template = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'skills\agent-cli-hub\SKILL.md'), $enc)
$template = $template.Replace('{{HUB}}',(Join-Path $PSScriptRoot 'hub')).Replace('{{REPO}}',$PSScriptRoot)
foreach ($base in @($claude,(Join-Path $env:USERPROFILE '.codex'))) {
  $file = Join-Path $base 'skills\agent-cli-hub\SKILL.md'
  if (!(Test-Path -LiteralPath $file)) { continue }
  $body = $enc.GetString([IO.File]::ReadAllBytes($file))
  foreach ($rel in @('runtime\ccd.exe','dist\native-target\release\ccd.exe','dist\native-target\debug\ccd.exe')) {
    if ($body.Equals($template.Replace('{{CCD}}',(Join-Path $PSScriptRoot $rel)))) {
      Remove-Item -LiteralPath $file
      break
    }
  }
}
# Leave user additions and local edits in place, including nested files.
Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'skills') -Directory | Where-Object Name -ne 'agent-cli-hub' | ForEach-Object {
  $src = $_.FullName
  $dst = Join-Path $claude ('skills\' + $_.Name)
  Get-ChildItem -LiteralPath $src -File -Recurse | ForEach-Object {
    $file = Join-Path $dst $_.FullName.Substring($src.Length + 1)
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { return }
    $expected = [IO.File]::ReadAllText($_.FullName, $enc).Replace('{{HUB}}',(Join-Path $PSScriptRoot 'hub')).Replace('{{REPO}}',$PSScriptRoot)
    if ($enc.GetString([IO.File]::ReadAllBytes($file)).Equals($expected)) { Remove-Item -LiteralPath $file }
  }
}
& (Join-Path $PSScriptRoot 'scripts\setup-guidance.ps1') -Remove
$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$launch = 'wscript.exe "' + (Join-Path $PSScriptRoot 'launch.vbs') + '"'
if ((Get-ItemPropertyValue -LiteralPath $run -Name 'AgentCliHub' -ErrorAction SilentlyContinue) -ceq $launch) {
  Remove-ItemProperty -LiteralPath $run -Name 'AgentCliHub'
}
"removed matching Hub files and settings (delete this folder to finish)"
