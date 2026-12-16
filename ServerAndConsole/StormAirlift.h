#pragma once
#include <algorithm>
#include <cmath>
// Emergency storm recovery, ALL game modes. Normal rotation keeps priority; this only decides WHEN rotation has
// actually failed, from real state: the bot has stood in the storm for StormNeeded seconds and in the last Window
// seconds its distance to the safe circle did not shrink by 300 cm. Then the bot is lifted straight up above where it
// stands (visible, so it is not the "unseen relocation"), begins a real skydive, opens its real glider and glides to a
// point inside the circle. Each bot gets at most Max lifts per match and waits Cooldown seconds between them.
namespace StormAirlift
{
inline constexpr float StormNeeded = 12.f, Window = 8.f, Cooldown = 120.f, MaxFlight = 90.f;
inline constexpr int Max = 3;
struct State
{
    bool Active = false;
    float Since = 0.f, NextGlider = 0.f, NextDive = 0.f, StormSince = -1.f, BestOutside = 1e9f, BestAt = 0.f, NextAllowed = 0.f;
    int Used = 0;
    // Outside = distance beyond the safe circle's edge (cm). Call every frame the bot is alive.
    bool Observe(float Now, bool GroundedInStorm, float Outside)
    {
        if (!std::isfinite(Now) || !std::isfinite(Outside) || !GroundedInStorm) { StormSince = -1.f; return false; }
        if (StormSince < 0.f || Now < StormSince) { StormSince = Now; BestOutside = Outside; BestAt = Now; return false; }
        if (Outside < BestOutside - 300.f) { BestOutside = Outside; BestAt = Now; }
        return Now >= NextAllowed && Used < Max && Now - StormSince >= StormNeeded && Now - BestAt >= Window;
    }
    void Defer(float Now, float Seconds) { NextAllowed = Now + Seconds; }
    void Begin(float Now) { Active = true; Since = Now; NextGlider = Now + 1.2f; NextDive = Now; NextAllowed = Now + Cooldown; ++Used; StormSince = -1.f; }
    void Finish(float Now) { Active = false; NextAllowed = std::max(NextAllowed, Now + Cooldown); StormSince = -1.f; }
};
}
