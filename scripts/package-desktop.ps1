param([switch]$Candidate)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
& node scripts/native-cutover.cjs
if ($LASTEXITCODE) { throw 'Rust migration review required before packaging.' }
& node scripts/package-inputs.cjs
if ($LASTEXITCODE) { throw 'Package input review required.' }
& ./scripts/sign-desktop.ps1 -Preflight
if (!(Test-Path -LiteralPath "$env:ProgramFiles\7-Zip\7z.exe")) { throw 'Install 7-Zip for installer verification.' }
$dist = [IO.Directory]::CreateDirectory((Join-Path $PWD 'dist')).FullName
if ((Get-Item -LiteralPath $dist).Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw 'Refusing a redirected dist folder.'
}
$id = [guid]::NewGuid().ToString('N')
$stage = Join-Path $dist ('build-' + $id)
$base = New-Item -ItemType Directory -Path $stage
$oldTemp, $oldTmp, $oldFlags = $env:TEMP, $env:TMP, $env:CARGO_ENCODED_RUSTFLAGS
$oldIncremental = $env:CARGO_INCREMENTAL
$scratchParent = if ($stage -match '(?i)[\\/]\.hub-worktrees[\\/]' -and $oldTemp -and (Test-Path -LiteralPath $oldTemp)) { $oldTemp } else { $stage }
$scratch = $null
$sourceIndex = $env:GIT_INDEX_FILE
try {
# Git fixtures own independent repositories. An alternate package index is only for source selection.
$env:GIT_INDEX_FILE = $null
$scratch = (New-Item -ItemType Directory -Path (Join-Path $scratchParent ('scratch-' + $id))).FullName
$env:TEMP = $scratch
$env:TMP = $scratch
$env:CARGO_INCREMENTAL = '0'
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
Run-Checked node --test scripts/check-rust-entrypoints.test.cjs
$runtime = New-Item -ItemType Directory -Path "$base/payload/runtime"
# Node runs local build checks only. Neither it nor the compatibility addon belongs in the payload.
$bridge = Join-Path $base.FullName 'hub-native.node'
Run-Checked node scripts/check-service-retirement.cjs
Run-Checked node --test scripts/browser-vendor.test.cjs scripts/check-native-payload.test.cjs scripts/check-native-delivery.test.cjs scripts/check-archive-content.test.cjs
Run-Checked cargo test --manifest-path scripts/native-core/Cargo.toml --target-dir dist/native-target --release --locked --bins --lib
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
Run-Checked node scripts/check-native-ui.cjs
Run-Checked node scripts/check-native-qa-sweep.cjs
Run-Checked node scripts/check-native-rows.cjs $bridge
Run-Checked node scripts/check-native-launch.cjs --schedule-only
Run-Checked node scripts/check-native-stream.cjs
Run-Checked node scripts/check-native-http-stream.cjs
Run-Checked node scripts/check-native-receipts.cjs
Run-Checked node scripts/check-native-viewer.cjs
Run-Checked node scripts/check-native-server.cjs
Run-Checked node scripts/check-native-alerts.cjs
Run-Checked node scripts/check-native-settings.cjs
Run-Checked node scripts/check-native-layout.cjs $bridge
Run-Checked node scripts/check-usage-client.cjs $bridge
Run-Checked node scripts/check-migration.cjs $bridge
$env:GIT_INDEX_FILE = $sourceIndex
Run-Checked node scripts/pack-hub.cjs $base.FullName
$env:GIT_INDEX_FILE = $null
Run-Checked node scripts/release-manifest.cjs $base.FullName
Run-Checked node scripts/check-native-cold-start.cjs $base.FullName
$env:HUB_PAYLOAD_MANIFEST = "$base/integrity.json"
$desktopTarget = if ($env:HUB_DESKTOP_TARGET) { $env:HUB_DESKTOP_TARGET } else { 'desktop/target' }
try {
    Run-Checked cargo build --manifest-path desktop/Cargo.toml --target-dir $desktopTarget --features tauri/custom-protocol --release --locked --offline -j 4
    Run-Checked cargo test --no-run --manifest-path desktop/Cargo.toml --target-dir $desktopTarget --features tauri/custom-protocol --release --locked --offline -j 4
} finally { Remove-Item Env:HUB_PAYLOAD_MANIFEST }
Copy-Item "$desktopTarget/release/agent-cli-hub.exe" -Destination "$base/payload"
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
$version = ''
$tauriConfPath = Join-Path $PWD 'desktop/tauri.conf.json'
if (Test-Path -LiteralPath $tauriConfPath) {
    $tauriConf = Get-Content -LiteralPath $tauriConfPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($tauriConf.version) { $version = ([string]$tauriConf.version).Trim() }
}
if (-not $version -and (Test-Path -LiteralPath (Join-Path $PWD 'VERSION'))) {
    $version = (Get-Content -LiteralPath (Join-Path $PWD 'VERSION') -Raw -Encoding UTF8).Trim().TrimStart('v', 'V')
}
if ($version -notmatch '^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$') {
    throw "Invalid release version: '$version'"
}
$updateZipName = "Agent-CLI-Hub-Update-$version.zip"
$updateZip = Join-Path $stage $updateZipName
$sevenZip = Join-Path $env:ProgramFiles '7-Zip\7z.exe'
Push-Location (Join-Path $stage 'payload')
try {
    Run-Checked $sevenZip a -tzip -mx=5 $updateZip '*'
} finally {
    Pop-Location
}
$updateZipHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $updateZip).Hash.ToLowerInvariant()
$updateZipShaPath = "$updateZip.sha256"
[IO.File]::WriteAllText($updateZipShaPath, "$updateZipHash  $updateZipName`n", [Text.UTF8Encoding]::new($false))
Run-Checked node scripts/release-manifest.cjs $base.FullName --only-update-manifest --update-manifest $updateZip
Run-Checked node scripts/check-distribution.cjs $base.FullName
# The signed Windows catalog binds the ZIP and the complete file list as one release.
$updateCatalog = Join-Path $stage 'update-manifest.cat'
$catalogFiles = @((Join-Path $stage 'update-manifest.json'), $updateZip)
New-FileCatalog -Path $catalogFiles -CatalogFilePath $updateCatalog -CatalogVersion 2 | Out-Null
& ./scripts/sign-desktop.ps1 $updateCatalog
$checked = Test-FileCatalog -Path $catalogFiles -CatalogFilePath $updateCatalog -Detailed
if ($checked.Status -ne 'Valid' -or $checked.HashAlgorithm -ne 'SHA256' -or $checked.CatalogItems.Count -ne 2) {
    throw 'Update catalog validation failed.'
}
if ($env:HUB_SIGN_CERT -and ($checked.Signature.Status -ne 'Valid' -or
    $checked.Signature.SignerCertificate.Thumbprint -ne $env:HUB_SIGN_CERT)) {
    throw 'Update publisher signature verification failed.'
}
Write-Output "Verified update catalog: SHA256, publisher status $($checked.Signature.Status)"
Run-Checked node scripts/check-installer-local.cjs $base.FullName
function Move-AtomicFile([string]$src, [string]$dst) {
    if ([IO.File]::Exists($dst)) {
        if ((Get-Item -LiteralPath $dst).Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "Refusing a redirected destination: $dst"
        }
        [IO.File]::Replace($src, $dst, [System.Management.Automation.Language.NullString]::Value)
    } else {
        [IO.File]::Move($src, $dst)
    }
}
# Keep review packages separate from the current installer and update manifest.
$destination = if ($Candidate) {
    (New-Item -ItemType Directory -Path (Join-Path $dist ('candidate-' + $id))).FullName
} else { $dist }
$installer = Join-Path $destination 'Agent-CLI-Hub-Setup.exe'
Move-AtomicFile (Join-Path $stage 'Agent-CLI-Hub-Setup.exe') $installer
Move-AtomicFile (Join-Path $stage 'Agent-CLI-Hub-Setup.exe.sha256') (Join-Path $destination 'Agent-CLI-Hub-Setup.exe.sha256')
Move-AtomicFile $updateZip (Join-Path $destination $updateZipName)
Move-AtomicFile $updateZipShaPath (Join-Path $destination "$updateZipName.sha256")
Move-AtomicFile $updateCatalog (Join-Path $destination 'update-manifest.cat')
Move-AtomicFile (Join-Path $stage 'update-manifest.json') (Join-Path $destination 'update-manifest.json')
if (Test-Path -LiteralPath (Join-Path $stage 'integrity.json')) {
    Move-AtomicFile (Join-Path $stage 'integrity.json') (Join-Path $destination 'integrity.json')
}
Write-Output $installer
} finally {
    $env:GIT_INDEX_FILE = $sourceIndex
    $env:CARGO_INCREMENTAL = $oldIncremental
    $env:TEMP, $env:TMP, $env:CARGO_ENCODED_RUSTFLAGS = $oldTemp, $oldTmp, $oldFlags
    if ($scratch -and (Test-Path -LiteralPath $scratch)) {
        $sItem = Get-Item -LiteralPath $scratch -Force
        if ($sItem.FullName -ne $scratch -or $sItem.Name -ne ('scratch-' + $id) -or
            ($sItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Build scratch path changed. Manual review required.'
        }
        Remove-Item -LiteralPath $sItem.FullName -Recurse -Force -ErrorAction Continue
    }
    if (Test-Path -LiteralPath $stage) {
        $item = Get-Item -LiteralPath $stage -Force
        if ($item.FullName -ne $stage -or $item.Parent.FullName -ne $dist -or
            $item.Name -notmatch '^build-[0-9a-f]{32}$' -or
            ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
            ((Get-Item -LiteralPath $dist).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Build staging path changed. Manual review required.'
        }
        Remove-Item -LiteralPath $item.FullName -Recurse -Force -ErrorAction Continue
    }
}
