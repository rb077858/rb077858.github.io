// The members terminal, end to end: fixed IPs, netcat over real WebSockets, reports with an email, blocks, the dashboard.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Miniflare } from 'miniflare';

const BASE = 'https://login.reembir.com';
const SITE = 'https://reembir.com';
const mails = [];
let mf, db;
const hash = t => crypto.createHash('sha256').update(t).digest('base64url');
const t0 = Math.floor(Date.now() / 1000);
const wait = ms => new Promise(r => setTimeout(r, ms));

before(async () => {
  mf = new Miniflare({
    modules: true, scriptPath: 'index.js', modulesRoot: '.', rootPath: process.env.SSO_DIST || '/tmp/ssodist',
    compatibilityDate: '2025-09-01', d1Databases: ['DB'], durableObjects: { NET: { className: 'NetHub', useSQLite: true } },
    bindings: { ADMIN_EMAILS: 'boss@x.com', RESEND_API_KEY: 'rk', MAIL_FROM: 'reem.bi <a@reembir.com>', CHAT_SERVICE_KEY: 'svc' },
    serviceBindings: { ASSETS: () => new Response('asset'), CHAT: () => new Response('{}') },
    outboundService: async req => { if (req.url.includes('resend')) mails.push(await req.json()); return Response.json({ id: 'm' }); },
  });
  db = await mf.getD1Database('DB');
  const schema = fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  for (const s of schema.split(';').map(x => x.trim()).filter(Boolean)) await db.prepare(s).run();
  await db.prepare("INSERT OR REPLACE INTO sites (id, name, url, redirect_uris, access_mode, created_at) VALUES ('reembir', 'reem.bi', ?, ?, 'open', ?)").bind(SITE + '/', JSON.stringify([SITE + '/']), t0).run();
  for (const id of ['admin', 'dana', 'yoni', 'eve', 'gil']) {
    await db.prepare('INSERT INTO users (id, email, name, created_at, email_verified) VALUES (?, ?, ?, ?, 1)').bind(id, id === 'admin' ? 'boss@x.com' : id + '@x.com', id, t0).run();
    await db.prepare("INSERT INTO sessions (id, user_id, client_id, created_at, expires_at) VALUES (?, ?, 'reembir', ?, ?)").bind(hash('site-' + id), id, t0, t0 + 86400).run();
    await db.prepare("INSERT INTO access (user_id, site_id, status, created_at) VALUES (?, 'reembir', 'active', ?)").bind(id, t0).run();
  }
  await db.prepare("INSERT INTO sessions (id, user_id, client_id, created_at, expires_at) VALUES (?, 'admin', NULL, ?, ?)").bind(hash('adm'), t0, t0 + 86400).run();
  await mf.dispatchFetch(BASE + '/api/config');
});
after(() => mf?.dispose());

