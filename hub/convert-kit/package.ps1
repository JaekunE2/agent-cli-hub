param([Parameter(Mandatory=$true)][string]$Work)
$ErrorActionPreference='Stop'
$target=Join-Path $env:LOCALAPPDATA 'AgentCliHub/Converters/47c7a5e3-24202e24'
if(Test-Path $target){throw "Already packaged at $target"}
foreach($file in 'engine/filee-cli.exe','jelly/out/index.html','jelly/out/sw.js'){
  if(!(Test-Path -LiteralPath (Join-Path $Work $file))){throw "Missing $file"}
}
New-Item -ItemType Directory -Path "$target/jelly/scripts" -Force|Out-Null
Copy-Item -LiteralPath "$Work/engine" -Destination $target -Recurse
Copy-Item -LiteralPath "$Work/filee/LICENSE","$Work/filee/THIRD-PARTY-NOTICES.md" -Destination "$target/engine"
New-Item -ItemType File -Path "$target/engine/filee.portable" -Force|Out-Null
Copy-Item -LiteralPath "$Work/jelly/out" -Destination "$target/jelly" -Recurse
& node "$PSScriptRoot/embed.mjs" "$target/jelly/out"
if($LASTEXITCODE){throw "Jellykit integration failed"}
Copy-Item -LiteralPath "$Work/jelly/LICENSE","$Work/jelly/vercel.json" -Destination "$target/jelly"
Copy-Item -LiteralPath "$Work/jelly/scripts/serve.mjs" -Destination "$target/jelly/scripts"
