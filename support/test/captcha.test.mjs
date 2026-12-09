// reCAPTCHA v3 on the first message of a chat (src/captcha.js), with Google's answer stubbed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verify, siteKey } from '../src/captcha.js';

const env = { RECAPTCHA_SITE_KEY: 'k', RECAPTCHA_SECRET: 's' };
const req = token => new Request('http://x/api/v/messages', { method: 'POST', headers: token ? { 'x-captcha': token } : {} });
let answer, asked = 0;
globalThis.fetch = async () => { asked++; if (answer === 'down') return new Response('no', { status: 503 }); return Response.json(answer); };
const code = p => p.then(() => null, e => e.code);

test('off without keys; the site key is public, the secret is not', async () => {
  assert.equal(siteKey({}), null);
  assert.equal(siteKey({ RECAPTCHA_SITE_KEY: 'k' }), null, 'both are needed');
  assert.equal(siteKey(env), 'k');
  asked = 0;
  assert.equal(await code(verify(req(), {}, 'chat')), null);
  assert.equal(asked, 0);
});

test('a good score passes; no token, a failure, a low score or another action are refused', async () => {
  answer = { success: true, action: 'chat', score: 0.9 };
  assert.equal(await code(verify(req('t'), env, 'chat')), null);
  assert.equal(await code(verify(req(), env, 'chat')), 'captcha');
  answer = { success: false }; assert.equal(await code(verify(req('t'), env, 'chat')), 'captcha');
  answer = { success: true, action: 'chat', score: 0.1 }; assert.equal(await code(verify(req('t'), env, 'chat')), 'captcha');
  answer = { success: true, action: 'login', score: 0.9 }; assert.equal(await code(verify(req('t'), env, 'chat')), 'captcha');
});

test('Google down: the chat stays open', async () => {
  answer = 'down';
  assert.equal(await code(verify(req('t'), env, 'chat')), null);
});
