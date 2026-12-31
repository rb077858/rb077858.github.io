// Admin page of meeting (reembir.com/meeting): meeting requests, Google Calendar, free-time windows.
// Google Calendar is reached with the admin's own Google sign-in: "חיבור ליומן" asks Google for an access token
// (calendar scopes below), kept only in this tab for an hour. Nothing about the calendar is kept on the server
// except busy start/end times (config/meetbusy), which the public page needs.
import { DAYS, WHERE, meetCfg, fullLabel, hhmm, parseWindow } from '../core.js?v=1';
const ADMIN_EMAIL = 'rb077858@gmail.com';   // the rules in rb077858/5 (isAdmin) decide; this only gives a friendly message
const CDN = 'https://www.gstatic.com/firebasejs/12.3.0';

const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events.freebusy',   // busy times only, no titles
  'https://www.googleapis.com/auth/calendar.events.owned',      // add the approved meeting to his own calendar
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly', // names of his calendars, to choose which count as busy
];
const API = 'https://www.googleapis.com/calendar/v3';
const TOKEN_KEY = 'meet.gtoken';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = t => { const el = $('#toast'); if (!el) return; el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3200); };
const STATUS = { pending: ['מחכה', 'wait'], approved: ['אושרה', 'ok'], declined: ['נדחתה', 'bad'], cancelled: ['בוטלה', 'bad'] };

const M = { fb: null, user: null, cfg: {}, priv: {}, reqs: [], busyAt: null, cals: null };

(async () => {
  const cfg = self.MEETING_FIREBASE_CONFIG;
  const [appM, A, F] = await Promise.all([import(`${CDN}/firebase-app.js`), import(`${CDN}/firebase-auth.js`), import(`${CDN}/firebase-firestore.js`)]);
  const app = appM.initializeApp(cfg, 'meeting-admin');
  M.fb = { auth: A.getAuth(app), db: F.getFirestore(app), A, F };
  const { auth } = M.fb;
  A.onAuthStateChanged(auth, user => {
    if (!user || user.isAnonymous || !user.email) { $('#login').classList.remove('hidden'); $('#app').classList.add('hidden'); $('#logout').classList.add('hidden'); return; }
    if (user.email !== ADMIN_EMAIL) { $('#loginMsg').textContent = `החשבון ${user.email} אינו מנהל.`; A.signOut(auth); return; }
    $('#login').classList.add('hidden'); $('#app').classList.remove('hidden'); $('#logout').classList.remove('hidden');
    if (!M.user) { M.user = user; start(); }
  });
  $('#googleBtn').onclick = () => connect(true);
  $('#logout').onclick = () => { sessionStorage.removeItem(TOKEN_KEY); A.signOut(auth).then(() => location.reload()); };
})();

function start() {
  const { db, F } = M.fb;
  F.onSnapshot(F.doc(db, 'config', 'meet'), s => { M.cfg = s.data() || {}; fillCfg(); }, () => {});
  F.onSnapshot(F.doc(db, 'private', 'meet'), s => { M.priv = s.data() || {}; renderCals(); }, () => {});
  F.onSnapshot(F.doc(db, 'config', 'meetbusy'), s => { M.busyAt = s.data()?.at?.toMillis?.() || null; renderSync(); }, () => {});
  F.onSnapshot(F.query(F.collection(db, 'meet_req'), F.orderBy('start', 'desc'), F.limit(200)), async s => {
    M.reqs = s.docs.map(d => ({ id: d.id, ...d.data() }));
    renderList();
  }, e => { $('#meetList').innerHTML = `<div class="card hint">אי אפשר לקרוא את הבקשות (${esc(e.code)}). אולי כללי השרת עוד לא פורסמו.</div>`; });
  cleanOldSlots();
  if (token()) afterConnect();
  renderState();
}

