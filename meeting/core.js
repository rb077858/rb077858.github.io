// meeting: requests for a meeting with the site's admin. Shared by the page (meeting/) and the admin page.
// Times are kept as milliseconds (UTC). Free times = the admin's weekly windows (Israel time),
// minus busy times synced from his Google Calendar (config/meetbusy), minus times someone already asked for (meet_slots).
export const TZ = 'Asia/Jerusalem';
export const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const WHERE = { phone: '📞 שיחת טלפון', video: '🎥 שיחת וידאו', yeshiva: '🏫 בישיבה' };

// Default windows, from the 9th-grade timetable: the lunch break (12:50-14:05, Tuesday מנחה at 14:00)
// and the evening after ערבית (20:00), not Thursday (משמר) and Wednesday only until 20:30.
export const DEFAULT_MEET = {
  open: true,
  slot: 30,          // minutes
  ahead: 14,         // days shown
  notice: 3,         // hours: no request closer than this
  windows: {
    0: ['13:00-14:00', '20:00-21:00'],
    1: ['13:00-14:00', '20:00-21:00'],
    2: ['13:00-13:30', '20:00-21:00'],
    3: ['13:00-14:00', '20:00-20:30'],
    4: ['13:00-14:00'],
    5: [], 6: [],
  },
};
export function meetCfg(c) {
  const d = DEFAULT_MEET, o = c || {};
  const w = {};
  for (let i = 0; i < 7; i++) w[i] = Array.isArray(o.windows?.[i]) ? o.windows[i] : d.windows[i];
  return { open: o.open ?? d.open, slot: clampInt(o.slot, 10, 120, d.slot), ahead: clampInt(o.ahead, 1, 60, d.ahead), notice: clampInt(o.notice, 0, 72, d.notice), windows: w };
}
function clampInt(v, lo, hi, def) { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; }

// ---- Israel time <-> ms ----
const fmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
export function parts(ms) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, min: +p.minute, s: +p.second };
}
const offsetAt = ms => { const p = parts(ms); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(ms / 1000) * 1000; };
// Israel wall time -> ms
export function zoned(y, m, d, h = 0, min = 0) {
  const guess = Date.UTC(y, m - 1, d, h, min);
  let ms = guess - offsetAt(guess);
  ms = guess - offsetAt(ms);
  return ms;
}
export const toMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
const pad = n => String(n).padStart(2, '0');
export const hhmm = ms => { const p = parts(ms); return `${pad(p.h)}:${pad(p.min)}`; };
export function dayLabel(ms, now = Date.now()) {
  const p = parts(ms), t = parts(now);
  const a = Date.UTC(p.y, p.m - 1, p.d), b = Date.UTC(t.y, t.m - 1, t.d), diff = Math.round((a - b) / 86400000);
  const wd = new Date(a).getUTCDay();
  const name = diff === 0 ? 'היום' : diff === 1 ? 'מחר' : `יום ${DAYS[wd]}`;
  return `${name}, ${p.d}.${p.m}`;
}
export const fullLabel = ms => `${dayLabel(ms)} · ${hhmm(ms)}`;

// "13:00-14:00" -> [780, 840] or null
export function parseWindow(s) {
  const m = String(s).trim().match(/^(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4];
  return a < b && b <= 24 * 60 ? [a, b] : null;
}

// All slots of the coming days: [{ start, end, free, why }]
// busy: [[s, e], ...] ms · taken: Set of start ms (as numbers)
export function slots(cfgIn, busy = [], taken = new Set(), now = Date.now()) {
  const cfg = meetCfg(cfgIn), out = [];
  const t = parts(now);
  const earliest = now + cfg.notice * 3600000;
  for (let i = 0; i < cfg.ahead; i++) {
    const base = new Date(Date.UTC(t.y, t.m - 1, t.d + i));
    const y = base.getUTCFullYear(), m = base.getUTCMonth() + 1, d = base.getUTCDate(), wd = base.getUTCDay();
    for (const w of cfg.windows[wd] || []) {
      const r = parseWindow(w); if (!r) continue;
      for (let s = r[0]; s + cfg.slot <= r[1]; s += cfg.slot) {
        const start = zoned(y, m, d, Math.floor(s / 60), s % 60), end = start + cfg.slot * 60000;
        if (start < earliest) continue;
        let why = '';
        if (taken.has(start)) why = 'taken';
        else if (busy.some(([a, b]) => a < end && b > start)) why = 'busy';
        out.push({ start, end, free: !why, why });
      }
    }
  }
  return out;
}
