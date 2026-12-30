$ErrorActionPreference = 'Stop'
$expectedId = [uint32]$env:CCD_VERIFY_PID
$port = [uint16]$env:CCD_VERIFY_PORT
$scriptPath = [IO.Path]::GetFullPath($env:CCD_VERIFY_SCRIPT)
$listeners = @(Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -LocalPort $port)
if ($listeners.Count -ne 1 -or ($expectedId -ne 0 -and $listeners[0].OwningProcess -ne $expectedId)) {
    throw 'The PID does not own the expected loopback listener.'
}
$processId = [uint32]$listeners[0].OwningProcess
$proc = Get-CimInstance Win32_Process -Filter "ProcessId = $processId"
$fileName = [IO.Path]::GetFileName($scriptPath)
$native = $fileName -in @('ptyhost.exe','hub-server.exe')
$expectedName = if ($native) { $fileName } else { 'node.exe' }
if (!$proc -or $proc.Name -ine $expectedName -or !$proc.ParentProcessId) {
    throw 'The listener executable or parent could not be verified.'
}
$launcher = [uint32]$env:CCD_VERIFY_LAUNCHER
if ($launcher -ne 0) {
    # Rust verified a live child handle. Still require the exact listener and launcher.
    if ($expectedId -ne $processId -or $proc.ParentProcessId -ne $launcher -or
        $fileName -notin @('server.js','hub-server.exe')) {
        throw 'The Hub listener does not belong to the verified launcher.'
    }
}
$image = $proc.ExecutablePath
$command = $proc.CommandLine
if (!$image -or !$command) {
    if ($launcher -ne 0 -and !$native) { return $processId }
    # Reattached tray: CIM may omit both properties, even for the correct listener.
    if ($expectedId -ne $processId) { throw 'Missing verified listener PID.' }
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;
public static class HubListener {
    [DllImport("kernel32.dll")]
    static extern SafeProcessHandle OpenProcess(int access, bool inherit, uint pid);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)]
    static extern bool QueryFullProcessImageName(SafeProcessHandle h, int flags, StringBuilder name, ref int length);
    [DllImport("ntdll.dll")]
    static extern int NtQueryInformationProcess(SafeProcessHandle h, int kind, IntPtr buffer, int size, out int written);
    public static string[] Read(uint pid) {
        using (var h = OpenProcess(0x1000, false, pid)) { // PROCESS_QUERY_LIMITED_INFORMATION
            int n = 32768;
            var image = new StringBuilder(n);
            if (h.IsInvalid || !QueryFullProcessImageName(h, 0, image, ref n)) return null;
            const int size = 65536 + 16;
            var buf = Marshal.AllocHGlobal(size);
            try {
                int written;
                if (NtQueryInformationProcess(h, 60, buf, size, out written) != 0) return null;
                int bytes = (ushort)Marshal.ReadInt16(buf);
                var text = Marshal.ReadIntPtr(buf, IntPtr.Size);
                long offset = text.ToInt64() - buf.ToInt64();
                if (offset < 2*IntPtr.Size || offset + bytes > written || written > size) return null;
                return new[] { image.ToString(), Marshal.PtrToStringUni(text, bytes / 2) };
            } finally { Marshal.FreeHGlobal(buf); }
        }
    }
}
'@
    $details = [HubListener]::Read($processId)
    if (!$details) { throw 'The listener executable path or command line is unavailable.' }
    $image, $command = $details
}
if ($native) {
    if ($expectedId -ne $processId -or $image -ine $scriptPath -or
        ($command.Trim() -ine $scriptPath -and $command.Trim() -ine ('"' + $scriptPath + '"'))) {
        throw 'Unexpected native Hub listener.'
    }
} else {
if ([IO.Path]::GetFileName($image) -ine 'node.exe') { throw 'Unexpected listener image.' }

$node = [regex]::Escape($image)
$dotScript = [IO.Path]::Combine([IO.Path]::GetDirectoryName($scriptPath), '.', [IO.Path]::GetFileName($scriptPath))
$script = '(?:' + [regex]::Escape($scriptPath) + '|' + [regex]::Escape($dotScript) + ')'
# Server-only restart can verify a legacy relative launch after the token, server PID, and absolute PTY script are verified.
if ($env:CCD_VERIFY_ALLOW_RELATIVE -eq '1' -and $expectedId -eq $processId -and [IO.Path]::GetFileName($scriptPath) -eq 'server.js') {
    $script = '(?:' + $script + '|server\.js)'
}
if ($command -notmatch ('^\s*(?:"' + $node + '"|' + $node + '|node(?:\.exe)?)(?: --use-system-ca)? (?:"' + $script + '"|' + $script + ')\s*$')) {
    throw 'The listener command line does not match the selected Hub script.'
}
}
$parent = Get-CimInstance Win32_Process -Filter "ProcessId = $($proc.ParentProcessId)"
# A detached process can outlive its parent, and Windows can reuse the parent PID.
if ($launcher -eq 0 -and $parent -and $parent.CreationDate -le $proc.CreationDate) {
    if (!$parent.ExecutablePath -or !$parent.CommandLine -or
        $parent.ExecutablePath -match '(?i)[\\/](?:ChatGPT|Codex|electron|msedgewebview2)\.exe$') {
        throw 'The listener has an unverified or protected parent.'
    }
}
$processId
