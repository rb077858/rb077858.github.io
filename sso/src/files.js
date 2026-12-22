// The little home folder every member has in the terminal of reembir.com: folders and text files, saved in D1.
// The whole folder is at most 64 KB, so each answer simply carries all of it and the page works on that (cd, ls, cat…).
//   GET  /api/term/fs                                → { files: [{ path, dir, body, size, updated_at }], used, quota }
//   POST /api/term/fs { op, path, to?, body? }       op: write | mkdir | rm | mv; the same answer
// Paths are absolute inside the home folder ("/notes/todo.txt"). Texts are in English, like the terminal.
import { HttpError, json, readJson, now, rateLimit } from './lib.js';

const QUOTA = 64 * 1024;
const MAX_FILE = 16 * 1024;
const MAX_ENTRIES = 100;
const MAX_DEPTH = 8;

let ready = false;
export async function ensureFilesSchema(env) {
  if (ready) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS term_files (
    user_id TEXT NOT NULL, path TEXT NOT NULL, dir INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL DEFAULT '',
    size INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, PRIMARY KEY (user_id, path))`).run();
  ready = true;
}

const all = async (env, userId) => (await env.DB.prepare('SELECT path, dir, body, size, updated_at FROM term_files WHERE user_id = ? ORDER BY path').bind(userId).all()).results
  .map(f => ({ ...f, dir: !!f.dir }));

const view = files => json({ files, used: files.reduce((n, f) => n + f.size, 0), quota: QUOTA });

function cleanPath(v) {
  const parts = String(v || '').split('/').filter(Boolean);
  // eslint-disable-next-line no-control-regex
  if (!parts.length || parts.some(p => p === '.' || p === '..' || p.length > 60 || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(p))) throw new HttpError(400, 'bad_path', 'invalid file name');
  if (parts.length > MAX_DEPTH) throw new HttpError(400, 'too_deep', 'File name too long (too many folders)');
  return '/' + parts.join('/');
}
const parent = p => p.slice(0, p.lastIndexOf('/'));
const inside = (p, dir) => p.startsWith(dir + '/');

export async function list(request, env, h) {
  const { id } = await h.requireSiteSession(request, env);
  await ensureFilesSchema(env);
  return view(await all(env, id));
}

export async function change(request, env, h) {
  const { id } = await h.requireSiteSession(request, env);
  await ensureFilesSchema(env);
  await rateLimit(env, `fs:${id}`, 200, 600);
  const b = await readJson(request);
  const path = cleanPath(b.path);
  const files = await all(env, id);
  const get = p => files.find(f => f.path === p);
  const needFolder = p => {
    const up = parent(p);
    if (!up) return;
    const f = get(up);
    if (!f) throw new HttpError(404, 'no_folder', `${up.slice(1)}: No such file or directory`);
    if (!f.dir) throw new HttpError(400, 'not_folder', `${up.slice(1)}: Not a directory`);
  };
  const old = get(path);
  const room = () => { if (files.length >= MAX_ENTRIES) throw new HttpError(400, 'full', `No space left on device (${MAX_ENTRIES} files and folders max)`); };

  if (b.op === 'mkdir') {
    if (old) throw new HttpError(400, 'exists', 'File exists');
    needFolder(path);
    room();
    await env.DB.prepare('INSERT INTO term_files (user_id, path, dir, updated_at) VALUES (?, ?, 1, ?)').bind(id, path, now()).run();
  } else if (b.op === 'write') {
    if (old?.dir) throw new HttpError(400, 'is_folder', 'Is a directory');
    needFolder(path);
    if (!old) room();
    const body = String(b.body ?? '').replace(/\r\n?/g, '\n').replace(/\u0000/g, '');
    const size = new TextEncoder().encode(body).length;
    if (size > MAX_FILE) throw new HttpError(400, 'too_big', `File too large (${MAX_FILE / 1024} KB max)`);
    if (files.reduce((n, f) => n + (f === old ? 0 : f.size), size) > QUOTA) throw new HttpError(400, 'full', `Disk quota exceeded (${QUOTA / 1024} KB in total). delete something with rm`);
    await env.DB.prepare(`INSERT INTO term_files (user_id, path, dir, body, size, updated_at) VALUES (?, ?, 0, ?, ?, ?)
      ON CONFLICT(user_id, path) DO UPDATE SET body = excluded.body, size = excluded.size, updated_at = excluded.updated_at`).bind(id, path, body, size, now()).run();
  } else if (b.op === 'rm') {
    if (!old) throw new HttpError(404, 'not_found', 'No such file or directory');
    const gone = files.filter(f => f === old || inside(f.path, path));
    await env.DB.batch(gone.map(f => env.DB.prepare('DELETE FROM term_files WHERE user_id = ? AND path = ?').bind(id, f.path)));
  } else if (b.op === 'mv') {
    if (!old) throw new HttpError(404, 'not_found', 'No such file or directory');
    const to = cleanPath(b.to);
    if (to === path) return view(files);
    if (inside(to, path)) throw new HttpError(400, 'into_itself', 'cannot move a folder into itself');
    needFolder(to);
    const there = get(to);
    if (there && (there.dir || old.dir)) throw new HttpError(400, 'exists', 'File exists');
    const moved = files.filter(f => f === old || inside(f.path, path)).map(f => [f.path, cleanPath(to + f.path.slice(path.length))]);
    await env.DB.batch([
      ...(there ? [env.DB.prepare('DELETE FROM term_files WHERE user_id = ? AND path = ?').bind(id, to)] : []),
      ...moved.map(([from, dest]) => env.DB.prepare('UPDATE term_files SET path = ? WHERE user_id = ? AND path = ?').bind(dest, id, from)),
    ]);
  } else throw new HttpError(400, 'bad_op', 'unknown operation');
  return view(await all(env, id));
}

export async function deleteUserFiles(env, userId) {
  await ensureFilesSchema(env);
  await env.DB.prepare('DELETE FROM term_files WHERE user_id = ?').bind(userId).run();
}
