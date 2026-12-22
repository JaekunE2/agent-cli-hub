param([Parameter(Mandatory=$true)][string]$Work)
$ErrorActionPreference='Stop'
$Work=(Resolve-Path -LiteralPath $Work).Path
$engine=Join-Path $env:LOCALAPPDATA 'AgentCliHub/Converters/47c7a5e3-24202e24/engine'
if(!(Test-Path "$engine/filee.portable") -or $env:FILEE_DATA_DIR){throw 'Portable directory required'}
$manifest=Get-Content "$Work/filee/src/Filee.Engines/Infrastructure/engines.json" -Raw -Encoding UTF8|ConvertFrom-Json
function Get-KitPackage($name){
  $entry=$manifest.components.$name
  $file=Join-Path $Work ([IO.Path]::GetFileName($entry.url))
  Invoke-WebRequest -UseBasicParsing -Uri $entry.url -OutFile $file
  if((Get-FileHash $file -Algorithm SHA256).Hash -ne $entry.sha256){throw "Integrity check failed for $name"}
  return $file
}
$ProgressPreference='SilentlyContinue'
$unpack=Join-Path $Work ('unpack-'+[guid]::NewGuid())
Expand-Archive -LiteralPath (Get-KitPackage rhwp) -DestinationPath "$unpack/rhwp"
$msi=Get-KitPackage '7zip'
for($i=0;$i -lt 18;$i++){
  $proc=Start-Process msiexec.exe -WindowStyle Hidden -ArgumentList @('/a',"`"$msi`"",'/qn',"TARGETDIR=`"$unpack\7zip`"") -Wait -PassThru
  if($proc.ExitCode -ne 1618){break}
  Start-Sleep -Seconds 10
}
if($proc.ExitCode){throw "7-Zip unpack failed ($($proc.ExitCode))"}
foreach($name in 'rhwp','7zip'){
  $exe=if($name -eq 'rhwp'){'rhwp.exe'}else{'7z.exe'}
  $path=(Get-ChildItem "$unpack/$name" -Recurse -Filter $exe |Select-Object -First 1).DirectoryName
  if(!$path){throw "Missing $exe"}
  New-Item -ItemType Directory "$engine/engines/$name" -Force|Out-Null
  Get-ChildItem -LiteralPath $path -File|Copy-Item -Destination "$engine/engines/$name"
}
if(!$env:HUB_BUNDLED_ONLY){
  $list=(& "$engine/filee-cli.exe" engines --json|Out-String|ConvertFrom-Json).engines
  foreach($entry in $list){
    if($entry.status -eq 'notinstalled' -and $entry.downloadable){
      & "$engine/filee-cli.exe" engines install $entry.id --json --quiet
      if($LASTEXITCODE){Write-Warning "Unavailable engine: $($entry.id)"}
    }
  }
}
