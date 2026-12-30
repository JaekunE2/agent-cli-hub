$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
& node scripts/native-cutover.cjs
if ($LASTEXITCODE) { throw 'Rust migration review required before packaging.' }
& node scripts/package-inputs.cjs
if ($LASTEXITCODE) { throw 'Package input review required.' }
& ./scripts/sign-desktop.ps1 -Preflight
if (!(Test-Path -LiteralPath "$env:ProgramFiles\7-Zip\7z.exe")) { throw 'Install 7-Zip for installer verification.' }
$base = New-Item -ItemType Directory -Path ("dist/build-" + [guid]::NewGuid())
function Run-Checked([string]$program) {
    & $program @args
    if ($LASTEXITCODE) { throw "$program failed ($LASTEXITCODE)" }
}
$env:CARGO_ENCODED_RUSTFLAGS = @(
    "--remap-path-prefix=$PWD=/src",
    "--remap-path-prefix=$env:USERPROFILE=/home/build",
    '-Clink-arg=/PDBALTPATH:%_PDB%',
    '-Cstrip=symbols'
) -join [char]31
Run-Checked node --test hub/tests/ui-release.test.js
$runtime = New-Item -ItemType Directory -Path "$base/payload/runtime"
# Node runs local build checks only. Neither it nor the compatibility addon belongs in the payload.
$bridge = Join-Path $base.FullName 'hub-native.node'
Run-Checked node --test scripts/check-usage-launch.cjs
Run-Checked node scripts/check-service-retirement.cjs
Run-Checked node --test scripts/check-native-payload.test.cjs scripts/check-native-delivery.test.cjs
Run-Checked cargo test --manifest-path scripts/native-core/Cargo.toml --target-dir dist/native-target --release --locked --bin ai-usage
Run-Checked cargo build --manifest-path scripts/native-core/Cargo.toml --target-dir dist/native-target --release --locked
Copy-Item dist/native-target/release/ai-usage.exe -Destination "$runtime/ai-usage.exe"
& ./scripts/sign-desktop.ps1 "$runtime/ai-usage.exe"
Copy-Item dist/native-target/release/hub-server.exe -Destination "$runtime/hub-server.exe"
& ./scripts/sign-desktop.ps1 "$runtime/hub-server.exe"
Copy-Item dist/native-target/release/ccd.exe -Destination "$runtime/ccd.exe"
& ./scripts/sign-desktop.ps1 "$runtime/ccd.exe"
Run-Checked node scripts/check-native-ccd.cjs "$runtime/ccd.exe"
Copy-Item dist/native-target/release/hub-import.exe -Destination "$runtime/hub-import.exe"
& ./scripts/sign-desktop.ps1 "$runtime/hub-import.exe"
Copy-Item dist/native-target/release/ptyhost.exe -Destination "$runtime/ptyhost.exe"
& ./scripts/sign-desktop.ps1 "$runtime/ptyhost.exe"
Copy-Item dist/native-target/release/research-hook.exe -Destination "$runtime/research-hook.exe"
& ./scripts/sign-desktop.ps1 "$runtime/research-hook.exe"
Copy-Item dist/native-target/release/verify-bib.exe -Destination "$runtime/verify-bib.exe"
& ./scripts/sign-desktop.ps1 "$runtime/verify-bib.exe"
Run-Checked node scripts/check-verify-bib.cjs "$runtime/verify-bib.exe"
Copy-Item dist/native-target/release/paper-review.exe -Destination "$runtime/paper-review.exe"
& ./scripts/sign-desktop.ps1 "$runtime/paper-review.exe"
Run-Checked node scripts/check-paper-review.cjs "$runtime/paper-review.exe"
Copy-Item dist/native-target/release/hub_core.dll -Destination $bridge
Run-Checked node scripts/check-native-policies.cjs $bridge
Run-Checked node scripts/check-research-hook.cjs "$runtime/research-hook.exe" $bridge
Run-Checked node scripts/check-schedule-preview.cjs
Run-Checked node scripts/check-native-schedule-live.cjs
Run-Checked node scripts/check-native-schedule-observe.cjs
Run-Checked node scripts/check-native-schedule-retry.cjs
Run-Checked node scripts/check-native-schedule-timer.cjs
Run-Checked node scripts/check-native-schedule-uncertain.cjs
Run-Checked node scripts/check-native-schedule-links.cjs
Run-Checked node scripts/check-native-schedule-files.cjs
Run-Checked node scripts/check-native-schedule-failures.cjs
Run-Checked node scripts/check-native-schedule-context.cjs
Run-Checked node scripts/check-native-schedule-agent.cjs
Run-Checked node scripts/check-native-schedule-feeds.cjs
Run-Checked node scripts/check-native-schedule-archive.cjs
Run-Checked node scripts/check-native-schedules.cjs $bridge
Run-Checked node scripts/check-native-rows.cjs $bridge
Run-Checked node scripts/check-native-terminal-bridge.cjs $bridge
Run-Checked node scripts/check-native-stream.cjs
Run-Checked node scripts/check-native-http-stream.cjs
Run-Checked node scripts/check-native-input-receipts.cjs $bridge
Run-Checked node scripts/check-native-viewer.cjs
Run-Checked node scripts/check-native-server.cjs
Run-Checked node scripts/check-alert-bindings.cjs $bridge
Run-Checked node scripts/check-settings-bridge.cjs $bridge
Run-Checked node scripts/check-native-layout.cjs $bridge
Run-Checked node scripts/check-usage-client.cjs $bridge
Run-Checked node scripts/check-migration.cjs $bridge
Run-Checked node scripts/pack-hub.cjs $base.FullName
Run-Checked node scripts/release-manifest.cjs $base.FullName
$env:HUB_PAYLOAD_MANIFEST = "$base/integrity.json"
try {
    Run-Checked cargo build --manifest-path desktop/Cargo.toml --features tauri/custom-protocol --release --locked --offline -j 4
    Run-Checked cargo test --no-run --manifest-path desktop/Cargo.toml --features tauri/custom-protocol --release --locked --offline -j 4
} finally { Remove-Item Env:HUB_PAYLOAD_MANIFEST }
Copy-Item desktop/target/release/agent-cli-hub.exe -Destination "$base/payload"
& ./scripts/sign-desktop.ps1 "$base/payload/agent-cli-hub.exe"
& ./scripts/check-launcher.ps1 "$base/payload"
Run-Checked node scripts/check-hub-package.cjs $base.FullName
Run-Checked node scripts/run-native-checks.cjs --release launch binding project-start project-auto approval chat-send
Run-Checked node scripts/run-native-checks.cjs --release --staged $base.FullName surfaces window chbook git-view
Run-Checked node scripts/check-import.cjs $base.FullName
Run-Checked node scripts/check-import-projects.cjs $base.FullName
Run-Checked node scripts/check-import-guards.cjs $base.FullName
Run-Checked node scripts/check-resume-import.cjs $base.FullName
Run-Checked node scripts/check-release.cjs $base.FullName
Run-Checked node scripts/uninstall-files.cjs $base.FullName
& ./scripts/installer/compile.ps1 -Build $base.FullName
& ./scripts/sign-desktop.ps1 "$base/Agent-CLI-Hub-Setup.exe"
Run-Checked node scripts/check-distribution.cjs $base.FullName
Write-Output "$base/Agent-CLI-Hub-Setup.exe"
