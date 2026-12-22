/*!
 * reem.bi chat widget — https://chat.reembir.com
 *
 *   <script src="https://chat.reembir.com/widget.js" async></script>
 *
 * Optional attributes on the script tag:
 *   data-lang="he|en"         force a language (default: from the admin settings / the page)
 *   data-position="left|right"
 *   data-hide-launcher        hide the floating button (open it yourself with ReemChat.open())
 *   data-site="timlul"         the reem.bi site id, so agents see which site the customer is on
 *
 * The look (all optional; try them live at https://chat.reembir.com/theme/):
 *   data-preset="soft|flat|sharp"   the shape: soft (default), flat (solid colors), sharp (square, outlined)
 *   data-brand data-accent          main color, and the end of the gradient
 *   data-highlight                  a second color for the send button and the launcher icon
 *   data-ink data-muted data-line data-bg data-card   text, secondary text, lines, panel and card colors
 *   data-head="brand|plain"         header filled with the brand color, or quiet (panel color, a rule under it)
 *   data-head-bg data-head-ink data-on-brand          header background, and text colors on colored fills
 *                                   (text colors are picked to be readable if you leave them out)
 *   data-radius="0..40"             how round everything is
 *   data-gradient="false"  data-deco="false"          flat colors / no header ornaments
 *   data-shadow="soft|none|hard|<css box-shadow>"  data-border="1.5"   depth, or an outline (px)
 *   data-font='"Assistant", sans-serif'  data-font-head='"Frank Ruhl Libre", serif'  data-font-url="https://fonts.googleapis.com/..."
 *   data-launcher="round|pill|square"  data-launcher-label  data-launcher-icon="chat|help|headset|mail|wave"  data-size="62"
 *   data-width="390" data-height="640" data-offset-x="20" data-offset-y="20" data-position="left|right" data-z
 *   data-theme='{"brand":"#1a1814","radius":2}'   the same as one JSON object
 *   data-dark='{"bg":"#15130f","ink":"#f1ebdd"}'  what changes on a dark page / phone (the device setting, or <html data-theme="dark">)
 *   data-scheme="light|dark"        force one, ignoring the device
 * Or from the page's CSS:  :root { --reemchat-brand: #1a1814; --reemchat-radius: 2; }
 *
 * JavaScript API (available after load):
 *   ReemChat.open() · ReemChat.close() · ReemChat.toggle()
 *   ReemChat.identify({ name, email, phone })
 *   ReemChat.identify({ token })   the reem.bi sign-in token (auth.getToken()): agents see a verified account
 *   ReemChat.on('message' | 'open' | 'close' | 'ready', fn)
 *   ReemChat.attach(fn)            show the chat in the page's own window (the terminal of reembir.com): see "attach" below
 *   ReemChat.theme({ brand: '#1a1814', radius: 2 })   change the look while the page runs
 */
