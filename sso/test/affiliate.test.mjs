// Partner program, end to end: the worker in Miniflare with a real D1 schema and PayPal mocked.
// Run: npm test   (builds into /tmp first)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Miniflare } from 'miniflare';

const BASE = 'https://login.reembir.com';
const SITE = 'https://timlul.reembir.com';
const subs = {};
const created = {};
const orders = {};
let n = 0;

async function paypal(req) {
  const url = new URL(req.url);
  if (url.pathname === '/v1/oauth2/token') return Response.json({ access_token: 'x', expires_in: 3600 });
  if (url.pathname === '/v1/catalogs/products') return Response.json({ id: 'PROD-' + ++n });
  if (url.pathname === '/v1/billing/plans') { const id = 'P-' + ++n; created[id] = await req.json(); return Response.json({ id }); }
  let m = url.pathname.match(/^\/v1\/billing\/subscriptions\/([^/]+)(\/cancel)?$/);
  if (m && m[2]) { if (subs[m[1]]) subs[m[1]].status = 'CANCELLED'; return new Response(null, { status: 204 }); }
  if (m) return subs[m[1]] ? Response.json(subs[m[1]]) : Response.json({ message: 'nope' }, { status: 404 });
  if (url.pathname === '/v2/checkout/orders') {
    const id = 'ORDER-' + String(++n).padStart(4, '0');
    orders[id] = await req.json();
    return Response.json({ id }, { status: 201 });
  }
  m = url.pathname.match(/^\/v2\/checkout\/orders\/([^/]+)\/capture$/);
  if (m) {
    const unit = orders[m[1]].purchase_units[0];
    return Response.json({ id: m[1], status: 'COMPLETED', purchase_units: [{ ...unit, payments: { captures: [{ id: 'CAP-' + m[1], status: 'COMPLETED', amount: unit.amount, custom_id: unit.custom_id }] } }] });
  }
  return Response.json({ message: 'unexpected ' + url.pathname }, { status: 599 });
}

let mf, db;
const hash = t => crypto.createHash('sha256').update(t).digest('base64url');
const t0 = Math.floor(Date.now() / 1000);

async function addUser(id, { site = true, joined = t0, plan = null } = {}) {
  await db.prepare('INSERT INTO users (id, email, name, created_at, email_verified) VALUES (?, ?, ?, ?, 1)').bind(id, id + '@x.com', 'User ' + id, t0).run();
  await db.prepare('INSERT INTO sessions (id, user_id, client_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').bind(hash('site-' + id), id, 'timlul', t0, t0 + 86400).run();
  await db.prepare('INSERT INTO sessions (id, user_id, client_id, created_at, expires_at) VALUES (?, ?, NULL, ?, ?)').bind(hash('portal-' + id), id, t0, t0 + 86400).run();
  if (site) await db.prepare("INSERT INTO access (user_id, site_id, status, plan_id, created_at) VALUES (?, 'timlul', 'active', ?, ?)").bind(id, plan, joined).run();
}

before(async () => {
  mf = new Miniflare({
    modules: true, scriptPath: 'index.js', modulesRoot: '.', rootPath: process.env.SSO_DIST || '/tmp/ssodist',
    compatibilityDate: '2025-09-01', d1Databases: ['DB'],
    bindings: { PAYPAL_CLIENT_ID: 'cid', PAYPAL_CLIENT_SECRET: 'sec', ADMIN_EMAILS: 'boss@x.com' },
    serviceBindings: { ASSETS: () => new Response('asset'), CHAT: () => new Response('{}') },
    outboundService: paypal,
  });
  db = await mf.getD1Database('DB');
  const schema = fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  for (const s of schema.split(';').map(x => x.trim()).filter(Boolean)) await db.prepare(s).run();
  await db.prepare("INSERT INTO sites (id, name, url, redirect_uris, access_mode, created_at, default_plan) VALUES ('timlul', 'תמלול', ?, ?, 'open', ?, 'timlul:free')")
    .bind(SITE + '/', JSON.stringify([SITE + '/']), t0).run();
  for (const [id, name, sort] of [['timlul:free', 'חינם', 0], ['timlul:pro', 'מקצועי', 1]]) {
    await db.prepare('INSERT INTO plans (id, site_id, name, features, sort) VALUES (?, ?, ?, ?, ?)').bind(id, 'timlul', name, '{}', sort).run();
  }
  await db.prepare("INSERT INTO users (id, email, created_at, email_verified) VALUES ('admin', 'boss@x.com', ?, 1)").bind(t0).run();
  await db.prepare("INSERT INTO sessions (id, user_id, client_id, created_at, expires_at) VALUES (?, 'admin', NULL, ?, ?)").bind(hash('adm'), t0, t0 + 86400).run();
  await mf.dispatchFetch(BASE + '/api/config');
  await db.prepare("UPDATE plans SET price = 20, currency = 'ILS', public = 1 WHERE id = 'timlul:pro'").run();
  await addUser('partner');
  await addUser('old', { joined: t0 - 90 * 86400 });
  await addUser('outsider', { site: false });
});
after(() => mf?.dispose());