// ---------- Google Calendar token ----------
function token() {
  try { const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null'); return t && t.exp > Date.now() + 60000 ? t.v : null; } catch { return null; }
}
async function connect(first) {
  const { auth, A } = M.fb;
  const p = new A.GoogleAuthProvider();
  SCOPES.forEach(s => p.addScope(s));
  p.setCustomParameters({ login_hint: ADMIN_EMAIL, prompt: 'select_account' });
  try {
    const res = first || !auth.currentUser ? await A.signInWithPopup(auth, p) : await A.reauthenticateWithPopup(auth.currentUser, p);
    if (res.user.email !== ADMIN_EMAIL) return;
    const v = A.GoogleAuthProvider.credentialFromResult(res)?.accessToken;
    if (!v) throw new Error('no token');
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ v, exp: Date.now() + 55 * 60000 }));
    toast('מחובר ליומן ✓'); afterConnect();
  } catch (e) {
    if (e.code === 'auth/unauthorized-domain') { $('#loginMsg').textContent = 'הדומיין לא מאושר ב-Firebase (Authentication → Settings → Authorized domains).'; return; }
    toast(e.code === 'auth/popup-blocked' ? 'הדפדפן חסם את החלון. צריך לאפשר חלונות קופצים לאתר.' : 'החיבור נכשל: ' + (e.code || e.message));
  }
  renderState();
}
async function gapi(path, opts = {}) {
  const t = token(); if (!t) { renderState(); throw new Error('לא מחובר ליומן'); }
  const r = await fetch(API + path, { ...opts, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  if (r.status === 401) { sessionStorage.removeItem(TOKEN_KEY); renderState(); throw new Error('החיבור ליומן פג. לחצו שוב על "חיבור ליומן".'); }
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || ('HTTP ' + r.status));
  return j;
}
async function afterConnect() {
  renderState();
  try {
    const j = await gapi('/users/me/calendarList?minAccessRole=freeBusyReader&maxResults=250');
    M.cals = (j.items || []).map(c => ({ id: c.id, name: c.summaryOverride || c.summary, primary: !!c.primary }));
    renderCals();
    await sync(true);
  } catch (e) { toast(e.message); }
}
function chosenCals() {
  if (Array.isArray(M.priv.calendars)) return M.priv.calendars;
  // first time: his own calendar and the yeshiva's calendars
  return (M.cals || []).filter(c => c.primary || /הר עציון/.test(c.name)).map(c => c.primary ? 'primary' : c.id).concat(M.cals ? [] : ['primary']);
}
async function freebusy(from, to) {
  const ids = chosenCals();
  const j = await gapi('/freeBusy', { method: 'POST', body: JSON.stringify({ timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), timeZone: 'Asia/Jerusalem', items: ids.map(id => ({ id })) }) });
  const out = [];
  for (const c of Object.values(j.calendars || {})) for (const b of c.busy || []) out.push([Date.parse(b.start), Date.parse(b.end)]);
  out.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const b of out) { const l = merged.at(-1); if (l && b[0] <= l[1]) l[1] = Math.max(l[1], b[1]); else merged.push([...b]); }
  return merged;
}
async function sync(quiet) {
  const { db, F } = M.fb;
  const cfg = meetCfg(M.cfg), now = Date.now();
  try {
    const busy = await freebusy(now, now + (cfg.ahead + 1) * 86400000);
    await F.setDoc(F.doc(db, 'config', 'meetbusy'), { busy: busy.map(([s, e]) => ({ s, e })), at: F.serverTimestamp() });
    if (!quiet) toast(`עודכן ✓ ${busy.length} זמנים תפוסים`);
  } catch (e) { toast('העדכון נכשל: ' + e.message); }
}

