param([Parameter(Mandatory)][string]$Build)
$ErrorActionPreference = 'Stop'
& node "$PSScriptRoot/../native-cutover.cjs"
if ($LASTEXITCODE) { throw 'Rust migration review required before installer compilation.' }
& node "$PSScriptRoot/../check-native-payload.cjs" $Build
if ($LASTEXITCODE) { throw 'Unexpected runtime or scripts in the installer payload.' }
$vs = & "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (!$vs) { throw 'MSVC x86 build tools required for the NSIS UI' }
$base = (Resolve-Path -LiteralPath $Build).Path
$root = Split-Path (Split-Path $PSScriptRoot)
$version = (Get-Content -LiteralPath "$root/desktop/tauri.conf.json" -Raw -Encoding UTF8 | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Unexpected desktop version' }
Copy-Item -LiteralPath "$root/desktop/icons/icon.ico" -Destination "$base/Hub.ico"
Copy-Item -LiteralPath "$root/scripts/hub-setup.nsi","$PSScriptRoot/pages.nsh","$PSScriptRoot/options.nsh","$PSScriptRoot/update.nsh" -Destination $base
Push-Location -LiteralPath $base
try {
    & "$PSScriptRoot/build.cmd" $vs
    if ($LASTEXITCODE) { throw 'HubUI compile failed' }
    & "$root/scripts/sign-desktop.ps1" "$base/HubUI.dll"
    & "$env:LOCALAPPDATA\tauri\NSIS\makensis.exe" /INPUTCHARSET UTF8 /V2 "/DHUB_VERSION=$version" hub-setup.nsi
    if ($LASTEXITCODE) { throw 'NSIS compilation failed' }
} finally { Pop-Location }