const site = (id, path, body) => mf.dispatchFetch(BASE + path, {
  method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer site-' + id, 'content-type': 'application/json', origin: SITE },
  body: body ? JSON.stringify(body) : undefined,
});
const admin = (path, body, method) => mf.dispatchFetch(BASE + path, {
  method: method || (body ? 'POST' : 'GET'), headers: { cookie: 'sso_session=adm', 'content-type': 'application/json' },
  body: body ? JSON.stringify(body) : undefined,
});
const settings = body => admin('/api/admin/sites/timlul/affiliates/settings', { enabled: true, ...body }, 'PUT');
const me = async id => (await (await site(id, '/api/userinfo')).json()).access;
// The first sign-in to the site, on login.reembir.com (with whatever cookies the browser has).
const authorize = (id, cookie = '') => mf.dispatchFetch(BASE + '/api/authorize', {
  method: 'POST', headers: { cookie: `sso_session=portal-${id}; ${cookie}`, 'content-type': 'application/json' },
  body: JSON.stringify({ client_id: 'timlul', redirect_uri: SITE + '/', code_challenge_method: 'S256', code_challenge: 'a'.repeat(43) }),
});

// A new user who comes through a partner's link and signs in to the site for the first time.
async function viaLink(id, code) {
  const j = await mf.dispatchFetch(BASE + '/join/' + code, { redirect: 'manual' });
  await addUser(id, { site: false });
  assert.equal((await (await authorize(id, (j.headers.get('set-cookie') || '').split(';')[0])).json()).status, 'ok');
}

let code;

test('admin: settings, and partners only from the site’s users', async () => {
  assert.equal((await settings({ referee_type: 'bonus', referee_features: '{}' })).status, 400, 'a bonus needs content');
  assert.equal((await settings({ referee_type: 'percent', referee_value: 500 })).status, 400, 'coupon rules apply');
  assert.equal((await settings({ partner_features: '[1]' })).status, 400);
  let r = await settings({ referee_type: 'bonus', referee_features: '{"minutes": 30}', partner_features: { minutes: 100 }, reward_on: 'signup' });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).settings.label, 'מתנה: 30 דקות');

  assert.equal((await admin('/api/admin/sites/timlul/affiliates', { user_id: 'outsider' })).status, 400, 'not on the site');
  assert.equal((await admin('/api/admin/sites/timlul/affiliates', { user_id: 'partner', code: 'a' })).status, 400, 'bad code');
  r = await admin('/api/admin/sites/timlul/affiliates', { user_id: 'partner', code: 'dana' });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.partners[0].code, 'DANA');
  assert.equal(d.partners[0].link, BASE + '/join/DANA');
  code = 'DANA';
  assert.equal((await admin('/api/admin/sites/timlul/affiliates', { user_id: 'partner' })).status, 400, 'already a partner');
  assert.equal((await admin('/api/admin/sites/timlul/affiliates', { user_id: 'old', code: 'DANA' })).status, 400, 'code taken');
  r = await (await admin('/api/admin/sites/timlul/affiliates', { user_id: 'old' })).json();
  assert.match(r.partners.find(p => p.user_id === 'old').code, /^[A-Z2-9]{8}$/, 'random code');
  assert.equal((await site('a', '/api/admin/sites/timlul/affiliates')).status, 401);

  const p = await me('partner');
  assert.deepEqual(p.affiliate, { code: 'DANA', link: BASE + '/join/DANA', active: true, referrals: 0, paid: 0 });
});

