# Local iteration only. Shipping checks keep using the optimized release binaries.
param([ValidateSet('server','relay','relay-management','chbook','history','chat-send','approval','launch','binding','binding-restart','chat-relay','approval-relay','session-relay','lifecycle','project-memory','local-llm','structured','backup','backup-parallel','memory-relay','session-reference','artifact-reviews','code','code-ui','lifecycle-recovery','send-trace','session-usage','session-agy','session-checks','goal','goal-rounds','gemini','import','import-data','import-guards','import-projects','resume-import','installed','board','store','store-ui','store-app','store-catalog','store-action','store-account','store-command','store-model','store-terminal','store-action-ui','store-session','store-poll','store-export','store-settings','projects','project-options','project-behavior','project-edit','project-start','project-auto','sessions','session-groups','session-archive','history-search','http-input','work-summary','smart-health','preview','schedule-folder','remote','ccd','session-chains','workspace','session-switch','session-console','session-branches','session-isolation','library','startup','policies','migration','viewer','http-stream','relay-ui','ui','surfaces','git-view','git-target','git-branch','git-sync','git-trees','git-ui','git-backup','smart-agents','smart-agy','device','history-work','git-range','window','converter','receipts','alerts')][string[]]$Checks, [switch]$ReuseBuild)
$ErrorActionPreference = 'Stop'
if (!$Checks.Count) {
    throw 'Select the affected checks with -Checks, e.g. -Checks approval. Use -ReuseBuild for test-only changes.'
}
$priorDebug = $env:CARGO_PROFILE_DEV_DEBUG
$priorMode = $env:HUB_NATIVE_DEV
$priorRelay = $env:CCD_NATIVE_RELAY
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    $env:CARGO_PROFILE_DEV_DEBUG = '0'
    $env:HUB_NATIVE_DEV = '1'
    $env:CCD_NATIVE_RELAY = '0'
    $native = @($Checks | Where-Object { $_ -ne 'goal-rounds' })
    if (!$ReuseBuild -and $native.Count) {
        $cargo = Get-Command cargo.exe -ErrorAction SilentlyContinue
        if (!$cargo) { $cargo = Get-Command "$HOME\.cargo\bin\cargo.exe" }
        if ('window' -in $Checks) {
            & $cargo.Source test -j 3 --manifest-path desktop/Cargo.toml --locked --offline --no-run --target-dir dist/dev-window-target
            if ($LASTEXITCODE) { throw 'Desktop test build failed' }
        }
        $targets = @()
        $library = @('policies','migration')
        if ($Checks | Where-Object { $_ -in $library }) { $targets += '--lib' }
        $imports = @('import','import-data','import-guards','import-projects','resume-import','installed')
        if ('startup' -in $Checks -or ($Checks | Where-Object { $_ -in $imports })) { $targets += @('--bin','hub-import') }
        if ('ccd' -in $Checks -or 'converter' -in $Checks) { $targets += @('--bin','ccd') }
        if ($native | Where-Object { $_ -ne 'ccd' -and $_ -notin $library -and $_ -notin $imports }) { $targets += @('--bin','hub-server','--bin','ptyhost') }
        & $cargo.Source build @targets --manifest-path scripts/native-core/Cargo.toml --target-dir dist/native-target --locked --offline -j 4
        if ($LASTEXITCODE) { throw 'Native development build failed' }
    }
    & node scripts/run-native-checks.cjs @Checks
    if ($LASTEXITCODE) { throw 'Native development check failed' }
} finally {
    $env:CARGO_PROFILE_DEV_DEBUG = $priorDebug
    $env:HUB_NATIVE_DEV = $priorMode
    $env:CCD_NATIVE_RELAY = $priorRelay
    Pop-Location
}
