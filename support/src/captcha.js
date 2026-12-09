// reCAPTCHA v3 for the first message of a conversation (a visitor who starts a chat costs an agent, or the AI, time
// and money). Off until RECAPTCHA_SITE_KEY (public) and RECAPTCHA_SECRET are set on this Worker. Visitors who are
// signed in with a verified reem.bi account are not asked.
import { HttpError } from './util.js';

export const siteKey = env => (env.RECAPTCHA_SITE_KEY && env.RECAPTCHA_SECRET ? env.RECAPTCHA_SITE_KEY : null);

export async function verify(request, env, action) {
  if (!siteKey(env)) return;
  const refuse = () => new HttpError(400, 'captcha', 'לא הצלחנו לוודא שאתם לא רובוט. רעננו את הדף ונסו שוב.');
  const token = request.headers.get('x-captcha') || '';
  if (!token) throw refuse();
  let data;
  try {
    const body = new URLSearchParams({ secret: env.RECAPTCHA_SECRET, response: token });
    const ip = request.headers.get('cf-connecting-ip');
    if (ip) body.set('remoteip', ip);
    const res = await fetch('https://www.google.com/recaptcha/api/siteverify', { method: 'POST', body });
    if (!res.ok) throw new Error('siteverify ' + res.status);
    data = await res.json();
  } catch (e) {
    console.error('recaptcha unreachable, letting the request through', e.message);
    return; // a Google outage must not close the chat
  }
  const min = env.RECAPTCHA_MIN_SCORE !== undefined && env.RECAPTCHA_MIN_SCORE !== '' && Number.isFinite(Number(env.RECAPTCHA_MIN_SCORE)) ? Number(env.RECAPTCHA_MIN_SCORE) : 0.5;
  if (!data.success || (data.action && data.action !== action) || (typeof data.score === 'number' && data.score < min)) throw refuse();
}