test('the link: a cookie, then the first sign-in to the site is the partner’s', async () => {
  const j = await mf.dispatchFetch(BASE + '/join/dana', { redirect: 'manual' });
  assert.equal(j.status, 302);
  assert.equal(j.headers.get('location'), SITE + '/?coupon=DANA');
  const cookie = j.headers.get('set-cookie').split(';')[0];
  assert.match(decodeURIComponent(cookie), /^reem_ref=timlul:DANA:\d+$/);
  assert.match(j.headers.get('set-cookie'), new RegExp(`Max-Age=${20 * 86400}`));
  assert.equal((await mf.dispatchFetch(BASE + '/join/NOPE1', { redirect: 'manual' })).headers.get('location'), BASE + '/');

  await addUser('newbie', { site: false });
  assert.equal((await (await authorize('newbie', cookie)).json()).status, 'ok');
  assert.deepEqual((await me('newbie')).rewards, { totals: { minutes: 30 }, count: 1 }, 'the newcomer’s gift');
  assert.deepEqual((await me('partner')).rewards, { totals: { minutes: 100 }, count: 1 }, 'the partner’s reward');

  // Signing in again (or someone already on the site) doesn't count again.
  await authorize('newbie', cookie);
  await authorize('old', cookie);
  const p = await me('partner');
  assert.equal(p.affiliate.referrals, 1);
  assert.deepEqual(p.rewards.totals, { minutes: 100 });
});

test('a click older than 20 days does not count any more', async () => {
  await addUser('lateClick', { site: false });
  await authorize('lateClick', 'reem_ref=' + encodeURIComponent(`timlul:DANA:${t0 - 21 * 86400}`));
  assert.equal((await me('partner')).affiliate.referrals, 1);
  await addUser('inTime', { site: false });
  await authorize('inTime', 'reem_ref=' + encodeURIComponent(`timlul:DANA:${t0 - 19 * 86400}`));
  const r = await db.prepare("SELECT offer_until FROM referrals WHERE user_id = 'inTime'").first();
  assert.equal(r.offer_until, t0 + 86400, 'one day left');
  await db.batch([db.prepare("DELETE FROM referrals WHERE user_id = 'inTime'"), db.prepare("DELETE FROM bonus_grants WHERE ref_user_id = 'inTime' OR user_id = 'inTime'")]);
});

test('the code works only for new users from that partner’s link, and only their partner’s code', async () => {
  assert.equal((await site('partner', '/api/billing/coupon', { code: 'dana' })).status, 400, 'own code');
  await addUser('typist');
  let r = await site('typist', '/api/billing/coupon', { code: 'dana' });
  assert.equal(r.status, 400, 'already on the site, no link');
  assert.match((await r.json()).message, /הקישור של השותף/);
  assert.equal((await site('typist', '/api/billing/redeem', { code: 'DANA' })).status, 400);
  assert.equal((await site('old', '/api/billing/redeem', { code: 'DANA' })).status, 400, 'an old user');
  assert.deepEqual((await me('typist')).rewards.totals, {});

  // newbie came through DANA's link: the code is theirs to apply (nothing is given twice).
  r = await (await site('newbie', '/api/billing/coupon', { code: 'dana' })).json();
  assert.equal(r.type, 'referral');
  assert.equal(r.label, 'מתנה: 30 דקות');
  assert.equal(r.partner, 'User partner');
  const u = await (await site('newbie', '/api/billing/redeem', { code: 'DANA' })).json();
  assert.deepEqual(u.access.rewards.totals, { minutes: 30 });

  // Only one partner per user: another partner's code doesn't work for them.
  const other = (await (await admin('/api/admin/sites/timlul/affiliates')).json()).partners.find(p => p.user_id === 'old').code;
  r = await site('newbie', '/api/billing/coupon', { code: other });
  assert.equal(r.status, 400);
  assert.match((await r.json()).message, /שותף אחר/);
  assert.equal((await me('partner')).affiliate.referrals, 1);
});