// ---------- requests ----------
const nameOf = r => r.name || r.email || 'משתמש לא ידוע';
const firstName = r => String(r.name || '').split(' ')[0];
const waLink = (phone, text) => phone ? `https://wa.me/972${phone.slice(1)}?text=${encodeURIComponent(text)}` : '';
function renderList() {
  const now = Date.now();
  const pend = M.reqs.filter(r => r.status === 'pending' && r.end > now);
  document.title = pend.length ? `(${pend.length}) ניהול פגישות` : 'ניהול פגישות';
  const coming = M.reqs.filter(r => r.status === 'approved' && r.end > now).sort((a, b) => a.start - b.start);
  const past = M.reqs.filter(r => !pend.includes(r) && !coming.includes(r)).slice(0, 20);
  const row = r => {
    const [t, c] = STATUS[r.status] || [r.status, ''];
    const msg = r.status === 'approved' ? `היי ${firstName(r)}, אישרתי את הפגישה ב${fullLabel(r.start)}.` : r.status === 'declined' ? `היי ${firstName(r)}, לא אוכל להיפגש ב${fullLabel(r.start)}. אפשר לבחור זמן אחר בדף.` : '';
    return `<div class="card" data-req="${r.id}">
      <div class="row wrapline"><b class="grow">${esc(fullLabel(r.start))}–${hhmm(r.end)}</b><span class="tag ${c}">${t}</span></div>
      <div>${esc(nameOf(r))} · <span dir="ltr">${esc(r.email || '')}</span>${r.phone ? ` · <span dir="ltr">${esc(r.phone.slice(0, 3) + '-' + r.phone.slice(3))}</span>` : ''}</div>
      <div class="hint">${esc(WHERE[r.where] || '')}${r.topic ? ' · ' + esc(r.topic) : ''}</div>
      <div class="actions">
        ${r.status === 'pending' && r.end > now ? '<button class="btn small primary" data-act="approve">אישור והוספה ליומן</button><button class="btn small danger" data-act="decline">דחייה</button>' : ''}
        ${r.status === 'approved' && r.end > now ? '<button class="btn small danger" data-act="cancel">ביטול הפגישה</button>' : ''}
        ${msg && r.phone ? `<a class="btn small" target="_blank" href="${waLink(r.phone, msg)}">הודעה בוואטסאפ</a>` : ''}
        ${msg && r.email ? `<a class="btn small" href="mailto:${encodeURIComponent(r.email)}?subject=${encodeURIComponent('הפגישה שביקשת')}&body=${encodeURIComponent(msg)}">מייל</a>` : ''}
      </div></div>`;
  };
  $('#meetList').innerHTML =
    `<h3 class="sect">מחכות לך (${pend.length})</h3>` + (pend.length ? pend.sort((a, b) => a.start - b.start).map(row).join('') : '<p class="hint" style="margin:0 4px">אין בקשות חדשות.</p>') +
    (coming.length ? `<h3 class="sect">פגישות שנקבעו</h3>` + coming.map(row).join('') : '') +
    (past.length ? `<details class="card"><summary><b>קודמות</b></summary>${past.map(row).join('')}</details>` : '');
}
$('#meetList').addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const r = M.reqs.find(x => x.id === b.closest('[data-req]').dataset.req); if (!r) return;
  b.disabled = true;
  try { await ({ approve, decline, cancel })[b.dataset.act](r); } catch (x) { toast(x.message || String(x)); }
  b.disabled = false;
});
async function approve(r) {
  if (!token()) { toast('קודם מתחברים ליומן, כדי שהפגישה תיכנס אליו'); await connect(); if (!token()) return; }
  const clash = (await freebusy(r.start, r.end)).length;
  if (clash && !confirm('יש לך כבר משהו ביומן בזמן הזה. לאשר בכל זאת?')) return;
  const ev = await gapi('/calendars/primary/events', { method: 'POST', body: JSON.stringify({
    summary: `פגישה עם ${nameOf(r)}`,
    description: [WHERE[r.where], r.email ? 'מייל: ' + r.email : '', r.phone ? 'טלפון: ' + r.phone : '', r.topic ? 'נושא: ' + r.topic : '', 'נקבעה בדף קביעת הפגישות'].filter(Boolean).join('\n'),
    start: { dateTime: new Date(r.start).toISOString(), timeZone: 'Asia/Jerusalem' },
    end: { dateTime: new Date(r.end).toISOString(), timeZone: 'Asia/Jerusalem' },
  }) });
  const { db, F } = M.fb;
  await F.updateDoc(F.doc(db, 'meet_req', r.id), { status: 'approved', eventId: ev.id, decidedAt: F.serverTimestamp() });
  toast('אושרה ונכנסה ליומן ✓');
}
async function decline(r) {
  if (!confirm(`לדחות את הבקשה של ${nameOf(r)}?`)) return;
  const { db, F } = M.fb, b = F.writeBatch(db);
  b.update(F.doc(db, 'meet_req', r.id), { status: 'declined', decidedAt: F.serverTimestamp() });
  b.delete(F.doc(db, 'meet_slots', String(r.start)));
  await b.commit(); toast('נדחתה. הזמן פנוי שוב בדף.');
}
async function cancel(r) {
  if (!confirm(`לבטל את הפגישה עם ${nameOf(r)}? היא תימחק גם מהיומן.`)) return;
  if (r.eventId) {
    if (!token()) { await connect(); if (!token()) return; }
    try { await gapi(`/calendars/primary/events/${encodeURIComponent(r.eventId)}`, { method: 'DELETE' }); }
    catch (x) { if (!/HTTP 410|deleted/i.test(x.message) && !confirm('לא הצלחתי למחוק מהיומן (' + x.message + '). לבטל בכל זאת?')) return; }
  }
  const { db, F } = M.fb, b = F.writeBatch(db);
  b.update(F.doc(db, 'meet_req', r.id), { status: 'cancelled', decidedAt: F.serverTimestamp() });
  b.delete(F.doc(db, 'meet_slots', String(r.start)));
  await b.commit(); toast('הפגישה בוטלה');
}
// locks of times that passed are not needed any more
async function cleanOldSlots() {
  const { db, F } = M.fb;
  try {
    const s = await F.getDocs(F.collection(db, 'meet_slots'));
    const old = s.docs.filter(d => Number(d.id) < Date.now() - 2 * 86400000);
    if (old.length) { const b = F.writeBatch(db); old.slice(0, 400).forEach(d => b.delete(d.ref)); await b.commit(); }
  } catch {}
}

