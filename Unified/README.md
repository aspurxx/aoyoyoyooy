# Project Snow unified backend

Run **Start Snow.cmd** to start the local service. Leave that console open and use Ctrl+C to stop it. The default HTTP address is `http://127.0.0.1:3551`. WebSocket and XMPP over WebSocket share that port. A game host on this PC can connect as a separate process. This is a trusted, local development setup. Keep it off public networks. The legacy and modern authentication models are for offline testing.

## What runs

One Node entry point routes to the installed Chapter 1 Express backend and the Chapter 2–5 Bun backend. A private MongoDB instance holds Chapter 1 test accounts. The classic matchmaker still validates the original tickets and checks its native host. The modern queue waits for a game host to register and confirm its roster. This server does not simulate a match, launch a client, or implement native bot AI.

The first run creates isolated working copies under `%LOCALAPPDATA%\Project Snow\OwnerSnow`, reusing installed dependencies through directory junctions. Original project files and existing saves remain in place. No existing accounts were migrated. These runtime copies are generated once. To rebuild from changed sources, select a fresh SNOW_STATE directory and migrate any wanted test saves separately. Do not share runtime directories, keys or logs.

| Environment variable | Default or purpose |
|---|---|
| SNOW_PORT | 3551 on loopback. Close another backend using this port first or choose a different port. |
| SNOW_PRIVATE_BASE | 36330. Reserves five loopback ports for classic API, modern API, classic XMPP, classic matchmaking and MongoDB. |
| SNOW_CLASSIC | Adjacent Classic directory, including node_modules, Matchmaker and Dependencies/MongoDB. |
| SNOW_MODERN | Adjacent Modern directory with its bundled Bun runtime and Snow route changes. |
| SNOW_STATE | %LOCALAPPDATA%\Project Snow\OwnerSnow |
| SNOW_CLASSIC_BUILD | Initial legacy build copied from Server/active-build.json, presently 10.40. See Runtime/Server/active-build.json under SNOW_STATE. |
| SNOW_PROFILES | bot-profiles inside the modern backend. The first choice is an exact release-changelist JSON file. |
| SNOW_SETTINGS | Adjacent ../../Client/Launcher/PreviewSettings/settings.json. Supplies the current difficulty, count range and names when the exact build has no profile. |
| SNOW_NODE | Optional explicit Node executable for the Windows start script. Tested with Node 24.24.0. |
| SNOW_MONGO_URI | Optional separate classic database connection. Leave unset for the managed local database. |

This is a source and integration package for the two existing installations. It needs their routes, dependencies, assets and runtimes. It does not contain a redistributable game, MongoDB, native host or copies of personal profiles.

## Routing

`GET /snow/health` checks both API workers and classic database readiness. `GET /snow/build?build=28.30&cl=31511038` reports routing metadata. The parser keeps release numbers as strings. A client may send a Fortnite Release User-Agent or build, buildVersion, gameVersion, release, cl, changelist, season, seasonNumber and chapter parameters. For example, chapter=5 and season=1 resolves to season 28. A season without a patch resolves to a provisional .00 release with exact=false. Supply an exact build for modern matchmaking. Missing metadata falls back to an issued bearer token's context and finally to Chapter 1 for unversioned HTTP requests. Conflicting versions return 400.

The gateway forwards the original login, MCP, discovery, hotfix, playlist and session paths. Modern private MCP and matchmaking require the local account token from POST /account/api/oauth/token. Modern profiles are stored by release and account. Do not use real online credentials. Session state and token routing are in memory. Sign in again after a restart. Classic Node and modern Bun keep their own profile formats.

To add modern INI files under SNOW_STATE/hotfixes, use season-28, 28.30, or 28.30-31511038 folders. More specific files take priority. GET /fortnite/api/cloudstorage/system and the file endpoint serve matching metadata and bytes. Existing Chapter 1 cloud storage remains in the classic worker.

## Game host contract

The endpoints below are Snow's local adapter. They require Authorization: Bearer followed by the contents of SNOW_STATE/host.key. The key is generated locally on first start. A host can read it from disk. Never give it to game clients. JSON requests use application/json. An existing host has to implement this contract or use an adapter.

| Request | Behavior |
|---|---|
| GET /snow/v1/sessions | Active and pending sessions, exact build, playlist, region, bot and player counts |
| GET /snow/v1/playlists?build=28.30 | Active playlist names and sessions for that release |
| WS /snow/v1/events | Initial session summaries and subsequent changes. Supply the same host authorization header. |
| POST /snow/v1/sessions | Optional host-created lobby. Send build as a string, cl, capacity, playlist, region and buildUniqueId matching the ticket bucket. |
| GET /snow/v1/sessions/{id} | Player IDs, bot IDs, names, removal requests and the selected 20-slider preset |
| POST /snow/v1/sessions/{id}/register | Send port and capacity. The host is local. Registration opens a 60-second lease. |
| POST /snow/v1/sessions/{id}/heartbeat | Renew every 20 seconds with an empty JSON object. |
| POST /snow/v1/sessions/{id}/backfill | Send target as the desired total bot count, bounded by profile maximum and free slots. Repeating the target does not duplicate reservations. |
| POST /snow/v1/sessions/{id}/confirm | Send botIds as the complete set of currently spawned bot IDs. Process removeBotIds first. |
| POST /snow/v1/sessions/{id}/join or /leave | Send accountId for a human arrival or departure. Humans displace bots at capacity. |
| DELETE /snow/v1/sessions/{id} | End the session and invalidate its tickets. |

A modern ticket request uses GET /fortnite/api/game/v2/matchmakingservice/ticket/player/{accountId}?bucketId=31511038:0:NAE:Playlist_DefaultSolo. Connect to serviceUrl from the response. After Queued, the host reads the roster, registers, spawns or retires bots, and confirms their IDs. The gateway sends SessionAssignment and Play only when a live host has acknowledged the required roster. A reservation alone does not count as an active bot. A no-bot host can set target to zero. The host remains responsible for using the skill settings, spawning pawns, and running gameplay. Use the host event feed or poll for roster changes during a match.

Classic tickets are mirrored into the shared queue under classicTickets when the gateway has an account context. Classic WebSockets still use the existing matchmaker and native readiness checks. A new host registration does not replace those checks. Existing legacy game host status files must correspond to the isolated Runtime/Server directory.

Connect using the xmpp subprotocol to /xmpp with build metadata, or /classic/xmpp for the legacy handler. The modern endpoint supports framed open, local token authentication by bearer header or SASL PLAIN, bind, session, ping, empty roster, self-presence and a local session query. Send an IQ get containing <session xmlns="urn:snow:matchmaking"/> after binding. It is a limited matchmaking interface. Raw TCP XMPP, federation, full party chat and a remote network listener are outside this build.

## Verification

From PowerShell in this directory with Node 24 on PATH, run the following in a fresh test directory. The test refuses non-test state folders. It creates isolated accounts and synthetic bot settings and stops the test workers afterwards.

```powershell
$env:SNOW_TEST_DIR = Join-Path $env:TEMP ("SnowTest-" + [guid]::NewGuid())
node test.mjs
```

The tests exercise real local backend handlers and a simulated host. Coverage includes routing for majors 1–32, Chapter 1 login, MCP, ticket and XMPP, discovery and hotfixes across 11–32, 27.11/28.30 locker isolation, authorization failures, duplicate-safe backfill, expiry, session confirmation and WebSocket events. They do not establish end-to-end compatibility with every client build or game server.

The integration uses the existing Syndicate Chapter 1 backend, Atlas-derived SnowBackend and Snow bot preset format. Preserve the notices in those projects and dependencies.

