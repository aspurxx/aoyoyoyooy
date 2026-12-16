import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

const skillKeys = [
  "aimAccuracy", "aimTracking", "reactionSpeed", "firingFrequency",
  "aggression", "pursuit", "buildFrequency", "buildSpeed",
  "heightSeeking", "defensiveBuilding", "editFrequency", "editSpeed",
  "strafing", "jumping", "awareness", "prediction",
  "looting", "harvesting", "healing", "rotation",
] as const;

type Profile = {
  schema: number;
  release: string;
  changelist: number;
  minimumBots: number;
  maximumBots: number;
  roster: string[];
  customNames: string[];
  highTickFullLobbies: boolean;
  preset: {
    Format: string;
    Version: number;
    Name: string;
    Mixed: boolean;
    Values: Record<typeof skillKeys[number], number>;
  };
};

function inRange(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

function validateProfile(profile: Profile, release: string, changelist: string): void {
  if (profile?.schema !== 1 || profile.release !== release ||
      String(profile.changelist) !== changelist) {
    throw new Error("Profile version or client build mismatch");
  }
  if (!inRange(profile.minimumBots, 0, 99) ||
      !inRange(profile.maximumBots, profile.minimumBots, 99)) {
    throw new Error("Invalid bot population range");
  }
  const preset = profile.preset;
  if (preset?.Format !== "Syndicate.FNP" || preset.Version !== 1 ||
      typeof preset.Mixed !== "boolean" || typeof preset.Name !== "string" ||
      !preset.Name.trim() || preset.Name.length > 60 || /[\x00-\x1f\x7f-\x9f]/.test(preset.Name)) {
    throw new Error("Invalid preset metadata");
  }
  if (!preset.Values || Object.keys(preset.Values).length !== skillKeys.length ||
      !skillKeys.every(key => inRange(preset.Values[key], 0, 100))) {
    throw new Error("Invalid bot skill values");
  }
  for (const names of [profile.roster, profile.customNames]) {
    if (!Array.isArray(names) || names.some(name => typeof name !== "string")) {
      throw new Error("Invalid bot names");
    }
  }
}

function publishSnapshot(destination: string, profile: Profile): void {
  const temporary = destination + "." + randomUUID() + ".tmp";
  try {
    fs.writeFileSync(temporary, JSON.stringify(profile), { flag: "wx" });
    fs.renameSync(temporary, destination);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

// A single local host consumes the latest validated settings for its exact build.
// Names stay on disk. The client ticket never includes the profile.
export function captureSnowBots(root: string, release: string, changelist: string): boolean {
  if (!/^(1[1-9]|2[0-9]|3[0-2])\.\d{1,2}(\.\d{1,2})?$/.test(release) ||
      !/^\d{5,10}$/.test(changelist)) return false;

  const file = path.join(root, "bot-profiles", release + "-" + changelist + ".json");
  const snapshot = file + ".queued";
  try {
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    if (!stat) {
      fs.rmSync(snapshot, { force: true });
      return false;
    }
    if (!stat.isFile() || stat.size > 1024 * 1024) throw new Error("Invalid bot profile file");
    const profile: Profile = JSON.parse(fs.readFileSync(file, "utf8"));
    validateProfile(profile, release, changelist);
    publishSnapshot(snapshot, profile);
    return true;
  } catch (error) {
    fs.rmSync(snapshot, { force: true });
    throw error;
  }
}