test('a discount code: its own PayPal plan, the referral on subscribing, the reward on paying', async () => {
  await settings({ referee_type: 'percent', referee_value: 50, referee_months: 1, partner_features: { minutes: 200 }, reward_on: 'paid' });
  await viaLink('payer', 'DANA');
  const c = await (await site('payer', '/api/billing/coupon', { code: 'DANA' })).json();
  assert.equal(c.type, 'percent');
  const o = c.offers['timlul:pro'];
  assert.equal(o.first_price, 10);
  // The discount waits for them on every visit, until it is used or 20 days passed.
  const offer = (await me('payer')).partner_offer;
  assert.deepEqual([offer.code, offer.type, offer.label], ['DANA', 'percent', '50% הנחה לחודש הראשון']);
  assert.ok(Math.abs(offer.expires_at - t0 - 20 * 86400) < 120);
  await db.prepare("UPDATE referrals SET offer_until = ? WHERE user_id = 'payer'").bind(t0 - 60).run();
  assert.equal((await me('payer')).partner_offer, null);
  assert.equal((await site('payer', '/api/billing/coupon', { code: 'DANA' })).status, 400, 'over');
  await db.prepare("UPDATE referrals SET offer_until = ? WHERE user_id = 'payer'").bind(t0 + 86400).run();
  assert.equal(created[o.paypal_plan_id].billing_cycles[0].pricing_scheme.fixed_price.value, '10');

  subs['I-AFF1'] = { id: 'I-AFF1', status: 'ACTIVE', plan_id: o.paypal_plan_id, custom_id: 'timlul:payer', start_time: new Date().toISOString(),
    billing_info: { next_billing_time: new Date(Date.now() + 30 * 864e5).toISOString() } };
  assert.equal((await site('payer', '/api/billing/activate', { subscription_id: 'I-AFF1' })).status, 200);
  const p = await me('partner');
  assert.equal(p.affiliate.referrals, 2);
  assert.equal(p.affiliate.paid, 1);
  assert.deepEqual(p.rewards.totals, { minutes: 300 }, '100 on sign-up (newbie), +200 on payment');

  // Used once: changing plans is at the full price, also with another code of the same partner.
  assert.equal((await me('payer')).partner_offer, null);
  await db.prepare("INSERT INTO affiliate_codes (code, site_id, user_id, active, created_at) VALUES ('DANA2', 'timlul', 'partner', 1, ?)").bind(t0).run();
  for (const code of ['DANA', 'DANA2']) assert.match((await (await site('payer', '/api/billing/coupon', { code })).json()).message, /מחיר מלא/);
  assert.equal((await site('payer', '/api/billing/activate', { subscription_id: 'I-AFF1' })).status, 200, 'the page asking again about the same subscription is fine');
  await db.prepare("DELETE FROM affiliate_codes WHERE code = 'DANA2'").run();

  // The discount's PayPal plan, used by someone who didn't come through the link: cancelled.
  subs['I-AFF0'] = { ...subs['I-AFF1'], id: 'I-AFF0', custom_id: 'timlul:typist' };
  assert.equal((await site('typist', '/api/billing/activate', { subscription_id: 'I-AFF0' })).status, 400);
  assert.equal(subs['I-AFF0'].status, 'CANCELLED');

  // A new discount gets a new PayPal plan for the same code.
  await settings({ referee_type: 'percent', referee_value: 25, referee_months: 1, partner_features: { minutes: 200 }, reward_on: 'paid' });
  await viaLink('payer2', 'DANA');
  const c2 = await (await site('payer2', '/api/billing/coupon', { code: 'DANA' })).json();
  assert.equal(c2.offers['timlul:pro'].first_price, 15);
  assert.notEqual(c2.offers['timlul:pro'].paypal_plan_id, o.paypal_plan_id);
});

