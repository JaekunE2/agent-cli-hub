param([Parameter(Mandatory)][string]$Payload)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $Payload).Path
if ((Split-Path $root -Leaf) -ne 'payload' -or !(Test-Path -LiteralPath "$root/../integrity.json")) {
    throw 'Only run on the staged build'
}
function Test-HubLauncherPackage([int]$Expected) {
    $check = Start-Process -FilePath "$root/agent-cli-hub.exe" -ArgumentList '--verify-package' -WindowStyle Hidden -Wait -PassThru
    if ($check.ExitCode -ne $Expected) { throw "Unexpected verification result $($check.ExitCode)" }
}
Test-HubLauncherPackage 0
$sample = Join-Path $root 'runtime/hub-server.exe'
$original = [IO.File]::ReadAllBytes($sample)
try {
    [IO.File]::AppendAllText($sample," ")
    Test-HubLauncherPackage 2
} finally {
    [IO.File]::WriteAllBytes($sample,$original)
}
Test-HubLauncherPackage 0
Write-Output 'Launcher verified original, damaged and repaired packages.'
