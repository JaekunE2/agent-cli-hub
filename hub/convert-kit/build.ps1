# Build on Windows with Git, .NET 10 SDK, Node 24 and Corepack. No desktop installer.
$ErrorActionPreference='Stop'
$env:NEXT_TELEMETRY_DISABLED='1'
$env:DOTNET_CLI_TELEMETRY_OPTOUT='1'
$env:COREPACK_ENABLE_DOWNLOAD_PROMPT='0'
$env:CI='true'
$work=Join-Path $env:TEMP ('hub-kit-'+[guid]::NewGuid())
New-Item -ItemType Directory -Path $work | Out-Null
function Invoke-KitStep {
  $program,$parameters=$args
  & $program @parameters
  if($LASTEXITCODE){throw "Build failed in $program"}
}
function Get-KitSource($repo,$commit,$dir){
  Invoke-KitStep git clone --quiet --no-checkout --filter=blob:none "https://github.com/$repo.git" $dir
  Invoke-KitStep git -C $dir checkout --quiet --detach $commit
}
Push-Location $work
try{
  Get-KitSource KnifeLemon/Filee 47c7a5e3d13c0064b1a3a8dbad0e11707c159ed4 filee
  Get-KitSource OpenJellyKit/openjellykit 24202e246a3bf329010ad590ae30c0d413a8446b jelly
  Set-Location filee
  Invoke-KitStep dotnet publish src/Filee.Cli -c Release -r win-x64 --self-contained true -o ../engine
  Set-Location ../jelly
  Invoke-KitStep corepack.cmd pnpm install --frozen-lockfile --ignore-scripts
  Invoke-KitStep corepack.cmd pnpm gen
  Invoke-KitStep node scripts/copy-vendor.mjs
  Invoke-KitStep node node_modules/next/dist/bin/next build
  Invoke-KitStep node scripts/build-offline.mjs
  Invoke-KitStep node scripts/licenses/separate-files.mjs
  & "$PSScriptRoot/package.ps1" $work
  & "$PSScriptRoot/engines.ps1" $work
}finally{Pop-Location}
