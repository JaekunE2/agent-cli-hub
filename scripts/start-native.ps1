param([switch]$NoBrowser, [switch]$NoTray)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$env:HUB_DIR = Join-Path $root 'hub'
$env:CCD_PORT = '7777'
Remove-Item Env:CCD_BASE,Env:CCD_TOKEN -ErrorAction SilentlyContinue
$bin = @('runtime','dist/native-target/debug','dist/native-target/release') |
    ForEach-Object { Join-Path $root $_ } |
    Where-Object {
        (Test-Path "$_/ccd.exe") -and (Test-Path "$_/hub-server.exe") -and (Test-Path "$_/ptyhost.exe")
    } | Select-Object -First 1
if (!$bin) { throw 'Build ccd, hub-server and ptyhost first. See README.md.' }
& "$bin/ccd.exe" up
if ($LASTEXITCODE) { throw 'Native Hub startup failed.' }
if (!$NoBrowser) {
    $url = 'http://127.0.0.1:7777'
    $key = [IO.File]::ReadAllText((Join-Path $env:HUB_DIR '.token')).Trim()
    $reply = Invoke-RestMethod -Method Post -Uri "$url/api/auth/launch" -Headers @{'x-token'=$key} -MaximumRedirection 0 -TimeoutSec 10
    if ($reply.launch -notmatch '^[a-f0-9]{64}$') { throw 'Browser handoff failed.' }
    Start-Process "$url/?launch=$($reply.launch)"
}
if (!$NoTray) {
    Start-Process powershell.exe -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File ""$root\tray.ps1"""
}
