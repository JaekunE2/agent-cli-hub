$ErrorActionPreference='Stop'
$root=Get-CimInstance Win32_Process -Filter "ProcessId=$([uint32]$env:HUB_AGY_PID)"
if($root.ParentProcessId -ne [uint32]$env:HUB_PTY_PID -or !$root.CommandLine -or
   $root.ExecutablePath -ne "$env:LOCALAPPDATA\agy\bin\agy.exe"){exit 1}
$node=Get-CimInstance Win32_Process -Filter "ProcessId=$([uint32]$env:HUB_NODE_PID)"
if($node.ParentProcessId -ne $root.ProcessId -or $node.CreationDate -lt $root.CreationDate -or
   $node.ExecutablePath -ne "$env:ProgramFiles\nodejs\node.exe"){exit 1}
$script="$env:LOCALAPPDATA\GemLatch-Web-Sample\project\mcp.mjs"
if($node.CommandLine.Replace('"','').Trim() -notin @("node $script","node.exe $script","$($node.ExecutablePath) $script")){exit 1}
$other=Get-CimInstance Win32_Process -Filter "ParentProcessId=$($node.ProcessId)" |
    Where-Object { $_.ExecutablePath -ne "$env:SystemRoot\System32\conhost.exe" }
if($other){exit 1}
exit 0