const call = async (path, opt) => { const r = await mf.dispatchFetch(BASE + path, opt); return { status: r.status, data: await r.json(), headers: r.headers }; };
const site = (id, path, body) => call(path, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer site-' + id, 'content-type': 'application/json', origin: SITE }, body: body && JSON.stringify(body) });
const admin = (path, body, method) => call(path, { method: method || (body ? 'POST' : 'GET'), headers: { cookie: 'sso_session=adm', 'content-type': 'application/json', origin: BASE }, body: body && JSON.stringify(body) });
const ip = async id => (await site(id, '/api/term/me')).data.ip;

async function nc(id) {
  const t = await site(id, '/api/nc/ticket', {});
  assert.equal(t.status, 200, JSON.stringify(t.data));
  const r = await mf.dispatchFetch(BASE + '/api/nc/ws?ticket=' + t.data.ticket, { headers: { upgrade: 'websocket', origin: SITE } });
  assert.equal(r.status, 101);
  const ws = r.webSocket;
  const got = [];
  ws.accept();
  ws.addEventListener('message', e => got.push(JSON.parse(e.data)));
  return {
    ws, got, ticket: t.data.ticket, send: d => ws.send(JSON.stringify(d)),
    async next(type) {
      for (let i = 0; i < 150; i++) { const k = got.findIndex(m => m.t === type); if (k >= 0) return got.splice(k, 1)[0]; await wait(20); }
      throw new Error(`no "${type}", got ${JSON.stringify(got)}`);
    },
  };
}

test('everyone has one fixed address', async () => {
  const a = await ip('dana');
  assert.match(a, /^10\.\d+\.\d+\.\d+$/);
  assert.equal(await ip('dana'), a);
  assert.notEqual(await ip('yoni'), a);
  assert.equal((await call('/api/term/me', { headers: { origin: SITE } })).status, 401);
  assert.ok(Math.abs((await site('dana', '/api/term/time')).data.now - Date.now()) < 5000);
  const pre = await mf.dispatchFetch(BASE + '/api/term/report', { method: 'OPTIONS', headers: { origin: SITE, 'access-control-request-method': 'POST' } });
  assert.equal(pre.headers.get('access-control-allow-origin'), SITE);
});

test('netcat: listen, connect, talk both ways, hang up', async () => {
  const [da, yo] = [await ip('dana'), await ip('yoni')];
  const d = await nc('dana'), y = await nc('yoni');
  y.send({ t: 'connect', ip: da, port: 4444 });
  assert.equal((await y.next('err')).code, 'refused');
  y.send({ t: 'connect', ip: '10.0.0.255', port: 4444 });
  assert.equal((await y.next('err')).code, 'no_route');
  d.send({ t: 'listen', port: 4444 });
  assert.equal((await d.next('listening')).ip, da);
  const d2 = await nc('dana');
  d2.send({ t: 'listen', port: 4444 });
  assert.equal((await d2.next('err')).code, 'in_use');
  y.send({ t: 'scan', ip: da });
  assert.deepEqual((await y.next('scan')).ports, [4444]);
  y.send({ t: 'connect', ip: da, port: 4444 });
  assert.equal((await y.next('open')).peers[0].name, 'dana');
  assert.equal((await d.next('joined')).ip, yo);
  const e = await nc('eve');
  e.send({ t: 'connect', ip: da, port: 4444 });
  assert.equal((await e.next('err')).code, 'refused', 'a plain listener takes one');
  for (let i = 1; i <= 5; i++) y.send({ t: 'msg', text: 'm' + i, cid: String(i) });
  await wait(300);
  assert.deepEqual(d.got.filter(m => m.t === 'msg').map(m => m.text), ['m1', 'm2', 'm3', 'm4', 'm5'], 'in order');
  d.send({ t: 'msg', text: 'שלום\u202e', cid: 'a' });
  assert.equal((await y.next('msg')).text, 'שלום');
  assert.equal(e.got.length, 0, 'others hear nothing');
  y.ws.close(1000);
  assert.equal((await d.next('closed')).name, 'yoni');
  y.send && d.send({ t: 'listen', port: 4444 });
  await d.next('listening');
  for (const s of [d, d2, e]) s.ws.close(1000);
  const again = await mf.dispatchFetch(BASE + '/api/nc/ws?ticket=' + d.ticket, { headers: { upgrade: 'websocket' } });
  assert.equal(again.status, 401, 'a ticket works once');
});

test('a room (-k): several members, and it goes on when one leaves', async () => {
  const da = await ip('dana');
  const [d, y, e] = [await nc('dana'), await nc('yoni'), await nc('eve')];
  d.send({ t: 'listen', port: 80, keep: true });
  await d.next('listening');
  y.send({ t: 'connect', ip: da, port: 80 });
  await y.next('open');
  e.send({ t: 'connect', ip: da, port: 80 });
  assert.equal((await e.next('open')).peers.length, 2);
  await y.next('joined');
  e.send({ t: 'msg', text: 'hi all' });
  assert.equal((await y.next('msg')).text, 'hi all');
  assert.equal((await d.next('msg')).text, 'hi all');
  y.ws.close(1000);
  assert.equal((await d.next('left')).name, 'yoni');
  e.ws.close(1000);
  await d.next('left');
  const y2 = await nc('yoni');
  y2.send({ t: 'connect', ip: da, port: 80 });
  await y2.next('open');
  d.ws.close(1000);
  await y2.next('closed');
  y2.ws.close(1000);
});

test('a report: only by who saw it, once, with an email; then delete and block', async () => {
  const da = await ip('dana');
  let d = await nc('dana'), y = await nc('yoni');
  d.send({ t: 'listen', port: 1337 });
  await d.next('listening');
  y.send({ t: 'connect', ip: da, port: 1337 });
  await y.next('open');
  y.send({ t: 'msg', text: 'something <b>nasty</b>', cid: '1' });
  const { id } = await d.next('msg');
  assert.equal((await site('eve', '/api/term/report', { target: 'n' + id })).status, 404, 'not someone who was not there');
  assert.equal((await site('yoni', '/api/term/report', { target: 'n' + id })).status, 400, 'not on yourself');
  assert.equal((await site('dana', '/api/term/report', { target: 'n' + id, reason: 'rude' })).status, 200);
  assert.equal((await site('dana', '/api/term/report', { target: 'n' + id })).data.again, true);
  assert.equal(mails.length, 1);
  assert.deepEqual([mails[0].to].flat(), ['boss@x.com']);
  assert.match(mails[0].html, /nasty/);
  assert.doesNotMatch(mails[0].html, /<b>nasty/);
  assert.match(mails[0].html, /rude/);

  assert.equal((await site('dana', '/api/admin/terminal')).status >= 400, true, 'members have no dashboard');
  let v = (await admin('/api/admin/terminal')).data;
  assert.equal(v.reports[0].offender_email, 'yoni@x.com');
  assert.equal(v.messages[0].body, 'something <b>nasty</b>');
  v = (await admin(`/api/admin/terminal/nc/${id}`, null, 'DELETE')).data;
  assert.equal(v.messages.some(m => m.id === id), false);
  assert.equal(v.reports[0].status, 'closed');
  assert.equal(v.reports[0].message, 'something <b>nasty</b>', 'the report keeps what was said');

  // The report hung up on both. In a new conversation: a deleted message leaves the screen, and a block cuts it.
  [d, y] = [await nc('dana'), await nc('yoni')];
  d.send({ t: 'listen', port: 1337 }); await d.next('listening');
  y.send({ t: 'connect', ip: da, port: 1337 }); await y.next('open');
  y.send({ t: 'msg', text: 'more', cid: '2' });
  const more = await d.next('msg');
  await admin(`/api/admin/terminal/nc/${more.id}`, null, 'DELETE');
  assert.equal((await d.next('del')).id, more.id);

  await admin('/api/admin/terminal/users/yoni', { action: 'block', reason: 'nasty' });
  assert.equal((await y.next('kick')).reason, 'blocked');
  await d.next('closed');
  assert.equal((await site('yoni', '/api/nc/ticket', {})).status, 403);
  assert.equal((await site('yoni', '/api/wall', { message: 'x' })).status, 403);
  assert.equal((await site('yoni', '/api/wall')).status, 200, 'reading is still fine');
  await admin('/api/admin/terminal/users/yoni', { action: 'unblock' });
  assert.equal((await site('yoni', '/api/wall', { message: 'sorry' })).status, 200);
  d.ws.close(1000);
});

test('the wall: numbers and addresses, a report, deleting', async () => {
  const m = (await site('dana', '/api/wall')).data.messages[0];
  assert.equal(m.ip, await ip('yoni'));
  assert.equal((await site('dana', '/api/term/report', { target: 'w' + m.id, reason: 'spam' })).status, 200);
  assert.equal(mails.length, 2);
  const v = (await admin(`/api/admin/terminal/wall/${m.id}`, null, 'DELETE')).data;
  assert.equal(v.wall.length, 0);
});

test('another address: by the admin, and by a support agent through the chat’s service', async () => {
  const before = await ip('gil');
  const g = await nc('gil');
  const taken = await admin('/api/admin/terminal/users/gil', { action: 'ip', ip: await ip('dana') });
  assert.equal(taken.status, 409);
  assert.equal((await admin('/api/admin/terminal/users/gil', { action: 'ip', ip: '8.8.8.8' })).status, 400);
  assert.equal((await admin('/api/admin/terminal/users/gil', { action: 'ip', ip: '10.13.37.1' })).status, 200);
  assert.equal(await ip('gil'), '10.13.37.1');
  assert.equal((await g.next('kick')).ip, '10.13.37.1');
  const svc = (body, key = 'svc') => call('/api/service/ip', { method: 'POST', headers: { 'x-service-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await svc({ user_id: 'gil' }, 'no')).status, 401);
  const r = await svc({ user_id: 'gil', by: 'מיכל' });
  assert.equal(r.data.result.old_ip, '10.13.37.1');
  assert.equal(await ip('gil'), r.data.result.ip);
  assert.notEqual(before, r.data.result.ip);
});

test('files: folders, writing, moving, deleting, private, and a small quota', async () => {
  const fs = (id, body) => site(id, '/api/term/fs', body);
  assert.equal((await fs('gil', { op: 'write', path: '/notes/a.txt', body: 'x' })).status, 404, 'no folder yet');
  assert.equal((await fs('gil', { op: 'mkdir', path: '/notes' })).status, 200);
  assert.equal((await fs('gil', { op: 'mkdir', path: '/notes' })).status, 400);
  let r = await fs('gil', { op: 'write', path: '/notes/a.txt', body: 'שלום' });
  assert.equal(r.data.used, 8);
  r = await fs('gil', { op: 'write', path: '/notes/a.txt', body: 'hi' });
  assert.equal(r.data.used, 2, 'replaced, not added');
  assert.equal((await fs('eve')).data.files.length, 0, 'only their own');
  assert.equal((await fs('gil', { op: 'mv', path: '/notes', to: '/notes/deep' })).status, 400);
  r = await fs('gil', { op: 'mv', path: '/notes', to: '/n2' });
  assert.deepEqual(r.data.files.map(f => f.path), ['/n2', '/n2/a.txt']);
  for (const path of ['/../x', '', '/a\u0000b']) assert.equal((await fs('gil', { op: 'write', path, body: '' })).status, 400, path);
  assert.equal((await fs('gil', { op: 'write', path: '/big', body: 'x'.repeat(16385) })).status, 400);
  for (let i = 0; i < 4; i++) r = await fs('gil', { op: 'write', path: '/f' + i, body: 'x'.repeat(16384) });
  assert.match(r.data.message, /quota/);
  r = await fs('gil', { op: 'rm', path: '/n2' });
  assert.deepEqual(r.data.files.map(f => f.path), ['/f0', '/f1', '/f2']);
});

test('a report hangs up on both, without telling the other side why; a room goes on for the rest', async () => {
  const d = await nc('dana'), y = await nc('yoni'), e = await nc('gil');
  d.send({ t: 'listen', port: 88, keep: true }); await d.next('listening');
  for (const x of [y, e]) { x.send({ t: 'connect', ip: await ip('dana'), port: 88 }); await x.next('open'); }
  y.send({ t: 'msg', text: 'rude', cid: 'a' });
  const m = await e.next('msg'); await d.next('msg');
  assert.equal((await site('gil', '/api/term/report', { target: 'n' + m.id })).status, 200);
  assert.equal((await e.next('kick')).reason, 'reported');
  assert.equal((await y.next('kick')).reason, 'reset');
  assert.equal((await d.next('left')).t, 'left');
  // Two people: the whole conversation is over.
  const y2 = await nc('yoni');
  y2.send({ t: 'connect', ip: await ip('dana'), port: 88 }); await y2.next('open');
  y2.send({ t: 'msg', text: 'again', cid: 'b' });
  const m2 = await d.next('msg');
  assert.equal((await site('dana', '/api/term/report', { target: 'n' + m2.id })).status, 200);
  assert.equal((await d.next('kick')).reason, 'reported');
  assert.equal((await y2.next('kick')).reason, 'reset');
});

test('the admin deletes a report, and a whole netcat while it is going on', async () => {
  const e = await nc('dana'), y = await nc('yoni');
  y.send({ t: 'listen', port: 77 }); await y.next('listening');
  e.send({ t: 'connect', ip: await ip('yoni'), port: 77 }); await e.next('open');
  e.send({ t: 'msg', text: 'to be deleted', cid: 'a' });
  const m = await y.next('msg');
  await db.prepare("INSERT INTO term_reports (kind, target_id, session_id, reporter_id, offender_id, message, created_at) SELECT 'nc', id, session_id, 'yoni', user_id, body, ? FROM nc_messages WHERE id = ?").bind(t0, m.id).run();
  let d = (await admin('/api/admin/terminal')).data;
  const sess = d.messages.find(x => x.id === m.id).session_id, rep = d.reports.find(x => x.target_id === m.id && x.kind === 'nc');
  const open = await mf.dispatchFetch(BASE + '/api/admin/terminal/sessions/' + sess, { method: 'DELETE', headers: { authorization: 'Bearer site-dana', origin: BASE } });
  assert.equal(open.status, 401, 'only the admin');
  d = (await admin('/api/admin/terminal/sessions/' + sess, null, 'DELETE')).data;
  assert.equal(d.messages.filter(x => x.session_id === sess).length, 0);
  assert.equal(d.peers.filter(x => x.session_id === sess).length, 0);
  assert.equal(d.reports.find(x => x.id === rep.id).status, 'closed', 'the report stays, handled');
  assert.equal((await e.next('kick')).reason, 'deleted');
  assert.equal((await y.next('kick')).reason, 'deleted');
  d = (await admin('/api/admin/terminal/reports/' + rep.id, null, 'DELETE')).data;
  assert.ok(!d.reports.some(x => x.id === rep.id));
});

test('admin in the terminal: password, only admins, and the root token is needed for every command', async () => {
  const enc = b => Buffer.from(b).toString('base64url');
  const salt = crypto.randomBytes(16), pass = 'Correct-horse-9';
  const h = `pbkdf2$100000$${enc(salt)}$${enc(crypto.pbkdf2Sync(pass, salt, 100000, 32, 'sha256'))}`;
  await db.prepare("UPDATE users SET password_hash = ? WHERE id IN ('admin', 'gil')").bind(h).run();
  const login = (body, headers = {}) => call('/api/term/admin', { method: 'POST', headers: { 'content-type': 'application/json', origin: SITE, ...headers }, body: JSON.stringify(body) });
  const wrong = await login({ email: 'boss@x.com', password: 'nope' });
  const mortal = await login({ email: 'gil@x.com', password: pass });
  assert.deepEqual([wrong.status, wrong.data], [mortal.status, mortal.data], 'the same answer: no hint which it was');
  assert.equal(wrong.status, 401);
  assert.equal((await login({ email: 'boss@x.com', password: pass }, { origin: 'https://evil.com' })).status, 403);

  const r = await login({ email: 'Boss@x.com ', password: pass });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.session, undefined, 'nobody is signed in on the site by this');
  assert.equal(r.data.name, 'admin');

  const root = (op, args, key = r.data.root) => call('/api/term/root', { method: 'POST', headers: { authorization: 'Bearer site-dana', 'content-type': 'application/json', origin: SITE }, body: JSON.stringify({ root: key, op, ...args }) });
  assert.equal((await root('who', {}, '')).status, 401);
  assert.equal((await call('/api/term/root', { method: 'POST', headers: { authorization: 'Bearer site-admin', 'content-type': 'application/json', origin: SITE }, body: JSON.stringify({ op: 'who' }) })).status, 401, 'an admin signed in on the site is not root');
  assert.equal((await root('constructor')).status, 400);

  const g = await nc('gil');
  g.send({ t: 'here' });
  await wait(100);
  assert.ok((await root('who')).data.online.some(p => p.uid === 'gil'));
  assert.equal((await root('shout', { text: 'שלום לכולם' })).data.n, 1);
  assert.equal((await g.next('shout')).text, 'שלום לכולם');
  assert.equal((await root('finger', { who: 'gil@x.com' })).data.online, true);
  assert.equal((await root('setip', { who: 'gil@x.com', ip: '10.77.77.77' })).data.ip, '10.77.77.77');
  assert.equal((await root('setip', { who: 'gil@x.com', ip: '8.8.8.8' })).status, 400);
  assert.equal((await root('block', { who: '10.77.77.77', reason: 'spam' })).status, 200);
  assert.equal((await site('gil', '/api/wall', { message: 'hi' })).status, 403);
  assert.equal((await root('block', { who: 'boss@x.com' })).status, 400, 'not yourself');
  assert.equal((await root('unblock', { who: 'gil' })).status, 200);
  assert.equal((await site('gil', '/api/wall', { message: 'delete me' })).status, 200);
  const w = await db.prepare("SELECT id FROM wall WHERE message = 'delete me'").first();
  assert.equal((await root('del', { id: 'w' + w.id })).status, 200);
  assert.equal((await root('del', { id: 'w' + w.id })).status, 404);
  assert.equal((await root('del', { id: 'r999' })).status, 404);
  assert.equal((await root('del', { id: 'n99999', all: true })).status, 404);
  for (const op of ['users', 'reports', 'log', 'stats']) assert.equal((await root(op)).status, 200, op);
  assert.equal((await root('exit')).status, 200);
  assert.equal((await root('who')).status, 401, 'over');
  for (let i = 0; i < 6; i++) await login({ email: 'boss@x.com', password: 'guess' + i });
  assert.equal((await login({ email: 'boss@x.com', password: pass })).status, 429);
});

test('deleting a user takes their messages and address too', async () => {
  const r = await admin('/api/admin/users/yoni', null, 'DELETE');
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM nc_messages WHERE user_id = 'yoni'").first()).n, 0);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM term_users WHERE user_id = 'yoni'").first()).n, 0);
});
