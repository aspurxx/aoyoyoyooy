import { randomUUID, randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { detect, signature, problem } from './build.mjs';
import { profiles, botSettings } from './config.mjs';

const id = () => randomUUID().replaceAll('-', '').toUpperCase();
const valid = /^[A-Za-z0-9._-]{1,100}$/;
const named = (s, label) => {
  if (typeof s !== 'string' || !valid.test(s)) problem(400, 'Invalid ' + label);
  return s;
};
const count = (n, min, max) => {
  if (!Number.isInteger(n) || n < min || n > max) problem(400, 'Expected integer ' + min + '..' + max);
  return n;
};
const skills =
  'aimAccuracy aimTracking reactionSpeed firingFrequency aggression pursuit buildFrequency buildSpeed heightSeeking defensiveBuilding editFrequency editSpeed strafing jumping awareness prediction looting harvesting healing rotation'.split(
    ' ',
  );
function defaultBots(build) {
  if (!fs.existsSync(botSettings)) return null;
  const cfg = JSON.parse(fs.readFileSync(botSettings, 'utf8').replace(/^\uFEFF/, ''));
  if (!cfg.BotPreset) return null;
  const range = /^(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?$/.exec(
    String(cfg.BotCountRange ?? '').trim() || '99',
  );
  if (!range) throw Error('Invalid bot range');
  return {
    schema: 1,
    release: build.release,
    changelist: build.cl,
    preset: cfg.BotPreset,
    minimumBots: Number(range[1]),
    maximumBots: Number(range[2] || range[1]),
    customNames: cfg.CustomBotNames || [],
    roster: Object.values(cfg.BotNameOverrides || {}),
    highTickFullLobbies: cfg.HighTickFullLobbies,
  };
}
function readBots(build) {
  const file = path.join(profiles, signature(build) + '.json');
  try {
    const exists = build.cl && fs.existsSync(file);
    if (exists && fs.statSync(file).size > 1048576) throw Error();
    const b = exists ? JSON.parse(fs.readFileSync(file, 'utf8')) : defaultBots(build);
    if (!b) return null;
    const p = b.preset;
    if (
      b.schema !== 1 ||
      b.release !== build.release ||
      String(b.changelist) !== String(build.cl) ||
      p.Format !== 'Syndicate.FNP' ||
      p.Version !== 1 ||
      typeof p.Name !== 'string' ||
      !p.Name.trim() ||
      p.Name.length > 60 ||
      typeof p.Mixed !== 'boolean' ||
      Object.keys(p.Values).length !== 20
    )
      throw Error();
    for (const key of skills) count(p.Values[key], 0, 100);
    count(b.minimumBots, 0, 99);
    count(b.maximumBots, b.minimumBots, 99);
    const names = [
      ...new Set(
        [...b.customNames, ...b.roster].filter(
          (n) => typeof n === 'string' && n.length <= 60 && n.trim(),
        ),
      ),
    ];
    return {
      names,
      preset: p,
      minimumBots: b.minimumBots,
      maximumBots: b.maximumBots,
      highTickFullLobbies: b.highTickFullLobbies === true,
    };
  } catch {
    problem(422, 'Invalid Snow bot profile for ' + signature(build));
  }
}
function same(a, b) {
  return a.release === b.release && a.cl === b.cl;
}
function grouping(b, playlist, region, bucket) {
  return JSON.stringify([signature(b), playlist.toLowerCase(), region.toUpperCase(), bucket]);
}
export class Lobby {
  constructor(build, playlist, region, bucket, capacity) {
    this.build = build;
    this.playlist = playlist;
    this.region = region;
    this.bucket = bucket;
    this.id = id();
    this.matchId = id();
    this.key = id();
    this.capacity = capacity;
    this.players = new Map();
    this.bots = new Map();
    this.data = readBots(build);
    this.classicTickets = new Set();
    this.target = this.data ? randomInt(this.data.minimumBots, this.data.maximumBots + 1) : 0;
    this.created = Date.now();
    this.until = 0;
    this.port = null;
    this.next = 0;
    this.retired = new Set();
    this.lastActivity = this.created;
  }
  get ready() {
    return Date.now() < this.until;
  }
  get assigned() {
    return this.ready && !this.retired.size && [...this.bots.values()].every((bot) => bot.active);
  }
  fill() {
    const desired = Math.min(this.target, Math.max(0, this.capacity - this.players.size));
    const ordered = [...this.bots.values()].sort((a, b) => Number(b.active) - Number(a.active));
    for (const bot of ordered.slice(desired)) {
      if (bot.active) this.retired.add(bot.id);
      this.bots.delete(bot.id);
    }
    while (this.bots.size < desired) {
      const index = this.next++;
      const bot = {
        id: 'BOT_' + id(),
        name: this.data?.names[index] || 'Snow ' + (index + 1),
        active: false,
      };
      this.bots.set(bot.id, bot);
    }
  }
  view() {
    const bots = [...this.bots.values()];
    return {
      id: this.id,
      matchId: this.matchId,
      build: this.build,
      playlist: this.playlist,
      region: this.region,
      buildUniqueId: this.bucket,
      capacity: this.capacity,
      humans: this.players.size,
      classicTickets: [...this.classicTickets],
      botTarget: this.target,
      botsQueued: bots.filter((x) => !x.active).length,
      botsActive: bots.filter((x) => x.active).length,
      openSlots: this.capacity - this.players.size - bots.length,
      ready: this.ready,
      rosterConfirmed: this.assigned,
      hostPort: this.ready ? this.port : null,
      hasProfile: !!this.data,
    };
  }
  roster() {
    return {
      ...this.view(),
      players: [...this.players.keys()],
      bots: [...this.bots.values()],
      removeBotIds: [...this.retired],
      preset: this.data?.preset ?? null,
      highTickFullLobbies: this.data?.highTickFullLobbies ?? false,
    };
  }
  command(op, input) {
    if (op === 'register') {
      const p = count(input.port, 1, 65535);
      if (this.ready && this.port !== p) problem(409, 'Host already registered');
      const cap = count(input.capacity ?? this.capacity, Math.max(1, this.players.size), 100);
      this.capacity = cap;
      this.port = p;
      this.until = Date.now() + 60000;
    } else {
      if (!this.ready) problem(409, 'Register a live host first');
      if (op === 'backfill') {
        const max = Math.min(this.data?.maximumBots ?? 99, 99);
        this.target = count(input.target ?? this.target, 0, max);
      } else if (op === 'confirm') {
        if (
          !Array.isArray(input.botIds) ||
          input.botIds.length > 100 ||
          new Set(input.botIds).size !== input.botIds.length ||
          input.botIds.some((x) => !this.bots.has(x))
        )
          problem(409, 'Unknown bot reservation');
        const active = new Set(input.botIds);
        for (const bot of this.bots.values()) bot.active = active.has(bot.id);
        this.retired.clear();
      } else if (op === 'leave') {
        this.players.delete(named(input.accountId, 'account'));
      } else if (op === 'join') {
        const account = named(input.accountId, 'account');
        if (!this.players.has(account)) {
          if (this.players.size >= this.capacity) problem(409, 'Session is full');
          this.players.set(account, null);
        }
      } else if (op !== 'heartbeat') problem(404, 'Unknown operation');
      this.until = Date.now() + 60000;
    }
    this.fill();
    return this.roster();
  }
}
export class Queue {
  sessions = new Map();
  tickets = new Map();
  get(id) {
    const session = this.sessions.get(id);
    if (!session) problem(404, 'Session not found');
    return session;
  }
  create(build, playlist, region, bucket, capacity = 100) {
    if (this.sessions.size >= 256) problem(503, 'Queue full');
    const s = new Lobby(
      build,
      named(playlist, 'playlist'),
      named(region, 'region'),
      named(bucket, 'bucket'),
      count(capacity, 1, 100),
    );
    this.sessions.set(s.id, s);
    s.fill();
    return s;
  }
  enqueue(build, account, params) {
    const [bucket, , region, playlist] = (
      params.get('bucketId') || '0:0:NAE:Playlist_DefaultSolo'
    ).split(':');
    named(account, 'account');
    named(playlist, 'playlist');
    named(region, 'region');
    named(bucket, 'bucket');
    const key = grouping(build, playlist, region, bucket);
    const matching = [...this.sessions.values()].filter(
      (s) => grouping(s.build, s.playlist, s.region, s.bucket) === key,
    );
    let session =
      matching.find((s) => s.players.has(account)) || matching.find((s) => s.players.size < s.capacity);
    if (!session) session = this.create(build, playlist, region, bucket);
    session.lastActivity = Date.now();
    const previous = session.players.get(account);
    if (previous) this.tickets.delete(previous);
    const ticket = { id: id(), session, account, expires: Date.now() + 120000 };
    session.players.set(account, ticket.id);
    this.tickets.set(ticket.id, ticket);
    session.fill();
    return ticket;
  }
  ticket(code) {
    const t = this.tickets.get(code);
    if (!t || t.expires < Date.now() || t.session.players.get(t.account) !== code)
      problem(404, 'Ticket expired');
    return t;
  }
  close(s) {
    for (const code of s.players.values()) this.tickets.delete(code);
    s.players.clear();
    s.bots.clear();
    s.retired.clear();
    s.until = 0;
    this.sessions.delete(s.id);
  }
  sweep(now = Date.now()) {
    for (const [code, t] of this.tickets)
      if (t.expires <= now) {
        this.tickets.delete(code);
        if (!t.assigned && t.session.players.get(t.account) === code)
          t.session.players.delete(t.account);
      }
    for (const s of this.sessions.values()) {
      if (
        (s.until && s.until <= now) ||
        (!s.until && !s.players.size && now - s.lastActivity > 120000)
      ) {
        this.close(s);
        continue;
      }
      s.fill();
    }
  }
  host(method, pathname, input) {
    const match = /^\/snow\/v1\/sessions(?:\/([A-F0-9]{32})(?:\/([a-z]+))?)?$/.exec(pathname);
    if (!match) problem(404, 'Unknown host route');
    const [, id, op] = match;
    if (!id && method === 'GET') return [...this.sessions.values()].map((s) => s.view());
    if (!id && method === 'POST') {
      const build = detect(
        '',
        new URLSearchParams({ build: input.build || '', ...(input.cl ? { cl: String(input.cl) } : {}) }),
      );
      if (!build?.exact) problem(400, 'Exact build required');
      return this.create(
        build,
        input.playlist || 'Playlist_DefaultSolo',
        input.region || 'NAE',
        String(input.buildUniqueId ?? '0'),
        input.capacity ?? 100,
      ).roster();
    }
    const s = this.get(id);
    if (!op && method === 'GET') return s.roster();
    if (!op && method === 'DELETE') {
      this.close(s);
      return { closed: true };
    }
    if (method !== 'POST' || !op) problem(405, 'Invalid method');
    return s.command(op, input);
  }
}
export function applySession(payload, s, b) {
  if (!same(s.build, b)) problem(409, 'Build mismatch');
  const active = [...s.bots.values()].filter((x) => x.active);
  const players = [...s.players.keys(), ...active.map((x) => x.id)];
  const address = '127.0.0.1:' + s.port;
  Object.assign(payload, {
    id: s.id,
    ownerId: s.matchId,
    serverAddress: '127.0.0.1',
    serverPort: s.port,
    maxPublicPlayers: s.capacity,
    openPublicPlayers: s.view().openSlots,
    publicPlayers: players,
    totalPlayers: players.length,
    buildUniqueId: s.bucket,
    started: s.ready,
    isDedicated: true,
  });
  Object.assign(payload.attributes, {
    REGION_s: s.region,
    PLAYLISTNAME_s: s.playlist,
    SESSIONKEY_s: s.key,
    ADDRESS_s: address,
    serverAddress_s: address,
    SERVERADDRESS_s: address,
    BUCKET_s: s.bucket,
    bucket_s: s.bucket,
    LINKID_s: s.playlist.toLowerCase() + '?v=95',
  });
  return payload;
}
