// "admin" in the members terminal of reembir.com: an admin signs in with an email and a password, and gets a root shell.
//
//   POST /api/term/admin { email, password }   → { root, expires_in, open_reports } + the site's sign-in (as /api/token gives)
//                                                when that account is not already the one signed in on the site
//   POST /api/term/root  { root, op, … }       an admin command (needs the site's token of the same user, too)
//
// The root token is kept only in the page's memory, for an hour: the site's own token, which is stored in the browser,
// is never enough for these commands. A wrong password and an account that is no admin get the same answer.
import { HttpError, json, readJson, now, rateLimit, randomToken, sha256, verifyPassword, clientIp } from './lib.js';
import * as terminal from './terminal.js';

const ROOT_TTL = 3600;
const SITE_TTL = 30 * 86400;

let ready = false;
async function ensureSchema(env) {
  await terminal.ensureTerminalSchema(env);
  if (ready) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS term_root (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL)').run();
  ready = true;
}

const openReports = async env => (await env.DB.prepare("SELECT COUNT(*) AS n FROM term_reports WHERE status = 'open'").first()).n;

export async function login(request, env, h) {
  await ensureSchema(env);
  // Only from the site the terminal is on.
  const site = await h.getSite(env, 'reembir');
  if (!site || request.headers.get('origin') !== new URL(site.url).origin) throw new HttpError(403, 'bad_origin', 'not from here');
  const b = await readJson(request);
  const email = String(b.email || '').trim().toLowerCase().slice(0, 200);
  await rateLimit(env, `login:${email}`, 10, 900); // the same count as the login page
  await rateLimit(env, `root:${email}`, 5, 900);
  await rateLimit(env, `root-ip:${clientIp(request)}`, 8, 900);
  const user = await h.getUserByEmail(env, email);
  const ok = !!user && await verifyPassword(String(b.password || ''), user.password_hash);
  if (!ok || user.disabled || !h.isAdmin(env, user)) throw new HttpError(401, 'denied', 'access denied');

  await env.DB.prepare('DELETE FROM term_root WHERE expires_at < ?').bind(now()).run();
  const root = randomToken();
  await env.DB.prepare('INSERT INTO term_root (id, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(root), user.id, now() + ROOT_TTL).run();
  const out = { root, expires_in: ROOT_TTL, open_reports: await openReports(env) };
  // Already signed in on the site with this account: that sign-in stays.
  const current = await h.requireSiteSession(request, env).catch(() => null);
  if (current?.id === user.id && current.client_id === site.id) return json(out);
  const payload = await h.siteUserPayload(env, user, site);
  if (payload.access.status !== 'active') throw new HttpError(403, 'no_access', 'this account has no access to the site');
  const token = await h.createSession(env, request, user.id, site.id, SITE_TTL);
  await env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(now(), user.id).run();
  return json({ ...out, session: { access_token: token, token_type: 'Bearer', expires_in: SITE_TTL, ...payload } });
}

/** One member by IP, email, or exact name. */
async function find(env, who) {
  const v = String(who || '').trim().toLowerCase();
  if (!v) throw new HttpError(400, 'who', 'who? give an ip, an email or a name');
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.name, u.email, u.created_at, u.last_login_at, u.disabled, t.ip, t.blocked_at, t.blocked_reason
     FROM users u LEFT JOIN term_users t ON t.user_id = u.id WHERE t.ip = ?1 OR u.email = ?1 OR lower(u.name) = ?1 LIMIT 2`,
  ).bind(v).all();
  if (!results.length) throw new HttpError(404, 'not_found', `${v}: no such user`);
  if (results.length > 1) throw new HttpError(400, 'many', `${v}: more than one user, give the email or the ip`);
  return results[0];
}

const OPS = {
  async who(env) { return { online: (await terminal.hub(env, '/who', {}))?.online || [] }; },

  async users(env, b) {
    const q = `%${String(b.q || '').trim().toLowerCase().replace(/[\\%_]/g, '\\$&')}%`;
    const { results } = await env.DB.prepare(
      `SELECT u.name, u.email, t.ip, t.blocked_at FROM users u JOIN term_users t ON t.user_id = u.id
       WHERE lower(u.name) LIKE ?1 ESCAPE '\\' OR u.email LIKE ?1 ESCAPE '\\' OR t.ip LIKE ?1 ESCAPE '\\' ORDER BY t.created_at DESC LIMIT 50`,
    ).bind(q).all();
    return { users: results };
  },

  async finger(env, b) {
    const u = await find(env, b.who);
    const n = await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM wall WHERE user_id = ?1) AS wall, (SELECT COUNT(*) FROM nc_messages WHERE user_id = ?1) AS nc,
       (SELECT COUNT(*) FROM term_reports WHERE offender_id = ?1) AS reported, (SELECT COUNT(*) FROM term_reports WHERE reporter_id = ?1) AS reports`,
    ).bind(u.id).first();
    const { id, ...rest } = u;
    return { user: rest, counts: n, online: ((await terminal.hub(env, '/who', {}))?.online || []).some(x => x.uid === id) };
  },

  async reports(env) {
    const { results } = await env.DB.prepare(
      `SELECT r.id, r.kind, r.target_id, r.message, r.reason, r.created_at, o.email AS offender, p.email AS reporter FROM term_reports r
       LEFT JOIN users o ON o.id = r.offender_id LEFT JOIN users p ON p.id = r.reporter_id WHERE r.status = 'open' ORDER BY r.id DESC LIMIT 20`,
    ).all();
    return { reports: results };
  },

  async done(env, b) {
    const r = await env.DB.prepare("UPDATE term_reports SET status = 'closed', closed_at = ? WHERE id = ? AND status = 'open'").bind(now(), Number(String(b.id).replace(/^r/i, '')) || 0).run();
    if (!r.meta.changes) throw new HttpError(404, 'not_found', 'no such open report');
    return {};
  },

  async log(env, b) {
    const { results } = await env.DB.prepare(
      `SELECT m.id, m.ip, m.body, m.created_at, u.name, s.port FROM nc_messages m LEFT JOIN users u ON u.id = m.user_id
       LEFT JOIN nc_sessions s ON s.id = m.session_id ORDER BY m.id DESC LIMIT ?`,
    ).bind(Math.min(100, Math.max(1, Number(b.n) || 15))).all();
    return { messages: results.reverse() };
  },

  async block(env, b, admin) {
    const u = await find(env, b.who);
    await terminal.block(env, admin.id, u.id, b.reason);
    return { user: { name: u.name, email: u.email } };
  },

  async unblock(env, b) {
    const u = await find(env, b.who);
    await terminal.unblock(env, u.id);
    return { user: { name: u.name, email: u.email } };
  },

  async kick(env, b) {
    const u = await find(env, b.who);
    return { user: { name: u.name, email: u.email }, n: (await terminal.hub(env, '/kick', { uid: u.id, reason: 'kicked', nc: true }))?.n || 0 };
  },

  async del(env, b) {
    const rep = String(b.id || '').toLowerCase().match(/^r(\d{1,12})$/);
    if (rep) {
      if (!(await terminal.deleteReport(env, rep[1]))) throw new HttpError(404, 'not_found', `no such report: ${rep[0]}`);
      return {};
    }
    if (b.all) {
      const n = String(b.id || '').toLowerCase().match(/^n(\d{1,12})$/);
      const row = n && await env.DB.prepare('SELECT session_id FROM nc_messages WHERE id = ?').bind(Number(n[1])).first();
      if (!row) throw new HttpError(404, 'not_found', 'no such netcat message. any message of the conversation will do, e.g. del -r n34');
      await terminal.deleteSession(env, row.session_id);
      return {};
    }
    const m = String(b.id || '').toLowerCase().match(/^([wn])(\d{1,12})$/);
    if (!m) throw new HttpError(400, 'bad_target', 'which message? e.g. del w12');
    if (!(await terminal.deleteMessage(env, m[1] === 'w' ? 'wall' : 'nc', m[2]))) throw new HttpError(404, 'not_found', `no such message: ${m[0]}`);
    return {};
  },

  async setip(env, b, admin) {
    const u = await find(env, b.who);
    try { return { user: { name: u.name, email: u.email }, ...(await terminal.changeIp(env, u.id, { ip: b.ip, by: admin.email })) }; } catch (e) {
      if (e.code === 'bad_ip') throw new HttpError(400, 'bad_ip', 'not a valid address. it must be inside 10.0.0.0/8');
      if (e.code === 'ip_taken') throw new HttpError(409, 'ip_taken', 'that address belongs to someone else');
      throw e;
    }
  },

  async shout(env, b, admin) {
    // eslint-disable-next-line no-control-regex
    const text = String(b.text || '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, 500);
    if (!text) throw new HttpError(400, 'empty', 'say something');
    return { n: (await terminal.hub(env, '/shout', { text, name: admin.name || 'admin' }))?.n || 0 };
  },

  async stats(env) {
    const row = await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM users WHERE created_at > ?1) AS new_users, (SELECT COUNT(*) FROM term_users) AS members,
       (SELECT COUNT(*) FROM term_users WHERE blocked_at IS NOT NULL) AS blocked, (SELECT COUNT(*) FROM wall) AS wall,
       (SELECT COUNT(*) FROM nc_messages WHERE created_at > ?2) AS nc_day, (SELECT COUNT(*) FROM term_reports WHERE status = 'open') AS reports`,
    ).bind(now() - 7 * 86400, now() - 86400).first();
    return { stats: { ...row, online: ((await terminal.hub(env, '/who', {}))?.online || []).length } };
  },
};

export async function command(request, env, h) {
  const session = await h.requireSiteSession(request, env);
  await ensureSchema(env);
  const b = await readJson(request);
  const id = await sha256(String(b.root || ''));
  const row = await env.DB.prepare('SELECT 1 FROM term_root WHERE id = ? AND user_id = ? AND expires_at > ?').bind(id, session.id, now()).first();
  if (!row || !h.isAdmin(env, session)) throw new HttpError(401, 'root_over', 'your root session is over. type "admin" to sign in again');
  if (b.op === 'exit') {
    await env.DB.prepare('DELETE FROM term_root WHERE id = ?').bind(id).run();
    return json({ ok: true });
  }
  if (!Object.hasOwn(OPS, b.op)) throw new HttpError(400, 'bad_op', 'unknown command');
  return json({ ok: true, ...(await OPS[b.op](env, b, session)) });
}

export async function deleteUser(env, userId) {
  await ensureSchema(env);
  await env.DB.prepare('DELETE FROM term_root WHERE user_id = ?').bind(userId).run();
}
