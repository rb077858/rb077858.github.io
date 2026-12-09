// reCAPTCHA v3 (captcha.js): off without keys, and with keys the sensitive endpoints need a good token.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Miniflare } from 'miniflare';

const BASE = 'https://login.reembir.com';
let mf, verifyCalls = [], verdict = { success: true, action: 'login', score: 0.9 }, down = false;

async function boot(bindings) {
  const m = new Miniflare({
    modules: true, scriptPath: 'index.js', modulesRoot: '.', rootPath: process.env.SSO_DIST || '/tmp/ssodist',
    compatibilityDate: '2025-09-01', d1Databases: ['DB'], bindings,
    serviceBindings: { ASSETS: () => new Response('asset') },
    outboundService: async req => {
      if (new URL(req.url).hostname === 'www.google.com') {
        verifyCalls.push(Object.fromEntries(new URLSearchParams(await req.text())));
        return down ? new Response('no', { status: 503 }) : Response.json(verdict);
      }
      return new Response('no', { status: 599 });
    },
  });
  const db = await m.getD1Database('DB');
  const schema = fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  for (const s of schema.split(';').map(x => x.trim()).filter(Boolean)) await db.prepare(s).run();
  return m;
}
const call = (path, body, headers = {}) => mf.dispatchFetch(BASE + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
const login = headers => call('/api/auth/login', { email: 'nobody@x.com', password: 'whatever-123' }, headers);
const reset = () => { verifyCalls = []; verdict = { success: true, action: 'login', score: 0.9 }; down = false; };

before(async () => { mf = await boot({ RECAPTCHA_SITE_KEY: 'site-key', RECAPTCHA_SECRET: 'secret-1' }); });
after(() => mf?.dispose());

test('the page learns the site key from /api/config (never the secret)', async () => {
  const cfg = await (await call('/api/config')).json();
  assert.equal(cfg.recaptcha, 'site-key');
  assert.ok(!JSON.stringify(cfg).includes('secret-1'));
});

test('a good token passes; the request is then handled as usual (wrong password here)', async () => {
  reset();
  const r = await login({ 'x-captcha': 'tok' });
  assert.notEqual((await r.json()).error, 'captcha');
  assert.equal(verifyCalls[0].secret, 'secret-1');
  assert.equal(verifyCalls[0].response, 'tok');
});

test('no token, a failed check, a low score or another action: refused', async () => {
  reset();
  let r = await login();
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error, 'captcha');
  assert.equal(verifyCalls.length, 0, 'no token: Google is not even asked');
  verdict = { success: false }; assert.equal((await (await login({ 'x-captcha': 't' })).json()).error, 'captcha');
  verdict = { success: true, action: 'login', score: 0.2 }; assert.equal((await (await login({ 'x-captcha': 't' })).json()).error, 'captcha');
  verdict = { success: true, action: 'register', score: 0.9 }; assert.equal((await (await login({ 'x-captcha': 't' })).json()).error, 'captcha', 'a token made for another action');
});

test('Google down: the request goes through (no lock-out)', async () => {
  reset(); down = true;
  const r = await login({ 'x-captcha': 'tok' });
  assert.notEqual((await r.json()).error, 'captcha');
});

test('only the sensitive endpoints are checked', async () => {
  reset();
  assert.equal((await call('/api/config')).status, 200);
  const r = await call('/api/auth/logout', {});
  assert.notEqual((await r.json()).error, 'captcha');
  assert.equal(verifyCalls.length, 0);
});

test('without keys the feature is off: nothing is asked, nothing is refused', async () => {
  const keep = mf; reset();
  mf = await boot({});
  try {
    assert.equal((await (await call('/api/config')).json()).recaptcha, null);
    assert.notEqual((await (await login()).json()).error, 'captcha');
    assert.equal(verifyCalls.length, 0);
  } finally { await mf.dispose(); mf = keep; }
});
