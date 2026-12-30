@echo off
rem Stops the servers started from THIS folder. Hub terminals (and the agents running in them) close too.
powershell -NoProfile -Command "$b = [IO.Path]::GetFullPath('%~dp0'); Get-CimInstance Win32_Process -Filter \"Name='hub-server.exe' OR Name='ptyhost.exe' OR Name='ai-usage.exe' OR Name='node.exe'\" | Where-Object { ($_.ExecutablePath -and $_.ExecutablePath.StartsWith($b, [StringComparison]::OrdinalIgnoreCase)) -or ($_.CommandLine -and $_.CommandLine.IndexOf($b, [StringComparison]::OrdinalIgnoreCase) -ge 0) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
echo stopped.
