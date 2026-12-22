// The members terminal on reembir.com: a fixed (made-up) IP per user, netcat between users, reports and blocks.
//
//   term_users     one row per user: their IP inside 10.0.0.0/8 (not a real address), and whether they are blocked
//   nc_sessions    a netcat connection: who listened, on which port, when
//   nc_peers       who took part in it
//   nc_messages    what was said (kept 90 days, only the admin sees it; the terminal says so when connecting)
//   term_reports   a user's report on a wall message or a netcat message, with a copy of it
//
// The live part (who listens where, passing messages) is the NetHub Durable Object, netcat.js.
// Texts that go to the terminal are in English, like the terminal; the dashboard's are in Hebrew.
import { HttpError, json, readJson, now, rateLimit } from './lib.js';
import { sendNotice } from './mail.js';

const KEEP_DAYS = 90;

let ready = false;
export async function ensureTerminalSchema(env) {
  if (ready) return;
  await env.DB.batch([
    `CREATE TABLE IF NOT EXISTS term_users (
      user_id TEXT PRIMARY KEY, ip TEXT NOT NULL UNIQUE, blocked_at INTEGER, blocked_reason TEXT NOT NULL DEFAULT '',
      ip_changed_at INTEGER, ip_changed_by TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS nc_sessions (
      id TEXT PRIMARY KEY, host_id TEXT NOT NULL, host_ip TEXT NOT NULL, port INTEGER NOT NULL, created_at INTEGER NOT NULL, ended_at INTEGER)`,
    `CREATE TABLE IF NOT EXISTS nc_peers (
      session_id TEXT NOT NULL, user_id TEXT NOT NULL, ip TEXT NOT NULL, joined_at INTEGER NOT NULL, PRIMARY KEY (session_id, user_id))`,
    `CREATE TABLE IF NOT EXISTS nc_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, user_id TEXT NOT NULL, ip TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL)`,
    'CREATE INDEX IF NOT EXISTS nc_messages_session ON nc_messages(session_id, id)',
    `CREATE TABLE IF NOT EXISTS term_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, target_id INTEGER NOT NULL, session_id TEXT, reporter_id TEXT NOT NULL,
      offender_id TEXT NOT NULL, message TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open',
      created_at INTEGER NOT NULL, closed_at INTEGER, UNIQUE (kind, target_id, reporter_id))`,
  ].map(sql => env.DB.prepare(sql)));
  ready = true;
}

// ---------- IP addresses ----------

const rnd = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const randomIp = () => `10.${rnd(256)}.${rnd(256)}.${1 + rnd(254)}`;

