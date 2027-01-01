param([string]$Ccd, [switch]$Remove)
$repo = Split-Path $PSScriptRoot
$enc = [Text.UTF8Encoding]::new($false, $true)
$template = [IO.File]::ReadAllText((Join-Path $repo 'guidance\CLAUDE-block.md'), $enc)
$block = $template.Replace('{{REPO}}', $repo).Replace('{{CCD}}', $Ccd)
# Only migrate known, unedited blocks, including the old Node and native layouts.
$current = $template.Replace("`r`n","`n").TrimEnd()
$prior = $current -creplace '(?m)^PowerShell uses .*\n',''
$prior = $prior.Replace('& "{{CCD}}"','"{{CCD}}"').Replace('"{{CCD}}" ls','"{{CCD}}" ls | read <target> | send <target> "text" | wait <target> | new claude|codex --cwd DIR | search "terms" | log <id>')
$legacy = $prior -creplace '(?m)^- (Common harness|For `dev_rust`).*\n',''
foreach ($name in @('.claude\CLAUDE.md','.codex\AGENTS.md')) {
  $path = Join-Path $env:USERPROFILE $name
  $text = if (Test-Path -LiteralPath $path) { $enc.GetString([IO.File]::ReadAllBytes($path)) } else { '' }
  $marks = [regex]::Matches($text, '(?i)agent-cli-hub:(begin|end)')
  if (!$marks.Count) {
    if ($Remove) { continue }
    $sep = if ($text -and !$text.EndsWith("`n")) { "`r`n" } else { '' }
    $new = $text + $sep + $block
  } else {
    $m = [regex]::Match($text,'(?ms)^<!-- agent-cli-hub:begin \(managed by ([^\r\n]+?)\\setup\.ps1 .*?^<!-- agent-cli-hub:end -->(?:\r?\n|\z)')
    if ($marks.Count -ne 2 -or !$m.Success) { Write-Warning "Skipped damaged markers in $name"; continue }
    $root = $m.Groups[1].Value
    if ($Remove -and $root -ne $repo) { continue }
    $old = $m.Value.Replace("`r`n","`n").TrimEnd().Replace($root,'{{REPO}}')
    $old = $old -creplace '\{\{REPO\}\}\\(runtime|dist\\native-target\\(debug|release))\\ccd\.exe','{{CCD}}'
    $old = $old -creplace '"[^"\r\n]*node\.exe" "\{\{REPO\}\}\\hub\\ccd\.js"','"{{CCD}}"'
    if (!($current.Equals($old) -or $prior.Equals($old) -or $legacy.Equals($old))) {
      Write-Warning "Skipped edited guidance in $name"
      continue
    }
    $new = $text.Remove($m.Index, $m.Length)
    if (!$Remove) { $new = $new.Insert($m.Index, $block) }
  }
  if (!$new.Equals($text)) {
    [void][IO.Directory]::CreateDirectory((Split-Path $path))
    [IO.File]::WriteAllText($path, $new, $enc)
  }
}
