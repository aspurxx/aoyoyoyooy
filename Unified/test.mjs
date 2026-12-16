import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import { detect } from './build.mjs';
if (!process.env.SNOW_TEST_DIR) throw Error('Set SNOW_TEST_DIR to a test directory');
process.env.SNOW_STATE = path.resolve(process.env.SNOW_TEST_DIR);
delete process.env.SNOW_MONGO_URI;
process.env.SNOW_CLASSIC_BUILD = '10.40';
process.env.SNOW_PORT ||= '43651';
process.env.SNOW_PRIVATE_BASE ||= '43661';
const marker = path.join(process.env.SNOW_STATE, 'test-only');
if (fs.existsSync(process.env.SNOW_STATE) && !fs.existsSync(marker))
  throw Error('Choose a fresh test directory');
fs.mkdirSync(process.env.SNOW_STATE, { recursive: true });
fs.writeFileSync(marker, 'Testing only');
process.env.SNOW_PROFILES = path.join(process.env.SNOW_STATE, 'test-profiles');
process.env.SNOW_SETTINGS = path.join(process.env.SNOW_STATE, 'test-settings.json');
const { state, publicUrl, publicWs, port, profiles, legacyRequire } = await import('./config.mjs');
const { prepare } = await import('./prepare.mjs');
const { boot, shutdown } = await import('./workers.mjs');
const { gateway } = await import('./gateway.mjs');
const { Queue } = await import('./sessions.mjs');
const WS = legacyRequire('ws');
const account = 'test' + randomUUID().slice(0, 7);
const ua = 'Fortnite/++Fortnite+Release-28.30-CL-31511038';
const headers = { 'user-agent': ua };
const classic = { 'user-agent': 'Fortnite/++Fortnite+Release-10.40-CL-9380822' };
let server, host;
const sockets = [];
async function req(p, headers = {}, method = 'GET', data, expected = 200) {
  const response = await fetch(publicUrl + p, {
    headers,
    method,
    body: data,
    signal: AbortSignal.timeout(15000),
  });
  const text = await response.text();
  assert.equal(response.status, expected, p + ' HTTP ' + response.status + ' ' + text.slice(0, 100));
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
function socket(url, proto, headers = {}) {
  const ws = new WS(url, proto, { headers, handshakeTimeout: 3000 });
  sockets.push(ws);
  const log = [];
  ws.on('message', (d) => log.push(String(d)));
  ws.on('error', () => {});
  return {
    ws,
    log,
    async read(re) {
      for (let i = 0; i < 100; i++) {
        const line = log.find((x) => re.test(x));
        if (line) return line;
        await delay(40);
      }
      throw Error('WebSocket did not return ' + re + ' after ' + log.length + ' messages');
    },
  };
}
async function test() {
  prepare();
  fs.mkdirSync(profiles, { recursive: true });
  const preset = JSON.parse(fs.readFileSync(new URL('./medium.fnp', import.meta.url)));
  fs.writeFileSync(
    process.env.SNOW_SETTINGS,
    JSON.stringify({ BotPreset: preset, BotCountRange: '2-3' }),
  );
  const profile = {
    schema: 1,
    release: '28.30',
    changelist: 31511038,
    minimumBots: 3,
    maximumBots: 3,
    preset,
    customNames: ['Demo'],
    roster: [],
    highTickFullLobbies: false,
  };
  fs.writeFileSync(path.join(profiles, '28.30-31511038.json'), JSON.stringify(profile));
  for (let n = 1; n <= 32; n++) {
    const build = detect('Fortnite/++Fortnite+Release-' + n + '.30-CL-10000000');
    assert.equal(build.release, n + '.30');
    assert.equal(build.chapter, [10, 18, 22, 27, 32].findIndex((x) => x >= n) + 1);
  }
  assert.equal(detect('', new URLSearchParams('chapter=5&season=1&build=28.30')).release, '28.30');
  assert.throws(() => detect(ua, new URLSearchParams('season=11')));
  const queue = new Queue();
  for (const n of [1, 10, 11, 18, 19, 22, 23, 27, 28, 32]) {
    const room = queue.create(detect('Release-' + n + '.00'), 'solo', 'EU', '1', 5);
    assert.ok([2, 3].includes(room.bots.size));
    room.command('register', { port: 7777 });
    assert.equal(room.command('backfill', { target: 3 }).bots.length, 3);
    queue.close(room);
  }
  const stale = queue.create(detect('Release-25.10'), 'solo', 'EU', '2', 3);
  stale.command('register', { port: 7777 });
  queue.sweep(Date.now() + 61000);
  assert.equal(queue.sessions.size, 0);
  console.log('Build routing and all-chapter queue tests passed');
  await boot();
  server = gateway();
  server.server.listen(port, '127.0.0.1');
  await once(server.server, 'listening');
  host = {
    authorization: 'Bearer ' + fs.readFileSync(path.join(state, 'host.key'), 'utf8').trim(),
    'content-type': 'application/json',
  };
  assert.ok((await req('/snow/health')).classic);
  await req('/snow/v1/sessions', {}, 'GET', undefined, 401);
  await req('/snow/build?season=21', headers, 'GET', undefined, 400);
  assert.equal((await req('/snow/build?build=28.30&cl=31511038')).build.release, '28.30');
  const tokenRoute = '/account/api/oauth/token';
  const form = { 'content-type': 'application/x-www-form-urlencoded' };
  const old = await req(
    tokenRoute,
    { ...classic, ...form, authorization: 'Basic ' + Buffer.from('test:test').toString('base64') },
    'POST',
    'grant_type=client_credentials',
  );
  assert.ok(old.access_token);
  await req('/fortnite/api/cloudstorage/system', classic);
  assert.equal((await req('/sdk/v1/test', classic)).client['Messaging.XMPP'].ServerPort, port);
  const xm = socket(publicWs + '/xmpp?build=10.40', 'xmpp', classic);
  await once(xm.ws, 'open');
  xm.ws.send(
    "<open xmlns='urn:ietf:params:xml:ns:xmpp-framing' to='prod.ol.epicgames.com' version='1.0'/>",
  );
  await xm.read(/features/);
  const oldUser = await req(
    '/launcher/quick',
    { ...classic, 'content-type': 'application/json' },
    'POST',
    JSON.stringify({ username: account }),
    201,
  );
  const exchange = await req(
    '/launcher/exchange',
    { ...classic, authorization: 'Bearer ' + oldUser.token, 'content-type': 'application/json' },
    'POST',
    '{}',
  );
  const player = await req(
    tokenRoute,
    { ...classic, ...form, authorization: 'Basic ' + Buffer.from('test:test').toString('base64') },
    'POST',
    'grant_type=exchange_code&exchange_code=' + exchange.code,
  );
  assert.equal(player.account_id, oldUser.accountId);
  const classicAuth = {
    ...classic,
    authorization: 'Bearer ' + player.access_token,
    'content-type': 'application/json',
  };
  await req(
    '/fortnite/api/game/v2/profile/' +
      player.account_id +
      '/client/QueryProfile?profileId=athena&rvn=-1',
    classicAuth,
    'POST',
    '{}',
  );
  const classicTicket = await req(
    '/fortnite/api/game/v2/matchmakingservice/ticket/player/' +
      player.account_id +
      '?bucketId=9380822:0:NAE:Playlist_DefaultSolo',
    classicAuth,
  );
  assert.ok(classicTicket.serviceUrl.startsWith(publicWs + '/classic/matchmaking?ticket='));
  const classicStream = socket(classicTicket.serviceUrl, [], classic);
  await classicStream.read(/StatusUpdate/);
  const [mirrored] = await req('/snow/v1/sessions', host);
  assert.equal(mirrored.classicTickets[0], new URL(classicTicket.serviceUrl).searchParams.get('ticket'));
  await req('/snow/v1/sessions/' + mirrored.id, host, 'DELETE');
  classicStream.ws.close();
  console.log('Classic login, MCP, matchmaking, hotfix and XMPP tests passed');
  const login = async (name) =>
    req(tokenRoute, { ...headers, ...form }, 'POST', 'grant_type=password&username=' + name);
  const token = await login(account);
  assert.equal(token.account_id, account);
  const auth = { authorization: 'Bearer ' + token.access_token, 'content-type': 'application/json' };
  assert.equal((await req('/snow/build', auth)).build.release, '28.30');
  const overlay = path.join(state, 'hotfixes', '28.30-31511038');
  fs.mkdirSync(overlay, { recursive: true });
  fs.writeFileSync(path.join(overlay, 'SnowTest.ini'), '[SmokeTest]');
  const storage = '/fortnite/api/cloudstorage/system';
  assert.equal(await req(storage + '/SnowTest.ini', auth), '[SmokeTest]');
  assert.ok((await req(storage, auth)).some((x) => x.filename === 'SnowTest.ini' && x.length === 11));
  for (let major = 11; major <= 32; major++) {
    const h = { 'user-agent': 'Fortnite/++Fortnite+Release-' + major + '.10-CL-10000000' };
    assert.equal((await req('/snow/build', h)).build.season, major);
    assert.ok(!(await req(storage, h)).some((x) => x.filename === 'SnowTest.ini'));
    await req('/links/api/fn/mnemonic/playlist_defaultsolo', h);
  }
  console.log('Chapter 2–5 discovery and isolated hotfix checks passed');
  await req('/links/api/fn/mnemonic/playlist_defaultsolo', auth);
  const mcp = '/fortnite/api/game/v2/profile/' + account + '/client/';
  const query = () => req(mcp + 'QueryProfile?profileId=athena&rvn=-1', auth, 'POST', '{}');
  const initial = (await query()).profileChanges[0].profile;
  assert.equal(initial.stats.attributes.season_num, 28);
  assert.equal(initial.accountId, account);
  const sdk = await req('/sdk/v1/test', auth);
  assert.equal(sdk.client['Messaging.XMPP'].ServerPort, port);
  assert.ok(sdk.client['Messaging.XMPP'].ServerAddr.includes('28.30'));
  const locker = Object.keys(initial.items).find((k) => initial.items[k]?.attributes?.locker_slots_data);
  assert.ok(locker);
  const cosmetic = Object.values(initial.items).find(
    (x) =>
      x.templateId?.startsWith('AthenaCharacter:') &&
      x.templateId !== initial.items[locker].attributes.locker_slots_data.slots.Character.items[0],
  ).templateId;
  await req(
    mcp + 'SetCosmeticLockerSlot?profileId=athena&rvn=-1',
    auth,
    'POST',
    JSON.stringify({
      category: 'Character',
      lockerItem: locker,
      itemToSlot: cosmetic,
      slotIndex: 0,
      variantUpdates: [],
    }),
  );
  const updated = (await query()).profileChanges[0].profile;
  assert.equal(updated.items[locker].attributes.locker_slots_data.slots.Character.items[0], cosmetic);
  const separate = await req(
    tokenRoute + '?build=27.11&cl=12345678',
    form,
    'POST',
    'grant_type=password&username=' + account,
  );
  const isolated = await req(
    mcp + 'QueryProfile?profileId=athena&rvn=-1',
    { ...auth, authorization: 'Bearer ' + separate.access_token },
    'POST',
    '{}',
  );
  assert.equal(isolated.profileChanges[0].profile.stats.attributes.season_num, 27);
  assert.notEqual(
    isolated.profileChanges[0].profile.items[locker].attributes.locker_slots_data.slots.Character
      .items[0],
    cosmetic,
  );
  await req('/snow/build?build=27.11', auth, 'GET', undefined, 400);
  console.log('Modern OAuth, discovery, hotfix, QueryProfile and locker change passed');
  const api = '/snow/v1/sessions';
  const ticketPath =
    '/fortnite/api/game/v2/matchmakingservice/ticket/player/' +
    account +
    '?bucketId=31511038:0:NAE:Playlist_DefaultSolo';
  const ticket = await req(ticketPath, auth);
  const stream = socket(ticket.serviceUrl, []);
  await stream.read(/Queued/);
  assert.ok(!stream.log.some((x) => x.includes('"Play"')));
  const [view] = await req(api, host);
  assert.equal(view.botsQueued, 3);
  assert.equal(view.humans, 1);
  const events = socket(publicWs + '/snow/v1/events', [], host);
  await events.read(new RegExp(view.id));
  assert.deepEqual((await req('/snow/v1/playlists?build=28.30', host)).playlists, [
    'Playlist_DefaultSolo',
  ]);
  const route = api + '/' + view.id;
  const action = (op, p) => req(route + '/' + op, host, 'POST', JSON.stringify(p));
  const roster = await action('register', { port: 7888, capacity: 4 });
  assert.equal(roster.bots[0].name, 'Demo');
  assert.deepEqual(roster.preset, preset);
  assert.equal(
    stream.log.some((x) => x.includes('"Play"')),
    false,
  );
  const ids = roster.bots.map((x) => x.id);
  assert.equal((await action('confirm', { botIds: ids })).botsActive, 3);
  assert.equal(JSON.parse(await stream.read(/"Play"/)).payload.sessionId, view.id);
  const sessionPath = '/fortnite/api/matchmaking/session/' + view.id;
  const link = '/fortnite/api/game/v2/matchmaking/account/' + account + '/session/' + view.id;
  assert.equal((await req(link, auth)).accountId, account);
  assert.equal((await req(link, auth, 'POST', '{}')).sessionId, view.id);
  await req(sessionPath + '/join', auth, 'POST', '{}');
  const game = await req(sessionPath, auth);
  assert.equal(game.totalPlayers, 4);
  assert.equal(game.openPublicPlayers, 0);
  assert.equal(game.serverPort, 7888);
  const other = await login(account + 'b');
  await req(ticketPath.replace(account, account + 'b'), {
    authorization: 'Bearer ' + other.access_token,
  });
  const replacement = await req(route, host);
  assert.equal(replacement.removeBotIds.length, 1);
  assert.equal(replacement.humans, 2);
  assert.equal(replacement.bots.length, 2);
  await action('confirm', { botIds: replacement.bots.map((x) => x.id) });
  await action('leave', { accountId: account + 'b' });
  assert.equal((await action('backfill', { target: 3 })).botsQueued, 1);
  const chat = socket(publicWs + '/xmpp?build=28.30&cl=31511038', 'xmpp', auth);
  await once(chat.ws, 'open');
  chat.ws.send("<open xmlns='urn:ietf:params:xml:ns:xmpp-framing'/>");
  await chat.read(/features/);
  chat.ws.send("<iq id='a'><bind xmlns='urn:ietf:params:xml:ns:xmpp-bind'/></iq>");
  await chat.read(/jid/);
  chat.ws.send("<iq id='b'><session xmlns='urn:snow:matchmaking'/></iq>");
  await chat.read(new RegExp(view.id));
  const sasl = socket(publicWs + '/xmpp?build=28.30&cl=31511038', 'xmpp');
  await once(sasl.ws, 'open');
  sasl.ws.send("<open xmlns='urn:ietf:params:xml:ns:xmpp-framing'/>");
  await sasl.read(/mechanisms/);
  sasl.ws.send(
    "<auth xmlns='urn:ietf:params:xml:ns:xmpp-sasl' mechanism='PLAIN'>" +
      Buffer.from('\0' + account + '\0' + token.access_token).toString('base64') +
      '</auth>',
  );
  await sasl.read(/success/);
  await req(route + '/confirm', host, 'POST', JSON.stringify({ botIds: ['unknown'] }), 409);
  await req(route, host, 'DELETE');
  await req(sessionPath, auth, 'GET', undefined, 404);
  assert.equal((await req(api, host)).length, 0);
  console.log('Host lease, ticket WebSocket, sessions, bot replacement, backfill and XMPP passed');
}
try {
  await test();
} finally {
  for (const ws of sockets) ws.terminate();
  server?.close();
  await shutdown();
}
