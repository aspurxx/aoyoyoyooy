param([string]$Destination=(Join-Path $env:LOCALAPPDATA 'Project Snow\SeasonBackend'))
$ErrorActionPreference='Stop'
function Edit-SnowModule($file,$original,$new){
 $path=Join-Path $Destination $file
 $source=[IO.File]::ReadAllText($path)
 if(!$source.Contains($original)){throw "Unexpected source in $file"}
 [IO.File]::WriteAllText($path,$source.Replace($original,$new))
}
Copy-Item "$PSScriptRoot\syndicateBuild.js" "$Destination\src\utils\syndicateBuild.js"
Edit-SnowModule src/index.ts 'service:"snow-local",version:1' 'service:"snow-seasons",version:2'
Edit-SnowModule src/index.ts 'app.use("*", cors());' 'app.use("*", cors());'
Edit-SnowModule src/utils/handlers/getVersion.ts 'interface Version {' @"
import {clientBuild} from "../syndicateBuild.js";
interface Version {
  release?: string;
"@
Edit-SnowModule src/utils/handlers/getVersion.ts 'let CL = "";' @"
    const release=clientBuild(userAgent);
    if(release && Number.parseInt(release,10)>=11){
      const season=Number.parseInt(release,10);
      const changelist=/Release-[\d.]+-(?:CL-)?(\d+)/i.exec(userAgent)?.[1] ?? "0";
      return {release,season,build:Number.parseFloat(release),CL:changelist,lobby:"LobbySeason"+season};
    }
    let CL = "";
"@
Edit-SnowModule src/routes/matchmaking.ts 'version: `${ver.build}`,' 'version: ver.release ?? String(ver.build),'
Edit-SnowModule src/routes/matchmaking.ts 'const selectedServer = customServer ?? configuredServer;' 'if (customServer && customServer.host !== "127.0.0.1") return c.json({error:"Local hosting only"},400); const selectedServer = customServer ?? configuredServer;'
Edit-SnowModule src/routes/matchmaking.ts 'const configuredServer = getConfiguredGameServer();' 'const configuredServer = {host:"127.0.0.1",port:7777};'
Edit-SnowModule src/index.ts 'ATLAS started on Port' 'Snow season backend started on port'
Edit-SnowModule src/index.ts 'Backend is running. Control via GUI application.' 'Leave this window open while playing. Close it to stop the local backend.'
