#pragma once
#include <algorithm>
#include <cmath>
// Project Snow "Tournament Mode" (Settings > Project Snow Extras). A global modifier on the NORMAL Solo game: no
// separate playlist, matchmaking or bot difficulty. The launcher keeps %LOCALAPPDATA%\ProjectTilted\menu-tournament.txt
// fresh while the toggle is on; MenuSwitches::Tick reads it (lone real player only, like the other menu switches) and
// calls Update every quarter second with the real zone state. Off = every function below returns the neutral value,
// so the existing bot behaviour is byte-for-byte what it was.
//
// Stage comes from the real safe zone (GamePhase and the current circle's radius), never from a timer. The radii are
// in Unreal units (100 = 1 m); tune MidBelow / LateBelow if the stages feel early or late in your matches.
namespace Tournament
{
enum class Stage { Early, Mid, Late };
inline bool On = false;
inline Stage Current = Stage::Early;
inline constexpr float MidBelow = 55000.f;  // circle radius under which the match is "midgame"
inline constexpr float LateBelow = 12000.f; // ...and "endgame"
inline void Update(bool Enabled, bool ZoneActive, float Radius)
{
    On = Enabled;
    if (!On || !ZoneActive || !std::isfinite(Radius) || Radius <= 0.f) { Current = Stage::Early; return; }
    Current = Radius <= LateBelow ? Stage::Late : (Radius <= MidBelow ? Stage::Mid : Stage::Early);
}
// Extra seconds of head start before the zone closes: rotate earlier, take safer routes.
inline float RotationLeadBonus() { return !On ? 0.f : (Current == Stage::Late ? 25.f : 60.f); }
// Bots that are being shot at while rotating put up a wall toward the shooter (the bot's existing cover builder).
inline bool WallsWhileRotating() { return On && Current != Stage::Early; }
// Kill reward for the real player: +50 health/shield (siphon) and +50 of each material.
inline constexpr float SiphonAmount = 50.f;
inline constexpr int MaterialsPerKill = 50;
// Multiplies how long a bot keeps chasing a target it has seen: early on it lets people go, in the endgame it commits.
inline float Pursuit() { return !On ? 1.f : (Current == Stage::Early ? .35f : (Current == Stage::Mid ? .6f : 1.35f)); }
// Multiplies how far away a bot will start a fight (avoid unnecessary engagements, then take the endgame fights).
inline float Engage() { return !On ? 1.f : (Current == Stage::Early ? .45f : (Current == Stage::Mid ? .7f : 1.25f)); }
}
