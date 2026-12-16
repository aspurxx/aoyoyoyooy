param([string]$dir)
$ErrorActionPreference='Stop'
$file=Join-Path $dir 'src/routes/matchmaking.ts'
$src=[IO.File]::ReadAllText($file)
Copy-Item "$PSScriptRoot\snowBots.ts" "$dir\src\utils\snowBots.ts" -Force
if(!$src.Contains('captureSnowBots(')){
 $needle='matchmakingSessions[accountId] = {'
 if(!$src.Contains($needle)){throw 'Unexpected matchmaking format'}
 $hook=@"
try {
      const captured = captureSnowBots(process.env.ATLAS_DATA_ROOT || process.cwd(),ver.release || "",String(ver.CL));
      if(captured) console.info("[Snow] Bot profile queued for this build.");
    } catch {
      console.warn("[Snow] Invalid or unreadable bot profile. Ticket left unchanged.");
    }
    matchmakingSessions[accountId] = {
"@
 $src='import {captureSnowBots} from "../utils/snowBots";'+"`r`n"+$src.Replace($needle,$hook)
 [IO.File]::WriteAllText($file,$src)
}