test('reward on payment also works with a pack; a disabled partner or program stops new referrals', async () => {
  await settings({ referee_type: 'none', partner_features: { minutes: 50 }, reward_on: 'paid' });
  const j = await mf.dispatchFetch(BASE + '/join/DANA', { redirect: 'manual' });
  assert.equal(j.headers.get('location'), SITE + '/', 'nothing to apply on the site');
  const cookie = j.headers.get('set-cookie').split(';')[0];
  await addUser('buyer', { site: false });
  await authorize('buyer', cookie);
  assert.equal((await me('partner')).affiliate.referrals, 4);
  assert.deepEqual((await me('partner')).rewards.totals, { minutes: 300 }, 'not yet');

  await admin('/api/admin/sites/timlul/packs/timlul:p1', { name: 'p', price: 5, features: { minutes: 10 } }, 'PUT');
  const { id } = await (await site('buyer', '/api/billing/pack/order', { pack_id: 'timlul:p1' })).json();
  assert.equal((await site('buyer', '/api/billing/pack/capture', { order_id: id })).status, 200);
  assert.deepEqual((await me('partner')).rewards.totals, { minutes: 350 });

  assert.equal((await admin('/api/admin/sites/timlul/affiliates/partner', null, 'DELETE')).status, 400, 'has referrals');
  await admin('/api/admin/sites/timlul/affiliates/partner/disable', {});
  assert.equal((await site('typist', '/api/billing/coupon', { code: 'DANA' })).status, 400, 'disabled');
  assert.equal((await mf.dispatchFetch(BASE + '/join/DANA', { redirect: 'manual' })).headers.get('location'), BASE + '/');

  const d = await (await admin('/api/admin/sites/timlul/affiliates')).json();
  assert.equal(d.referrals.length, 4);
  assert.deepEqual(d.partners.find(p => p.code === 'DANA').referrals, 4);
  const other = d.partners.find(p => p.user_id === 'old');
  assert.equal((await admin('/api/admin/sites/timlul/affiliates/old', null, 'DELETE')).status, 200, `unused partner ${other.code} can go`);
});

test('self-join: closed until the switch is on, then a random code; the site sees the program', async () => {
  await addUser('fan');
  await settings({ referee_type: 'bonus', referee_features: { minutes: 30 }, partner_features: { minutes: 100 }, reward_on: 'paid', self_join: false });
  assert.equal((await site('fan', '/api/affiliate/join', {})).status, 403);
  let a = await me('fan');
  const { display: shown, ...program } = a.affiliate_program;
  assert.deepEqual(shown.join.partner, { what: '100 דקות', when: 'כשהחבר משלם בפעם הראשונה' });
  assert.deepEqual(program, { self_join: false, label: 'מתנה: 30 דקות', reward: { minutes: 100 }, reward_on: 'paid' });

  await settings({ referee_type: 'bonus', referee_features: { minutes: 30 }, partner_features: { minutes: 100 }, reward_on: 'paid', self_join: true });
  const r = await site('fan', '/api/affiliate/join', {});
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), SITE);
  a = (await r.json()).access;
  assert.match(a.affiliate.code, /^[A-Z2-9]{8}$/);
  assert.equal(a.affiliate_program.self_join, true);
  const again = (await (await site('fan', '/api/affiliate/join', {})).json()).access;
  assert.equal(again.affiliate.code, a.affiliate.code, 'joining twice keeps the code');
  // A partner the admin disabled can't rejoin by themself.
  assert.equal((await site('partner', '/api/affiliate/join', {})).status, 403);

  const d = await (await admin('/api/admin/sites/timlul/affiliates')).json();
  const fan = d.partners.find(p => p.user_id === 'fan');
  assert.equal(fan.source, 'self');
  assert.equal(d.settings.self_join, true);

  await settings({ referee_type: 'none', enabled: false });
  assert.equal((await me('fan')).affiliate_program, null, 'program off');
  await settings({ referee_type: 'none', self_join: true });
});

test('several codes per partner: only the primary is shown; old codes stay on or off', async () => {
  const codes = (path, body) => admin('/api/admin/sites/timlul/affiliates/fan/codes' + path, body, body === null ? 'DELETE' : undefined);
  const first = (await me('fan')).affiliate.code;
  let d = await (await codes('', { code: 'FANNY', keep_old: true })).json();
  let fan = d.partners.find(p => p.user_id === 'fan');
  assert.equal(fan.code, 'FANNY');
  assert.deepEqual(fan.codes.map(c => [c.code, c.active, c.primary]), [[first, true, false], ['FANNY', true, true]]);
  assert.equal((await me('fan')).affiliate.code, 'FANNY', 'the partner sees only the primary');
  assert.equal((await codes('', { code: 'dana' })).status, 400, 'taken by another partner');

  // Both work: someone new comes through the old code's link.
  await viaLink('viaold', first);
  assert.equal((await (await site('viaold', '/api/billing/coupon', { code: first })).json()).type, 'referral');
  assert.equal((await site('viaold', '/api/billing/redeem', { code: first })).status, 200);

  d = await (await codes('', { code: 'FAN2', keep_old: false })).json();
  fan = d.partners.find(p => p.user_id === 'fan');
  assert.deepEqual(fan.codes.map(c => [c.code, c.active, c.primary]), [[first, true, false], ['FANNY', false, false], ['FAN2', true, true]]);
  await addUser('tooLate');
  assert.equal((await site('tooLate', '/api/billing/coupon', { code: 'FANNY' })).status, 400, 'the replaced code is off');
  assert.equal((await mf.dispatchFetch(BASE + '/join/FANNY', { redirect: 'manual' })).headers.get('location'), BASE + '/');

  assert.equal((await codes('/FANNY/enable', {})).status, 200, 'changed my mind');
  await viaLink('late2', 'FANNY');
  assert.equal((await (await site('late2', '/api/billing/coupon', { code: 'FANNY' })).json()).type, 'referral');
  assert.equal((await codes('/FAN2/disable', {})).status, 400, 'not the primary');
  assert.equal((await codes('/' + first + '/primary', {})).status, 200);
  assert.equal((await me('fan')).affiliate.code, first);
  assert.equal((await codes('/' + first, null)).status, 400, 'the primary stays');
  assert.equal((await codes('/FAN2', null)).status, 200, 'an unused code can go');
  d = await (await admin('/api/admin/sites/timlul/affiliates')).json();
  fan = d.partners.find(p => p.user_id === 'fan');
  assert.deepEqual(fan.codes.map(c => [c.code, c.referrals]), [[first, 1], ['FANNY', 1]]);
  assert.equal(fan.referrals, 2);
});