(function () {
  'use strict';
  if (window.ReemChat && window.ReemChat.__loaded) return;

  var script = document.currentScript || document.querySelector('script[src*="widget.js"]');
  var BASE = (script && script.src ? new URL(script.src) : new URL(location.href)).origin;
  var ATTR = function (n) { return script ? script.getAttribute('data-' + n) : null; };
  var LS_TOKEN = 'reemchat_token';
  var SS_OPEN = 'reemchat_open';

  // ---------------------------------------------------------------------------
  // Text
  // ---------------------------------------------------------------------------
  var I18N = {
    he: {
      dir: 'rtl', placeholder: 'כתבו הודעה…', send: 'שליחה', name: 'שם', email: 'אימייל', phone: 'טלפון',
      optional: 'לא חובה', start: 'התחלת שיחה', leave: 'שליחת הודעה', message: 'במה נוכל לעזור?', topic: 'בחרו נושא',
      online: 'מחוברים עכשיו', withAgent: 'בשיחה עם {name}', away: 'לא זמינים כרגע', seen: 'נקרא', sending: 'שולח…', failed: 'לא נשלח · לחצו לנסות שוב',
      ended: 'השיחה הסתיימה', reopened: 'השיחה נפתחה מחדש 💬', rateTitle: 'איך היה השירות?', rateThanks: 'תודה על הדירוג! 💚', comment: 'רוצים להוסיף משהו? (לא חובה)',
      submit: 'שליחה', newChat: 'התחלת שיחה חדשה', transcript: 'שליחת תמליל השיחה למייל', endChat: 'סיום השיחה',
      endConfirm: 'לסיים את השיחה?', yes: 'כן, לסיים', no: 'ביטול', soundOn: 'הפעלת צלילים', soundOff: 'השתקת צלילים',
      joined: '{name} הצטרף/ה לשיחה', transferred: 'השיחה הועברה ל{name}', typing: '{name} מקליד/ה', team: 'הצוות',
      offlineSent: 'קיבלנו את ההודעה! נחזור אליכם בהקדם למייל {email}.', offlineSentNoEmail: 'קיבלנו את ההודעה! נחזור אליכם בהקדם.',
      attach: 'צירוף קובץ', emoji: 'אימוג׳י', tooBig: 'הקובץ גדול מדי (עד 1.5MB)', powered: 'צ׳אט מאובטח · reem.bi',
      today: 'היום', yesterday: 'אתמול', reconnecting: 'מתחבר מחדש…', required: 'שדה חובה', badEmail: 'כתובת מייל לא תקינה',
      transcriptSent: 'התמליל נשלח ל-{email} ✓', yourEmail: 'כתובת המייל שלך', close: 'סגירה', menu: 'אפשרויות', open: 'פתיחת הצ׳אט',
      replyTime: 'בדרך כלל עונים תוך כמה דקות', you: 'את/ה', error: 'משהו השתבש, נסו שוב',
      payTitle: 'בקשת תשלום', payBtn: 'לתשלום מאובטח', paid: 'שולם ✓', payCancelled: 'בוטלה', payExpired: 'פג תוקף',
      validUntil: 'בתוקף עד {date}', untilClose: 'בתוקף עד סיום השיחה', payNote: 'התשלום מתבצע בהתחברות לחשבון reem.bi שלך',
      includes: 'כולל: {plan}', translated: 'תורגם אוטומטית', showOrig: 'הצגת המקור', showTr: 'הצגת התרגום',
    },
    en: {
      dir: 'ltr', placeholder: 'Write a message…', send: 'Send', name: 'Name', email: 'Email', phone: 'Phone',
      optional: 'optional', start: 'Start chat', leave: 'Send message', message: 'How can we help?', topic: 'Choose a topic',
      online: 'Online now', withAgent: 'Chatting with {name}', away: 'Away right now', seen: 'Seen', sending: 'Sending…', failed: 'Not sent · tap to retry',
      ended: 'This chat has ended', reopened: 'The chat was reopened 💬', rateTitle: 'How did we do?', rateThanks: 'Thanks for the feedback! 💚', comment: 'Anything to add? (optional)',
      submit: 'Submit', newChat: 'Start a new chat', transcript: 'Email me the transcript', endChat: 'End chat',
      endConfirm: 'End this chat?', yes: 'Yes, end it', no: 'Cancel', soundOn: 'Turn sounds on', soundOff: 'Mute sounds',
      joined: '{name} joined the chat', transferred: 'You were transferred to {name}', typing: '{name} is typing', team: 'The team',
      offlineSent: "Got it! We'll get back to you at {email} soon.", offlineSentNoEmail: "Got it! We'll get back to you soon.",
      attach: 'Attach a file', emoji: 'Emoji', tooBig: 'File is too large (max 1.5MB)', powered: 'Secure chat · reem.bi',
      today: 'Today', yesterday: 'Yesterday', reconnecting: 'Reconnecting…', required: 'Required', badEmail: 'Invalid email',
      transcriptSent: 'Transcript sent to {email} ✓', yourEmail: 'Your email', close: 'Close', menu: 'Options', open: 'Open chat',
      replyTime: 'We usually reply in a few minutes', you: 'You', error: 'Something went wrong, please try again',
      payTitle: 'Payment request', payBtn: 'Pay securely', paid: 'Paid ✓', payCancelled: 'Cancelled', payExpired: 'Expired',
      validUntil: 'Valid until {date}', untilClose: 'Valid until the chat ends', payNote: "You'll sign in to your reem.bi account to pay",
      includes: 'Includes: {plan}', translated: 'Auto-translated', showOrig: 'Show original', showTr: 'Show translation',
    },
  };

  var EMOJI = ['😀', '😂', '😊', '😍', '🙏', '👍', '👌', '👏', '🎉', '❤️', '💚', '🔥', '🤔', '😅', '😢', '😮', '🙌', '✅', '❌', '⭐', '👋', '💡', '📦', '📞'];

  var ICON = {
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9.3 9.3 0 0 1-3.8-.8L3 21l1.9-5A8.4 8.4 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5z"/><path d="M8 11h.01M12 11h.01M16 11h.01" stroke-width="2.6"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6l-.1 6.5L15 12 3.3 13.9z"/></svg>',
    clip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/></svg>',
    smile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/></svg>',
    dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
    exit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>',
    file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>',
    card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    // launcher icons (data-launcher-icon): chat (default), help, headset, mail, wave
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><path d="M9.2 9.3a2.9 2.9 0 0 1 5.6.9c0 1.9-2.8 2.3-2.8 4"/><path d="M12 17.6v.1"/></svg>',
    headset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14v-2a9 9 0 0 1 18 0v2"/><path d="M21 14v3a2 2 0 0 1-2 2h-1v-7h1a2 2 0 0 1 2 2zM3 14v3a2 2 0 0 0 2 2h1v-7H5a2 2 0 0 0-2 2z"/></svg>',
    wave: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M4 11v2M8 8v8M12 5v14M16 8v8M20 11v2"/></svg>',
  };

  // ---------------------------------------------------------------------------
  // Styles (inside a shadow root, so the host page can't break them)
  // ---------------------------------------------------------------------------
  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box;margin:0;padding:0;font-family:inherit}',
    // Every look is a variable; the theme (see THEME below) sets them. These are the defaults ("soft").
    '.root{--brand:#00a862;--accent:#0b3d25;--ink:#14201a;--muted:#6b7b73;--line:#e6ebe8;--bg:#f6f8f7;--card:#fff;--on-brand:#fff;--head-ink:#fff;--hi:var(--brand);--on-hi:var(--on-brand);--launcher-ink:var(--on-brand);' +
      '--font:"Rubik",system-ui,-apple-system,"Segoe UI",Arial,sans-serif;--font-head:var(--font);' +
      '--grad:linear-gradient(135deg,var(--brand),var(--accent));--grad-me:linear-gradient(135deg,var(--brand),color-mix(in srgb,var(--brand) 78%,var(--accent)));--grad-btn:linear-gradient(135deg,var(--brand),color-mix(in srgb,var(--brand) 70%,var(--accent)));' +
      '--r-panel:22px;--r-lg:18px;--r-md:12px;--r-btn:13px;--r-chip:20px;--r-tail:6px;--r-launcher:31px;--size:62px;--w:390px;--h:640px;--off-x:20px;--off-y:20px;' +
      '--shadow-panel:0 24px 70px -12px rgba(8,30,20,.35),0 0 0 1px rgba(0,0,0,.04);--shadow-card:0 1px 3px rgba(0,0,0,.05),0 6px 20px -8px rgba(0,0,0,.08);--shadow-bubble:0 1px 2px rgba(0,0,0,.06);' +
      '--shadow-launcher:0 10px 30px -6px color-mix(in srgb,var(--brand) 60%,transparent),0 4px 12px rgba(0,0,0,.15);--shadow-btn:0 6px 18px -6px color-mix(in srgb,var(--brand) 70%,transparent);' +
      '--panel-border:0 solid transparent;--card-border:0 solid transparent;--deco:block;' +
      'position:fixed;bottom:var(--off-y);z-index:2147483000;font-family:var(--font);font-size:15px;color:var(--ink);line-height:1.45;-webkit-font-smoothing:antialiased}',
    '.root.right{right:var(--off-x)}.root.left{left:var(--off-x)}',
    'button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}',
    'button:focus-visible,input:focus-visible,textarea:focus-visible{outline:2px solid var(--brand);outline-offset:2px}',

    /* launcher */
    '.launcher{position:relative;height:var(--size);min-width:var(--size);border-radius:var(--r-launcher);background:var(--grad);color:var(--launcher-ink);border:var(--panel-border);display:flex;align-items:center;justify-content:center;gap:10px;box-shadow:var(--shadow-launcher);transition:transform .25s cubic-bezier(.34,1.56,.64,1),box-shadow .25s;animation:pop .5s cubic-bezier(.34,1.56,.64,1) both}',
    '.launcher:hover{transform:scale(1.06) translateY(-2px)}',
    '.launcher .ic{width:calc(var(--size)*.45);height:calc(var(--size)*.45);display:grid;place-items:center;transition:transform .35s cubic-bezier(.34,1.56,.64,1),opacity .2s;position:absolute}',
    '.launcher .ic svg{width:100%;height:100%}',
    '.launcher .ic.x{opacity:0;transform:rotate(-90deg) scale(.5)}',
    '.open .launcher .ic.c{opacity:0;transform:rotate(90deg) scale(.5)}',
    '.open .launcher .ic.x{opacity:1;transform:none}',
    '.launcher.pill{padding:0 22px 0 20px}.launcher.pill .ic{position:static}.launcher.pill .ic.x{display:none}',
    '.launcher .lbl{font-weight:600;font-size:15px;white-space:nowrap}',
    '.open .launcher.pill{padding:0;width:var(--size)}.open .launcher.pill .lbl,.open .launcher.pill .ic.c{display:none}.open .launcher.pill .ic.x{display:grid}',
    '.badge{position:absolute;top:-4px;inset-inline-end:-4px;min-width:22px;height:22px;padding:0 6px;border-radius:11px;background:#ff3b5c;color:#fff;font-size:12px;font-weight:700;display:grid;place-items:center;border:2.5px solid var(--bg);animation:pop .4s cubic-bezier(.34,1.56,.64,1)}',
    '.hide{display:none!important}',

    /* teaser */
    '.teaser{position:absolute;bottom:calc(var(--size) + 14px);width:260px;background:var(--card);border-radius:var(--r-lg);border:var(--card-border);padding:14px 16px;box-shadow:0 12px 40px -8px rgba(0,0,0,.25);cursor:pointer;animation:rise .5s cubic-bezier(.34,1.56,.64,1) both;font-size:14.5px}',
    '.right .teaser{right:0}.left .teaser{left:0}',
    '.teaser .x{position:absolute;top:-8px;inset-inline-start:-8px;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.2);display:grid;place-items:center;color:var(--muted)}',
    '.teaser .x svg{width:12px;height:12px}',
    '.teaser .who{display:flex;align-items:center;gap:8px;margin-bottom:6px;font-size:12.5px;color:var(--muted)}',

    /* panel */
    '.panel{position:absolute;bottom:calc(var(--size) + 16px);width:var(--w);height:min(var(--h),calc(100vh - 110px));background:var(--bg);border-radius:var(--r-panel);border:var(--panel-border);overflow:hidden;display:flex;flex-direction:column;box-shadow:var(--shadow-panel);transform-origin:bottom right;opacity:0;pointer-events:none}',
    // Opening / closing: smooth (no bounce). render() rebuilds the panel, so it is a keyframe animation with a
    // negative delay for the time already played, and a re-render in the middle continues it seamlessly.
    '.panel.in{animation:panin .42s cubic-bezier(.22,1,.36,1) both}.panel.out{animation:panout .24s cubic-bezier(.4,0,1,1) both}',
    '@keyframes panin{from{opacity:0;transform:translateY(18px) scale(.96)}to{opacity:1;transform:none}}',
    '@keyframes panout{from{opacity:1;transform:none}to{opacity:0;transform:translateY(12px) scale(.97)}}',
    // while there is only a form (no conversation yet) the panel is as tall as the form, not a mostly empty tall box
    '.panel.formmode{height:auto;max-height:min(var(--h),calc(100vh - 110px))}.panel.formmode .body{flex:0 1 auto}',
    '.backdrop{display:none}',
    '.right .panel{right:0}.left .panel{left:0;transform-origin:bottom left}',
    '.open .panel{opacity:1;pointer-events:auto}',

    /* header */
    '.head{position:relative;background:var(--head-bg,var(--grad));color:var(--head-ink);padding:18px 18px 22px;flex-shrink:0;overflow:hidden;border-bottom:var(--head-border,0 solid transparent)}',
    '.head:before{content:"";display:var(--deco);position:absolute;width:220px;height:220px;border-radius:50%;background:rgba(255,255,255,.08);top:-120px;inset-inline-end:-60px}',
    '.head:after{content:"";display:var(--deco);position:absolute;width:140px;height:140px;border-radius:50%;background:rgba(255,255,255,.06);bottom:-90px;inset-inline-start:30px}',
    '.head-row{position:relative;z-index:1;display:flex;align-items:center;gap:12px}',
    '.head h2{font-family:var(--font-head);font-size:18px;font-weight:700;letter-spacing:-.2px}',
    '.head p{font-size:13px;opacity:.85;margin-top:2px;display:flex;align-items:center;gap:6px}',
    '.dot{width:8px;height:8px;border-radius:50%;background:#4ade80;box-shadow:0 0 0 3px rgba(74,222,128,.3);flex-shrink:0}',
    '.dot.off{background:#fbbf24;box-shadow:0 0 0 3px rgba(251,191,36,.3)}',
    '.head .grow{flex:1;min-width:0}',
    '.hbtn{width:34px;height:34px;border-radius:var(--r-md);display:grid;place-items:center;color:var(--head-ink);opacity:.9;transition:background .15s}',
    '.hbtn:hover{background:color-mix(in srgb,var(--head-ink) 14%,transparent);opacity:1}.hbtn svg{width:20px;height:20px}',
    '.avatars{display:flex;flex-direction:row-reverse;justify-content:flex-end}',
    '.av{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:14px;color:var(--on-brand);border:2.5px solid rgba(255,255,255,.9);flex-shrink:0;position:relative;text-transform:uppercase}',
    '.avatars .av{margin-inline-start:-10px}.avatars .av:last-child{margin-inline-start:0}',
    '.av.sm{width:28px;height:28px;font-size:11.5px;border-width:2px;border-color:#fff}',
    '.av.team{background:color-mix(in srgb,var(--head-ink) 16%,transparent);backdrop-filter:blur(4px)}.av.team svg{width:20px;height:20px}',
    '.conn{position:relative;z-index:1;margin-top:10px;font-size:12px;background:rgba(0,0,0,.18);border-radius:8px;padding:4px 10px;display:inline-block}',

    /* menu */
    '.menu{position:absolute;top:62px;inset-inline-end:14px;z-index:5;background:var(--card);border-radius:var(--r-lg);border:var(--card-border);box-shadow:0 12px 36px -6px rgba(0,0,0,.25);padding:6px;min-width:230px;animation:rise .2s ease both}',
    '.menu button{display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px;border-radius:var(--r-md);font-size:14px;text-align:start;color:var(--ink)}',
    '.menu button:hover{background:var(--bg)}.menu svg{width:18px;height:18px;color:var(--muted)}',
    '.menu .danger,.menu .danger svg{color:#e11d48}',

    /* body */
    '.body{flex:1;overflow-y:auto;overflow-x:hidden;padding:18px 16px 8px;overscroll-behavior:contain}',
    '.body::-webkit-scrollbar{width:6px}.body::-webkit-scrollbar-thumb{background:#cfd8d3;border-radius:3px}',

    /* welcome / form */
    '.card{background:var(--form-bg,var(--card));border-radius:var(--r-lg);border:var(--card-border);padding:18px;box-shadow:var(--shadow-card)}',
    '.card.fresh{animation:rise .4s ease both}',
    '.greet{font-size:15.5px;line-height:1.55;margin-bottom:16px;white-space:pre-wrap}',
    '.greet-title{font-family:var(--font-head);font-size:19px;font-weight:700;margin-bottom:6px}',
    '.field{margin-bottom:12px}',
    '.field label{display:block;font-size:12.5px;font-weight:600;color:var(--muted);margin-bottom:5px}',
    '.field label i{font-style:normal;font-weight:400;opacity:.8}',
    '.input{width:100%;border:1.5px solid var(--line);border-radius:var(--r-md);padding:11px 13px;font-size:15px;background:color-mix(in srgb,var(--card) 70%,var(--bg));color:var(--ink);transition:border-color .15s,box-shadow .15s,background .15s;resize:none}',
    '.input:focus{outline:0;border-color:var(--brand);background:var(--card);box-shadow:0 0 0 4px color-mix(in srgb,var(--brand) 15%,transparent)}',
    '.input.err{border-color:#e11d48}',
    '.errmsg{color:#e11d48;font-size:12px;margin-top:4px}',
    '.chips{display:flex;flex-wrap:wrap;gap:8px}',
    '.chip{border:1.5px solid var(--line);border-radius:var(--r-chip);padding:7px 14px;font-size:13.5px;background:var(--card);transition:all .15s}',
    '.chip:hover{border-color:var(--brand)}.chip.on{background:var(--brand);border-color:var(--brand);color:var(--on-brand)}',
    '.btn{width:100%;display:flex;align-items:center;justify-content:center;gap:8px;background:var(--grad-btn);color:var(--on-brand);font-weight:600;font-size:15.5px;padding:13px;border-radius:var(--r-btn);border:var(--card-border);margin-top:6px;transition:transform .15s,box-shadow .15s,opacity .15s;box-shadow:var(--shadow-btn)}',
    '.btn:hover{transform:translateY(-1px)}.btn:disabled{opacity:.6;cursor:default;transform:none}',
    '.btn svg{width:18px;height:18px}[dir=rtl] .btn svg{transform:scaleX(-1)}',
    '.btn.ghost{background:var(--card);color:var(--ink);border:1.5px solid var(--line);box-shadow:none}',

    /* messages */
    '.day{text-align:center;margin:14px 0 10px;font-size:11.5px;color:var(--muted);font-weight:600;letter-spacing:.3px}',
    '.row{display:flex;align-items:flex-end;gap:8px;margin-bottom:3px}',
    '.row.fresh{animation:msgin .32s ease-out both}',
    '.row.me{flex-direction:row-reverse}',
    '.row .av.sm{visibility:hidden}.row.last .av.sm{visibility:visible}',
    '.stack{display:flex;flex-direction:column;max-width:78%;min-width:0}',
    '.me .stack{align-items:flex-end}',
    '.sender{font-size:11.5px;color:var(--muted);margin:8px 6px 3px;font-weight:600}',
    '.bubble{padding:10px 14px;border-radius:var(--r-lg);font-size:14.8px;line-height:1.5;white-space:pre-wrap;word-wrap:break-word;overflow-wrap:anywhere;background:var(--card);border:var(--bubble-border,var(--card-border));box-shadow:var(--shadow-bubble);border-end-start-radius:var(--r-tail)}',
    '.me .bubble{background:var(--grad-me);color:var(--on-brand);border-color:transparent;border-end-start-radius:var(--r-lg);border-end-end-radius:var(--r-tail)}',
    '.bubble a{color:inherit;text-decoration:underline;text-underline-offset:2px}',
    '.bubble.img{padding:4px;background:var(--card)!important}.bubble.img img{display:block;max-width:220px;max-height:240px;border-radius:var(--r-md);cursor:zoom-in}',
    '.bubble.filebox{display:flex;align-items:center;gap:10px;text-decoration:none}.bubble.filebox svg{width:22px;height:22px;flex-shrink:0}',
    '.bubble.emoji-only{background:none!important;box-shadow:none;font-size:34px;padding:0 4px;line-height:1.2}',
    '.meta{font-size:11px;color:var(--muted);margin:3px 8px 6px;display:flex;align-items:center;gap:4px}',
    '.meta svg{width:13px;height:13px;color:var(--brand)}',
    '.meta.fail{color:#e11d48;cursor:pointer}',
    '.pending .bubble{opacity:.65}',
    '.trnote{display:block;margin-top:5px;font-size:11px;opacity:.7;text-decoration:underline;text-underline-offset:2px;color:inherit}',
    '.paycard{background:var(--card);border-radius:var(--r-lg);padding:14px 16px;box-shadow:var(--shadow-card);border:1.5px solid color-mix(in srgb,var(--brand) 30%,transparent);min-width:220px;border-end-start-radius:var(--r-tail)}',
    '.pc-top{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:600;color:var(--muted)}',
    '.pc-ic{width:26px;height:26px;border-radius:8px;background:color-mix(in srgb,var(--brand) 14%,transparent);color:var(--brand);display:grid;place-items:center}.pc-ic svg{width:16px;height:16px}',
    '.pc-st{margin-inline-start:auto;font-size:11.5px;padding:2px 9px;border-radius:10px;background:var(--bg)}',
    '.paycard.paid .pc-st{background:color-mix(in srgb,var(--brand) 15%,transparent);color:var(--brand)}',
    '.pc-amount{font-size:26px;font-weight:700;margin:8px 0 2px;direction:ltr;text-align:start;letter-spacing:-.5px}',
    '[dir=rtl] .pc-amount{text-align:right}',
    '.pc-desc{font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere}',
    '.pc-meta{font-size:12px;color:var(--muted);margin-top:6px}',
    '.paycard .btn{margin-top:12px;text-decoration:none;padding:11px}',
    '.pc-note{font-size:11px;color:var(--muted);margin-top:7px;text-align:center}',
    '.paycard.cancelled,.paycard.expired{opacity:.7;border-color:var(--line)}',
    '.paycard.cancelled .pc-amount,.paycard.expired .pc-amount{text-decoration:line-through}',
    '.event{text-align:center;margin:12px 0}',
    '.event.fresh{animation:fade .3s ease both}',
    '.event span{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--muted);background:color-mix(in srgb,var(--ink) 5%,transparent);padding:5px 12px;border-radius:var(--r-chip)}',
    '.typing-slot{height:44px;position:relative}',
    '.typing{display:flex;align-items:flex-end;gap:8px;position:absolute;bottom:2px;inset-inline-start:0;animation:fade .25s ease both}',
    '.typing .bubble{display:flex;gap:4px;padding:14px 16px}',
    '.typing i{width:7px;height:7px;border-radius:50%;background:#9fb0a7;animation:blink 1.3s infinite both}',
    '.typing i:nth-child(2){animation-delay:.18s}.typing i:nth-child(3){animation-delay:.36s}',

    /* ended / rating */
    '.ended{margin:14px 0 6px}',
    '.ended h3{font-size:16px;font-weight:700;text-align:center;margin-bottom:4px}',
    '.ended p{text-align:center;color:var(--muted);font-size:13.5px;margin-bottom:12px}',
    '.stars{display:flex;justify-content:center;gap:6px;margin:8px 0 12px;direction:ltr}',
    '.stars button{width:40px;height:40px;color:#d9e0dc;transition:transform .15s,color .15s}',
    '.stars button svg{width:36px;height:36px}.stars button:hover{transform:scale(1.18)}',
    '.stars button.on{color:#fbbf24}',
    '.success{display:flex;align-items:center;gap:10px;justify-content:center;color:var(--brand);font-weight:600;padding:6px}',

    /* composer */
    '.foot{padding:10px 12px 8px;background:var(--bg);flex-shrink:0}',
    '.composer{display:flex;align-items:flex-end;gap:4px;background:var(--card);border-radius:var(--r-lg);padding:6px 6px 6px 6px;box-shadow:var(--shadow-card);border:1.5px solid var(--card-line,transparent);transition:border-color .15s}',
    '.composer:focus-within{border-color:color-mix(in srgb,var(--brand) 45%,transparent)}',
    '.composer textarea{flex:1;border:0;outline:0;resize:none;font-size:15px;line-height:1.45;padding:8px 6px;max-height:120px;min-height:22px;background:transparent;color:var(--ink)}',
    '.cbtn{width:36px;height:36px;border-radius:var(--r-md);display:grid;place-items:center;color:var(--muted);flex-shrink:0;transition:background .15s,color .15s}',
    '.cbtn:hover{background:var(--bg);color:var(--ink)}.cbtn svg{width:21px;height:21px}',
    '.sendbtn{background:var(--hi);color:var(--on-hi);transform:scale(.85);opacity:.4;transition:all .2s cubic-bezier(.34,1.56,.64,1)}',
    '.sendbtn.ready{transform:none;opacity:1}.sendbtn:hover{background:var(--hi);color:var(--on-hi);filter:brightness(1.08)}',
    '[dir=rtl] .sendbtn svg{transform:scaleX(-1)}',
    '.emojis{display:grid;grid-template-columns:repeat(8,1fr);gap:2px;background:var(--card);border-radius:var(--r-lg);padding:8px;margin-bottom:8px;box-shadow:0 4px 16px -6px rgba(0,0,0,.15);animation:rise .2s ease both}',
    '.emojis button{font-size:22px;height:38px;border-radius:9px;transition:background .1s,transform .1s}.emojis button:hover{background:var(--bg);transform:scale(1.15)}',
    '.brandline{text-align:center;font-size:11px;color:#9fb0a7;padding-top:7px;letter-spacing:.2px}',
    '.brandline b{color:var(--muted)}',

    /* toast + lightbox */
    '.toast{position:absolute;bottom:90px;left:50%;transform:translateX(-50%);background:var(--ink);color:var(--bg);padding:9px 16px;border-radius:var(--r-md);font-size:13.5px;z-index:9;animation:rise .25s ease both;white-space:nowrap;max-width:90%;overflow:hidden;text-overflow:ellipsis}',
    '.lightbox{position:fixed;inset:0;background:rgba(0,0,0,.85);display:grid;place-items:center;z-index:10;cursor:zoom-out;animation:fade .2s}',
    '.lightbox img{max-width:92vw;max-height:92vh;border-radius:12px}',
    '.confirm{position:absolute;inset:0;background:rgba(10,25,18,.45);backdrop-filter:blur(3px);z-index:8;display:grid;place-items:center;padding:24px;animation:fade .2s}',
    '.confirm .card{width:100%;text-align:center;background:var(--card)}.confirm h3{font-size:17px;margin-bottom:14px}',
    '.confirm .btns{display:flex;gap:8px}.confirm .btn{margin:0}',
    '.btn.danger{background:#e11d48;box-shadow:none}',

    '@keyframes pop{from{transform:scale(0)}to{transform:scale(1)}}',
    '@keyframes rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}',
    '@keyframes fade{from{opacity:0}to{opacity:1}}',
    '@keyframes msgin{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}',
    '@keyframes blink{0%,80%,100%{opacity:.35;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}',

    '@media (max-width:480px){',
    ' .root{bottom:14px}.root.right{right:14px}.root.left{left:14px}',
    // Phone: a sheet that slides up smoothly from the bottom (the page stays visible above it), not the whole screen.
    ' .open .backdrop{display:block;position:fixed;inset:0;background:rgba(0,0,0,.5);animation:fade .25s both}',
    ' .panel.formmode{height:auto;max-height:min(78dvh,var(--h))}',
    ' .panel{position:fixed;left:10px;right:10px;top:auto;bottom:max(10px,env(safe-area-inset-bottom));width:auto;height:min(78vh,640px);height:min(78dvh,var(--h));border-radius:var(--r-panel);transform-origin:bottom center}',
    // The keyboard is open (see trackViewport): the sheet sits right above it and takes the room that is left, so the
    // messages, the field and the send button are all in view. Fields are 16px: smaller ones make iOS zoom the page in.
    ' :host([data-kbd]) .panel,:host([data-kbd]) .panel.formmode{left:6px;right:6px;bottom:calc(var(--rc-kb,0px) + 6px);height:calc(var(--rc-vvh,100dvh) - 12px);max-height:calc(var(--rc-vvh,100dvh) - 12px);animation:none}',
    ' :host([data-kbd]) .panel.formmode{height:auto}',
    ' .composer textarea,.input{font-size:16px}',
    ' .panel.in{animation:sheetin .48s cubic-bezier(.22,1,.36,1) both}.panel.out{animation:sheetout .28s cubic-bezier(.4,0,1,1) both}',
    ' @keyframes sheetin{from{opacity:.6;transform:translateY(105%)}to{opacity:1;transform:none}}',
    ' @keyframes sheetout{from{opacity:1;transform:none}to{opacity:.6;transform:translateY(105%)}}',
    ' .open .launcher{display:none}',
    '}',
    '@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}',
  ].join('\n');

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    [].concat(children || []).forEach(function (c) {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }

  function linkify(text) {
    var frag = document.createDocumentFragment();
    var re = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      frag.appendChild(h('a', { href: m[1], target: '_blank', rel: 'noopener noreferrer' }, m[1]));
      last = m.index + m[1].length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    return frag;
  }

  function initials(name) {
    var p = String(name || '?').trim().split(/\s+/);
    return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase();
  }

  var isEmojiOnly = function (s) { return /^(\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s){1,8}$/u.test(s) && !/\d/.test(s); };
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  function sstore(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { return null; } }

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  var S = {
    token: store(LS_TOKEN), visitor: null, settings: null, available: false, agents: [],
    conv: null, messages: [], open: false, unread: 0, typing: null, agentReadAt: 0,
    ws: null, wsTries: 0, connected: false, lang: 'he', menu: false, emoji: false,
    form: { name: '', email: '', phone: '', topic: '', text: '' }, errors: {}, busy: false,
    rated: false, rateValue: 0, sound: store('reemchat_sound') !== '0', listeners: {}, pending: {}, orig: {},
    shown: {}, // what's already on screen — only new things animate in (the list is redrawn on every change)
  };
  var T = function (k, vars) {
    var s = (I18N[S.lang] || I18N.he)[k] || k;
    if (vars) for (var v in vars) s = s.replace('{' + v + '}', vars[v]);
    return s;
  };
  var txt = function (k) { return (S.settings && S.settings.texts[S.lang] && S.settings.texts[S.lang][k]) || ''; };
  function emit(ev, data) { (S.listeners[ev] || []).forEach(function (fn) { try { fn(data); } catch (e) { /* ignore */ } }); }

  // ---------------------------------------------------------------------------
  // Network
  // ---------------------------------------------------------------------------
  function api(path, body, isForm, extra) {
    var headers = extra ? Object.assign({}, extra) : {};
    if (S.token) headers.authorization = 'Bearer ' + S.token;
    if (!isForm) headers['content-type'] = 'application/json';
    return fetch(BASE + '/api/v/' + path, { method: 'POST', headers: headers, body: isForm ? body : JSON.stringify(body || {}) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) { var e = new Error(d.message || T('error')); e.status = r.status; e.code = d.error; throw e; }
          return d;
        });
      });
  }

  function connect() {
    if (!S.token || S.ws || S.blocked) return;
    var ws;
    try { ws = new WebSocket(BASE.replace(/^http/, 'ws') + '/ws/visitor?t=' + encodeURIComponent(S.token)); } catch (e) { return; }
    S.ws = ws;
    ws.onopen = function () {
      S.connected = true; S.wsTries = 0; render();
      if (S.reconnectSync) { S.reconnectSync = false; refresh(); }
      S.pingTimer = setInterval(function () { try { ws.send('ping'); } catch (e) { /* closed */ } }, 25000);
    };
    ws.onmessage = function (e) { if (e.data !== 'pong') { try { onEvent(JSON.parse(e.data)); } catch (err) { /* ignore */ } } };
    ws.onclose = function (e) {
      clearInterval(S.pingTimer);
      S.ws = null; S.connected = false;
      if (e.code === 4003) { S.blocked = true; teardown(); return; }
      S.reconnectSync = true;
      var delay = Math.min(30000, 1000 * Math.pow(2, S.wsTries++)) + Math.random() * 1000;
      setTimeout(connect, delay);
      render();
    };
  }

  function refresh() {
    return api('init', { token: S.token, url: location.href, title: document.title, site: ATTR('site') || undefined }).then(function (d) {
      if (d.blocked) { S.blocked = true; teardown(); return; }
      applyInit(d);
      render(true);
    }).catch(function () { /* offline, try later */ });
  }

  function applyInit(d) {
    if (d.token) { S.token = d.token; store(LS_TOKEN, d.token); }
    S.captchaKey = d.captcha || null; S.visitor = d.visitor; S.settings = d.settings; S.available = d.available; S.agents = d.agents || [];
    S.conv = d.conversation; S.messages = d.messages || [];
    S.messages.forEach(function (m) { S.shown[msgKey(m)] = 1; });
    S.agentReadAt = (d.conversation && d.conversation.agent_read_at) || 0;
    S.form.name = S.form.name || d.visitor.name || ''; S.form.email = S.form.email || d.visitor.email || ''; S.form.phone = S.form.phone || d.visitor.phone || '';
    var seen = +store('reemchat_seen_' + (S.conv && S.conv.id)) || 0;
    S.unread = S.open ? 0 : S.messages.filter(function (m) { return m.sender_type === 'agent' && m.id > seen; }).length;
  }

  function msgKey(m) { return (m.meta && m.meta.client_id) || m.id; }
  /** 'fresh' the first time something is drawn, so it animates in once and never again. */
  function fresh(key) {
    if (S.shown[key]) return '';
    S.shown[key] = 1;
    return ' fresh';
  }

  function onEvent(ev) {
    if (ev.t === 'message') {
      if (ev.message.sender_type === 'agent') { S.typing = null; clearTimeout(S.typingTimer); }
      if (!S.conv || S.conv.id !== ev.convId) { refresh(); return; }
      addMessage(ev.message);
      if (ev.message.sender_type === 'agent') {
        S.typing = null;
        if (S.attached && !document.hidden) markRead();
        else if (!S.open || document.hidden) { S.unread++; ding(); flashTitle(); }
        else markRead();
        emit('message', ev.message);
      }
      render();
    } else if (ev.t === 'message_update') {
      if (!S.conv || S.conv.id !== ev.convId) return;
      for (var i = 0; i < S.messages.length; i++) if (S.messages[i].id === ev.message.id) S.messages[i] = ev.message;
      render();
    } else if (ev.t === 'typing') {
      S.typing = ev.on ? { name: ev.name } : null;
      clearTimeout(S.typingTimer);
      if (ev.on) S.typingTimer = setTimeout(function () { S.typing = null; drawTyping(); }, 8000);
      drawTyping();
    } else if (ev.t === 'read') {
      S.agentReadAt = ev.at; render();
    } else if (ev.t === 'closed') {
      if (S.conv && S.conv.id === ev.convId) { S.conv.status = 'closed'; S.conv.closedAt = Date.now(); S.rated = false; S.rateValue = 0; }
      S.typing = null;
      render(true);
    } else if (ev.t === 'reopened') {
      // The agent reopened the chat: back to the live conversation (no "thanks for the rating" card),
      // even if the customer had already started a new one or closed the window.
      S.rated = false; S.rateValue = 0; S.confirm = false;
      refresh().then(function () { connect(); if (!S.attached) setOpen(true); render(true); });
    } else if (ev.t === 'availability') {
      S.available = ev.available; S.agents = ev.agents || []; render();
    } else if (ev.t === 'settings') {
      S.settings = ev.settings; applyTheme(); render();
    } else if (ev.t === 'open') {
      if (S.attached) { if (!S.conv || S.conv.status === 'closed') refresh(); return; }
      if (!S.conv || S.conv.status === 'closed') refresh().then(function () { setOpen(true); });
      else setOpen(true);
    } else if (ev.t === 'blocked') {
      S.blocked = true; teardown();
    }
  }

  function addMessage(m) {
    for (var i = 0; i < S.messages.length; i++) {
      var x = S.messages[i];
      if (x.id === m.id || (x._pending && m.meta && m.meta.client_id && x.meta && x.meta.client_id === m.meta.client_id)) { S.messages[i] = m; return; }
    }
    S.messages.push(m);
  }

  function markRead() {
    if (!S.conv) return;
    var lastAgent = S.messages.filter(function (m) { return m.sender_type === 'agent'; }).pop();
    if (lastAgent) store('reemchat_seen_' + S.conv.id, String(lastAgent.id));
    S.unread = 0;
    if (S.ws && S.connected) { try { S.ws.send(JSON.stringify({ t: 'read' })); } catch (e) { /* closed */ } }
  }

  var typingSentAt = 0, typingOn = false, typingStop, typingTrail;
  function sendTyping(text) {
    if (!S.ws || !S.connected || !S.conv || S.conv.status !== 'open') return;
    var now = Date.now();
    clearTimeout(typingStop);
    clearTimeout(typingTrail);
    var push = function () {
      typingSentAt = Date.now(); typingOn = true;
      try { S.ws.send(JSON.stringify({ t: 'typing', on: true, text: text })); } catch (e) { /* closed */ }
    };
    if (text && (now - typingSentAt > 700 || !typingOn)) push();
    else if (text) typingTrail = setTimeout(push, 700 - (now - typingSentAt)); // keep the agent's preview up to date
    if (!text) typingOn = false;
    typingStop = setTimeout(function () {
      typingOn = false;
      try { S.ws.send(JSON.stringify({ t: 'typing', on: false })); } catch (e) { /* closed */ }
    }, text ? 4000 : 0);
  }

  // ---------------------------------------------------------------------------
  // Sound + title flash
  // ---------------------------------------------------------------------------
  var audioCtx;
  function ding() {
    if (!S.sound || !S.settings || !S.settings.sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      var t = audioCtx.currentTime;
      [[880, 0], [1320, 0.11]].forEach(function (n) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'sine'; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t + n[1]);
        g.gain.exponentialRampToValueAtTime(0.18, t + n[1] + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + n[1] + 0.35);
        o.connect(g); g.connect(audioCtx.destination); o.start(t + n[1]); o.stop(t + n[1] + 0.4);
      });
    } catch (e) { /* no audio */ }
  }
  var origTitle = document.title, flashTimer;
  function flashTitle() {
    if (!document.hidden || flashTimer) return;
    origTitle = document.title;
    var on = false;
    flashTimer = setInterval(function () {
      on = !on;
      document.title = on ? '💬 (' + S.unread + ') ' + (S.lang === 'he' ? 'הודעה חדשה' : 'New message') : origTitle;
    }, 1200);
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      if (flashTimer) { clearInterval(flashTimer); flashTimer = null; document.title = origTitle; }
      if (S.open) { markRead(); render(); }
    }
  });

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------
  function setOpen(open) {
    if (S.open === open) return;
    if (!open) { try { var act = shadow && shadow.activeElement; if (act && act.blur) act.blur(); } catch (e) { /* nothing focused */ } }
    S.open = open; S.menu = false; S.emoji = false; S.teaser = false;
    S.animAt = Date.now();
    sstore(SS_OPEN, open ? '1' : null);
    if (open) { markRead(); connect(); }
    render(true);
    emit(open ? 'open' : 'close');
    if (open) setTimeout(function () { var el = shadow.querySelector('textarea, input'); if (el && window.innerWidth > 480) el.focus(); }, 320);
  }

  function needsForm() {
    if (S.conv && S.conv.status === 'open') return false;
    if (!S.available) return true;
    var p = S.settings.prechat;
    if (S.settings.topics.length && !S.conv) return true;
    if (!p.enabled) return false;
    return ['name', 'email', 'phone'].some(function (f) { return p[f] === 'required' && !S.visitor[f]; }) ||
      (!S.conv && ['name', 'email', 'phone'].some(function (f) { return p[f] !== 'hidden' && !S.visitor[f]; }));
  }

  function validateForm() {
    var p = S.settings.prechat, e = {}, f = S.form, offline = !S.available;
    ['name', 'email', 'phone'].forEach(function (k) {
      var mode = offline && k === 'email' ? 'required' : offline && k === 'name' && p.name === 'hidden' ? 'optional' : p.enabled ? p[k] : 'hidden';
      if (mode === 'required' && !String(f[k]).trim()) e[k] = T('required');
    });
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = T('badEmail');
    if (!f.text.trim()) e.text = T('required');
    S.errors = e;
    return !Object.keys(e).length;
  }

  function submitForm() {
    if (S.busy || !validateForm()) { render(); return; }
    var f = S.form;
    var text = f.text.trim();
    f.text = '';
    sendMessage(text, { name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim(), topic: f.topic });
  }

  var captchaLoad = null;
  function captchaToken(action) {
    if (!S.captchaKey) return Promise.resolve('');
    if (!captchaLoad) {
      captchaLoad = new Promise(function (resolve) {
        var sc = document.createElement('script');
        sc.src = 'https://www.google.com/recaptcha/api.js?render=' + encodeURIComponent(S.captchaKey);
        sc.async = true;
        sc.onload = function () { window.grecaptcha.ready(function () { resolve(true); }); };
        sc.onerror = function () { resolve(false); };
        document.head.appendChild(sc);
      });
    }
    return captchaLoad.then(function (ok) { return ok ? window.grecaptcha.execute(S.captchaKey, { action: action }) : ''; }).catch(function () { return ''; });
  }

  function sendMessage(text, extra) {
    var cid = Math.random().toString(36).slice(2, 12);
    var startingNew = !S.conv || S.conv.status === 'closed';
    if (startingNew) { S.conv = { id: -1, status: 'open', offline: !S.available }; S.messages = []; }
    var temp = { id: 'tmp-' + cid, _pending: true, sender_type: 'visitor', kind: 'text', body: text, meta: { client_id: cid }, created_at: Date.now() };
    S.messages.push(temp);
    S.busy = true;
    render();
    var body = { text: text, client_id: cid, lang: S.lang };
    if (extra) for (var k in extra) body[k] = extra[k];
    // reCAPTCHA v3 in the background, only when this message starts a conversation (the site key comes from the server)
    (startingNew ? captchaToken('chat') : Promise.resolve('')).then(function (t) {
      return api('messages', body, false, t ? { 'x-captcha': t } : null);
    }).then(function (d) {
      S.busy = false;
      if (extra) { S.visitor.name = extra.name || S.visitor.name; S.visitor.email = extra.email || S.visitor.email; S.visitor.phone = extra.phone || S.visitor.phone; }
      S.conv = d.conversation; S.messages = d.messages;
      connect();
      render();
    }).catch(function (err) {
      S.busy = false;
      temp._pending = false; temp._failed = true; temp._extra = extra;
      if (startingNew && S.messages.length === 1) { S.conv = null; S.messages = []; S.form.text = text; toast(err.message); }
      render();
    });
  }

  function retry(m) {
    S.messages = S.messages.filter(function (x) { return x !== m; });
    sendMessage(m.body, m._extra);
  }

  function uploadFile(file) {
    if (!file) return;
    if (file.size > 1500000) { toast(T('tooBig')); return; }
    var fd = new FormData();
    fd.append('file', file);
    S.busy = true; render();
    api('files', fd, true).then(function () {
      S.busy = false;
      return refresh();
    }).then(connect).catch(function (e) { S.busy = false; toast(e.message); render(); });
  }

  function rate(value, comment) {
    S.rateValue = value;
    api('rate', { conv_id: S.conv.id, rating: value, comment: comment || '' }).then(function () {
      S.rated = true; S.conv.rating = value; render();
    }).catch(function (e) { toast(e.message); });
  }

  function endChat() {
    S.confirm = false;
    api('close').then(function () { if (S.conv) S.conv.status = 'closed'; render(); }).catch(function (e) { toast(e.message); });
  }

  function newChat() {
    S.conv = null; S.messages = []; S.rated = false; S.rateValue = 0; S.form.text = '';
    render(true);
  }

  function askTranscript() {
    S.menu = false;
    S.transcriptForm = true;
    render();
  }

  function sendTranscript(email) {
    api('transcript', { conv_id: S.conv.id, email: email }).then(function () {
      S.transcriptForm = false; S.visitor.email = S.visitor.email || email;
      toast(T('transcriptSent', { email: email })); render();
    }).catch(function (e) { toast(e.message); });
  }

  var toastTimer;
  function toast(msg) {
    S.toast = msg; render();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { S.toast = null; render(); }, 3200);
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  var host, shadow, root;

  // ---------------------------------------------------------------------------
  // THEME — the look, set by the site that embeds the chat. Lowest to highest priority:
  //   the admin dashboard (colors, position) → the page's CSS (--reemchat-brand: …) →
  //   data-* attributes on the script tag (data-brand="#1a1814", or data-theme='{"brand":"#1a1814"}') →
  //   ReemChat.theme({ … }) at runtime.
  // A preset gives the shape; every option can override it.
  // ---------------------------------------------------------------------------
  var PRESETS = {
    soft:  { radius: 22, gradient: true,  deco: true,  shadow: 'soft', border: 0 },   // the default look
    flat:  { radius: 12, gradient: false, deco: false, shadow: 'soft', border: 0 },   // solid colors, no ornaments
    sharp: { radius: 0,  gradient: false, deco: false, shadow: 'none', border: 1.5, head: 'plain' }, // square, outlined, a quiet header, no shadows
  };
  var THEME_KEYS = {
    preset: 's', brand: 's', accent: 's', highlight: 's', ink: 's', muted: 's', line: 's', bg: 's', card: 's',
    head: 's', headBg: 's', headInk: 's', onBrand: 's', font: 's', fontHead: 's', fontUrl: 's', shadow: 's',
    launcher: 's', launcherLabel: 's', launcherIcon: 's', launcherInk: 's', position: 's',
    radius: 'n', border: 'n', width: 'n', height: 'n', size: 'n', offsetX: 'n', offsetY: 'n', z: 'n',
    gradient: 'b', deco: 'b',
  };
  var kebab = function (k) { return k.replace(/[A-Z]/g, function (c) { return '-' + c.toLowerCase(); }); };
  function coerce(type, v) {
    if (v == null || v === '') return undefined;
    if (type === 'n') { var n = parseFloat(v); return isFinite(n) ? n : undefined; }
    if (type === 'b') return !/^(false|0|off|no)$/i.test(String(v));
    return String(v).trim();
  }
  function themeSources() {
    var out = [];
    var st = S.settings || {};
    out.push({ brand: st.brand_color, accent: st.accent_color, position: st.position, launcher: st.launcher_style === 'pill' ? 'pill' : undefined });
    var page = {};
    try {
      var cs = getComputedStyle(document.documentElement);
      Object.keys(THEME_KEYS).forEach(function (k) { page[k] = cs.getPropertyValue('--reemchat-' + kebab(k)); });
    } catch (e) { /* no styles yet */ }
    out.push(page);
    var json = {};
    try { json = JSON.parse(ATTR('theme') || '{}') || {}; } catch (e) { json = {}; }
    out.push(json);
    var attrs = {};
    Object.keys(THEME_KEYS).forEach(function (k) { attrs[k] = ATTR(kebab(k)); });
    out.push(attrs);
    // On a dark page (or phone) the "dark" overrides come on top: data-dark='{"bg":"#15130f",...}'
    if (isDark()) {
      var dark = {};
      try { dark = JSON.parse(ATTR('dark') || '{}') || {}; } catch (e) { dark = {}; }
      out.push(dark);
      out.push(S.themeDark || {});
    }
    out.push(S.themeRuntime || {});
    return out;
  }
  // Does the page want dark? data-scheme="dark|light" forces it; otherwise the device setting,
  // or the page's own <html data-theme="dark|light"> switch.
  function isDark() {
    var forced = ATTR('scheme');
    if (forced === 'dark') return true;
    if (forced === 'light') return false;
    var page = document.documentElement.getAttribute('data-theme');
    if (page === 'dark') return true;
    if (page === 'light') return false;
    try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return false; }
  }
  function resolveTheme() {
    var merged = {};
    themeSources().forEach(function (src) {
      Object.keys(THEME_KEYS).forEach(function (k) {
        var v = coerce(THEME_KEYS[k], src[k]);
        if (v !== undefined) merged[k] = v;
      });
    });
    var base = PRESETS[merged.preset] || PRESETS.soft;
    var t = {};
    Object.keys(base).forEach(function (k) { t[k] = base[k]; });
    Object.keys(merged).forEach(function (k) { t[k] = merged[k]; });
    t.brand = t.brand || '#00a862';
    t.accent = t.accent || t.brand;
    return t;
  }
  // Text on a color: dark or light, whichever reads. Colors it cannot read (names, hsl) get white.
  function readableOn(color) {
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(color || '').trim());
    if (!m) return '#fff';
    var x = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
    var c = [0, 2, 4].map(function (i) {
      var v = parseInt(x.substr(i, 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 0.42 ? '#14201a' : '#fff';
  }
  var loadedFonts = {};
  function themeVars(t) {
    var v = {};
    var px = function (n) { return Math.round(n) + 'px'; };
    v['--brand'] = t.brand; v['--accent'] = t.accent;
    ['ink', 'muted', 'line', 'bg', 'card'].forEach(function (k) { if (t[k]) v['--' + k] = t[k]; });
    v['--on-brand'] = t.onBrand || readableOn(t.brand);
    // the header: filled with the brand color, or "plain" (the panel's own color, ink text, a rule under it)
    var plain = t.head === 'plain' && !t.headBg;
    var headBase = plain ? (t.bg || '#f6f8f7') : (t.headBg || t.brand);
    v['--head-ink'] = t.headInk || (plain ? (t.ink || '#14201a') : readableOn(headBase));
    if (plain) { v['--head-bg'] = 'var(--bg)'; v['--head-border'] = (t.border > 0 ? t.border : 1) + 'px solid ' + (t.border > 0 ? 'var(--ink)' : 'var(--line)'); }
    else if (t.headBg) v['--head-bg'] = t.headBg;
    if (t.headBg && t.border > 0) v['--head-border'] = t.border + 'px solid var(--ink)';
    var hi = t.highlight || t.brand;
    v['--hi'] = hi; v['--on-hi'] = readableOn(hi);
    v['--launcher-ink'] = t.launcherInk || (t.highlight ? hi : v['--on-brand']);
    // the font: a family name, with the stylesheet to load it if the page has not
    if (t.font) v['--font'] = t.font;
    if (t.fontHead) v['--font-head'] = t.fontHead;
    if (t.fontUrl && /^https:\/\//.test(t.fontUrl) && !loadedFonts[t.fontUrl]) {
      loadedFonts[t.fontUrl] = true;
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = t.fontUrl; document.head.appendChild(l);
    }
    // color fills: a gradient or one flat color
    if (!t.gradient) { v['--grad'] = 'var(--brand)'; v['--grad-me'] = 'var(--brand)'; v['--grad-btn'] = 'var(--brand)'; v['--shadow-btn'] = 'none'; v['--shadow-launcher'] = '0 6px 18px -6px rgba(0,0,0,.35)'; }
    v['--deco'] = t.deco ? 'block' : 'none';
    // corners: one number, everything else follows
    var r = Math.max(0, Math.min(40, t.radius));
    v['--r-panel'] = px(r); v['--r-lg'] = px(r * 0.82); v['--r-md'] = px(r * 0.55); v['--r-btn'] = px(r * 0.6);
    v['--r-tail'] = px(r === 0 ? 0 : Math.min(6, r * 0.28)); v['--r-chip'] = px(r === 0 ? 0 : Math.max(r * 0.55, 20));
    var size = Math.max(40, Math.min(96, t.size || 62));
    v['--size'] = px(size);
    v['--r-launcher'] = (t.launcher === 'square' || (t.launcher === 'pill' && r <= 8)) ? px(Math.min(r * 0.6, size / 2)) : px(size / 2);
    // depth: shadows, or outlines
    var sh = t.shadow || 'soft';
    if (sh === 'none') { v['--shadow-panel'] = 'none'; v['--shadow-card'] = 'none'; v['--shadow-bubble'] = 'none'; }
    else if (sh === 'hard') { v['--shadow-panel'] = '6px 6px 0 var(--ink)'; v['--shadow-card'] = 'none'; v['--shadow-bubble'] = 'none'; }
    else if (sh !== 'soft') { v['--shadow-panel'] = sh; v['--shadow-card'] = 'none'; v['--shadow-bubble'] = 'none'; }
    if (t.border > 0) {
      // an outlined panel: the form sits straight on it, only the messages and the fields get lines
      v['--panel-border'] = t.border + 'px solid var(--ink)';
      v['--form-bg'] = 'transparent'; v['--bubble-border'] = '1px solid var(--line)'; v['--card-line'] = 'var(--line)';
    }
    if (t.width) v['--w'] = px(Math.max(300, Math.min(640, t.width)));
    if (t.height) v['--h'] = px(Math.max(360, t.height));
    if (t.offsetX != null) v['--off-x'] = px(t.offsetX);
    if (t.offsetY != null) v['--off-y'] = px(t.offsetY);
    return v;
  }
  var themeSig = '';
  function applyTheme() {
    if (!root || !S.settings) return;
    var t = S.theme = resolveTheme();
    var vars = themeVars(t);
    var sig = JSON.stringify(vars);
    if (sig !== themeSig) {
      themeSig = sig;
      Object.keys(vars).forEach(function (k) { root.style.setProperty(k, vars[k]); });
      // variables that were set before and are not any more
      for (var i = root.style.length - 1; i >= 0; i--) {
        var name = root.style[i];
        if (name.indexOf('--') === 0 && !(name in vars)) root.style.removeProperty(name);
      }
    }
    if (t.z) root.style.zIndex = String(t.z); else root.style.removeProperty('z-index');
    root.className = 'root ' + (t.position === 'left' ? 'left' : 'right') + (S.open ? ' open' : '');
  }

  function pickLang() {
    var forced = ATTR('lang') || (S.settings && S.settings.lang !== 'auto' ? S.settings.lang : null);
    if (forced === 'he' || forced === 'en') return forced;
    var docLang = (document.documentElement.lang || navigator.language || 'he').toLowerCase();
    return /^(he|iw)/.test(docLang) ? 'he' : 'en';
  }

  function agentAvatar(a, cls) {
    return h('div', { class: 'av ' + (cls || ''), style: 'background:' + ((a && a.color) || 'var(--brand)') + (a && a.color ? ';color:#fff' : ''), title: a && a.name }, initials(a && a.name));
  }

  function fmtTime(ts) {
    try { return new Intl.DateTimeFormat(S.lang === 'he' ? 'he-IL' : 'en-US', { hour: '2-digit', minute: '2-digit' }).format(new Date(ts)); } catch (e) { return ''; }
  }
  function fmtDay(ts) {
    var d = new Date(ts), today = new Date();
    var y = new Date(); y.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return T('today');
    if (d.toDateString() === y.toDateString()) return T('yesterday');
    try { return new Intl.DateTimeFormat(S.lang === 'he' ? 'he-IL' : 'en-US', { day: 'numeric', month: 'long' }).format(d); } catch (e) { return d.toDateString(); }
  }

  function renderHeader() {
    var assigned = S.conv && S.conv.status === 'open' && S.conv.agent;
    var agents = assigned ? [S.conv.agent] : S.agents;
    var avatars = h('div', { class: 'avatars' }, agents.length
      ? agents.slice(0, 3).map(function (a) { return agentAvatar(a); })
      : [h('div', { class: 'av team', html: ICON.chat })]);
    // The headline is always the team; the agent handling the chat is only a quiet line under it.
    var title = S.available || assigned ? txt('title') : txt('offline_title');
    var sub = assigned ? T('withAgent', { name: S.conv.agent.name }) : (S.available ? txt('subtitle') : T('away'));
    var hasConv = S.conv && S.conv.id > 0;
    return h('div', { class: 'head' }, [
      h('div', { class: 'head-row' }, [
        avatars,
        h('div', { class: 'grow' }, [
          h('h2', { text: title }),
          h('p', null, [h('span', { class: 'dot' + (S.available ? '' : ' off') }), h('span', { text: sub })]),
        ]),
        hasConv || (S.settings.sound) ? h('button', { class: 'hbtn', 'aria-label': T('menu'), html: ICON.dots, onclick: function (e) { e.stopPropagation(); S.menu = !S.menu; render(); } }) : null,
        h('button', { class: 'hbtn', 'aria-label': T('close'), html: ICON.down, onclick: function () { setOpen(false); } }),
      ]),
      !S.connected && S.conv && S.conv.status === 'open' && S.wsTries > 1 ? h('div', { class: 'conn', text: T('reconnecting') }) : null,
    ]);
  }

  function renderMenu() {
    if (!S.menu) return null;
    var hasConv = S.conv && S.conv.id > 0;
    return h('div', { class: 'menu', onclick: function (e) { e.stopPropagation(); } }, [
      hasConv && S.settings.transcript ? h('button', { onclick: askTranscript }, [h('span', { html: ICON.mail }), T('transcript')]) : null,
      S.settings.sound ? h('button', { onclick: function () { S.sound = !S.sound; store('reemchat_sound', S.sound ? '1' : '0'); S.menu = false; render(); } },
        [h('span', { html: ICON.bell }), S.sound ? T('soundOff') : T('soundOn')]) : null,
      hasConv && S.conv.status === 'open' ? h('button', { class: 'danger', onclick: function () { S.menu = false; S.confirm = true; render(); } }, [h('span', { html: ICON.exit }), T('endChat')]) : null,
    ]);
  }

  function field(name, type, mode) {
    if (mode === 'hidden') return null;
    var input = h('input', {
      class: 'input' + (S.errors[name] ? ' err' : ''), type: type, value: S.form[name], name: name,
      autocomplete: name === 'phone' ? 'tel' : name, dir: type === 'email' || type === 'tel' ? 'ltr' : null,
      oninput: function (e) { S.form[name] = e.target.value; if (S.errors[name]) { delete S.errors[name]; e.target.classList.remove('err'); } },
    });
    return h('div', { class: 'field' }, [
      h('label', null, [T(name), mode === 'optional' ? h('i', { text: ' · ' + T('optional') }) : null]),
      input,
      S.errors[name] ? h('div', { class: 'errmsg', text: S.errors[name] }) : null,
    ]);
  }

  function renderForm() {
    var p = S.settings.prechat, offline = !S.available;
    var mode = function (k) {
      if (offline && k === 'email') return S.visitor.email ? 'hidden' : 'required';
      var m = p.enabled ? p[k] : 'hidden';
      if (m === 'hidden' && offline && k === 'name' && !S.visitor.name) return 'optional';
      return S.visitor[k] && m !== 'hidden' && S.conv ? 'hidden' : m;
    };
    var textarea = h('textarea', {
      class: 'input' + (S.errors.text ? ' err' : ''), rows: 3, placeholder: T('message'),
      oninput: function (e) { S.form.text = e.target.value; if (S.errors.text) { delete S.errors.text; e.target.classList.remove('err'); } },
      onkeydown: function (e) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submitForm(); },
    });
    textarea.value = S.form.text;
    return h('div', { class: 'card' + fresh('form') }, [
      offline ? h('div', { class: 'greet-title', text: txt('offline_title') }) : null,
      h('div', { class: 'greet', text: offline ? txt('offline_text') : txt('greeting') }),
      field('name', 'text', mode('name')),
      field('email', 'email', mode('email')),
      field('phone', 'tel', mode('phone')),
      S.settings.topics.length ? h('div', { class: 'field' }, [
        h('label', { text: T('topic') }),
        h('div', { class: 'chips' }, S.settings.topics.map(function (t) {
          return h('button', { class: 'chip' + (S.form.topic === t ? ' on' : ''), type: 'button', onclick: function () { S.form.topic = S.form.topic === t ? '' : t; render(); } }, t);
        })),
      ]) : null,
      h('div', { class: 'field' }, [textarea, S.errors.text ? h('div', { class: 'errmsg', text: S.errors.text }) : null]),
      h('button', { class: 'btn', disabled: S.busy, onclick: submitForm }, [offline ? T('leave') : T('start'), h('span', { html: ICON.arrow })]),
    ]);
  }

  function renderMessage(m, i, list) {
    var mine = m.sender_type === 'visitor';
    var prev = list[i - 1], next = list[i + 1];
    var sameAsPrev = prev && prev.kind !== 'event' && prev.sender_type === m.sender_type && prev.sender_name === m.sender_name && m.created_at - prev.created_at < 5 * 60000;
    var sameAsNext = next && next.kind !== 'event' && next.sender_type === m.sender_type && next.sender_name === m.sender_name && next.created_at - m.created_at < 5 * 60000;
    var bubble;
    if (m.kind === 'file') {
      var url = BASE + (m.meta.url || '');
      if (/^image\//.test(m.meta.mime || '')) {
        bubble = h('div', { class: 'bubble img' }, h('img', { src: url, alt: m.body, loading: 'lazy', onload: keepBottom, onclick: function () { S.lightbox = url; render(); } }));
      } else {
        bubble = h('a', { class: 'bubble filebox', href: url, target: '_blank', rel: 'noopener' }, [h('span', { html: ICON.file }), m.body]);
      }
    } else if (m.kind === 'pay') {
      bubble = renderPayCard(m);
    } else {
      // Agent replies sent through the AI translation: show them in the customer's language.
      var tr = !mine && m.meta && m.meta.tr && m.meta.tr.text;
      var showOrig = tr && S.orig[m.id];
      var text = tr && !showOrig ? tr : m.body;
      bubble = h('div', { class: 'bubble' + (isEmojiOnly(text) ? ' emoji-only' : '') });
      bubble.appendChild(linkify(text));
      if (tr) bubble.appendChild(h('button', { class: 'trnote', onclick: function () { S.orig[m.id] = !S.orig[m.id]; render(); } }, T('translated') + ' · ' + T(showOrig ? 'showTr' : 'showOrig')));
    }
    var meta = null;
    if (m._failed) meta = h('div', { class: 'meta fail', onclick: function () { retry(m); } }, T('failed'));
    else if (m._pending) meta = h('div', { class: 'meta' }, T('sending'));
    else if (!sameAsNext) {
      var isLastMine = mine && !list.slice(i + 1).some(function (x) { return x.sender_type === 'visitor'; });
      var seen = isLastMine && S.agentReadAt >= m.created_at;
      meta = h('div', { class: 'meta' }, [fmtTime(m.created_at), seen ? h('span', { html: ICON.check }) : null, seen ? T('seen') : null]);
    }
    return h('div', { class: 'row' + (mine ? ' me' : '') + (sameAsNext ? '' : ' last') + (m._pending ? ' pending' : '') + fresh(msgKey(m)) }, [
      mine ? null : agentAvatar({ name: m.sender_name, color: m.meta && m.meta.color }, 'sm'),
      h('div', { class: 'stack' }, [
        !mine && !sameAsPrev ? h('div', { class: 'sender', text: (m.sender_name || T('team')) + (m.meta && m.meta.ai ? ' · AI' : '') }) : null,
        bubble,
        meta,
      ]),
    ]);
  }

  function renderPayCard(m) {
    var p = m.meta || {};
    var st = p.status || 'open';
    if (st === 'open' && p.expires_at && p.expires_at < Date.now()) st = 'expired';
    var date = '';
    if (p.expires_at) { try { date = new Intl.DateTimeFormat(S.lang === 'he' ? 'he-IL' : 'en-US', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(p.expires_at)); } catch (e) { /* ignore */ } }
    return h('div', { class: 'paycard ' + st }, [
      h('div', { class: 'pc-top' }, [
        h('span', { class: 'pc-ic', html: ICON.card }), T('payTitle'),
        st !== 'open' ? h('span', { class: 'pc-st', text: T(st === 'paid' ? 'paid' : st === 'cancelled' ? 'payCancelled' : 'payExpired') }) : null,
      ]),
      h('div', { class: 'pc-amount', text: p.amount_text || '' }),
      h('div', { class: 'pc-desc', text: p.description || m.body }),
      p.upgrade ? h('div', { class: 'pc-meta', text: T('includes', { plan: p.upgrade.site_name + ' · ' + p.upgrade.plan_name }) }) : null,
      st === 'open' && (p.until_close || date) ? h('div', { class: 'pc-meta', text: p.until_close ? T('untilClose') : T('validUntil', { date: date }) }) : null,
      st === 'open' ? h('a', { class: 'btn', href: p.link, target: '_blank', rel: 'noopener' }, [T('payBtn'), h('span', { html: ICON.arrow })]) : null,
      st === 'open' ? h('div', { class: 'pc-note', text: T('payNote') }) : null,
    ]);
  }

  function renderEvent(m) {
    var t = m.meta && m.meta.type;
    var text = t === 'joined' ? T('joined', { name: m.meta.name }) : t === 'transferred' ? T('transferred', { name: m.meta.name }) : t === 'closed' ? T('ended') : t === 'reopened' ? T('reopened') : m.body;
    return h('div', { class: 'event' + fresh(msgKey(m)) }, h('span', null, [
      t === 'joined' || t === 'transferred' ? agentAvatar({ name: m.meta.name, color: m.meta.color }, 'sm') : null, text,
    ]));
  }

  function renderThread() {
    var out = [];
    var list = S.messages;
    // Greeting bubble at the top of every conversation
    if (txt('greeting')) {
      out.push(h('div', { class: 'row last' }, [
        h('div', { class: 'av sm', style: 'background:var(--brand)', html: '' }, initials(S.settings.site_name)),
        h('div', { class: 'stack' }, [h('div', { class: 'sender', text: S.settings.site_name }), h('div', { class: 'bubble', text: txt('greeting') })]),
      ]));
    }
    var lastDay = null;
    list.forEach(function (m, i) {
      var day = new Date(m.created_at).toDateString();
      if (day !== lastDay) { out.push(h('div', { class: 'day', text: fmtDay(m.created_at) })); lastDay = day; }
      out.push(m.kind === 'event' ? renderEvent(m) : renderMessage(m, i, list));
    });
    if (S.conv && S.conv.offline && S.conv.status === 'open' && !list.some(function (m) { return m.sender_type === 'agent'; }) && list.length && !list[list.length - 1]._pending) {
      out.push(h('div', { class: 'event' }, h('span', { text: S.visitor.email ? T('offlineSent', { email: S.visitor.email }) : T('offlineSentNoEmail') })));
    }
    // "Typing…" lives in a slot of fixed height, so it never pushes the conversation around.
    if (S.conv && S.conv.status === 'open') out.push(h('div', { class: 'typing-slot' }, typingBubble()));
    if (S.conv && S.conv.status === 'closed') out.push(renderEnded());
    return out;
  }

  function typingBubble() {
    if (!S.typing) return null;
    return h('div', { class: 'typing', title: T('typing', { name: S.typing.name }) }, [
      agentAvatar({ name: S.typing.name, color: S.conv && S.conv.agent && S.conv.agent.color }, 'sm'),
      h('div', { class: 'bubble' }, [h('i'), h('i'), h('i')]),
    ]);
  }

  /** Update only the typing slot — no redraw of the conversation. */
  function drawTyping() {
    if (S.attached) changed();
    var slot = shadow && shadow.querySelector('.typing-slot');
    if (!slot) { render(); return; }
    while (slot.firstChild) slot.removeChild(slot.firstChild);
    var b = typingBubble();
    if (b) slot.appendChild(b);
  }

  function renderEnded() {
    var comment;
    var showRating = S.settings.rating && !S.conv.rating && !S.rated;
    return h('div', { class: 'card ended' + fresh('ended-' + S.conv.id + '-' + (S.conv.closedAt || '')) }, [
      h('h3', { text: showRating ? T('rateTitle') : T('ended') }),
      showRating ? h('div', { class: 'stars' }, [1, 2, 3, 4, 5].map(function (n) {
        return h('button', {
          class: n <= S.rateValue ? 'on' : '', html: ICON.star, 'aria-label': n + '/5',
          onclick: function () { S.rateValue = n; render(true); },
        });
      })) : null,
      showRating && S.rateValue ? (comment = h('textarea', { class: 'input', rows: 2, placeholder: T('comment') })) : null,
      showRating && S.rateValue ? h('button', { class: 'btn', onclick: function () { rate(S.rateValue, comment.value); } }, T('submit')) : null,
      !showRating && (S.rated || S.conv.rating) ? h('div', { class: 'success' }, T('rateThanks')) : null,
      h('button', { class: 'btn ghost', style: 'margin-top:10px', onclick: newChat }, T('newChat')),
    ]);
  }

  function renderComposer() {
    var ta = h('textarea', {
      rows: 1, placeholder: T('placeholder'), 'aria-label': T('placeholder'),
      oninput: function (e) {
        autosize(e.target);
        S.draft = e.target.value;
        sendBtn.classList.toggle('ready', !!e.target.value.trim());
        sendTyping(e.target.value);
      },
      onkeydown: function (e) {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); doSend(); }
      },
    });
    ta.value = S.draft || '';
    function doSend() {
      var text = ta.value.trim();
      if (!text) return;
      S.draft = ''; ta.value = ''; S.emoji = false;
      sendTyping('');
      sendMessage(text);
    }
    var sendBtn = h('button', { class: 'cbtn sendbtn' + (ta.value.trim() ? ' ready' : ''), 'aria-label': T('send'), html: ICON.send, onclick: doSend, onmousedown: function (e) { e.preventDefault(); } /* keeps the keyboard open */ });
    var fileInput = h('input', { type: 'file', class: 'hide', accept: 'image/*,.pdf,.doc,.docx,.txt,.zip,.xls,.xlsx', onchange: function (e) { uploadFile(e.target.files[0]); e.target.value = ''; } });
    setTimeout(function () { autosize(ta); }, 0);
    return h('div', { class: 'foot' }, [
      S.emoji ? h('div', { class: 'emojis' }, EMOJI.map(function (em) {
        return h('button', { onclick: function () { var ta2 = shadow.querySelector('.composer textarea'); S.draft = (ta2.value || '') + em; render(); var t3 = shadow.querySelector('.composer textarea'); t3.focus(); t3.selectionStart = t3.value.length; } }, em);
      })) : null,
      h('div', { class: 'composer' }, [
        ta,
        h('button', { class: 'cbtn', 'aria-label': T('emoji'), html: ICON.smile, onclick: function () { S.draft = ta.value; S.emoji = !S.emoji; render(); } }),
        S.settings.attachments ? h('button', { class: 'cbtn', 'aria-label': T('attach'), html: ICON.clip, disabled: S.busy, onclick: function () { fileInput.click(); } }) : null,
        fileInput,
        sendBtn,
      ]),
      h('div', { class: 'brandline', html: T('powered').replace('reem.bi', '<b>reem.bi</b>') }),
    ]);
  }

  function autosize(el) { el.style.height = 'auto'; el.style.height = Math.min(120, el.scrollHeight) + 'px'; }

  function renderTranscriptForm() {
    var input = h('input', { class: 'input', type: 'email', dir: 'ltr', value: S.visitor.email || '', placeholder: T('yourEmail') });
    return h('div', { class: 'confirm', onclick: function (e) { if (e.target === e.currentTarget) { S.transcriptForm = false; render(); } } },
      h('div', { class: 'card' }, [
        h('h3', { text: T('transcript') }),
        h('div', { class: 'field' }, input),
        h('div', { class: 'btns' }, [
          h('button', { class: 'btn ghost', onclick: function () { S.transcriptForm = false; render(); } }, T('no')),
          h('button', { class: 'btn', onclick: function () { if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim())) sendTranscript(input.value.trim()); else input.classList.add('err'); } }, T('send')),
        ]),
      ]));
  }

  function renderConfirm() {
    return h('div', { class: 'confirm', onclick: function (e) { if (e.target === e.currentTarget) { S.confirm = false; render(); } } },
      h('div', { class: 'card' }, [
        h('h3', { text: T('endConfirm') }),
        h('div', { class: 'btns' }, [
          h('button', { class: 'btn ghost', onclick: function () { S.confirm = false; render(); } }, T('no')),
          h('button', { class: 'btn danger', onclick: endChat }, T('yes')),
        ]),
      ]));
  }

  // The message list is rebuilt on every render, so its scroll position is tracked here (from the
  // user's own scrolling) rather than read back from the old element. Reading it back used to send
  // the chat to the top: a render in the middle of a smooth scroll saw a position near 0.
  var bodyScroll = { top: 0, stick: true };
  function onBodyScroll(e) {
    var el = e.target;
    bodyScroll.top = el.scrollTop;
    bodyScroll.stick = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }
  function keepBottom() {
    var el = shadow && shadow.querySelector('.body');
    if (el && bodyScroll.stick) el.scrollTop = el.scrollHeight;
  }
  var drawnOpen = null; // what is on the page now: the window open or closed (null: nothing yet)
  function render(forceBottom) {
    if (S.attached) changed();
    if (!root || !S.settings) return;
    // The page shows the chat: the closed widget in the corner stays still (drawing it again replays its animations).
    if (S.attached && !S.open && drawnOpen === false) return;
    drawnOpen = S.open;
    S.lang = pickLang();
    applyTheme();
    var dir = I18N[S.lang].dir;
    root.setAttribute('dir', dir);
    root.setAttribute('lang', S.lang);

    var active = shadow.activeElement;
    var activeName = active && (active.name || (active.closest && active.closest('.composer') ? 'composer' : active.tagName === 'TEXTAREA' && active.closest('.card') ? 'formtext' : null));
    var selStart = active && active.selectionStart;

    root.innerHTML = '';
    var showForm = needsForm();
    // The open/close animation, continued where it is if the panel is rebuilt while it plays.
    var animMs = S.animAt ? Date.now() - S.animAt : 1e9;
    var panel = h('div', { class: 'panel' + (showForm ? ' formmode' : '') + (animMs < 600 ? (S.open ? ' in' : ' out') : ''), style: animMs < 600 ? 'animation-delay:-' + animMs + 'ms' : null, role: 'dialog', 'aria-label': txt('title'), 'aria-hidden': S.open ? 'false' : 'true', onclick: function () { if (S.menu) { S.menu = false; render(); } } }, [
      renderHeader(),
      renderMenu(),
      h('div', { class: 'body', onscroll: onBodyScroll }, showForm ? [renderForm()] : renderThread()),
      !showForm && S.conv && S.conv.status !== 'closed' ? renderComposer() : !showForm && !S.conv ? renderComposer() : null,
      S.confirm ? renderConfirm() : null,
      S.transcriptForm ? renderTranscriptForm() : null,
      S.toast ? h('div', { class: 'toast', text: S.toast }) : null,
    ]);

    var th = S.theme || resolveTheme();
    var pill = th.launcher === 'pill';
    var launcher = ATTR('hide-launcher') !== null ? null : h('button', {
      class: 'launcher' + (pill ? ' pill' : ''), 'aria-label': S.open ? T('close') : T('open'),
      onclick: function () { setOpen(!S.open); },
    }, [
      h('span', { class: 'ic c', html: ICON[th.launcherIcon] || ICON.chat }),
      pill ? h('span', { class: 'lbl', text: th.launcherLabel || txt('launcher') }) : null,
      h('span', { class: 'ic x', html: ICON.close }),
      S.unread && !S.open ? h('span', { class: 'badge', text: String(S.unread > 9 ? '9+' : S.unread) }) : null,
    ]);

    var teaser = S.teaser && !S.open ? h('div', { class: 'teaser', onclick: function () { setOpen(true); } }, [
      h('button', { class: 'x', html: ICON.close, 'aria-label': T('close'), onclick: function (e) { e.stopPropagation(); S.teaser = false; sstore('reemchat_teased', '1'); render(); } }),
      h('div', { class: 'who' }, [S.agents[0] ? agentAvatar(S.agents[0], 'sm') : null, S.agents[0] ? S.agents[0].name : S.settings.site_name]),
      h('div', { text: txt('greeting') }),
    ]) : null;

    if (S.open) root.appendChild(h('div', { class: 'backdrop', onclick: function () { setOpen(false); } }));
    root.appendChild(panel);
    if (teaser) root.appendChild(teaser);
    if (launcher) root.appendChild(launcher);
    if (S.lightbox) root.appendChild(h('div', { class: 'lightbox', onclick: function () { S.lightbox = null; render(); } }, h('img', { src: S.lightbox })));

    var body = shadow.querySelector('.body');
    if (body) {
      if (forceBottom) bodyScroll.stick = true;
      body.scrollTop = bodyScroll.stick ? body.scrollHeight : bodyScroll.top;
      // A panel that is still hidden/animating can report 0 heights — settle once more after layout.
      if (bodyScroll.stick) requestAnimationFrame(keepBottom);
    }
    if (activeName) {
      var el = activeName === 'composer' ? shadow.querySelector('.composer textarea') : activeName === 'formtext' ? shadow.querySelector('.card textarea') : shadow.querySelector('[name="' + activeName + '"]');
      if (el) { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } try { if (selStart != null) el.selectionStart = el.selectionEnd = selStart; } catch (e) { /* not a text field */ } }
    }
  }

  function teardown() {
    if (S.attached) changed();
    if (host) host.remove();
    if (S.ws) try { S.ws.close(); } catch (e) { /* closed */ }
  }

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  // On a phone the keyboard covers part of the page: the visual viewport shrinks (iOS, and Chrome on Android), but the page
  // keeps its size, so a bottom sheet stays behind the keyboard. The sheet is fitted to what is really visible.
  function trackViewport() {
    var vv = window.visualViewport;
    if (!vv) return;
    var frame = 0;
    function fit() {
      frame = 0;
      var phone = window.innerWidth <= 480;
      var kb = phone ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
      var up = phone && S.open && kb > 100;
      host.style.setProperty('--rc-kb', (up ? kb : 0) + 'px');
      host.style.setProperty('--rc-vvh', Math.round(vv.height) + 'px');
      var was = host.hasAttribute('data-kbd');
      if (up) host.setAttribute('data-kbd', ''); else host.removeAttribute('data-kbd');
      // the newest message stays in view when the keyboard opens or closes
      if (up !== was) { bodyScroll.stick = true; requestAnimationFrame(keepBottom); setTimeout(keepBottom, 250); }
    }
    var schedule = function () { if (!frame) frame = requestAnimationFrame(fit); };
    vv.addEventListener('resize', schedule);
    vv.addEventListener('scroll', schedule);
    window.addEventListener('orientationchange', function () { setTimeout(fit, 300); });
    shadow.addEventListener('focusin', function (e) {
      if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) setTimeout(function () { fit(); bodyScroll.stick = true; keepBottom(); }, 300);
    });
  }

  function mount() {
    host = document.createElement('div');
    host.id = 'reem-chat';
    document.body.appendChild(host);
    shadow = host.attachShadow({ mode: 'open' });
    shadow.appendChild(h('style', { text: CSS }));
    root = h('div', { class: 'root right' });
    shadow.appendChild(root);
    if (!document.querySelector('link[data-reemchat-font]')) {
      document.head.appendChild(h('link', { rel: 'stylesheet', 'data-reemchat-font': '1', href: 'https://fonts.googleapis.com/css2?family=Rubik:wght@400;500;600;700&display=swap' }));
    }
    trackViewport();
    document.addEventListener('click', function (e) { if (S.menu && !host.contains(e.target)) { S.menu = false; render(); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.open) { if (S.lightbox) { S.lightbox = null; render(); } else setOpen(false); } });
  }

  function trackNavigation() {
    var send = function () {
      if (S.ws && S.connected) try { S.ws.send(JSON.stringify({ t: 'page', url: location.href, title: document.title })); } catch (e) { /* closed */ }
    };
    ['pushState', 'replaceState'].forEach(function (fn) {
      var orig = history[fn];
      history[fn] = function () { var r = orig.apply(this, arguments); setTimeout(send, 50); return r; };
    });
    window.addEventListener('popstate', function () { setTimeout(send, 50); });
  }

  function boot() { mount(); load(); }

  function load() {
    api('init', {
      token: S.token, url: location.href, title: document.title, referrer: document.referrer, site: ATTR('site') || undefined,
      lang: navigator.language, tz: (Intl.DateTimeFormat().resolvedOptions() || {}).timeZone,
    }).then(function (d) {
      if (d.blocked) { S.blocked = true; teardown(); return; }
      applyInit(d);
      var wantOpen = sstore(SS_OPEN) === '1' || /[?&]chat=open\b/.test(location.search);
      if (S.settings.track || (S.conv && S.conv.status === 'open')) connect();
      trackNavigation();
      render(true);
      if (S.attached) { if (S.conv && S.conv.status === 'open') connect(); }
      else if (wantOpen) setOpen(true);
      else if (!S.conv && !sstore('reemchat_teased') && S.available) {
        setTimeout(function () { if (!S.open && !S.attached) { S.teaser = true; sstore('reemchat_teased', '1'); render(); } }, 6000);
      }
      emit('ready');
    }).catch(function (e) { S.bootError = e.message || 'offline'; changed(); console.warn('[reem chat]', e.message); });
  }

  // ---------------------------------------------------------------------------
  // attach: the page shows the chat itself (the same conversation, connection and rules as the window), e.g. in a terminal.
  //   var chat = ReemChat.attach(function (state) { … });   called at once and on every change
  //   state: { status: 'loading' | 'blocked' | 'ready', available, conv: { id, status } | null, messages, typing: name | '', needs: ['phone'], topics, rating, error }
  //   chat.send(text, { phone, topic }) → a promise · chat.end() · chat.rate(1-5) · chat.detach()
  // While attached, new messages don't open the window or ring: the page shows them.
  // ---------------------------------------------------------------------------
  function attachedState() {
    if (S.blocked) return { status: 'blocked' };
    if (!S.settings || !S.visitor) return { status: S.bootError ? 'error' : 'loading', error: S.bootError || '' };
    var p = S.settings.prechat, starting = !S.conv || S.conv.status !== 'open';
    var need = function (k) { return !S.available && k === 'email' ? true : p.enabled && p[k] === 'required'; };
    return {
      status: 'ready', available: S.available, conv: S.conv, messages: S.messages, typing: S.typing ? S.typing.name || '…' : '',
      needs: starting ? ['name', 'email', 'phone'].filter(function (k) { return need(k) && !String(S.form[k] || '').trim(); }) : [],
      topics: starting ? S.settings.topics : [], rating: !!S.settings.rating && !S.rated && !(S.conv && S.conv.rating), error: S.toast || '',
    };
  }
  var changing = false;
  function changed() {
    if (changing || !S.attached) return; // one call for everything that changed in this turn
    changing = true;
    Promise.resolve().then(function () { changing = false; if (S.attached) try { S.attached(attachedState()); } catch (e) { console.error('[reem chat]', e); } });
  }
  function attach(fn) {
    if (S.open) setOpen(false);
    if (S.teaser) { S.teaser = false; render(); }
    S.attached = fn;
    if (S.bootError) { S.bootError = ''; load(); }
    if (S.conv && S.conv.status === 'open') { connect(); markRead(); }
    changed();
    return {
      send: function (text, extra) {
        var starting = !S.conv || S.conv.status !== 'open', info = null;
        if (starting) {
          ['name', 'email', 'phone'].forEach(function (k) { if (extra && extra[k]) S.form[k] = extra[k]; });
          info = { name: S.form.name || '', email: S.form.email || '', phone: S.form.phone || '', topic: (extra && extra.topic) || '' };
        }
        sendMessage(text, info);
      },
      end: endChat,
      rate: function (n) { rate(n, ''); },
      detach: function () { if (S.attached === fn) { S.attached = null; S.unread = 0; } render(); },
    };
  }

  // Public API
  var queued = (window.ReemChat && window.ReemChat.q) || [];
  // dark / light can change while the page is open
  try {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(function () { render(); });
    new MutationObserver(function () { render(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  } catch (e) { /* older browsers: the look follows on the next render */ }

  window.ReemChat = {
    __loaded: true,
    open: function () { setOpen(true); },
    close: function () { setOpen(false); },
    toggle: function () { setOpen(!S.open); },
    identify: function (info) {
      info = info || {};
      ['name', 'email', 'phone'].forEach(function (k) { if (info[k]) S.form[k] = info[k]; });
      // A reem.bi token is checked by the chat server with login.reembir.com (a verified account).
      if (info.token) {
        var verify = function () { api('identify', { token: info.token }).catch(function () { /* not signed in any more */ }); };
        if (S.token) verify(); else (S.listeners.ready = S.listeners.ready || []).push(verify);
      }
      var send = function () { api('profile', info).then(function () { ['name', 'email', 'phone'].forEach(function (k) { if (info[k] && S.visitor) S.visitor[k] = info[k]; }); render(); }).catch(function () { /* ignore */ }); };
      if (S.token) send(); else (S.listeners.ready = S.listeners.ready || []).push(send);
    },
    attach: attach,
    on: function (ev, fn) { (S.listeners[ev] = S.listeners[ev] || []).push(fn); },
    // The look: ReemChat.theme({ preset: 'sharp', brand: '#1a1814', radius: 2 }). Returns the resolved theme.
    theme: function (opts) {
      if (opts && typeof opts === 'object') {
        S.themeRuntime = S.themeRuntime || {};
        if (opts.dark && typeof opts.dark === 'object') S.themeDark = opts.dark;
        // a value of null takes the option back to what the attributes / the admin settings say
        Object.keys(opts).forEach(function (k) { if (k in THEME_KEYS) { if (opts[k] === null) delete S.themeRuntime[k]; else S.themeRuntime[k] = opts[k]; } });
        render();
      }
      return resolveTheme();
    },
  };
  queued.forEach(function (args) { var fn = window.ReemChat[args[0]]; if (fn) fn.apply(null, [].slice.call(args, 1)); });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
