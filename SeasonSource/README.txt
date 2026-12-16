Project Snow local seasons

The installed SnowPlay launcher uses SnowBackend under the current user's local application data. Select Build verifies the release from the game client and saves the chosen folder per season. Play runs a private copy of Bun with managed.ts. The HTTP API listens on loopback port 3551 and matchmaking on loopback port 5555. The launcher does not start Atlas Link or require either Atlas app to be running.

A backend alone cannot host the game. This package includes no native game host for 28.30. Play checks for a configured host before starting SnowBackend. Missing hosts are reported in Diagnostics. It does not report a launched match. Closing Snow stops its own managed backend. An existing independent backend remains under its owner's control.

Optional host integration for developers
SnowBackend/hosts.json is a local JSON object mapping exact release and changelist (for example 28.30-31511038) to an absolute path to a trusted standalone session host executable. Only configure software you trust to execute. This is a new interface. It has not been tested with a game host. The program receives SNOW_CLIENT (the selected executable path), SNOW_BACKEND (loopback HTTP URL), and SNOW_GAME_PORT (7777). It must start the client and the compatible match server, remain running throughout the session, and handle a normal window close. Close Game asks that process to exit. No DLL can be used as a standalone executable.

Rebuilding
This is a source overlay for the Chapter 5 preview WPF project. Merge Launcher into the matching project and build with .NET 8 SDK and SyndicateDevBuild=true. Keep the SeasonArt folder. The original Chapter 1 path remains unchanged. The preview does not bundle its full runtime.
Install.ps1 builds SnowBackend using the installed Atlas Backend 1.6.8 distribution as source, including its Bun runtime. It requires that source at setup time and refuses to overwrite an existing backend. Run node test.cjs with Node 22 or newer against a running SnowBackend to test local session responses. These are synthetic requests and do not establish client or game compatibility.

Credits
The launcher and release detector derive from Syndicate. The service adapts Atlas Backend code, with Snow-specific build handling, local-only hosting settings, filtered hotfixes and launcher-managed startup and shutdown. This overlay excludes game files and third-party binaries. Retain original notices and check distribution permissions for the source and dependencies before sharing.


Bot profile transfer
The launcher writes the current preset, all 20 skill values, population limits, roster, custom names and high-tick preference to SnowBackend/bot-profiles/<release>-<changelist>.json when the user verifies a build or clicks Play. Only the local machine stores player-selected names. The configured standalone host gets SNOW_BOT_PROFILE pointing to this file. Its implementation must read it and implement the behaviors.
TransferBots.ps1 installs a local snapshot handler in the Atlas-based matchmaking route. The last valid ticket for an exact release and changelist produces a .json.queued snapshot for that build. Missing or invalid profiles remove stale snapshots and do not block normal tickets. This is one local profile per build. It does not modify Magnesium, transfer running AI, or add a native match host.
TestBots.ts is an isolated test fragment. In a scratch backend copy with no user data, replace the final startServer(); in src/index.ts with that fragment. Place BotArchive/Presets next to the scratch backend directory and run Bun from the scratch backend root. Do not run in the live installation because tests write synthetic profiles.
