param(
    [Parameter(Mandatory = $true)][int]$ServerPid,
    [Parameter(Mandatory = $true)][int]$Port
)

$ErrorActionPreference = 'Stop'
$log = Join-Path $PSScriptRoot 'hub-process-exit.log'

function Write-ServerEvent([string]$Tag, [string]$Detail) {
    $timestamp = [DateTime]::UtcNow.ToString('o')
    $line = "[$timestamp] [$Tag] pid=$ServerPid port=$Port watcher=$PID $Detail"
    for ($attempt = 0; $attempt -lt 3; $attempt++) {
        try { Add-Content -LiteralPath $log -Value $line -Encoding UTF8; return }
        catch { if ($attempt -eq 2) { throw }; Start-Sleep -Milliseconds 100 }
    }
}

$server = $null
try {
    $server = [Diagnostics.Process]::GetProcessById($ServerPid)
    # Hold the Windows process handle so a reused PID cannot change the result.
    $null = $server.Handle
    if ($server.ProcessName -ne 'node') { throw 'The target is not Node.js.' }
    $started = $server.StartTime.ToUniversalTime().ToString('o')
    Write-ServerEvent 'watching' "started=$started"
    $server.WaitForExit()
    $code = $server.ExitCode
    $hex = '0x{0:X8}' -f $code
    Write-ServerEvent 'exit-observed' "code=$code hex=$hex started=$started"
} catch {
    Write-ServerEvent 'watch-error' ($_.Exception.Message -replace '[\r\n]+', ' ')
    exit 1
} finally {
    if ($server) { $server.Dispose() }
}
