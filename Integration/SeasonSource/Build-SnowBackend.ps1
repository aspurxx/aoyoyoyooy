param([string]$Destination = (Join-Path $env:LOCALAPPDATA 'Project Snow\Backend-1.6.8'))
$ErrorActionPreference='Stop'
$root=Join-Path $env:ProgramFiles 'ATLAS Backend'
if(Test-Path -LiteralPath $Destination){throw "Choose a new folder. Already exists: $Destination"}
if(!(Test-Path "$root\tools\bun\bun.exe")){throw 'Install ATLAS Backend 1.6.8 first.'}
New-Item -ItemType Directory -Path $Destination | Out-Null
Copy-Item "$root\package.json" $Destination
foreach($item in 'src','static','public','node_modules','responses'){
 & robocopy "$root\$item" "$Destination\$item" /E /MT:8 /XJ /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XD hotfixes /XF curves*.json datatables*.json user-toggle-states.json config.ini | Out-Null
 if($LASTEXITCODE -ge 8){throw "Copy failed for $item"}
}
function Update-SnowSource($relative,$from,$to){
 $file=Join-Path $Destination $relative
 $data=[IO.File]::ReadAllText($file)
 if(!$data.Contains($from)){throw "Unexpected Atlas source in $relative"}
 [IO.File]::WriteAllText($file,$data.Replace($from,$to))
}
Update-SnowSource src/index.ts 'ensureCurveDefaults();' ''
Update-SnowSource src/index.ts 'ensureDataTableDefaults();' ''
Update-SnowSource src/routes/cloudstorage.ts 'runAtlasTextHotfixMigration();' ''
Update-SnowSource src/index.ts 'app.use("*", cors());' 'app.get("/snow/health", c => c.json({service:"snow-local",version:1})); app.use("*", cors());'
foreach($name in 'src/index.ts','src/utils/matchmaking/websocket.ts'){
 Update-SnowSource $name 'Bun.serve({' 'Bun.serve({ hostname: "127.0.0.1",'
}
$ini=Join-Path $Destination 'static\hotfixes'
New-Item -ItemType Directory -Path $ini | Out-Null
foreach($file in 'DefaultEngine.ini','DefaultGame.ini'){
 $lines=Get-Content "$root\static\hotfixes\$file"
 $keep=$false
 $clean=foreach($line in $lines){
 if($line.Trim().StartsWith('[')){$keep=$line.Trim() -match '^\[(OnlineSubsystemMcp|/Script/Qos.QosRegionManager|/Script/IrisCore.ObjectReplicationBridgeConfig|/Script/FortniteGame.FortOnlineAccount|/Script/Account.OnlineAccountCommon)\]$'}
 if($keep){$line}
 }
 [IO.File]::WriteAllLines("$ini\$file",[string[]]$clean)
}
'import "./src/index.ts";' | Set-Content "$Destination\snow.ts" -Encoding ascii
@"
@echo off
setlocal
cd /d "%~dp0"
set "ATLAS_INSTALL_ROOT=%CD%"
set "ATLAS_DATA_ROOT=%CD%"
set "ATLAS_PORT=3551"
set "MATCHMAKER_IP=ws://127.0.0.1:5555"
set "GAME_SERVER_IP=127.0.0.1:7777"
"%ProgramFiles%\ATLAS Backend\tools\bun\bun.exe" run snow.ts
"@ | Set-Content "$Destination\Start Snow Backend.cmd" -Encoding ascii
Write-Output $Destination



