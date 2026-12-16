$ErrorActionPreference='Stop'
$dir=Join-Path $env:LOCALAPPDATA 'Project Snow\SnowBackend'
& "$PSScriptRoot\Build-SnowBackend.ps1" -Destination $dir
& "$PSScriptRoot\Merge.ps1" -Destination $dir
Copy-Item "$PSScriptRoot\managed.ts" "$dir\managed.ts"

New-Item -ItemType Directory -Path "$dir\runtime" -Force | Out-Null
Copy-Item "$env:ProgramFiles\ATLAS Backend\tools\bun\bun.exe" "$dir\runtime\bun.exe"
$entry="$dir\src\index.ts"
$text=[IO.File]::ReadAllText($entry).Replace('service:"snow-seasons",version:2','service:"SnowBackend",version:3').Replace('Snow season backend started','SnowBackend started')
[IO.File]::WriteAllText($entry,$text)
$cmd="$dir\Start Snow Backend.cmd"
[IO.File]::WriteAllText($cmd,[IO.File]::ReadAllText($cmd).Replace('%ProgramFiles%\ATLAS Backend\tools\bun\bun.exe','%~dp0runtime\bun.exe'))
& "$dir\runtime\bun.exe" "$PSScriptRoot\Lobby.cjs" $dir
if($LASTEXITCODE -ne 0){throw "Lobby setup failed"}
& "$PSScriptRoot\TransferBots.ps1" -dir $dir
