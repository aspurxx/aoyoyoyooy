#pragma once
namespace SnowTiming {
constexpr int Chapter(double version) {
    return version >= 19 && version < 23 ? 3 :
           version >= 23 && version < 28 ? 4 :
           version >= 28 && version < 33 ? 5 : 0;
}
// Shorten only the initial acquisition timer. Keep the existing minimum
// for the difficulty tier and never trim more than 25 milliseconds.
constexpr float Acquire(int chapter, float seconds, float minimum) {
    if (chapter < 3 || chapter > 5 || seconds <= minimum) return seconds;
    const float reduction = seconds * (chapter - 1) * .01f;
    const float adjusted = seconds - (reduction < .025f ? reduction : .025f);
    return adjusted < minimum ? minimum : adjusted;
}
}
