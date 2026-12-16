import { overrides } from './hotfixes.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, timingSafeEqual } from 'node:crypto';
import { address, state, port, ports, publicUrl, publicWs } from './config.mjs';
import { Queue, applySession } from './sessions.mjs';
import { detect, agent, signature, problem } from './build.mjs';
import { upgrades } from './sockets.mjs';

const hash = (v) => createHash('sha256').update(v).digest();
const digest = (v) => hash(v).toString('hex');
const bearer = (req) => (req.headers.authorization || '').replace(/^bearer\s+/i, '');
const json = (res, data, status = 200) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
};
async function body(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) problem(413, 'Request too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
function safeRequest(req) {
  if (!req.url.startsWith('/') || req.url.startsWith('//')) problem(400, 'Invalid URL');
  if (req.headers.origin && ![publicUrl, 'http://localhost:' + port].includes(req.headers.origin))
    problem(403, 'Local clients only');
  if (!['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host))
    problem(400, 'Invalid Host');
  const url = new URL(req.url, publicUrl);
  if (url.origin !== publicUrl || /%2f|%5c|%00/i.test(url.pathname)) problem(400, 'Invalid path');
  return url;
}
function proxy(req, url, headers, data, family) {
  const base = 'http://' + address + ':' + ports[family];
  return fetch(base + url.pathname + url.search, {
    method: req.method,
    headers,
    body: data,
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
  });
}
const oauth = /\/oauth\/token\/?$/i;
const ticket = /\/matchmakingservice\/ticket\/player\//i;
const session = /^\/fortnite\/api\/matchmaking\/session\/([0-9a-f]{32})(?:\/join)?$/i;
const accountSession = /\/matchmaking\/account\/([^/]+)\/session\/([0-9a-f]{32})$/i;
export function gateway() {
  const tokens = new Map(),
    queue = new Queue();
  const hostHash = hash(fs.readFileSync(path.join(state, 'host.key'), 'utf8').trim());
  function lookup(token) {
    const value = tokens.get(digest(token));
    return value?.expires > Date.now() ? value : null;
  }
  const timer = setInterval(() => {
    queue.sweep();
    for (const [key, value] of tokens) if (value.expires <= Date.now()) tokens.delete(key);
  }, 5000);
  timer.unref();
  function resolve(req) {
    const url = safeRequest(req);
    const auth = lookup(bearer(req));
    const build = detect(req.headers['user-agent'], url.searchParams, auth?.build);
    return { url, auth, build };
  }
  async function route(req, res) {
    const url = safeRequest(req),
      p = url.pathname;
    if (p.startsWith('/snow/v1/')) {
      if (!timingSafeEqual(hash(bearer(req)), hostHash)) problem(401, 'Host token required');
      if (req.method === 'GET' && p === '/snow/v1/playlists') {
        const b = detect(req.headers['user-agent'], url.searchParams);
        const active = [...queue.sessions.values()].filter(
          (s) => !b || (s.build.release === b.release && (!b.cl || s.build.cl === b.cl)),
        );
        return json(res, {
          build: b,
          playlists: [...new Set(active.map((x) => x.playlist))],
          sessions: active.map((s) => s.view()),
        });
      }
      const data = await body(req, 65536);
      let input = {};
      try {
        if (data.length) input = JSON.parse(data);
      } catch {
        problem(400, 'Invalid JSON');
      }
      if (!input || typeof input !== 'object' || Array.isArray(input)) problem(400, 'Expected object');
      return json(res, queue.host(req.method, p, input));
    }
    const { build: b, auth } = resolve(req);
    if (p === '/snow/health') {
      const checks = await Promise.all(
        ['classic', 'modern'].map(async (family) => {
          try {
            const r = await fetch(
              'http://' + address + ':' + ports[family] + (family === 'classic' ? '/' : '/snow/health'),
              { signal: AbortSignal.timeout(1500) },
            );
            const data = await r.json();
            return r.ok && (family === 'classic' ? data.db === true : data.service === 'SnowBackend');
          } catch {
            return false;
          }
        }),
      );
      return json(
        res,
        {
          service: 'SnowBackend',
          port,
          classic: checks[0],
          modern: checks[1],
          sessions: queue.sessions.size,
        },
        checks.every(Boolean) ? 200 : 503,
      );
    }
    if (p === '/snow/build') return json(res, { build: b });
    const family = b?.family || 'classic';
    res.setHeader('x-snow-family', family);
    if (b) res.setHeader('x-snow-release', b.release);
    const modern = family === 'modern';
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (
        !/^(host|connection|content-length|accept-encoding|transfer-encoding|upgrade|forwarded|x-forwarded-.*|x-snow-.*|proxy-.*|expect)$/i.test(
          k,
        )
      )
        headers.set(k, v);
    }
    headers.set('accept-encoding', 'identity');
    if (!modern && /^bearer eg1~/i.test(req.headers.authorization || ''))
      headers.set('authorization', 'bearer ' + bearer(req));
    if (b) {
      headers.set('user-agent', agent(b, req.headers['user-agent']));
      headers.set('x-snow-release', b.release);
    }
    const profile = p.match(/\/profile\/([^/]+)\//);
    if (modern && profile) {
      if (!auth?.account && !p.includes('/public/'))
        problem(401, 'Sign in to edit or read your profile');
      const name = decodeURIComponent(profile[1]);
      if (
        !/^[\w-]{1,100}$/.test(name) ||
        url.searchParams.getAll('profileId').some((x) => !/^[\w-]{1,80}$/.test(x))
      )
        problem(400, 'Invalid profile');
      if (auth?.account && name !== auth.account && !p.includes('/public/'))
        problem(403, 'Profile mismatch');
    }
    const sm = session.exec(p),
      am = accountSession.exec(p);
    let s;
    if (
      modern &&
      !sm &&
      !am &&
      (/^\/fortnite\/api\/matchmaking\/session\/(?!findPlayer\/|matchMakingRequest$)/i.test(p) ||
        /\/matchmaking\/account\//i.test(p))
    )
      problem(404, 'Unknown session');
    if (modern && (sm || am)) {
      s = queue.get(sm?.[1] || am[2]);
      if (signature(s.build) !== signature(b)) problem(409, 'Session build mismatch');
      if (!auth?.account || !s.players.has(auth.account) || (am && am[1] !== auth.account))
        problem(403, 'Session membership required');
      if (!s.assigned) problem(409, 'Host or roster not ready');
    }
    if (modern && ticket.test(p)) {
      if (url.searchParams.has('bucketId') && url.searchParams.get('bucketId').split(':').length !== 4)
        problem(400, 'Invalid matchmaking bucket');
      if (!auth?.account) problem(401, 'Sign in before matchmaking');
      if (!b.exact) problem(400, 'Matchmaking requires an exact build');
      const who = decodeURIComponent(p.split('/').at(-1));
      if (who !== auth.account) problem(403, 'Ticket account mismatch');
    }
    const cloud =
      modern && req.method === 'GET' && /^\/fortnite\/api\/cloudstorage\/system(?:\/([^/]+))?$/.exec(p);
    const files = cloud ? overrides(b) : null;
    if (files?.size && cloud[1] && files.has(cloud[1].toLowerCase())) {
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' });
      return res.end(files.get(cloud[1].toLowerCase()).data);
    }
    const data = ['GET', 'HEAD'].includes(req.method) ? undefined : await body(req, 32 * 1024 * 1024);
    const upstream = await proxy(req, url, headers, data, family);
    const raw = Buffer.from(await upstream.arrayBuffer());
    if (upstream.ok && files?.size && (!cloud[1] || cloud[1] === 'config')) {
      const items = JSON.parse(raw.toString());
      return json(
        res,
        items
          .filter((x) => !files.has(x.filename.toLowerCase()))
          .concat([...files.values()].map((x) => x.meta)),
      );
    }
    if (upstream.ok && p.startsWith('/sdk/v1/')) {
      const settings = JSON.parse(raw.toString());
      const xmpp = settings.client?.['Messaging.XMPP'];
      if (xmpp) {
        const path = modern ? '/xmpp' : '/classic/xmpp';
        xmpp.ServerAddr =
          publicWs + path + (b ? '?build=' + b.release + (b.cl ? '&cl=' + b.cl : '') : '');
        xmpp.ServerPort = port;
      }
      return json(res, settings);
    }
    if (upstream.ok && (oauth.test(p) || ticket.test(p) || (sm && s && req.method === 'GET'))) {
      const result = JSON.parse(raw.toString());
      if (oauth.test(p) && result.access_token && b) {
        tokens.set(digest(result.access_token), {
          account: result.account_id || result.accountId,
          build: b,
          expires: Date.now() + 1000 * Math.min(86400, Number(result.expires_in) || 3600),
        });
      }
      if (ticket.test(p) && req.method === 'GET') {
        if (modern) {
          const t = queue.enqueue(b, auth.account, url.searchParams);
          result.serviceUrl = publicWs + '/matchmaking?ticket=' + t.id;
        } else if (result.serviceUrl) {
          const target = new URL(result.serviceUrl);
          result.serviceUrl = publicWs + '/classic/matchmaking' + target.search;
          // Observe accepted legacy tickets without replacing the legacy readiness protocol.
          if (auth?.account && b)
            try {
              const mirrored = queue.enqueue(b, auth.account, url.searchParams);
              mirrored.session.classicTickets.add(target.searchParams.get('ticket'));
              mirrored.expires = Date.now() + 900000;
            } catch {
              console.warn('Unable to mirror classic ticket. Original matchmaking continues.');
            }
        }
      }
      if (s && sm && req.method === 'GET') applySession(result, s, b);
      return json(res, result, upstream.status);
    }
    for (const [key, value] of upstream.headers) {
      if (
        !/^(connection|transfer-encoding|content-encoding|content-length|keep-alive|access-control-.*)$/i.test(
          key,
        )
      )
        res.setHeader(key, value);
    }
    res.writeHead(upstream.status);
    res.end(raw);
  }
  const server = http.createServer((req, res) => {
    route(req, res).catch((e) => {
      if (res.headersSent) return res.destroy();
      json(res, { error: e.status ? e.message : 'Backend request failed' }, e.status || 502);
    });
  });
  const closeSockets = upgrades(server, queue, resolve, lookup, (req) =>
    timingSafeEqual(hash(bearer(req)), hostHash),
  );
  return {
    server,
    close() {
      clearInterval(timer);
      closeSockets();
      server.close();
      server.closeAllConnections();
    },
  };
}
