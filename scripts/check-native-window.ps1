param([Parameter(Mandatory)][string]$Build, [switch]$UseLocalTemp)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
$base = (Resolve-Path -LiteralPath $Build).Path
if ((Split-Path $base -Parent) -ne (Resolve-Path dist).Path -or (Split-Path $base -Leaf) -notmatch '^build-[0-9a-f-]{36}$') {
    throw 'Use a packaged dist/build-* folder'
}
if (!(Select-String -LiteralPath "$base/hub-setup.nsi" -SimpleMatch 'IfSilent +2' -Quiet)) {
    throw 'The installer must support isolated silent installation.'
}
$testBase = $base
if ($UseLocalTemp) {
    $testBase = (New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ("hub-verify-" + [guid]::NewGuid()))).FullName
}
$root = Join-Path $testBase 'native-check'
if (!(Test-Path -LiteralPath $root)) {
    $proc = Start-Process -FilePath "$base/Agent-CLI-Hub-Setup.exe" -ArgumentList "/S /D=$root" -Wait -PassThru -WindowStyle Hidden
    if ($proc.ExitCode) { throw 'Test installation failed' }
}
if ((Get-Item -LiteralPath $root).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Invalid test target'}
$env:HUB_PAYLOAD_MANIFEST = (Resolve-Path "$base/integrity.json").Path
$env:CARGO_ENCODED_RUSTFLAGS = @(
    "--remap-path-prefix=$PWD=/src",
    "--remap-path-prefix=$env:USERPROFILE=/home/build",
    '-Clink-arg=/PDBALTPATH:%_PDB%',
    '-Cstrip=symbols'
) -join [char]31
try {
    $exe = cargo test --manifest-path desktop/Cargo.toml --features tauri/custom-protocol --release --locked --offline --no-run --message-format=json-render-diagnostics | ForEach-Object {
        $item = ConvertFrom-Json -InputObject $_
        if ($item.executable -and $item.target.name -eq 'agent-cli-hub') { $item.executable }
    }
    if ($LASTEXITCODE -or !$exe) {throw 'Could not build the isolated test app'}
    Copy-Item -LiteralPath $exe -Destination "$root/native-smoke.exe"
    & node scripts/native-window-check.cjs $root
    if ($LASTEXITCODE) {throw 'Native WebView2 verification failed'}
} finally {
    Remove-Item Env:HUB_PAYLOAD_MANIFEST
}
