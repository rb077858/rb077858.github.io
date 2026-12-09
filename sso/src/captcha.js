// reCAPTCHA v3: a score from Google for every sensitive request, worked out in the background in the visitor's
// browser (no puzzle, no checkbox). Off until RECAPTCHA_SITE_KEY (public) and RECAPTCHA_SECRET are set.
//
// The login page asks Google for a token right before it calls one of the endpoints below and sends it in the
// `x-captcha` header. If Google cannot be reached we let the request through (a Google outage must not lock
// everyone out); a missing or bad token, or a low score, is refused.
import { HttpError } from './lib.js';

// "METHOD path" -> the action name the page asks Google for.
export const ACTIONS = {
  'POST /api/auth/register': 'register',
  'POST /api/auth/login': 'login',
  'POST /api/auth/magic': 'magic',
  'POST /api/auth/forgot': 'forgot',
  'POST /api/auth/verify/resend': 'resend',
  'POST /api/phone/start': 'phone',
};

export const siteKey = env => (env.RECAPTCHA_SITE_KEY && env.RECAPTCHA_SECRET ? env.RECAPTCHA_SITE_KEY : null);

const minScore = env => (Number.isFinite(Number(env.RECAPTCHA_MIN_SCORE)) && env.RECAPTCHA_MIN_SCORE !== '' && env.RECAPTCHA_MIN_SCORE != null ? Number(env.RECAPTCHA_MIN_SCORE) : 0.5);

export async function guard(request, env, path) {
  const action = ACTIONS[`${request.method} ${path}`];
  if (!action || !siteKey(env)) return;
  const token = request.headers.get('x-captcha') || '';
  const refuse = () => new HttpError(400, 'captcha', 'לא הצלחנו לוודא שאתם לא רובוט. רעננו את הדף ונסו שוב.');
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
    return;
  }
  if (!data.success) throw refuse();
  if (data.action && data.action !== action) throw refuse();
  if (typeof data.score === 'number' && data.score < minScore(env)) throw refuse();
}
