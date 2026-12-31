param(
    [ValidateSet('server', 'importer', 'pty', 'ccd', 'ai-usage', 'desktop', 'native', 'all')]
    [string]$Target = 'server',
    [switch]$CheckOnly,
    [switch]$Release,
    [switch]$LocalServer,
    [switch]$Test,
    [switch]$Health,
    [switch]$Sources,
    [int]$Jobs = 4
)

$ErrorActionPreference = 'Stop'
$sw = [Diagnostics.Stopwatch]::StartNew()
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $repoRoot

if (!(Get-Command cargo -ErrorAction SilentlyContinue)) {
    $cargoBin = Join-Path $env:USERPROFILE '.cargo\bin'
    if (Test-Path -LiteralPath (Join-Path $cargoBin 'cargo.exe')) {
        $env:PATH = "$cargoBin;$env:PATH"
    }
}
if (!(Get-Command cargo -ErrorAction SilentlyContinue)) {
    throw 'cargo not found in PATH or %USERPROFILE%\.cargo\bin.'
}

$nativeTarget = Join-Path $repoRoot 'dist\native-target'
if ($env:HUB_DESKTOP_TARGET) {
    $desktopTarget = $env:HUB_DESKTOP_TARGET
} elseif ($repoRoot -match '^(?<main>.+?)[\\/]\.hub-worktrees[\\/]' -and (Test-Path -LiteralPath (Join-Path $Matches['main'] 'desktop\target'))) {
    $desktopTarget = Join-Path $Matches['main'] 'desktop\target'
} else {
    $desktopTarget = Join-Path $repoRoot 'desktop\target'
}

$oldTemp = $env:TEMP
$oldTmp = $env:TMP
$baseTemp = if ($oldTemp -and (Test-Path -LiteralPath $oldTemp)) { $oldTemp } else { [IO.Path]::GetTempPath() }
$scratch = Join-Path $baseTemp ('hub-fast-' + [guid]::NewGuid().ToString('N'))

function Invoke-Checked {
    param(
        [Parameter(Mandatory = $true)][string]$Program,
        [Parameter(Mandatory = $true)][string[]]$Arguments
    )
    Write-Host (">> $Program " + ($Arguments -join ' ')) -ForegroundColor Cyan
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Program failed with exit code $LASTEXITCODE"
    }
}

$verb = if ($Test) { 'test' } elseif ($CheckOnly) { 'check' } else { 'build' }
$nativeArgs = @($verb, '--manifest-path', 'scripts/native-core/Cargo.toml', '--target-dir', $nativeTarget, '--locked', '-j', "$Jobs")
if ($LocalServer) {
    if ($Release -or $Target -notin @('server','importer')) { throw 'LocalServer requires server or importer without Release' }
    $nativeArgs += @('--profile','local','--offline')
}
if ($Release) { $nativeArgs += '--release' }

$desktopArgs = @($verb, '--manifest-path', 'desktop/Cargo.toml', '--target-dir', $desktopTarget, '--locked', '--offline', '-j', "$Jobs")
if ($Release) { $desktopArgs += '--release' }

$cleaned = $false
try {
    $null = New-Item -ItemType Directory -Path $scratch -Force
    $env:TEMP = $scratch
    $env:TMP = $scratch

    switch ($Target) {
        'importer' { Invoke-Checked -Program 'cargo' -Arguments ($nativeArgs + @('--bin', 'hub-import')) }
        'server'   { Invoke-Checked -Program 'cargo' -Arguments ($nativeArgs + @('--bin', 'hub-server')) }
        'pty'      { Invoke-Checked -Program 'cargo' -Arguments ($nativeArgs + @('--bin', 'ptyhost')) }
        'ccd'      { Invoke-Checked -Program 'cargo' -Arguments ($nativeArgs + @('--bin', 'ccd')) }
        'ai-usage' { Invoke-Checked -Program 'cargo' -Arguments ($nativeArgs + @('--bin', 'ai-usage')) }
        'native'   { Invoke-Checked -Program 'cargo' -Arguments ($nativeArgs + @('--bins', '--lib')) }
        'desktop'  { Invoke-Checked -Program 'cargo' -Arguments $desktopArgs }
        'all' {
            Invoke-Checked -Program 'cargo' -Arguments ($nativeArgs + @('--bins', '--lib'))
            Invoke-Checked -Program 'cargo' -Arguments $desktopArgs
        }
    }

    if ($Health) {
        Invoke-Checked -Program 'node' -Arguments @('scripts/check-code-health.cjs')
    }
    if ($Sources) {
        Invoke-Checked -Program 'node' -Arguments @('scripts/check-sources.js')
    }
} finally {
    $env:TEMP = $oldTemp
    $env:TMP = $oldTmp
    if (Test-Path -LiteralPath $scratch) {
        Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
    }
    $cleaned = !(Test-Path -LiteralPath $scratch)
    $sw.Stop()
    $driveName = ([IO.Path]::GetPathRoot($repoRoot)).TrimEnd('\').TrimEnd(':')
    $freeGbText = 'n/a'
    try {
        $drv = Get-PSDrive -Name $driveName -ErrorAction Stop
        $freeGbText = '{0:N2} GB' -f ($drv.Free / 1GB)
    } catch { }
    $elapsed = '{0:N2}s' -f $sw.Elapsed.TotalSeconds
    Write-Host ("build-fast finished: target=$Target verb=$verb elapsed=$elapsed free(${driveName}:)=$freeGbText tempCleaned=$cleaned")
}