test('the user page in the dashboard: every bonus, who it came from, delete or add one', async () => {
  let d = await (await admin('/api/admin/users/newbie')).json();
  assert.deepEqual(d.referred_by.map(r => [r.site_id, r.code, r.source]), [['timlul', 'DANA', 'link']]);
  const gift = d.bonuses.find(b => b.reason === 'referred');
  assert.equal(gift.label, '30 דקות');
  assert.equal(gift.why, 'מתנת הצטרפות דרך User partner');
  assert.deepEqual(d.bonus_keys.timlul, ['minutes', 'summaries', 'summary_files']);

  d = await (await admin('/api/admin/users/partner')).json();
  const rewards = d.bonuses.filter(b => b.reason === 'partner');
  assert.ok(rewards.length >= 3);
  assert.match(rewards.find(b => b.label === '100 דקות').why, /^תגמול שותף: User newbie הצטרף/);

  // Delete the newcomer's gift; add something by hand.
  d = await (await admin('/api/admin/bonuses/' + gift.id, null, 'DELETE')).json();
  assert.equal(d.bonuses.some(b => b.id === gift.id), false);
  assert.deepEqual((await me('newbie')).rewards.totals, {});
  assert.equal((await admin('/api/admin/users/newbie/bonuses', { site_id: 'timlul', features: '{"x": "y"}' })).status, 400, 'needs a number');
  d = await (await admin('/api/admin/users/newbie/bonuses', { site_id: 'timlul', features: { minutes: 45 }, note: 'פיצוי' })).json();
  assert.equal(d.bonuses[0].why, 'נוסף ידנית (פיצוי)');
  assert.deepEqual((await me('newbie')).rewards.totals, { minutes: 45 });
  assert.equal((await mf.dispatchFetch(BASE + '/api/admin/bonuses/1', { method: 'DELETE', headers: { authorization: 'Bearer site-newbie' } })).status, 401, 'admins only');
});

test('welcome gift: once on the first sign-in, in the catalog, and on request to users already there', async () => {
  assert.equal((await admin('/api/admin/sites/timlul/welcome', { features: '[1]' }, 'PUT')).status, 400);
  let b = await (await admin('/api/admin/sites/timlul/welcome', { features: { minutes: 10 } }, 'PUT')).json();
  assert.deepEqual(b.welcome.features, { minutes: 10 });
  assert.equal(b.welcome.label, '10 דקות');
  assert.ok(b.welcome.missing > 0, 'users from before the gift');
  assert.deepEqual((await (await mf.dispatchFetch(BASE + '/api/billing/catalog?client_id=timlul')).json()).welcome, { minutes: 10 });

  await addUser('fresh', { site: false });
  await authorize('fresh');
  await authorize('fresh');
  assert.deepEqual((await me('fresh')).rewards.totals, { minutes: 10 }, 'once');
  const d = await (await admin('/api/admin/users/fresh')).json();
  assert.equal(d.bonuses[0].why, 'מתנת הצטרפות לאתר');

  assert.deepEqual((await me('old')).rewards.totals, {}, 'not for users from before');
  b = await (await admin('/api/admin/sites/timlul/welcome/backfill', {})).json();
  assert.equal(b.welcome.missing, 0);
  assert.deepEqual((await me('old')).rewards.totals, { minutes: 10 });
  await admin('/api/admin/sites/timlul/welcome/backfill', {});
  assert.deepEqual((await me('fresh')).rewards.totals, { minutes: 10 }, 'never twice');

  b = await (await admin('/api/admin/sites/timlul/welcome', { features: {} }, 'PUT')).json();
  assert.deepEqual(b.welcome.features, {});
  await addUser('later', { site: false });
  await authorize('later');
  assert.deepEqual((await me('later')).rewards.totals, {}, 'no gift once it is off');
});

