import { randomUUID } from 'node:crypto';
import { legacyRequire, ports, address } from './config.mjs';
import { signature } from './build.mjs';
const WS = legacyRequire('ws'),
  sax = legacyRequire('sax');
const esc = (v) =>
  String(v)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
const send = (ws, text) => {
  if (ws.readyState === WS.OPEN) ws.send(text);
};
function bridge(ws, req, xmpp) {
  const target = new URL(req.url, 'http://localhost');
  const remote = new WS(
    'ws://' + address + ':' + (xmpp ? ports.xmpp : ports.mm) + '/' + target.search,
    xmpp ? ['xmpp'] : [],
    {
      headers: { 'user-agent': req.headers['user-agent'] || '' },
      handshakeTimeout: 4000,
    },
  );
  const pending = [];
  ws.on('message', (data, binary) => {
    if (remote.readyState === WS.OPEN) remote.send(data, { binary });
    else if (pending.length < 8) pending.push([data, binary]);
    else ws.close(1008);
  });
  remote.on('open', () => pending.forEach(([d, binary]) => remote.send(d, { binary })));
  remote.on('message', (data, binary) => {
    if (ws.readyState === WS.OPEN) ws.send(data, { binary });
  });
  remote.on('error', () => ws.close(1011));
  remote.on('close', () => ws.close());
  ws.on('close', () => remote.close());
}
function parseFrame(xml) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error();
  const parser = sax.parser(true, { xmlns: true, strictEntities: true });
  const stack = [];
  let root;
  parser.onopentag = (t) => {
    if (stack.length > 12) throw Error();
    const node = { name: t.local, ns: t.uri, id: t.attributes.id?.value || '', text: '', children: [] };
    if (stack.length) stack.at(-1).children.push(node);
    else root = node;
    stack.push(node);
  };
  parser.ontext = (t) => {
    if (stack.length) stack.at(-1).text += t;
  };
  parser.onclosetag = () => stack.pop();
  parser.write(xml).close();
  return root;
}
function messaging(ws, b, auth, lookup, queue) {
  let account = auth?.account,
    bound = false;
  const jid = () => esc(account) + '@prod.ol.epicgames.com/Snow';
  ws.on('message', (bytes) => {
    try {
      const xml = bytes.toString().trim();
      if (!xml) return;
      const frame = parseFrame(xml);
      const id = esc(frame.id),
        child = frame.children[0];
      if (frame.name === 'close') return ws.close();
      if (frame.name === 'open') {
        send(
          ws,
          "<open xmlns='urn:ietf:params:xml:ns:xmpp-framing' from='prod.ol.epicgames.com' version='1.0' id='" +
            randomUUID() +
            "'/>",
        );
        const features = account
          ? "<bind xmlns='urn:ietf:params:xml:ns:xmpp-bind'/><session xmlns='urn:ietf:params:xml:ns:xmpp-session'/>"
          : "<mechanisms xmlns='urn:ietf:params:xml:ns:xmpp-sasl'><mechanism>PLAIN</mechanism></mechanisms>";
        return send(
          ws,
          "<stream:features xmlns:stream='http://etherx.jabber.org/streams'>" +
            features +
            '</stream:features>',
        );
      }
      if (frame.name === 'auth') {
        const token = Buffer.from(frame.text, 'base64').toString().split('\0').at(-1);
        const user = lookup(token);
        if (!user?.account || (b && signature(user.build) !== signature(b))) {
          send(ws, "<failure xmlns='urn:ietf:params:xml:ns:xmpp-sasl'><not-authorized/></failure>");
          return ws.close(1008);
        }
        b = user.build;
        account = user.account;
        return send(ws, "<success xmlns='urn:ietf:params:xml:ns:xmpp-sasl'/>");
      }
      if (!account) return ws.close(1008);
      if (frame.name === 'presence' && bound)
        return send(ws, "<presence xmlns='jabber:client' from='" + jid() + "'/>");
      if (frame.name !== 'iq') return;
      let body = '';
      if (child?.name === 'bind') {
        bound = true;
        body = "<bind xmlns='urn:ietf:params:xml:ns:xmpp-bind'><jid>" + jid() + '</jid></bind>';
      } else if (child?.ns === 'jabber:iq:roster') body = "<query xmlns='jabber:iq:roster'/>";
      else if (child?.ns === 'urn:snow:matchmaking' && bound) {
        const s = [...queue.sessions.values()].find(
          (x) => x.players.has(account) && signature(x.build) === signature(b),
        );
        body =
          "<session xmlns='urn:snow:matchmaking'>" +
          esc(JSON.stringify(s?.view() ?? null)) +
          '</session>';
      } else if (!['session', 'ping'].includes(child?.name))
        return send(
          ws,
          "<iq xmlns='jabber:client' type='error' id='" +
            id +
            "'><error type='cancel'><feature-not-implemented xmlns='urn:ietf:params:xml:ns:xmpp-stanzas'/></error></iq>",
        );
      send(ws, "<iq xmlns='jabber:client' type='result' id='" + id + "'>" + body + '</iq>');
    } catch {
      ws.close(1007);
    }
  });
}
function match(ws, t, queue) {
  const s = t.session;
  const event = (name, payload) => send(ws, JSON.stringify({ name, payload }));
  const status = (state, data = {}) => event('StatusUpdate', { state, ...data });
  status('Connecting');
  status('Waiting', { totalPlayers: s.capacity, connectedPlayers: s.players.size });
  status('Queued', {
    ticketId: t.id,
    queuedPlayers: s.players.size + s.bots.size,
    estimatedWaitSec: 0,
    status: {},
  });
  const timer = setInterval(() => {
    try {
      queue.ticket(t.id);
    } catch {
      clearInterval(timer);
      return ws.close(1008, 'Ticket expired');
    }
    if (!s.assigned) return;
    clearInterval(timer);
    t.assigned = true;
    status('SessionAssignment', { matchId: s.matchId });
    event('Play', { matchId: s.matchId, sessionId: s.id, joinDelaySec: 1 });
  }, 100);
  ws.on('close', () => clearInterval(timer));
}
export function upgrades(server, queue, resolve, lookup, authorized) {
  const hub = new WS.WebSocketServer({
    noServer: true,
    maxPayload: 65536,
    handleProtocols: (p) => (p.has('xmpp') ? 'xmpp' : false),
  });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    try {
      const { url, build, auth } = resolve(req);
      if (url.pathname === '/snow/v1/events') {
        if (!authorized(req))
          return socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
        hub.handleUpgrade(req, socket, head, (ws) => {
          let last = '';
          const tick = () => {
            const text = JSON.stringify({
              type: 'sessions',
              sessions: [...queue.sessions.values()].map((s) => s.view()),
            });
            if (text !== last && ws.bufferedAmount < 262144) {
              send(ws, text);
              last = text;
            }
          };
          const timer = setInterval(tick, 250);
          ws.on('error', () => ws.terminate());
          ws.on('close', () => clearInterval(timer));
          tick();
        });
        return;
      }
      const xmpp =
        url.pathname === '/xmpp' ||
        req.headers['sec-websocket-protocol']?.split(',').some((x) => x.trim() === 'xmpp');
      if (
        !xmpp &&
        !['/classic/matchmaking', '/matchmaking', '/', '/classic/xmpp'].includes(url.pathname)
      )
        throw Error();
      const legacy =
        url.pathname === '/classic/matchmaking' ||
        (build?.family === 'classic' && xmpp) ||
        url.pathname === '/classic/xmpp';
      const t = xmpp || legacy ? null : queue.ticket(url.searchParams.get('ticket'));
      if (t && auth && auth.account !== t.account) throw Error();
      if (t && build && build.season !== t.session.build.season) throw Error();
      if (t && build && build.exact && build.release !== t.session.build.release) throw Error();
      if (t && build?.cl && build.cl !== t.session.build.cl) throw Error();
      hub.handleUpgrade(req, socket, head, (ws) => {
        ws.on('error', () => ws.terminate());
        if (legacy) bridge(ws, req, xmpp);
        else if (xmpp) messaging(ws, build, auth, lookup, queue);
        else match(ws, t, queue);
      });
    } catch {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    }
  });
  return () => {
    for (const ws of hub.clients) ws.terminate();
    hub.close();
  };
}