// ---------- state + settings ----------
function renderState() {
  const t = token();
  $('#gcalState').textContent = t ? '✓ מחובר ליומן Google' : 'לא מחובר ליומן Google';
  $('#gcalConnect').textContent = t ? 'חיבור מחדש' : 'חיבור ליומן';
  $('#gcalSync').disabled = !t;
}
function renderSync() {
  $('#syncState').textContent = M.busyAt ? `הזמנים התפוסים בדף עודכנו לאחרונה ב־${new Date(M.busyAt).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}. הם מתעדכנים כשמתחברים ליומן כאן.`
    : 'הדף עוד לא יודע מה תפוס ביומן שלך. מתחברים ליומן, וזה מתעדכן.';
}
function fillCfg() {
  const c = meetCfg(M.cfg);
  $('#mOpen').checked = c.open; $('#mSlot').value = c.slot; $('#mAhead').value = c.ahead; $('#mNotice').value = c.notice;
  $('#mWin').innerHTML = DAYS.map((d, i) => `<div class="field"><label for="mw${i}">יום ${d}</label><input class="input" id="mw${i}" dir="ltr" value="${esc((c.windows[i] || []).join(', '))}"></div>`).join('');
}
function renderCals() {
  const ids = chosenCals();
  $('#mCals').innerHTML = M.cals ? M.cals.map(c => { const id = c.primary ? 'primary' : c.id; return `<label><input type="checkbox" value="${esc(id)}" ${ids.includes(id) ? 'checked' : ''}> ${esc(c.primary ? c.name + ' (שלי)' : c.name)}</label>`; }).join('')
    : `<p class="hint" style="margin:0">${ids.length} יומנים מסומנים.</p>`;
}
$('#gcalConnect').onclick = () => connect(false);
$('#gcalSync').onclick = () => sync(false);
$('#mSave').onclick = async () => {
  const windows = {};
  for (let i = 0; i < 7; i++) {
    const parts = $('#mw' + i).value.split(',').map(x => x.trim()).filter(Boolean);
    const bad = parts.find(x => !parseWindow(x));
    if (bad) { toast(`"${bad}" ביום ${DAYS[i]} לא בפורמט 13:00-14:00`); return; }
    windows[i] = parts;
  }
  const cfg = { open: $('#mOpen').checked, slot: +$('#mSlot').value, ahead: +$('#mAhead').value, notice: +$('#mNotice').value, windows };
  const { db, F } = M.fb;
  try {
    await F.setDoc(F.doc(db, 'config', 'meet'), meetCfg(cfg));
    if (M.cals) await F.setDoc(F.doc(db, 'private', 'meet'), { calendars: [...document.querySelectorAll('#mCals input:checked')].map(x => x.value) }, { merge: true });
    toast('נשמר ✓');
    if (token()) sync(true);
  } catch (e) { toast('שגיאה: ' + (e.code || e.message)); }
};
