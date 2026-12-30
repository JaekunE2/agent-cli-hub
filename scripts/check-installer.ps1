param([Parameter(Mandatory)][string]$Build, [switch]$UseLocalTemp)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
$base = (Resolve-Path -LiteralPath $Build).Path
if ((Split-Path $base -Parent) -ne (Resolve-Path dist).Path -or (Split-Path $base -Leaf) -notmatch '^build-[0-9a-f-]{36}$') {
    throw 'Use a fresh dist/build-* folder'
}
if (!(Select-String -LiteralPath "$base/hub-setup.nsi" -SimpleMatch 'IfSilent +2' -Quiet)) {
    throw 'The installer must support isolated silent installation.'
}
$testBase = $base
if ($UseLocalTemp) {
    $testBase = (New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ("hub-verify-" + [guid]::NewGuid()))).FullName
}
$root = Join-Path $testBase 'runtime-check'
if (Test-Path -LiteralPath $root) { throw 'The test destination is already in use.' }
$shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) 'Agent CLI Hub.lnk'
function Get-HubShortcutState {
    if (Test-Path -LiteralPath $shortcut) { return (Get-FileHash -LiteralPath $shortcut).Hash }
    return 'missing'
}
$before = Get-HubShortcutState
function Test-HubInstall {
    $proc = Start-Process -FilePath "$base/Agent-CLI-Hub-Setup.exe" -ArgumentList "/S /D=$root" -Wait -PassThru -WindowStyle Hidden
    if ($proc.ExitCode -or $before -ne (Get-HubShortcutState)) { throw 'Installation isolation check failed.' }
    & node scripts/verify-installed-files.cjs $base $root
    if ($LASTEXITCODE) { throw 'Installed file or dependency mismatch.' }
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $proc = Start-Process -FilePath "$root/agent-cli-hub.exe" -ArgumentList '--verify-package' -Wait -PassThru -WindowStyle Hidden
    if ($proc.ExitCode) { throw 'Installed binary verification failed.' }
    Write-Output "Installed package verification passed in $($timer.ElapsedMilliseconds) ms"
}
Test-HubInstall
& node scripts/installer/check-icon.cjs "$root/Uninstall.exe"
if ($LASTEXITCODE) { throw 'Uninstaller icon check failed.' }
& node scripts/check-installed.cjs $root
if ($LASTEXITCODE) { throw 'Installed Hub runtime check failed.' }
$defaults = @('research-harness/config.json','research-harness/template/.claude/settings.json','research-harness/template/CLAUDE.md')
foreach ($file in $defaults) {
    if (!(Test-Path -LiteralPath "$root/$file" -PathType Leaf)) { throw "Missing $file" }
    [IO.File]::AppendAllText("$root/$file","  ")
}
$files = @('hub/config.json','hub/data/projects.json','hub/data/ui-prefs.json','hub/data/Hub Wiki/hub-check.md') + $defaults
$files += @('raw/sample.md','index.md','log.md','SCHEMA.md') | ForEach-Object { "hub/data/Hub Wiki/$_" }
$hashes = foreach ($file in $files) { (Get-FileHash -LiteralPath "$root/$file").Hash }
$unchanged = Get-Item -LiteralPath "$root/LICENSE"
$stamp = [datetime]::UtcNow.AddYears(-1)
$unchanged.LastWriteTimeUtc = $stamp
$stamp = (Get-Item -LiteralPath "$root/LICENSE").LastWriteTimeUtc
$sample = "$root/hub/codex-owner.js"
$missing = "$root/runtime/LICENSE.txt"
$original = (Get-FileHash -LiteralPath $sample).Hash
$copy = (Get-FileHash -LiteralPath $missing).Hash
[IO.File]::AppendAllText($sample, " ")
Remove-Item -LiteralPath $missing
Test-HubInstall
if ((Get-Item -LiteralPath "$root/LICENSE").LastWriteTimeUtc -ne $stamp -or
    (Get-FileHash -LiteralPath $sample).Hash -ne $original -or
    (Get-FileHash -LiteralPath $missing).Hash -ne $copy) {
    throw 'Incremental update failed.'
}
Write-Output 'Unchanged files skipped, changed and missing files repaired.'
for ($i=0; $i -lt $files.Count; $i++) {
    if ((Get-FileHash -LiteralPath "$root/$($files[$i])").Hash -ne $hashes[$i]) {
        throw 'Reinstallation modified imported data.'
    }
}
Write-Output 'Silent install, restart and reinstall passed.'
if ($UseLocalTemp) {
    if ((Resolve-Path -LiteralPath $root).Path -ne (Join-Path $testBase 'runtime-check') -or
        (Split-Path $testBase -Leaf) -notmatch '^hub-verify-[0-9a-f-]{36}$' -or
        ((Get-Item -LiteralPath $root).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Invalid uninstall test destination'
    }
    $uninstall = Start-Process -FilePath "$root/Uninstall.exe" -ArgumentList "/S _?=$root" -Wait -PassThru -WindowStyle Hidden
    if ($uninstall.ExitCode -or (Test-Path "$root/agent-cli-hub.exe") -or (Test-Path "$root/runtime/node.exe") -or $before -ne (Get-HubShortcutState)) {
        throw 'Uninstall failed'
    }
    for ($i=0; $i -lt $files.Count; $i++) {
        if ((Get-FileHash -LiteralPath "$root/$($files[$i])").Hash -ne $hashes[$i]) {
            throw 'Uninstall modified imported data.'
        }
    }
    Write-Output 'Uninstall preserved settings, project and harness files.'
}
