$ErrorActionPreference = 'Stop'
& node (Join-Path $PSScriptRoot 'stop.js')
exit $LASTEXITCODE