test('deleting the whole program: everything of the partners goes; bonuses only on request', async () => {
  // A fresh partner with a referral and both kinds of bonus.
  await settings({ referee_type: 'bonus', referee_features: { minutes: 30 }, partner_features: { minutes: 100 }, reward_on: 'signup' });
  await admin('/api/admin/sites/timlul/affiliates/partner/enable', {});
  await viaLink('lastone', 'DANA');
  let d = await (await admin('/api/admin/sites/timlul/affiliates')).json();
  assert.ok(d.partners.length && d.referrals.length);
  assert.ok(d.given.count >= 2);

  assert.equal((await admin('/api/admin/sites/timlul/affiliates/reset', { confirm: 'yes' })).status, 400, 'needs the word');
  d = await (await admin('/api/admin/sites/timlul/affiliates/reset', { confirm: 'מחיקה' })).json();
  assert.deepEqual([d.partners.length, d.referrals.length, d.settings.enabled], [0, 0, false]);
  assert.deepEqual((await me('lastone')).rewards.totals, { minutes: 30 }, 'bonuses stay unless asked');
  assert.equal((await mf.dispatchFetch(BASE + '/join/DANA', { redirect: 'manual' })).headers.get('location'), BASE + '/');
  assert.equal((await me('partner')).affiliate, null);

  d = await (await admin('/api/admin/sites/timlul/affiliates/reset', { confirm: 'מחיקה', remove_bonuses: true })).json();
  assert.equal(d.given.count, 0);
  assert.deepEqual((await me('lastone')).rewards.totals, {});
  assert.deepEqual((await me('old')).rewards.totals, { minutes: 10 }, 'the welcome gift stays');
});

test('what the site shows is the admin’s choice, separately before joining and on the partner’s screen', async () => {
  const put = body => mf.dispatchFetch(BASE + '/api/admin/sites/timlul/affiliates/settings', {
    method: 'PUT', headers: { cookie: 'sso_session=adm', 'content-type': 'application/json', origin: BASE }, body: JSON.stringify(body),
  }).then(r => r.json());
  const base = { enabled: true, self_join: true, referee_type: 'bonus', referee_features: { minutes: 30 }, partner_features: { minutes: 100 }, reward_on: 'signup' };
  const show = async () => (await (await site('old', '/api/userinfo')).json()).access.affiliate_program.display;
  await put(base);
  let d = await show();
  assert.deepEqual(d.join.friend, { what: 'מתנה: 30 דקות', when: 'מיד עם ההרשמה' });
  assert.deepEqual(d.mine.partner, { what: '100 דקות', when: 'כשהחבר נרשם' });
  assert.deepEqual([d.mine.code, d.mine.stats, d.mine.paid], [true, true, true], 'everything is on until chosen otherwise');
  await put({ ...base, display: { join: { friend: false, when: false, title: ' בואו  איתנו ' }, mine: { partner: false, stats: false, text: 'תודה' } } });
  d = await show();
  assert.equal(d.join.friend, null);
  assert.deepEqual(d.join.partner, { what: '100 דקות', when: '' });
  assert.equal(d.join.title, 'בואו איתנו');
  assert.equal(d.mine.partner, null);
  assert.equal(d.mine.friend.when, 'מיד עם ההרשמה', 'the other screen keeps its own choices');
  assert.deepEqual([d.mine.stats, d.mine.paid, d.mine.text], [false, true, 'תודה']);
  await put(base);
  assert.equal((await show()).mine.text, 'תודה', 'a save without the choices keeps them');
});
