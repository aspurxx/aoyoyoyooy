import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
const env = process.env;
const base = path.join(env.LOCALAPPDATA || os.homedir(), 'Project Snow');
export const modern = env.SNOW_MODERN || path.resolve(import.meta.dirname, '../Modern');
export const classic =
  env.SNOW_CLASSIC ||
  path.resolve(import.meta.dirname, '../Classic');
export const state = path.resolve(env.SNOW_STATE || path.join(base, 'OwnerSnow'));
export const botSettings =
  env.SNOW_SETTINGS || path.resolve(import.meta.dirname, '../../Client/Launcher/PreviewSettings/settings.json');
export const profiles = env.SNOW_PROFILES || path.join(modern, 'bot-profiles');
export const legacyRequire = createRequire(path.join(classic, 'package.json'));
export const port = Number(env.SNOW_PORT || 3551);
export const privateBase = Number(env.SNOW_PRIVATE_BASE || 36330);
export const ports = {
  classic: privateBase,
  modern: privateBase + 1,
  xmpp: privateBase + 2,
  mm: privateBase + 3,
  mongo: privateBase + 4,
};
if (
  new Set([port, ...Object.values(ports)]).size !== 6 ||
  [port, ...Object.values(ports)].some((n) => !Number.isInteger(n) || n < 1024 || n > 65535)
)
  throw Error('Choose distinct unprivileged ports');
export const address = '127.0.0.1';
export const publicUrl = 'http://' + address + ':' + port;
export const publicWs = 'ws://' + address + ':' + port;

