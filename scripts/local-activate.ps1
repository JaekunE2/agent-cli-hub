param([Parameter(Mandatory)][string]$Root,[ValidateSet('launcher','server','all')][string]$Target)
$ErrorActionPreference='Stop'
$exe=Join-Path $Root 'agent-cli-hub.exe'
function Get-HubInstance([string]$Path) {
    $name=[IO.Path]::GetFileName($Path)
    $matchesFound=@(Get-CimInstance Win32_Process -Filter "Name='$name'" | Where-Object { $_.ExecutablePath -eq $Path })
    if($matchesFound.Count -ne 1){ throw "Expected one running $name. Installed files are ready for next start." }
    $proc=$matchesFound[0]
    $parent=Get-CimInstance Win32_Process -Filter "ProcessId=$($proc.ParentProcessId)"
    if(!$proc.CommandLine -or $proc.CommandLine.Trim().Trim('"') -ne $Path -or
        ($parent -and $parent.CreationDate -le $proc.CreationDate -and
        (!$parent.ExecutablePath -or !$parent.CommandLine -or $parent.Name -in 'ChatGPT.exe','Codex.exe','electron.exe','msedgewebview2.exe'))){
        throw "Unverified launch context: $name"
    }
    return $proc.ProcessId
}
if($Target -ne 'launcher'){
    $server=Get-HubInstance (Join-Path $Root 'runtime\hub-server.exe')
    $r=Start-Process $exe -ArgumentList '--local-restart-server',$server -PassThru -WindowStyle Hidden
    # Start-Process -Wait also waits for the new, long-lived server on Windows.
    if(!$r.WaitForExit(60000)){throw 'Restart helper did not finish. Check server and PTY status before retrying.'}
    if($r.ExitCode -ne 0){ throw 'Server restart or PTY reconnection not verified. Check Hub status.' }
    Write-Output 'Server restarted with original PTY.'
}
if($Target -ne 'server'){
    $current=Get-HubInstance $exe
    $process=Get-Process -Id $current
    $marker=Join-Path $Root '.hub-handoff'
    $nonce=[guid]::NewGuid().ToString('N')
    $stream=[IO.File]::Open($marker,'CreateNew','Write','None')
    try { $stream.Write([Text.Encoding]::ASCII.GetBytes($nonce),0,32) } finally { $stream.Dispose() }
    try{
        Start-Process $exe -ArgumentList '--local-handoff',$current,$nonce -WindowStyle Hidden
        if(!$process.WaitForExit(15000)){throw 'Launcher busy or predates handoff. Use tray Exit launcher only once.'}
    }finally{Remove-Item -LiteralPath $marker}
    $new=Start-Process $exe -WorkingDirectory $Root -PassThru -WindowStyle Hidden
    if($new.WaitForExit(5000) -or (Get-HubInstance $exe) -ne $new.Id){throw 'Launcher startup unverified.'}
    Write-Output 'Launcher running.'
}
