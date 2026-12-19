$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[HubSandboxInput]::Init()
$commands = [IO.File]::Open((Join-Path $bridge 'input'), 'Open', 'Read', 'ReadWrite')
$frames = [IO.File]::Open((Join-Path $bridge 'frame'), 'Open', 'Write', 'ReadWrite')
$buttons = [Collections.Generic.HashSet[int]]::new()
$sequence = 0
$deadline = [DateTime]::UtcNow.AddSeconds(18)
$memory = [IO.MemoryStream]::new()
$capture = $graphics = $preview = $previewGraphics = $null
try {
    while ([DateTime]::UtcNow -lt $deadline) {
        $commands.Position = 0
        $reader = [IO.StreamReader]::new($commands, [Text.Encoding]::UTF8, $false, 1024, $true)
        try { $line = $reader.ReadToEnd() } finally { $reader.Dispose() }
        $request = $null
        if ($line.EndsWith("`n")) {
            try { $request = ConvertFrom-Json -InputObject $line -ErrorAction Stop } catch { }
        }
        if (!$request -or $request.seq -le $sequence) { Start-Sleep -Milliseconds 12; continue }
        $sequence = $request.seq
        if ($request.close) { break }
        $deadline = [DateTime]::UtcNow.AddSeconds(18)
        $bounds = [Windows.Forms.Screen]::PrimaryScreen.Bounds
        foreach ($event in $request.events) {
            switch ($event.type) {
                'text' { [HubSandboxInput]::Text($event.text) }
                'key' { [HubSandboxInput]::Press($event.key, $event.ctrl, $event.alt, $event.shift) }
                'release' {
                    foreach ($button in $buttons) { [HubSandboxInput]::Button($button, $false) }
                    $buttons.Clear()
                }
                default {
                    $x = $bounds.Left + [int][Math]::Floor($event.x * ($bounds.Width - 1))
                    $y = $bounds.Top + [int][Math]::Floor($event.y * ($bounds.Height - 1))
                    [void][HubSandboxInput]::SetCursorPos($x, $y)
                    switch ($event.type) {
                        'down' { if ($buttons.Add($event.button)) { [HubSandboxInput]::Button($event.button, $true) } }
                        'up' { if ($buttons.Remove($event.button)) { [HubSandboxInput]::Button($event.button, $false) } }
                        'wheel' { [HubSandboxInput]::Scroll($event.delta) }
                    }
                }
            }
        }
        if (!$capture -or $capture.Width -ne $bounds.Width -or $capture.Height -ne $bounds.Height) {
            if ($previewGraphics) { $previewGraphics.Dispose(); $previewGraphics = $null }
            if ($preview) { $preview.Dispose(); $preview = $null }
            if ($graphics) { $graphics.Dispose() }
            if ($capture) { $capture.Dispose() }
            $capture = [Drawing.Bitmap]::new($bounds.Width, $bounds.Height)
            $graphics = [Drawing.Graphics]::FromImage($capture)
            $scale = [Math]::Min(1.0, 1280.0 / [Math]::Max($bounds.Width, $bounds.Height))
            if ($scale -lt 1.0) {
                $preview = [Drawing.Bitmap]::new([int]($bounds.Width * $scale), [int]($bounds.Height * $scale))
                $previewGraphics = [Drawing.Graphics]::FromImage($preview)
            }
        }
        $graphics.CopyFromScreen($bounds.Location, [Drawing.Point]::Empty, $bounds.Size)
        $memory.SetLength(0)
        $memory.Position = 0
        if ($preview) {
            $previewGraphics.DrawImage($capture, 0, 0, $preview.Width, $preview.Height)
            $preview.Save($memory, [Drawing.Imaging.ImageFormat]::Jpeg)
        } else { $capture.Save($memory, [Drawing.Imaging.ImageFormat]::Jpeg) }
        $size = [int]$memory.Length
        $frames.Position = 8
        $frames.Write($memory.GetBuffer(), 0, $size)
        $frames.SetLength(8 + $size)
        $frames.Flush()
        # Publish the sequence only after the JPEG bytes are available.
        $header = [BitConverter]::GetBytes([uint32]$sequence) + [BitConverter]::GetBytes([uint32]$size)
        $frames.Position = 0
        $frames.Write($header, 0, $header.Length)
        $frames.Flush()
    }
} finally {
    foreach ($button in $buttons) { [HubSandboxInput]::Button($button, $false) }
    if ($previewGraphics) { $previewGraphics.Dispose() }
    if ($preview) { $preview.Dispose() }
    if ($graphics) { $graphics.Dispose() }
    if ($capture) { $capture.Dispose() }
    $memory.Dispose()
    $commands.Dispose()
    $frames.Dispose()
}
