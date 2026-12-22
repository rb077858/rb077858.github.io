// The "network" of the members terminal: one Durable Object that holds every open netcat.
//
// The browser gets a one-time ticket (terminal.js), opens /api/nc/ws?ticket=… and says what it wants:
//   { t: 'listen', port, keep }   nc -l <port>   (keep = -k: more than one can connect, a room)
//   { t: 'connect', ip, port }    nc <ip> <port>
//   { t: 'scan', ip }             nmap <ip>: the ports that listen there
//   { t: 'here' }                just being in the terminal: who is online, and an admin's messages to everyone
//   { t: 'msg', text, cid } · { t: 'close' }
// Sockets hibernate: all the state of a connection is in its attachment, never only in memory.
//   { uid, name, ip, state: 'idle' | 'here' | 'listen' | 'open', port, keep, host, sess }
import { DurableObject } from 'cloudflare:workers';
import { randomToken, now } from './lib.js';

const MAX_TEXT = 1000;
const MAX_ROOM = 10;
const MAX_SOCKETS = 10; // per user (tabs)
const TICKET_MS = 60000;

export class NetHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.queues = new Map(); // per connection: messages are saved and passed on in order
    this.hits = new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.endsWith('/ws')) return this.open(url.searchParams.get('ticket'));
    const b = await request.json();
    if (url.pathname === '/ticket') {
      const t = Date.now();
      for (const [k, v] of await this.ctx.storage.list({ prefix: 't:' })) if (v.exp < t) await this.ctx.storage.delete(k);
      const id = randomToken(24);
      await this.ctx.storage.put('t:' + id, { uid: b.uid, name: b.name, ip: b.ip, exp: t + TICKET_MS });
      return Response.json({ ticket: id });
    }
    if (url.pathname === '/kick') {
      for (const [k, v] of await this.ctx.storage.list({ prefix: 't:' })) if (v.uid === b.uid) await this.ctx.storage.delete(k);
      // nc: only the netcats, being in the terminal goes on
      const mine = this.ctx.getWebSockets('u:' + b.uid).filter(ws => !b.nc || ws.deserializeAttachment()?.state !== 'here');
      for (const ws of mine) {
        this.send(ws, { t: 'kick', reason: b.reason, ip: b.ip });
        await this.leave(ws, 'reset');
        try { ws.close(4003, b.reason); } catch { /* closed */ }
      }
      return Response.json({ ok: true, n: mine.length });
    }
    if (url.pathname === '/del') {
      for (const [ws] of this.members(b.sess)) this.send(ws, { t: 'del', id: b.id });
      return Response.json({ ok: true });
    }
    // The admin deleted the conversation, or someone in it reported someone (then only these two leave: b.reasons = { uid: reason }).
    if (url.pathname === '/end') {
      await this.queues.get(b.sess);
      const them = this.members(b.sess).filter(([, a]) => !b.reasons || b.reasons[a.uid]);
      for (const [ws, a] of them) this.send(ws, { t: 'kick', reason: b.reasons ? b.reasons[a.uid] : 'deleted' });
      for (const [ws] of them) { await this.leave(ws, 'reset'); try { ws.close(4003, 'ended'); } catch { /* closed */ } }
      return Response.json({ ok: true, n: them.length });
    }
    if (url.pathname === '/who') {
      const people = new Map();
      for (const [, a] of this.all()) {
        const p = people.get(a.uid) || { uid: a.uid, name: a.name, ip: a.ip, listening: [], talking: 0 };
        if (a.host && (a.state === 'listen' || a.keep)) p.listening.push(a.port);
        if (a.state === 'open') p.talking++;
        people.set(a.uid, p);
      }
      return Response.json({ online: [...people.values()] });
    }
    if (url.pathname === '/shout') {
      const to = this.all().filter(([, a]) => a.state === 'here');
      for (const [ws] of to) this.send(ws, { t: 'shout', text: b.text, name: b.name });
      return Response.json({ n: new Set(to.map(([, a]) => a.uid)).size });
    }
    return new Response('not found', { status: 404 });
  }

  async open(ticket) {
    const key = 't:' + ticket;
    const who = ticket && await this.ctx.storage.get(key);
    if (who) await this.ctx.storage.delete(key);
    if (!who || who.exp < Date.now()) return new Response('bad ticket', { status: 401 });
    if (this.ctx.getWebSockets('u:' + who.uid).filter(s => s.readyState === 1).length >= MAX_SOCKETS) return new Response('too many', { status: 429 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], ['u:' + who.uid]);
    pair[1].serializeAttachment({ uid: who.uid, name: who.name, ip: who.ip, state: 'idle' });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  // ---------- helpers ----------

  send(ws, data) { try { ws.send(JSON.stringify(data)); } catch { /* closed */ } }

  /** Every live socket with its state: [[ws, att]] */
  all(except) {
    return this.ctx.getWebSockets().filter(ws => ws !== except && ws.readyState === 1).map(ws => [ws, ws.deserializeAttachment() || {}]);
  }

  members(sess, except) { return sess ? this.all(except).filter(([, a]) => a.sess === sess) : []; }

  /** Who takes connections there: a listener that waits, or a room (-k) that is still open. */
  listener(ip, port, except) {
    return this.all(except).find(([, a]) => a.ip === ip && a.port === port && a.host && (a.state === 'listen' || (a.keep && a.state === 'open')));
  }

  limited(key, max, ms) {
    const t = Date.now();
    const list = (this.hits.get(key) || []).filter(x => x > t - ms);
    if (this.hits.size > 2000) this.hits.clear();
    list.push(t);
    this.hits.set(key, list);
    return list.length > max;
  }

  // ---------- what the browser asks ----------

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 8000) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const a = ws.deserializeAttachment();
    try {
      if (m.t === 'here') { if (a.state === 'idle') ws.serializeAttachment({ ...a, state: 'here' }); }
      else if (m.t === 'listen') this.listen(ws, a, m);
      else if (m.t === 'connect') await this.connect(ws, a, m);
      else if (m.t === 'scan') await this.scan(ws, a, m);
      else if (m.t === 'msg') await this.message(ws, a, m);
      else if (m.t === 'close') await this.leave(ws, 'closed');
    } catch (e) {
      console.error('netcat', m.t, e?.stack || e);
      this.send(ws, { t: 'err', code: 'server', cid: m.cid });
    }
  }

  listen(ws, a, m) {
    const port = Number(m.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return this.send(ws, { t: 'err', code: 'port' });
    if (a.state !== 'idle') return this.send(ws, { t: 'err', code: 'busy' });
    // Taken while anyone holds it, also a plain listener that is already talking to someone.
    if (this.all(ws).some(([, x]) => x.ip === a.ip && x.host && x.port === port)) return this.send(ws, { t: 'err', code: 'in_use' });
    ws.serializeAttachment({ ...a, state: 'listen', host: true, port, keep: !!m.keep, sess: null });
    this.send(ws, { t: 'listening', ip: a.ip, port, keep: !!m.keep });
  }

  async exists(ip) {
    return !!(await this.env.DB.prepare('SELECT 1 FROM term_users WHERE ip = ?').bind(ip).first());
  }

  async scan(ws, a, m) {
    if (this.limited('c:' + a.uid, 30, 60000)) return this.send(ws, { t: 'err', code: 'slow' });
    const ip = String(m.ip || '').slice(0, 15);
    if (!(await this.exists(ip))) return this.send(ws, { t: 'scan', ip, up: false, ports: [] });
    const ports = this.all().filter(([, x]) => x.ip === ip && x.host && (x.state === 'listen' || x.keep)).map(([, x]) => x.port).sort((x, y) => x - y);
    this.send(ws, { t: 'scan', ip, up: true, ports });
  }

  async connect(ws, a, m) {
    if (a.state !== 'idle') return this.send(ws, { t: 'err', code: 'busy' });
    if (this.limited('c:' + a.uid, 30, 60000)) return this.send(ws, { t: 'err', code: 'slow' });
    const ip = String(m.ip || '').slice(0, 15), port = Number(m.port);
    const found = this.listener(ip, port, ws);
    if (!found) return this.send(ws, { t: 'err', code: (await this.exists(ip)) ? 'refused' : 'no_route' });
    const [hostWs, host] = found;
    if (host.sess && this.members(host.sess).length >= MAX_ROOM) return this.send(ws, { t: 'err', code: 'full' });

    // The state changes before anything is awaited: two that connect at once can't both get a plain listener.
    const sess = host.sess || randomToken(12);
    const isNew = !host.sess;
    hostWs.serializeAttachment({ ...host, state: 'open', sess });
    ws.serializeAttachment({ ...a, state: 'open', host: false, keep: host.keep, port, sess });
    const t = now();
    const peer = this.env.DB.prepare('INSERT OR IGNORE INTO nc_peers (session_id, user_id, ip, joined_at) VALUES (?, ?, ?, ?)');
    try {
      await this.env.DB.batch([
        ...(isNew ? [this.env.DB.prepare('INSERT INTO nc_sessions (id, host_id, host_ip, port, created_at) VALUES (?, ?, ?, ?, ?)').bind(sess, host.uid, host.ip, port, t), peer.bind(sess, host.uid, host.ip, t)] : []),
        peer.bind(sess, a.uid, a.ip, t),
      ]);
    } catch (e) {
      console.error('netcat open', e?.message || e);
      this.send(ws, { t: 'err', code: 'server' });
      await this.leave(ws, 'reset');
      return;
    }
    const others = this.members(sess, ws);
    if (!others.length || ws.deserializeAttachment()?.sess !== sess) return; // someone hung up meanwhile
    this.send(ws, { t: 'open', ip, port, keep: !!host.keep, peers: others.map(([, x]) => ({ name: x.name, ip: x.ip })) });
    const from = 32768 + crypto.getRandomValues(new Uint16Array(1))[0] % 28000;
    for (const [o] of others) this.send(o, { t: 'joined', name: a.name, ip: a.ip, from });
  }

  message(ws, a, m) {
    if (a.state !== 'open' || !a.sess) return this.send(ws, { t: 'err', code: 'nobody', cid: m.cid });
    // eslint-disable-next-line no-control-regex
    const text = String(m.text || '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim();
    if (!text) return;
    if (text.length > MAX_TEXT) return this.send(ws, { t: 'err', code: 'long', cid: m.cid });
    if (this.limited('m:' + a.uid, 15, 10000)) return this.send(ws, { t: 'err', code: 'slow', cid: m.cid });
    const job = (this.queues.get(a.sess) || Promise.resolve()).then(async () => {
      let id;
      try {
        const r = await this.env.DB.prepare('INSERT INTO nc_messages (session_id, user_id, ip, body, created_at) VALUES (?, ?, ?, ?, ?)').bind(a.sess, a.uid, a.ip, text, now()).run();
        id = r.meta.last_row_id;
      } catch (e) {
        console.error('netcat save', e?.message || e);
        return this.send(ws, { t: 'err', code: 'server', cid: m.cid });
      }
      this.send(ws, { t: 'sent', id, cid: m.cid });
      for (const [o] of this.members(a.sess, ws)) this.send(o, { t: 'msg', id, name: a.name, ip: a.ip, text });
    });
    this.queues.set(a.sess, job);
    return job.finally(() => { if (this.queues.get(a.sess) === job) this.queues.delete(a.sess); });
  }

  /** This side hangs up. why: 'closed' (they left) | 'reset' (an admin cut it) */
  async leave(ws, why) {
    const a = ws.deserializeAttachment();
    if (!a || a.state === 'idle' || a.state === 'here') return;
    const idle = x => ({ uid: x.uid, name: x.name, ip: x.ip, state: 'idle' });
    ws.serializeAttachment(idle(a));
    if (!a.sess) return;
    const others = this.members(a.sess, ws);
    const over = a.host || !a.keep;
    for (const [o, x] of others) {
      if (over) {
        o.serializeAttachment(idle(x));
        this.send(o, { t: 'closed', why, name: a.name, ip: a.ip });
      } else {
        this.send(o, { t: 'left', name: a.name, ip: a.ip });
        if (others.length === 1) o.serializeAttachment({ ...x, state: 'listen' }); // the room is empty: it waits again
      }
    }
    if (over) await this.env.DB.prepare('UPDATE nc_sessions SET ended_at = ? WHERE id = ? AND ended_at IS NULL').bind(now(), a.sess).run();
  }

  async webSocketClose(ws, code) {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* closed */ }
    await this.leave(ws, 'closed');
  }

  async webSocketError(ws) { await this.leave(ws, 'closed'); }
}
