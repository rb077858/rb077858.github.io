// login.reembir.com — sign-in, "continue to site", email links and the account page.
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const VIEWS = ['loading', 'auth', 'sent', 'continue', 'status', 'reset', 'account', 'phone'];

  // An authorization request from one of the sites (see sdk.js).
  const AUTHZ_KEYS = ['client_id', 'redirect_uri', 'state', 'code_challenge', 'code_challenge_method', 'prompt'];
  const authz = params.get('client_id') ? Object.fromEntries(AUTHZ_KEYS.map(k => [k, params.get(k) || ''])) : null;
  const authzQuery = authz ? '?' + new URLSearchParams(Object.entries(authz).filter(([, v]) => v)).toString() : '';

  let siteInfo = null;
  let pane = null;
  let config = { google_client_id: '' };

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function show(name) {
    for (const v of VIEWS) $('view-' + v).hidden = v !== name;
  }

  function msg(el, text, type) {
    el.hidden = !text;
    el.className = 'alert ' + (type || 'err');
    el.textContent = text || '';
  }

  // reCAPTCHA v3 (works in the background, nothing to click): a token is asked for right before the sensitive calls.
  const CAPTCHA_ACTIONS = { '/api/auth/register': 'register', '/api/auth/login': 'login', '/api/auth/magic': 'magic', '/api/auth/forgot': 'forgot', '/api/auth/verify/resend': 'resend', '/api/phone/start': 'phone' };
  let recaptchaReady = null;
  function loadRecaptcha() {
    if (!config || !config.recaptcha) return Promise.resolve(false);
    if (!recaptchaReady) {
      recaptchaReady = new Promise(resolve => {
        const s = document.createElement('script');
        s.src = 'https://www.google.com/recaptcha/api.js?render=' + encodeURIComponent(config.recaptcha);
        s.async = true;
        s.onload = () => window.grecaptcha.ready(() => resolve(true));
        s.onerror = () => resolve(false);
        document.head.appendChild(s);
      });
    }
    return recaptchaReady;
  }
  async function captchaToken(action) {
    try { return (await loadRecaptcha()) ? await window.grecaptcha.execute(config.recaptcha, { action }) : ''; } catch { return ''; }
  }

  async function api(path, body, method) {
    const headers = body ? { 'content-type': 'application/json' } : {};
    if (body && CAPTCHA_ACTIONS[path] && config && config.recaptcha) headers['x-captcha'] = await captchaToken(CAPTCHA_ACTIONS[path]);
    const res = await fetch(path, {
      method: method || (body ? 'POST' : 'GET'),
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || 'משהו השתבש, נסו שוב');
      err.code = data.error;
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function avatarHtml(user) {
    const initial = esc((user.name || user.email || '?').trim().charAt(0));
    return user.avatar
      ? `<span class="avatar"><img src="${esc(user.avatar)}" alt="" referrerpolicy="no-referrer"></span>`
      : `<span class="avatar">${initial}</span>`;
  }

  function chipHtml(user) {
    return `${avatarHtml(user)}<div class="who"><b>${esc(user.name || user.email)}</b><span>${esc(user.email)}</span></div>`;
  }

  function devLink(el, data) {
    if (data && data.dev_link) {
      el.hidden = false;
      el.innerHTML = `מצב פיתוח (אין שליחת מייל): <a href="${esc(data.dev_link)}">פתחו את הקישור</a>`;
    } else {
      el.hidden = true;
    }
  }

  function statusView({ icon, title, text, actions = [], dev }) {
    $('status-icon').textContent = icon;
    $('status-title').textContent = title;
    $('status-text').textContent = text;
    devLink($('status-dev'), dev);
    const box = $('status-actions');
    box.innerHTML = '';
    for (const a of actions) {
      const el = document.createElement(a.href ? 'a' : 'button');
      el.className = 'btn btn-block ' + (a.primary ? 'btn-primary' : 'btn-outline');
      el.textContent = a.label;
      if (a.href) el.href = a.href;
      if (a.onClick) el.onclick = a.onClick;
      box.appendChild(el);
    }
    show('status');
  }

  function backToSite() {
    if (!authz) return [];
    const url = siteInfo && siteInfo.url ? siteInfo.url : new URL(authz.redirect_uri).origin;
    return [{ label: 'חזרה לאתר', href: url }];
  }

  // ------------------------------------------------------------------
  // Authorization (sending the user back to the site, signed in)
  // ------------------------------------------------------------------

  async function doAuthorize() {
    show('loading');
    let res;
    try {
      res = await api('/api/authorize', authz);
    } catch (err) {
      if (err.status === 401) return showAuth('login');
      return statusView({ icon: '⚠️', title: 'לא הצלחנו להמשיך', text: err.message, actions: backToSite() });
    }

    if (res.status === 'phone_required') {
      // this site does not open without a verified phone: no "later" here
      return showPhone({ blocked: true, needs_step: true }, () => doAuthorize(), { force: true });
    }
    if (res.status === 'ok') {
      const url = new URL(authz.redirect_uri);
      url.searchParams.set('code', res.code);
      url.searchParams.set('state', authz.state);
      location.replace(url.toString());
      return;
    }
    if (res.status === 'verify_required') {
      return statusView({
        icon: '✉️',
        title: 'צריך לאמת את המייל',
        text: 'שלחנו אליך מייל אימות. לחצו על הקישור שבו כדי להמשיך.',
        actions: [
          { label: 'שלחו שוב', primary: true, onClick: async e => {
            e.target.disabled = true;
            try {
              const d = await api('/api/auth/verify/resend', { next: authzQuery });
              e.target.textContent = 'נשלח ✓';
              devLink($('status-dev'), d);
            } catch (err) { e.target.textContent = err.message; }
          } },
          { label: 'התחברות עם חשבון אחר', onClick: switchAccount },
        ],
      });
    }
    if (res.status === 'pending') {
      return statusView({
        icon: '⏳',
        title: 'הבקשה נשלחה',
        text: `הגישה ל-${res.site} דורשת אישור מנהל. נעדכן אותך ברגע שהבקשה תאושר — אחרי זה פשוט התחברו שוב.`,
        actions: backToSite(),
      });
    }
    statusView({
      icon: '🔒',
      title: 'אין גישה',
      text: `לחשבון הזה אין גישה ל-${res.site}.`,
      actions: [...backToSite(), { label: 'התחברות עם חשבון אחר', onClick: switchAccount }],
    });
  }

  async function switchAccount() {
    await api('/api/auth/logout', {}).catch(() => {});
    showAuth();
  }

  // A system shutdown (set in the admin dashboard): say so above the sign-in form. Admins can still sign in.
  function showMaintenance() {
    const m = config.maintenance;
    const el = $('maint-banner');
    el.hidden = !m;
    if (!m) return;
    const until = m.until ? new Date(m.until * 1000).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    el.innerHTML = `<b>🛠️ המערכת בתחזוקה</b><span>${esc(m.message)}</span>${until ? `<small>צפוי לחזור ב-${esc(until)}</small>` : ''}`;
  }

  // Called after any successful sign-in on this page.
  function afterLogin(data) {
    abortPasskey();
    if (data.phone && data.phone.needs_step && phoneNag(data.phone)) return showPhone(data.phone, () => proceed(data));
    proceed(data);
  }

  function proceed(data) {
    if (data.next) {
      sessionStorage.setItem('sso:auto', '1');
      location.replace('/' + data.next);
    } else if (authz) {
      doAuthorize();
    } else {
      loadAccount();
    }
  }

  // ------------------------------------------------------------------
  // Phone verification: an SMS with a code, sent and checked by Firebase; our server then checks Firebase's proof
  // ------------------------------------------------------------------

  // Asked once a day, and they can put it off ("later"). What happens when they do is up to each site: some close
  // their door to someone who did not verify (that screen has no "later"), others only hold back plans.
  const todayKey = () => new Date().toISOString().slice(0, 10);
  function phoneNag(ph) {
    if (!config.firebase) return false;
    try { return localStorage.getItem('sso:phone:later') !== todayKey(); } catch { return true; }
  }

  let firebasePromise = null;
  function loadFirebase() {
    if (!config.firebase) return Promise.resolve(null);
    if (!firebasePromise) {
      const add = src => new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src; s.onload = resolve; s.onerror = reject;
        document.head.appendChild(s);
      });
      const v = 'https://www.gstatic.com/firebasejs/10.12.5/';
      firebasePromise = add(v + 'firebase-app-compat.js').then(() => add(v + 'firebase-auth-compat.js')).then(() => {
        const fb = window.firebase;
        if (!fb.apps.length) fb.initializeApp(config.firebase);
        fb.auth().languageCode = 'he';
        return fb;
      }).catch(() => { firebasePromise = null; return null; });
    }
    return firebasePromise;
  }

  const FB_ERRORS = {
    'auth/invalid-phone-number': 'מספר הטלפון לא תקין',
    'auth/too-many-requests': 'יותר מדי ניסיונות. נסו שוב מאוחר יותר',
    'auth/quota-exceeded': 'השירות עמוס כרגע, נסו שוב מאוחר יותר',
    'auth/captcha-check-failed': 'לא הצלחנו לוודא שאתם לא רובוט. רעננו ונסו שוב',
    'auth/operation-not-allowed': 'שליחת SMS למספר הזה לא מופעלת. פנו אלינו: support@reembir.com',
    'auth/invalid-verification-code': 'הקוד לא נכון',
    'auth/code-expired': 'הקוד פג תוקף. שלחו קוד חדש',
    'auth/network-request-failed': 'בעיית רשת. בדקו את החיבור ונסו שוב',
  };
  // A known problem gets its sentence; anything else shows Firebase's own code, so it can be looked up (and fixed in the Firebase console)
  const fbMessage = err => {
    if (err) console.error('phone verification:', err);
    if (FB_ERRORS[err && err.code]) return FB_ERRORS[err.code];
    if (err && err.status) return err.message;
    const code = err && (err.code || err.message);
    return 'לא הצלחנו לשלוח את הקוד. נסו שוב בעוד רגע' + (code ? ` (${String(code).slice(0, 80)})` : '');
  };

  let phoneCtx = null;
  let recaptcha = null;
  let confirmation = null;

  // ph: the user's phone state ({ blocked, days_left }); onDone: where to go once verified (or put off)
  function showPhone(ph, onDone, opts = {}) {
    phoneCtx = { onDone, blocked: !!ph.blocked };
    confirmation = null;
    $('form-phone-send').hidden = false;
    $('form-phone-code').hidden = true;
    $('phone-code').value = '';
    msg($('form-phone-send').querySelector('[data-msg]'), '');
    msg($('form-phone-code').querySelector('[data-msg]'), '');
    $('phone-lead').textContent = opts.force
      ? 'כדי להמשיך להשתמש באתר הזה צריך לאמת מספר טלפון. נשלח אליכם SMS עם קוד, פעם אחת.'
      : ph.blocked
      ? 'עוד לא אימתם טלפון, ולכן חלק מהאתרים לא יעבדו לכם. נשלח אליכם SMS עם קוד, פעם אחת.'
      : ph.days_left ? `נשלח אליכם SMS עם קוד, פעם אחת. נשארו ${ph.days_left} ימים לאמת, ואחרי זה חלק מהאתרים לא יעבדו עד האימות.` : 'נשלח אליכם SMS עם קוד, פעם אחת.';
    const later = $('phone-later');
    later.hidden = !!opts.force && !opts.back;
    later.textContent = opts.back ? 'חזרה' : 'אחר כך';
    later.onclick = () => {
      if (!opts.back) { try { localStorage.setItem('sso:phone:later', todayKey()); } catch { /* nothing to remember */ } }
      (opts.back || onDone)();
    };
    show('phone');
    loadFirebase(); // warm up while they type the number
    setTimeout(() => $('phone-number').focus(), 30);
  }

  function resetRecaptcha() {
    try { if (recaptcha) recaptcha.clear(); } catch { /* already gone */ }
    recaptcha = null;
    $('recaptcha').innerHTML = '';
  }

  $('form-phone-send').onsubmit = e => {
    e.preventDefault();
    const box = e.target.querySelector('[data-msg]');
    msg(box, '');
    return submitting(e.target, async () => {
      try {
        // our server checks the number first (format, one account per number, a limit on tries): SMS costs money
        const { phone } = await api('/api/phone/start', { phone: $('phone-number').value });
        const fb = await loadFirebase();
        if (!fb) throw new Error('לא הצלחנו לטעון את שירות האימות. רעננו ונסו שוב');
        resetRecaptcha();
        recaptcha = new fb.auth.RecaptchaVerifier('recaptcha', { size: 'invisible' });
        confirmation = await fb.auth().signInWithPhoneNumber(phone, recaptcha);
        api('/api/phone/sent', {}).catch(() => {}); // an SMS really went out: it counts toward the limit
        $('phone-sent-to').textContent = phone;
        $('form-phone-send').hidden = true;
        $('form-phone-code').hidden = false;
        setTimeout(() => $('phone-code').focus(), 30);
      } catch (err) {
        resetRecaptcha();
        msg(box, fbMessage(err), 'err');
      }
    });
  };

  $('form-phone-code').onsubmit = e => {
    e.preventDefault();
    const box = e.target.querySelector('[data-msg]');
    msg(box, '');
    return submitting(e.target, async () => {
      try {
        const cred = await confirmation.confirm($('phone-code').value.trim());
        await api('/api/phone/verify', { id_token: await cred.user.getIdToken(true) });
        try { await window.firebase.auth().signOut(); } catch { /* we don't keep a Firebase session */ }
        resetRecaptcha();
        phoneCtx.onDone();
      } catch (err) {
        msg(box, fbMessage(err), 'err');
      }
    });
  };

  $('phone-logout').onclick = () => switchAccount();

  $('phone-change').onclick = () => {
    confirmation = null;
    resetRecaptcha();
    $('form-phone-code').hidden = true;
    $('form-phone-send').hidden = false;
    $('phone-number').focus();
  };

  // ------------------------------------------------------------------
  // Sign-in form
  // ------------------------------------------------------------------

  const PANES = {
    login: { title: 'התחברות', form: 'form-login', email: 'login-email' },
    register: { title: 'הרשמה', form: 'form-register', email: 'reg-email' },
    magic: { title: 'כניסה בלי סיסמה', form: 'form-magic', email: 'magic-email' },
  };

  function formMsg(pane, text, type) {
    msg($(PANES[pane].form).querySelector('[data-msg]'), text, type);
  }

  // Switch between login / register / passwordless, carrying over the typed email.
  function setPane(name) {
    const typed = pane ? $(PANES[pane].email).value : '';
    pane = name;
    for (const [key, p] of Object.entries(PANES)) {
      $(p.form).hidden = key !== name;
      formMsg(key, '');
    }
    $('auth-title').textContent = PANES[name].title;
    const emailInput = $(PANES[name].email);
    if (typed && !emailInput.value) emailInput.value = typed;
    setTimeout(() => (emailInput.value && name === 'login' ? $('login-password') : emailInput).focus(), 30);
  }

  // ------------------------------------------------------------------
  // Sign in with Google (shown only when GOOGLE_CLIENT_ID is configured)
  // ------------------------------------------------------------------

  // Loads Google's script once; resolves to null when Google sign-in isn't configured or can't load.
  let gisPromise = null;
  function loadGoogle() {
    if (!config.google_client_id) return Promise.resolve(null);
    if (!gisPromise) {
      gisPromise = new Promise(resolve => {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.async = true;
        s.onload = () => {
          google.accounts.id.initialize({
            client_id: config.google_client_id,
            callback: onGoogleCredential,
            ux_mode: 'popup',
            context: 'signin',
            cancel_on_tap_outside: true,
          });
          resolve(google);
        };
        s.onerror = () => resolve(null);
        document.head.appendChild(s);
      });
    }
    return gisPromise;
  }

  function renderGoogleButton(el, text) {
    if (!el || el.childElementCount) return;
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    const width = Math.round(Math.min(372, Math.max(220, window.innerWidth - 64)));
    google.accounts.id.renderButton(el, { theme: dark ? 'filled_black' : 'outline', size: 'large', shape: 'rectangular', logo_alignment: 'center', locale: 'he', width, text });
  }

  function setupGoogle() {
    const boxes = document.querySelectorAll('#view-auth .google-only');
    loadGoogle().then(g => {
      if (!g) return boxes.forEach(el => { el.hidden = true; });
      renderGoogleButton($('g-login'), 'continue_with');
      renderGoogleButton($('g-register'), 'signup_with');
      boxes.forEach(el => { el.hidden = false; });
    });
  }

  async function onGoogleCredential({ credential }) {
    // On the account page the button links Google to the signed-in account.
    if (!$('view-account').hidden) return linkGoogle(credential);
    const current = pane || 'login';
    formMsg(current, '');
    try {
      afterLogin(await api('/api/auth/google', { credential }));
    } catch (err) {
      formMsg(current, err.message);
    }
  }

  async function linkGoogle(credential) {
    try {
      const r = await api('/api/account/google/link', { credential });
      await loadAccount();
      const other = r.google_email && r.google_email.toLowerCase() !== r.user.email ? ` (${r.google_email})` : '';
      msg($('account-msg'), `חשבון Google${other} קושר ✓ — מעכשיו אפשר להתחבר גם בלחיצה על "המשך עם Google"`, 'ok');
    } catch (err) {
      msg($('account-msg'), err.message);
    }
  }

  function renderGoogleSection(user) {
    const section = document.querySelector('.google-acc');
    loadGoogle().then(g => {
      if (!g && !user.google) { section.hidden = true; return; }
      section.hidden = false;
      $('google-unlink').hidden = !user.google;
      $('g-link').hidden = user.google || !g;
      $('google-status').innerHTML = user.google
        ? '<b>מקושר ✓</b><span>אפשר להתחבר עם Google בלחיצה אחת</span>'
        : '<b>לא מקושר</b><span>קשרו חשבון Google כדי להתחבר בלחיצה אחת, בלי סיסמה</span>';
      if (g && !user.google) renderGoogleButton($('g-link'), 'continue_with');
    });
  }

  $('google-unlink').onclick = async () => {
    const warn = document.querySelector('#current-wrap').hidden
      ? '\nאין לחשבון סיסמה — אחרי הניתוק אפשר להיכנס עם קישור למייל, או להגדיר סיסמה כאן למטה.'
      : '';
    if (!confirm('לנתק את חשבון ה-Google?' + warn)) return;
    try {
      await api('/api/account/google/unlink', {});
      await loadAccount();
      msg($('account-msg'), 'חשבון ה-Google נותק', 'ok');
    } catch (err) {
      msg($('account-msg'), err.message);
    }
  };

  // ------------------------------------------------------------------
  // Passkeys (Face ID / fingerprint / device PIN)
  // ------------------------------------------------------------------

  const webauthn = !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext);
  const PK_FLAG = 'sso:passkey'; // this browser has signed in with a passkey before
  const pkUsedHere = () => { try { return localStorage.getItem(PK_FLAG) === '1'; } catch { return false; } };
  const pkRemember = () => { try { localStorage.setItem(PK_FLAG, '1'); } catch { /* storage blocked */ } };

  const b64u = {
    enc(buf) {
      let s = '';
      for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
      return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    dec(str) {
      const s = str.replace(/-/g, '+').replace(/_/g, '/');
      return Uint8Array.from(atob(s + '='.repeat((4 - (s.length % 4)) % 4)), c => c.charCodeAt(0)).buffer;
    },
  };

  function toCreateOptions(o) {
    if (PublicKeyCredential.parseCreationOptionsFromJSON) return PublicKeyCredential.parseCreationOptionsFromJSON(o);
    return {
      ...o,
      challenge: b64u.dec(o.challenge),
      user: { ...o.user, id: b64u.dec(o.user.id) },
      excludeCredentials: (o.excludeCredentials || []).map(c => ({ ...c, id: b64u.dec(c.id) })),
    };
  }

  function toGetOptions(o) {
    if (PublicKeyCredential.parseRequestOptionsFromJSON) return PublicKeyCredential.parseRequestOptionsFromJSON(o);
    return { ...o, challenge: b64u.dec(o.challenge), allowCredentials: (o.allowCredentials || []).map(c => ({ ...c, id: b64u.dec(c.id) })) };
  }

  function credToJSON(c) {
    try { if (typeof c.toJSON === 'function') return c.toJSON(); } catch { /* fall back below */ }
    const r = c.response;
    const out = {
      id: c.id, rawId: b64u.enc(c.rawId), type: c.type,
      authenticatorAttachment: c.authenticatorAttachment || undefined,
      clientExtensionResults: c.getClientExtensionResults ? c.getClientExtensionResults() : {},
      response: { clientDataJSON: b64u.enc(r.clientDataJSON) },
    };
    if (r.attestationObject) {
      out.response.attestationObject = b64u.enc(r.attestationObject);
      out.response.transports = r.getTransports ? r.getTransports() : [];
    } else {
      out.response.authenticatorData = b64u.enc(r.authenticatorData);
      out.response.signature = b64u.enc(r.signature);
      if (r.userHandle) out.response.userHandle = b64u.enc(r.userHandle);
    }
    return out;
  }

  let pkAbort = null;
  function abortPasskey() {
    if (pkAbort) { pkAbort.abort(); pkAbort = null; }
  }

  async function passkeyGet(mediation) {
    const { challengeId, options } = await api('/api/passkeys/login/options', {});
    const controller = pkAbort = new AbortController();
    const cred = await navigator.credentials.get({ publicKey: toGetOptions(options), mediation, signal: controller.signal });
    if (pkAbort === controller) pkAbort = null;
    if (!cred) return null;
    return api('/api/passkeys/login/verify', { challengeId, response: credToJSON(cred) });
  }

  // Offers saved passkeys in the email field's autofill (no pop-up).
  async function startConditionalPasskey() {
    if (!webauthn || !PublicKeyCredential.isConditionalMediationAvailable) return;
    try {
      if (!(await PublicKeyCredential.isConditionalMediationAvailable())) return;
      abortPasskey();
      const data = await passkeyGet('conditional');
      if (data) passkeyDone(data);
    } catch (err) {
      if (err.name !== 'AbortError' && err.name !== 'NotAllowedError') formMsg('login', err.message);
    }
  }

  // The Face ID / fingerprint sheet. auto=true: tried by itself on page load, so stay quiet if the browser says no.
  async function passkeyLogin(auto) {
    abortPasskey();
    let done = false;
    try {
      const data = await passkeyGet('optional');
      if (data) { done = true; passkeyDone(data); }
    } catch (err) {
      if (!auto) {
        if (err.name === 'NotAllowedError') formMsg(pane || 'login', 'הכניסה בוטלה, או שאין במכשיר הזה Passkey של reem.bi', 'warn');
        else if (err.name !== 'AbortError') formMsg(pane || 'login', err.message);
      }
    } finally {
      if (!done && !$('view-auth').hidden) startConditionalPasskey();
    }
  }

  function passkeyDone(data) {
    pkRemember();
    afterLogin(data);
  }

  let pkAutoTried = false;
  function setupPasskeyLogin() {
    const used = webauthn && pkUsedHere();
    $('pk-top').hidden = !used;
    $('pk-bottom').hidden = !webauthn || used;
    if (!webauthn) return;
    if (used && !pkAutoTried) {
      pkAutoTried = true;
      passkeyLogin(true);
    } else {
      startConditionalPasskey();
    }
  }
  document.querySelectorAll('[data-passkey]').forEach(b => { b.onclick = () => passkeyLogin(false); });

  // ---------- account page ----------

  async function renderPasskeys() {
    const section = $('pk-section');
    if (!webauthn) { section.hidden = true; return; }
    section.hidden = false;
    let list = [];
    try { list = (await api('/api/passkeys')).passkeys; } catch { /* keep empty */ }
    const fmt = t => (t ? new Date(t * 1000).toLocaleDateString('he-IL') : '');
    $('pk-list').innerHTML = list.map(p => `<li data-id="${esc(p.id)}">
      <div style="min-width:0"><div class="pk-name">🔑 ${esc(p.name || 'Passkey')}</div>
        <div class="meta">נוסף ${fmt(p.created_at)}${p.last_used_at ? ' · שימוש אחרון ' + fmt(p.last_used_at) : ''}${p.backed_up ? ' · מסונכרן' : ''}</div></div>
      <span class="pk-actions"><button class="btn btn-ghost btn-sm" data-rename>שינוי שם</button><button class="btn btn-ghost btn-sm" data-remove>מחיקה</button></span>
    </li>`).join('');
    $('pk-list').querySelectorAll('li').forEach(li => {
      const id = li.dataset.id;
      li.querySelector('[data-rename]').onclick = async () => {
        const name = prompt('שם ל-Passkey (למשל "האייפון שלי"):', li.querySelector('.pk-name').textContent.replace('🔑 ', ''));
        if (!name) return;
        try { await api('/api/passkeys/' + encodeURIComponent(id), { name }, 'PATCH'); renderPasskeys(); } catch (err) { msg($('account-msg'), err.message); }
      };
      li.querySelector('[data-remove]').onclick = async () => {
        if (!confirm('למחוק את ה-Passkey? לא תוכלו להיכנס איתו יותר (אפשר להוסיף מחדש בכל רגע).')) return;
        try { await api('/api/passkeys/' + encodeURIComponent(id), null, 'DELETE'); renderPasskeys(); msg($('account-msg'), 'ה-Passkey נמחק', 'ok'); } catch (err) { msg($('account-msg'), err.message); }
      };
    });
  }

  $('pk-add').onclick = async e => {
    const btn = e.currentTarget;
    btn.disabled = true;
    msg($('account-msg'), '');
    try {
      const { challengeId, options } = await api('/api/passkeys/register/options', {});
      const cred = await navigator.credentials.create({ publicKey: toCreateOptions(options) });
      await api('/api/passkeys/register/verify', { challengeId, response: credToJSON(cred) });
      pkRemember();
      await renderPasskeys();
      msg($('account-msg'), 'ה-Passkey נוסף ✓ — מעכשיו אפשר להיכנס עם טביעת אצבע או זיהוי פנים', 'ok');
    } catch (err) {
      if (err.name === 'InvalidStateError') msg($('account-msg'), 'כבר יש Passkey של reem.bi במכשיר הזה', 'warn');
      else if (err.name === 'NotAllowedError') msg($('account-msg'), 'ההוספה בוטלה', 'warn');
      else msg($('account-msg'), err.message);
    } finally {
      btn.disabled = false;
    }
  };

  function showAuth(name) {
    if (siteInfo) {
      $('auth-lead').innerHTML = `כדי להמשיך ל-<span class="site-chip">${esc(siteInfo.name)}</span>`;
    }
    show('auth');
    setupGoogle();
    setPane(name || pane || 'login');
    setupPasskeyLogin();
  }

  document.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => setPane(b.dataset.go); });

  document.querySelectorAll('.pw-toggle').forEach(t => {
    t.onclick = () => {
      const input = t.previousElementSibling;
      const visible = input.type === 'text';
      input.type = visible ? 'password' : 'text';
      t.setAttribute('aria-pressed', String(!visible));
      t.setAttribute('aria-label', visible ? 'הצגת הסיסמה' : 'הסתרת הסיסמה');
    };
  });

  async function submitting(form, fn) {
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try { await fn(); } finally { btn.disabled = false; }
  }

  $('form-login').onsubmit = e => {
    e.preventDefault();
    const email = $('login-email').value.trim();
    const password = $('login-password').value;
    if (!email || !password) return formMsg('login', 'נא למלא מייל וסיסמה');
    formMsg('login', '');
    return submitting(e.target, async () => {
      try {
        afterLogin(await api('/api/auth/login', { email, password }));
      } catch (err) {
        formMsg('login', err.message);
      }
    });
  };

  $('form-register').onsubmit = e => {
    e.preventDefault();
    const email = $('reg-email').value.trim();
    const password = $('reg-password').value;
    if (!email || !password) return formMsg('register', 'נא למלא מייל וסיסמה');
    formMsg('register', '');
    return submitting(e.target, async () => {
      try {
        const data = await api('/api/auth/register', { email, password, name: $('reg-name').value, next: authzQuery });
        if (authz) {
          statusView({
            icon: '✉️',
            title: 'כמעט סיימנו',
            text: `שלחנו מייל אימות ל-${email}. לחצו על הקישור שבו ותחזרו לאתר מחוברים.`,
            dev: data,
            actions: backToSite(),
          });
        } else {
          loadAccount();
        }
      } catch (err) {
        formMsg('register', err.message);
        if (err.code === 'email_exists') {
          $('login-email').value = email;
        }
      }
    });
  };

  $('form-magic').onsubmit = e => {
    e.preventDefault();
    const email = $('magic-email').value.trim();
    if (!email) return formMsg('magic', 'נא למלא מייל');
    formMsg('magic', '');
    return submitting(e.target, async () => {
      try {
        const data = await api('/api/auth/magic', { email, next: authzQuery });
        $('sent-text').textContent = `שלחנו קישור כניסה ל-${email}. הקישור תקף ל-15 דקות.`;
        devLink($('dev-link'), data);
        show('sent');
      } catch (err) {
        formMsg('magic', err.message);
      }
    });
  };

  $('forgot-btn').onclick = async () => {
    const email = $('login-email').value.trim();
    if (!email) {
      formMsg('login', 'כתבו את המייל שלכם בשדה למעלה ואז לחצו שוב על "שכחתי סיסמה"', 'warn');
      $('login-email').focus();
      return;
    }
    try {
      const data = await api('/api/auth/forgot', { email, next: authzQuery });
      $('sent-text').textContent = `אם קיים חשבון עם ${email}, שלחנו אליו קישור לבחירת סיסמה חדשה.`;
      devLink($('dev-link'), data);
      show('sent');
    } catch (err) {
      formMsg('login', err.message);
    }
  };

  $('back-btn').onclick = () => showAuth();

  // ------------------------------------------------------------------
  // Continue-as screen
  // ------------------------------------------------------------------

  function showContinue(user) {
    $('continue-site').textContent = siteInfo.name;
    $('continue-desc').textContent = siteInfo.description || 'התחברות עם חשבון reem.bi';
    $('continue-chip').innerHTML = chipHtml(user);
    show('continue');
    $('continue-btn').focus();
  }
  $('continue-btn').onclick = doAuthorize;
  $('switch-btn').onclick = switchAccount;

  // ------------------------------------------------------------------
  // Password reset
  // ------------------------------------------------------------------

  $('form-reset').onsubmit = async e => {
    e.preventDefault();
    try {
      afterLogin(await api('/api/auth/reset', { token: params.get('reset'), password: $('new-password').value }));
    } catch (err) {
      msg($('reset-msg'), err.message);
    }
  };

  // ------------------------------------------------------------------
  // Account page
  // ------------------------------------------------------------------

  const STATUS = { active: ['פעיל', 'green'], pending: ['ממתין לאישור', 'warn'], blocked: ['חסום', 'red'] };

  function renderPhoneSection(ph) {
    const box = $('phone-section');
    box.hidden = !ph || (!ph.enabled && !ph.verified);
    if (box.hidden) return;
    const btn = $('phone-verify-btn');
    btn.hidden = ph.verified || !config.firebase;
    btn.onclick = () => showPhone(ph, loadAccount, { back: loadAccount });
    $('phone-status').innerHTML = ph.verified ? `<b>מאומת ✓</b> <span class="meta" dir="ltr">${esc(ph.phone || '')}</span>`
      : ph.skipped ? 'הוחרגתם מאימות טלפון'
      : ph.blocked ? '<b>חלק מהאתרים לא יעבדו עד שתאמתו טלפון.</b>'
      : ph.required ? `עוד לא אימתם טלפון. נשארו ${ph.days_left} ימים, ואחרי זה חלק מהאתרים לא יעבדו עד האימות.` : 'לא נדרש';
  }

  async function loadAccount() {
    show('loading');
    let data;
    try {
      data = await api('/api/me');
    } catch {
      return showAuth();
    }
    const { user, sites } = data;
    const back = sessionStorage.getItem('sso:return');
    if (back) {
      sessionStorage.removeItem('sso:return');
      if (user.is_admin) return location.replace(back);
    }
    // The main admin lands in the dashboard; their own account settings are one click away from there (/?account=1).
    if (new URLSearchParams(location.search).has('account')) { try { sessionStorage.setItem('sso:stay', '1'); } catch { /* nothing to remember */ } }
    let stay = false;
    try { stay = sessionStorage.getItem('sso:stay') === '1'; } catch { /* storage blocked */ }
    if (user.is_primary_admin && !stay && !authz) return location.replace('/admin');
    history.replaceState(null, '', '/');
    $('account-chip').innerHTML = chipHtml(user);
    $('admin-link').hidden = !user.is_admin;
    $('verify-banner').hidden = user.email_verified;
    renderPhoneSection(data.phone);
    $('profile-name').value = user.name;
    $('current-wrap').hidden = !user.has_password;
    $('pw-title').textContent = user.has_password ? 'שינוי סיסמה' : 'הגדרת סיסמה (אופציונלי)';
    renderGoogleSection(user);
    renderPasskeys();

    $('sites-list').innerHTML = sites.length
      ? sites.map(s => {
          const [label, cls] = STATUS[s.status] || [s.status, ''];
          const plan = s.plan ? `<span class="badge">${esc(s.plan.name)}</span>` : '';
          const exp = s.plan_expires_at ? `<span class="meta">עד ${new Date(s.plan_expires_at * 1000).toLocaleDateString('he-IL')}</span>` : '';
          const link = s.url ? `<a href="${esc(s.url)}">${esc(s.name)}</a>` : esc(s.name);
          return `<li><b>${link}</b><span class="row">${exp}${plan}<span class="badge ${cls}">${label}</span></span></li>`;
        }).join('')
      : '<li class="meta">עוד לא התחברת לאף אתר.</li>';
    msg($('account-msg'), '');
    show('account');
  }

  $('form-profile').onsubmit = async e => {
    e.preventDefault();
    try {
      await api('/api/account/profile', { name: $('profile-name').value });
      msg($('account-msg'), 'השם עודכן ✓', 'ok');
      loadAccount();
    } catch (err) { msg($('account-msg'), err.message); }
  };

  $('form-password').onsubmit = async e => {
    e.preventDefault();
    try {
      await api('/api/account/password', { current: $('current-password').value, password: $('set-password').value });
      $('current-password').value = $('set-password').value = '';
      await loadAccount();
      msg($('account-msg'), 'הסיסמה עודכנה ✓ — שאר המכשירים נותקו', 'ok');
    } catch (err) { msg($('account-msg'), err.message); }
  };

  $('resend-verify').onclick = async e => {
    try {
      const d = await api('/api/auth/verify/resend', {});
      e.target.textContent = 'נשלח ✓';
      if (d.dev_link) msg($('account-msg'), 'מצב פיתוח: ' + d.dev_link, 'warn');
    } catch (err) { msg($('account-msg'), err.message); }
  };

  $('logout-btn').onclick = async () => { await api('/api/auth/logout', {}); showAuth(); };
  $('logout-all-btn').onclick = async () => {
    if (!confirm('לנתק את החשבון מכל המכשירים ומכל האתרים?')) return;
    await api('/api/auth/logout', { all: true });
    showAuth();
  };

  // ------------------------------------------------------------------
  // Boot
  // ------------------------------------------------------------------

  async function consumeLink(path, key) {
    show('loading');
    try {
      afterLogin(await api(path, { token: params.get(key) }));
    } catch (err) {
      history.replaceState(null, '', '/');
      statusView({ icon: '⚠️', title: 'הקישור לא עבד', text: err.message, actions: [{ label: 'להתחברות', primary: true, onClick: () => showAuth('login') }] });
    }
  }

  async function boot() {
    // login.reembir.com/admin sends here when signed out: after signing in, go back there.
    const ret = params.get('return');
    if (ret && /^\/admin(#[\w\/%.-]*)?$/.test(ret)) sessionStorage.setItem('sso:return', ret);

    config = await api('/api/config').catch(() => config);
    showMaintenance();

    if (params.get('magic')) return consumeLink('/api/auth/magic/verify', 'magic');
    if (params.get('verify')) return consumeLink('/api/auth/verify', 'verify');
    if (params.get('reset')) return show('reset');

    if (!authz) return loadAccount();

    try {
      siteInfo = await api('/api/authorize/info?' + new URLSearchParams({ client_id: authz.client_id, redirect_uri: authz.redirect_uri }));
      siteInfo = { ...siteInfo.site, has_access: siteInfo.has_access };
    } catch (err) {
      return statusView({ icon: '⚠️', title: 'בקשת התחברות לא תקינה', text: err.message });
    }

    let me = null;
    let mePhone = null;
    try { const d = await api('/api/me'); me = d.user; mePhone = d.phone; } catch { /* signed out */ }
    if (!me) return showAuth();
    if (mePhone && mePhone.needs_step && phoneNag(mePhone)) return showPhone(mePhone, () => boot());

    const justLoggedIn = sessionStorage.getItem('sso:auto') === '1';
    sessionStorage.removeItem('sso:auto');
    if (authz.prompt !== 'select_account' && (justLoggedIn || siteInfo.has_access)) return doAuthorize();
    showContinue(me);
  }

  boot();
})();