export function parseIp(v) {
  const s = String(v || '').trim();
  const m = s.match(/^10\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const [a, b, c] = m.slice(1).map(Number);
  return a < 256 && b < 256 && c > 0 && c < 255 ? `10.${a}.${b}.${c}` : null;
}

const termUser = (env, userId) => env.DB.prepare('SELECT * FROM term_users WHERE user_id = ?').bind(userId).first();

/** The user's terminal row. The IP is picked once and stays (only an admin or a support agent can change it). */
export async function ensureTermUser(env, userId) {
  await ensureTerminalSchema(env);
  for (let i = 0; i < 8; i++) {
    const row = await termUser(env, userId);
    if (row) return row;
    // An address that is taken is ignored, and another one is tried.
    await env.DB.prepare('INSERT OR IGNORE INTO term_users (user_id, ip, created_at) VALUES (?, ?, ?)').bind(userId, randomIp(), now()).run();
  }
  throw new HttpError(500, 'server_error', 'could not assign an address, try again');
}

/** A new address: the one asked for, or a random one. The user's open netcat connections drop. */
export async function changeIp(env, userId, { ip: wanted, by = '' } = {}) {
  const row = await ensureTermUser(env, userId);
  let ip = null;
  if (wanted) {
    ip = parseIp(wanted);
    if (!ip) throw new HttpError(400, 'bad_ip', 'כתובת לא תקינה. צריך כתובת בתוך 10.0.0.0/8, למשל 10.13.37.1');
    if (ip === row.ip) return { ip, old_ip: row.ip };
    if (await env.DB.prepare('SELECT 1 FROM term_users WHERE ip = ?').bind(ip).first()) throw new HttpError(409, 'ip_taken', 'הכתובת הזו כבר שייכת למשתמש אחר');
  }
  for (let i = 0; i < 8; i++) {
    const next = ip || randomIp();
    try {
      await env.DB.prepare('UPDATE term_users SET ip = ?, ip_changed_at = ?, ip_changed_by = ? WHERE user_id = ?').bind(next, now(), String(by).slice(0, 80), userId).run();
      await hub(env, '/kick', { uid: userId, reason: 'ip', ip: next });
      return { ip: next, old_ip: row.ip };
    } catch (e) {
      if (!/UNIQUE/i.test(String(e?.message || e))) throw e;
      if (ip) throw new HttpError(409, 'ip_taken', 'הכתובת הזו כבר שייכת למשתמש אחר');
    }
  }
  throw new HttpError(500, 'server_error', 'לא הצלחנו לבחור כתובת, נסו שוב');
}

/** The IPs of some users, without giving one to whoever has none yet: { userId: ip } */
export async function ipOf(env, userId) {
  await ensureTerminalSchema(env);
  return (await termUser(env, userId))?.ip || null;
}

export function assertNotBlocked(row) {
  if (row.blocked_at) throw new HttpError(403, 'terminal_blocked', `you are blocked from posting here${row.blocked_reason ? ` (${row.blocked_reason})` : ''}. type "support" to talk to us`);
}

// ---------- the Durable Object ----------

const stub = env => env.NET.get(env.NET.idFromName('main'));

export async function hub(env, path, body) {
  if (!env.NET) return null;
  try {
    const res = await stub(env).fetch('https://net' + path, { method: 'POST', body: JSON.stringify(body) });
    return res.ok ? await res.json() : null;
  } catch (e) {
    console.error('net hub', path, e?.message || e);
    return null;
  }
}

// ---------- the terminal's API (site token) ----------

export async function me(request, env, h) {
  const session = await h.requireSiteSession(request, env);
  const row = await ensureTermUser(env, session.id);
  return json({ ip: row.ip, blocked: !!row.blocked_at, reason: row.blocked_reason });
}

/** A one-time ticket for the WebSocket (a browser can't send the token in a header there, and it shouldn't be in a URL). */
export async function ticket(request, env, h) {
  const session = await h.requireSiteSession(request, env);
  const row = await ensureTermUser(env, session.id);
  assertNotBlocked(row);
  await rateLimit(env, `nc:${session.id}`, 60, 600);
  const r = await hub(env, '/ticket', { uid: session.id, name: session.name || session.email.split('@')[0], ip: row.ip });
  if (!r) throw new HttpError(503, 'net_down', 'the network is down, try again in a minute');
  return json({ ticket: r.ticket, ip: row.ip });
}

export async function socket(request, env) {
  if (request.headers.get('upgrade') !== 'websocket') throw new HttpError(426, 'upgrade_required', 'websocket only');
  return stub(env).fetch(request);
}

/** POST { target: 'w12' (wall) | 'n34' (netcat), reason } */
export async function report(request, env, h) {
  const session = await h.requireSiteSession(request, env);
  assertNotBlocked(await ensureTermUser(env, session.id));
  const b = await readJson(request);
  const m = String(b.target || '').trim().toLowerCase().match(/^([wn])(\d{1,12})$/);
  if (!m) throw new HttpError(400, 'bad_target', 'which message? e.g. report w12 spam');
  const kind = m[1] === 'w' ? 'wall' : 'nc';
  const id = Number(m[2]);
  const reason = String(b.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const msg = kind === 'wall'
    ? await env.DB.prepare('SELECT id, user_id, message AS body, NULL AS session_id FROM wall WHERE id = ? AND site_id = ?').bind(id, session.client_id).first()
    // Only someone who was in the conversation can report it (or learn that it exists).
    : await env.DB.prepare('SELECT m.id, m.user_id, m.body, m.session_id FROM nc_messages m JOIN nc_peers p ON p.session_id = m.session_id AND p.user_id = ? WHERE m.id = ?').bind(session.id, id).first();
  if (!msg) throw new HttpError(404, 'not_found', `no such message: ${m[0]}`);
  if (msg.user_id === session.id) throw new HttpError(400, 'own', 'that is your own message');
  await rateLimit(env, `report:${session.id}`, 10, 3600);
  const ins = await env.DB.prepare(
    `INSERT OR IGNORE INTO term_reports (kind, target_id, session_id, reporter_id, offender_id, message, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(kind, id, msg.session_id, session.id, msg.user_id, msg.body, reason, now()).run();
  // Both hang up. The other side is not told why. (In a room, the others go on, unless it was the host.)
  if (kind === 'nc') await hub(env, '/end', { sess: msg.session_id, reasons: { [session.id]: 'reported', [msg.user_id]: 'reset' } });
  if (!ins.meta.changes) return json({ ok: true, again: true });
  // The report is saved: a mail that fails must not lose it.
  try { await mailReport(env, { kind, id, msg, reason, reporter: session }); } catch (e) { console.error('report mail', e?.message || e); }
  return json({ ok: true });
}

async function mailReport(env, { kind, id, msg, reason, reporter }) {
  const to = [...new Set(String(env.REPORT_EMAILS || env.ADMIN_EMAILS || env.PRIMARY_ADMIN || 'admin@reembir.com').split(',').map(e => e.trim().toLowerCase()).filter(Boolean))];
  const who = await env.DB.prepare('SELECT u.name, u.email, t.ip FROM users u LEFT JOIN term_users t ON t.user_id = u.id WHERE u.id = ?').bind(msg.user_id).first();
  const link = `${(env.PUBLIC_URL || 'https://login.reembir.com').replace(/\/+$/, '')}/admin#wall`;
  for (const addr of to) {
    await sendNotice(env, addr, `🚩 דיווח על הודעה ${kind === 'wall' ? 'בקיר' : 'ב-netcat'}`, {
      title: `דיווח על הודעה ${kind === 'wall' ? 'בקיר' : 'ב-netcat'}`,
      intro: `"${msg.body}"`,
      rows: [
        ['מי כתב', `${who?.name || ''} (${who?.email || msg.user_id})`], ['כתובת IP', who?.ip || '—'],
        ['מי דיווח', `${reporter.name || ''} (${reporter.email})`], ['סיבה', reason || 'לא צוינה'], ['מספר הודעה', `${kind === 'wall' ? 'w' : 'n'}${id}`],
      ],
      button: 'לטיפול בדיווח', link,
    });
  }
}

// ---------- dashboard ----------

export async function adminView(env) {
  await ensureTerminalSchema(env);
  const person = p => `${p}.name AS ${p}_name, ${p}.email AS ${p}_email`;
  const [reports, wall, messages, peers, users] = await env.DB.batch([
    env.DB.prepare(
      `SELECT r.*, ${person('offender')}, ${person('reporter')}, t.ip AS offender_ip, t.blocked_at AS offender_blocked,
       CASE r.kind WHEN 'wall' THEN EXISTS (SELECT 1 FROM wall w WHERE w.id = r.target_id) ELSE EXISTS (SELECT 1 FROM nc_messages m WHERE m.id = r.target_id) END AS still_there
       FROM term_reports r LEFT JOIN users offender ON offender.id = r.offender_id LEFT JOIN users reporter ON reporter.id = r.reporter_id
       LEFT JOIN term_users t ON t.user_id = r.offender_id ORDER BY (r.status = 'open') DESC, r.id DESC LIMIT 200`),
    env.DB.prepare(
      `SELECT w.id, w.site_id, w.user_id, w.message, w.created_at, u.name, u.email, t.ip, t.blocked_at AS blocked
       FROM wall w JOIN users u ON u.id = w.user_id LEFT JOIN term_users t ON t.user_id = w.user_id ORDER BY w.id DESC LIMIT 200`),
    env.DB.prepare(
      `SELECT m.id, m.session_id, m.user_id, m.ip, m.body, m.created_at, u.name, u.email, t.blocked_at AS blocked, s.port, s.host_ip, s.created_at AS started_at, s.ended_at
       FROM nc_messages m LEFT JOIN users u ON u.id = m.user_id LEFT JOIN term_users t ON t.user_id = m.user_id LEFT JOIN nc_sessions s ON s.id = m.session_id
       ORDER BY m.id DESC LIMIT 500`),
    env.DB.prepare(
      `SELECT p.session_id, p.user_id, p.ip, u.name, u.email FROM nc_peers p LEFT JOIN users u ON u.id = p.user_id
       WHERE p.session_id IN (SELECT session_id FROM nc_messages ORDER BY id DESC LIMIT 500)`),
    env.DB.prepare(
      `SELECT t.*, u.name, u.email, (SELECT COUNT(*) FROM term_reports r WHERE r.offender_id = t.user_id) AS reports
       FROM term_users t JOIN users u ON u.id = t.user_id ORDER BY (t.blocked_at IS NOT NULL) DESC, t.created_at DESC LIMIT 1000`),
  ]);
  return { reports: reports.results, wall: wall.results, messages: messages.results, peers: peers.results, users: users.results, keep_days: KEEP_DAYS };
}

export async function adminGet(request, env, h) {
  await h.requireAdmin(request, env);
  return json(await adminView(env));
}

export async function block(env, adminId, userId, reason) {
  if (userId === adminId) throw new HttpError(400, 'self', 'אי אפשר לחסום את עצמך (you cannot block yourself)');
  await ensureTermUser(env, userId);
  await env.DB.prepare('UPDATE term_users SET blocked_at = ?, blocked_reason = ? WHERE user_id = ?').bind(now(), String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 200), userId).run();
  await hub(env, '/kick', { uid: userId, reason: 'blocked' });
}

export const unblock = (env, userId) => env.DB.prepare("UPDATE term_users SET blocked_at = NULL, blocked_reason = '' WHERE user_id = ?").bind(userId).run();

/** POST { action: 'block' | 'unblock' | 'ip', reason, ip } */
export async function adminUser(request, env, h, userId) {
  const admin = await h.requireAdmin(request, env);
  if (!(await h.getUserById(env, userId))) throw new HttpError(404, 'not_found', 'המשתמש לא נמצא');
  const b = await readJson(request);
  await ensureTermUser(env, userId);
  if (b.action === 'block') {
    await block(env, admin.id, userId, b.reason);
  } else if (b.action === 'unblock') {
    await unblock(env, userId);
  } else if (b.action === 'ip') {
    await changeIp(env, userId, { ip: b.ip, by: admin.email });
  } else throw new HttpError(400, 'bad_action', 'פעולה לא מוכרת');
  return json(await adminView(env));
}

const closeReports = (env, kind, id) => env.DB.prepare("UPDATE term_reports SET status = 'closed', closed_at = ? WHERE kind = ? AND target_id = ? AND status = 'open'").bind(now(), kind, Number(id));

/** Deletes a message (a report's copy of it stays with the report). In an open netcat it disappears from the screens too. */
export async function deleteMessage(env, kind, id) {
  if (kind === 'wall') {
    const [r] = await env.DB.batch([env.DB.prepare('DELETE FROM wall WHERE id = ?').bind(Number(id)), closeReports(env, 'wall', id)]);
    return r.meta.changes > 0;
  } else {
    const m = await env.DB.prepare('SELECT session_id FROM nc_messages WHERE id = ?').bind(Number(id)).first();
    await env.DB.batch([env.DB.prepare('DELETE FROM nc_messages WHERE id = ?').bind(Number(id)), closeReports(env, 'nc', id)]);
    if (m) await hub(env, '/del', { sess: m.session_id, id: Number(id) });
    return !!m;
  }
}

export async function adminDeleteMessage(request, env, h, kind, id) {
  await h.requireAdmin(request, env);
  await ensureTerminalSchema(env);
  await deleteMessage(env, kind, id);
  return json(await adminView(env));
}

/** Deletes a report itself. The message it is about stays. */
export async function deleteReport(env, id) {
  const r = await env.DB.prepare('DELETE FROM term_reports WHERE id = ?').bind(Number(id) || 0).run();
  return r.meta.changes > 0;
}

/** Deletes a whole netcat conversation. If it is still going on, it is cut and wiped from the screens first. */
export async function deleteSession(env, id) {
  await hub(env, '/end', { sess: id });
  const [, msgs, , row] = await env.DB.batch([
    env.DB.prepare("UPDATE term_reports SET status = 'closed', closed_at = ? WHERE kind = 'nc' AND session_id = ? AND status = 'open'").bind(now(), id),
    env.DB.prepare('DELETE FROM nc_messages WHERE session_id = ?').bind(id),
    env.DB.prepare('DELETE FROM nc_peers WHERE session_id = ?').bind(id),
    env.DB.prepare('DELETE FROM nc_sessions WHERE id = ?').bind(id),
  ]);
  return msgs.meta.changes > 0 || row.meta.changes > 0;
}

export async function adminDeleteReport(request, env, h, id) {
  await h.requireAdmin(request, env);
  await ensureTerminalSchema(env);
  await deleteReport(env, id);
  return json(await adminView(env));
}

export async function adminDeleteSession(request, env, h, id) {
  await h.requireAdmin(request, env);
  await ensureTerminalSchema(env);
  await deleteSession(env, id);
  return json(await adminView(env));
}

export async function adminReport(request, env, h, id) {
  await h.requireAdmin(request, env);
  await ensureTerminalSchema(env);
  const open = (await readJson(request)).status === 'open';
  await env.DB.prepare('UPDATE term_reports SET status = ?, closed_at = ? WHERE id = ?').bind(open ? 'open' : 'closed', open ? null : now(), Number(id)).run();
  return json(await adminView(env));
}

/** Everything of a user who is being deleted. */
export async function deleteUser(env, userId) {
  await ensureTerminalSchema(env);
  await hub(env, '/kick', { uid: userId, reason: 'gone' });
  await env.DB.batch([
    env.DB.prepare('DELETE FROM nc_messages WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM nc_peers WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM term_reports WHERE offender_id = ? OR reporter_id = ?').bind(userId, userId),
    env.DB.prepare('DELETE FROM term_users WHERE user_id = ?').bind(userId),
  ]);
}

/** Daily: netcat messages and handled reports older than 90 days go. */
export async function cleanup(env) {
  await ensureTerminalSchema(env);
  const t = now() - KEEP_DAYS * 86400;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM nc_messages WHERE created_at < ?').bind(t),
    env.DB.prepare('DELETE FROM nc_sessions WHERE created_at < ? AND NOT EXISTS (SELECT 1 FROM nc_messages m WHERE m.session_id = nc_sessions.id)').bind(t),
    env.DB.prepare('DELETE FROM nc_peers WHERE NOT EXISTS (SELECT 1 FROM nc_sessions s WHERE s.id = nc_peers.session_id)'),
    env.DB.prepare("DELETE FROM term_reports WHERE status = 'closed' AND closed_at < ?").bind(t),
  ]);
}
