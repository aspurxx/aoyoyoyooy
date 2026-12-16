import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { address, ports, port, classic, modern, state, publicWs, legacyRequire } from './config.mjs';
const children = new Map();
const join = path.join;
let stopping = false;
export function reachable(n) {
  return new Promise((resolve) => {
    const socket = net.connect(n, address);
    function finish(ok) {
      socket.destroy();
      resolve(ok);
    }
    socket
      .once('connect', () => finish(true))
      .once('error', () => finish(false))
      .setTimeout(400, () => finish(false));
  });
}
function start(name, file, args, cwd, vars = {}) {
  const log = fs.openSync(join(state, name + '.log'), 'a');
  const proc = spawn(file, args, {
    cwd,
    env: { ...process.env, ...vars },
    windowsHide: true,
    stdio: ['ignore', log, log],
  });
  fs.closeSync(log);
  children.set(name, proc);
  proc.on('error', (e) => console.error(name, e.message));
  proc.on('exit', (code) => {
    if (!stopping) console.error(name, 'exited', code);
  });
}
async function wait(name, n) {
  for (let tries = 0; tries < 150; tries++) {
    if (children.get(name).exitCode !== null || !children.get(name).pid || stopping) break;
    if (await reachable(n)) return;
    await delay(150);
  }
  throw Error(name + ' unavailable. Check ' + join(state, name + '.log'));
}
export async function boot() {
  for (const n of [port, ...Object.values(ports)])
    if (await reachable(n)) throw Error('Port already in use: ' + n);
  const c = join(state, 'classic'),
    m = join(state, 'modern');
  const mongo = join(classic, 'Dependencies/MongoDB/mongod.exe');
  if (!process.env.SNOW_MONGO_URI) {
    start(
      'database',
      mongo,
      ['--bind_ip', address, '--port', String(ports.mongo), '--dbpath', join(state, 'db'), '--quiet'],
      state,
    );
    await wait('database', ports.mongo);
  }
  start('classic', process.execPath, ['src/index.js'], c, {
    PORT: String(ports.classic),
    XMPP_PORT: String(ports.xmpp),
    MATCHMAKER_IP: publicWs + '/classic/matchmaking',
    GAMESERVER_IP: '127.0.0.1:7777',
    MONGO_URI: process.env.SNOW_MONGO_URI || 'mongodb://127.0.0.1:' + ports.mongo + '/snow_classic',
    TILTED_MATCHMAKER_PORT: String(ports.mm),
    TILTED_BACKEND_LOG: join(state, 'classic-events.log'),
  });
  start('classic-mm', process.execPath, ['index.js'], join(c, 'Matchmaker'), {
    TILTED_MATCHMAKER_PORT: String(ports.mm),
  });
  start('modern', join(modern, 'runtime/bun.exe'), ['run', 'serve.ts'], m, {
    ATLAS_PORT: String(ports.modern),
    ATLAS_INSTALL_ROOT: m,
    ATLAS_DATA_ROOT: m,
    MATCHMAKER_IP: publicWs + '/matchmaking',
    GAME_SERVER_IP: '127.0.0.1:7777',
  });
  await Promise.all([
    wait('classic', ports.classic),
    wait('classic', ports.xmpp),
    wait('classic-mm', ports.mm),
    wait('modern', ports.modern),
  ]);
}
export async function shutdown() {
  if (stopping) return;
  stopping = true;
  for (const [name, child] of children) if (name !== 'database' && child.exitCode === null) child.kill();
  const mongo = children.get('database');
  if (mongo?.pid && mongo.exitCode === null) {
    const { MongoClient } = legacyRequire('mongodb');
    const client = new MongoClient('mongodb://127.0.0.1:' + ports.mongo, {
      serverSelectionTimeoutMS: 1500,
      socketTimeoutMS: 2000,
    });
    try {
      await client.db('admin').command({ shutdown: 1, force: true });
    } catch {
    } finally {
      await client.close();
    }
    for (let i = 0; i < 40 && mongo.exitCode === null; i++) await delay(125);
    if (mongo.exitCode === null) console.warn('Database is still closing');
  }
}
