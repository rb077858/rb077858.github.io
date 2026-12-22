# login.reembir.com — התחברות אחת לכל הפרויקטים

מערכת התחברות מרכזית (SSO) לכל האתרים של reem.bi — כמו "התחברות עם Google", רק שלך.
רצה בחינם לגמרי על **Cloudflare Workers + D1**, והמיילים יוצאים מ-`no-reply@reembir.com` דרך **Resend** (חינם עד 3,000 מיילים בחודש).

- **דרכי התחברות:** מייל + סיסמה · Google · כניסה בלי סיסמה עם קישור למייל (לוחצים ונכנסים מחוברים)
  (כפתור Google מופיע רק כשהסוד `GOOGLE_CLIENT_ID` מוגדר)
- **איפוס סיסמה ואימות מייל** במייל
- **דשבורד ניהול** ב-`login.reembir.com/admin`: משתמשים, גישה לכל אתר (פעיל / ממתין / חסום), תוכניות פרימיום עם תאריך תפוגה, הרשאות מיוחדות למשתמש, אתרים, והודעות מהקיר
- **שליחת מיילים מהדשבורד** (לשונית "מיילים"): מכל קידומת ב-@reembir.com (support@, info@, hello@…), למשתמשים שבוחרים, לכל כתובת, לכל המשתמשים, או לכל משתמשי אתר / תוכנית. כל נמען מקבל מייל נפרד, עם `{{name}}` להתאמה אישית, תצוגה מקדימה והיסטוריה.
  (Resend בחינם: עד 100 מיילים ביום, 3,000 בחודש.)
- **Passkeys**: כל משתמש יכול להוסיף בדף החשבון Passkey (טביעת אצבע / Face ID / קוד המכשיר). בדף ההתחברות, במכשיר שכבר נכנסו ממנו עם Passkey, חלון האישור קופץ מיד.
- **בקשות תשלום** (לשונית "תשלומים" בדשבורד): בוחרים סכום, מטבע (₪/$/€), תיאור, ולמי (משתמש רשום או כל מייל) ומקבלים קישור `pay.reembir.com/r/…` לשיתוף או לשליחה במייל. המשלם חייב להתחבר לחשבון reem.bi (החשבון שנבחר, או חשבון מאומת עם המייל שהוזן) ומשלם ב-PayPal. בלי התחברות אין תשלום: טוקן התשלום תקף לשעה בלבד ומת ברגע שמתנתקים מ-reem.bi (גם התנתקות באתר אחר). אפשר לצרף לבקשה **שדרוג אוטומטי** (אתר + תוכנית + מספר ימים) שמתבצע ברגע התשלום. אתה מקבל מייל כשמשלמים, והמשלם מקבל אישור.
- **מנויים חודשיים לכל האתרים** דרך חשבון PayPal אחד (אותו מפתח של בקשות התשלום): קובעים מחיר לתוכנית (אתרים ← האתר ← תוכניות ומחירים), והתוכנית ב-PayPal נוצרת לבד. האתר מציג כפתורי הרשמה עם `auth.billing` מה-SDK. תאריך התפוגה של התוכנית מתעדכן בכל תשלום (גם בבדיקה יומית), ומנוי שבוטל עובד עד סוף החודש ששולם.
- **טרמינל החברים** (`src/terminal.js`, `src/netcat.js`): כתובת IP וירטואלית קבועה לכל משתמש, `nc` בין משתמשים (Durable Object אחד), `report` עם מייל לכל מנהל (`REPORT_EMAILS`, ברירת מחדל `ADMIN_EMAILS`), ובדשבורד בלשונית "טרמינל": דיווחים, קיר, הודעות, חסימה והחלפת IP. הודעות netcat נמחקות אחרי 90 יום. `src/root.js`: הפקודה `admin` (מייל וסיסמה של חשבון מנהל) ופקודות הניהול בטרמינל. אסימון root נשמר רק בזיכרון של הדף ותקף לשעה. `src/files.js`: תיקיית בית קטנה לכל משתמש (64KB, עד 100 קבצים ותיקיות)
- **מיילים לכל האתרים** דרך חשבון Resend אחד (`RESEND_API_KEY` עם Full access): כל אתר שולח בעזרת `auth.emailMe` (למשתמש המחובר) או `POST /api/site/email` (מהשרת, עם מפתח שרת), מכתובת שולח שבוחרים לכל אתר מתוך הדומיינים של Resend (אתרים ← האתר ← הגדרות ← שליחת מיילים). בסקירה רואים כמה מיילים יצאו היום מכל החשבון.
- **קודי קופון לכל אתר**: הנחה באחוזים או בסכום (לכמה חודשים או לתמיד), חודשים ראשונים חינם, ומתנות בלי תשלום. פעם אחת לאדם, מקסימום שימושים ותפוגה.
- **לקוח ששילם בביט:** מי שמשלם מחוץ ל-PayPal מתווסף ידנית בלשונית "מנויים" (מייל, תוכנית, מחיר). הלקוח מקבל את התוכנית ורואה בנתוני המנוי שלו `method: 'bit'`; כל חודש לוחצים "שולם ✓" בשורה שלו והתוכנית מוארכת בחודש. התשלום נספר בהכנסות ובסטטיסטיקות (בלי עמלה), ו-PayPal לא נשאל על המנוי הזה. בלי לחיצה התוכנית פגה בסוף החודש ששולם. אם לחצתם בטעות: "ביטול תשלום אחרון" מוציא אותו מההכנסות ומחזיר את התאריך. אם הלקוח שילם פעמיים ברצף, שני התשלומים נספרים והחודש הבא נחשב כבר משולם (התאריך מצטבר). אפשר להפעיל לכל לקוח "תזכורת": מייל אחד, 3 ימים לפני סוף החודש ששולם, שמציע לו לשלם שוב בביט.
- **דף לכל אתר בדשבורד**: סקירה (מנויים, הכנסה, נתונים מהאתר עצמו), משתמשים, תוכניות ומחירים, קופונים, מנויים, ממשק הניהול של האתר מוטמע ומחובר, והגדרות מתקדמות. וגם מוקד הצ׳אט (chat.reembir.com) בלשונית משלו.
- **דף חשבון** ב-`login.reembir.com`: פרופיל, סיסמה, האתרים שלי, התנתקות מכל המכשירים

## איך זה עובד

```
reembir.com/neverlost  ──(1) "התחברות"──►  login.reembir.com  (סיסמה / Google / קישור במייל)
        ▲                                         │
        └──(2) חוזר עם קוד חד-פעמי ◄──────────────┘
        (3) האתר מחליף את הקוד בטוקן ומקבל: מי המשתמש + התוכנית וההרשאות שלו באתר הזה
```

זה Authorization Code + PKCE (אותו מנגנון של "התחברות עם Google"), כך שאתר סטטי ב-GitHub Pages יכול להשתמש בו בלי שרת משלו.
מי שכבר מחובר ב-login.reembir.com נכנס לכל אתר נוסף בלחיצה אחת.

## הוספת ההתחברות לפרויקט חדש

> 🤖 **לכל פרויקט חדש** כותבים ל-Claude: "לשילוב מערכת ההתחברות שלי באתר קרא: https://raw.githubusercontent.com/rb077858/rb077858.github.io/main/sso/INTEGRATE.md" ([`INTEGRATE.md`](INTEGRATE.md)) · 📘 מדריך ידני: [`HOW-TO-ADD-A-SITE.md`](HOW-TO-ADD-A-SITE.md)

1. בדשבורד → **אתרים ותוכניות** → **+ אתר חדש**: מזהה (למשל `my-app`), שם, וכתובת חזרה (למשל `https://reembir.com/my-app/`).
2. בפרויקט:

```html
<script src="https://login.reembir.com/sdk.js"></script>
<script>
  const auth = ReemAuth.init({ clientId: 'my-app' });

  auth.onChange(user => {
    if (user) {
      // user.email, user.name, user.avatar
      // user.plan      → { id, name }  התוכנית של המשתמש באתר הזה
      // user.features  → ההרשאות מהתוכנית, למשל { limit: 50 }
    } else {
      // לא מחובר
    }
  });

  loginButton.onclick = () => auth.login();
  logoutButton.onclick = () => auth.logout();
</script>
```

עוד ב-SDK: `auth.refresh()` (טעינה מחדש של התוכנית), `auth.api(path, {body})` (קריאה ל-API בשם המשתמש), `auth.getFirebaseToken()` (לפרויקטים ששומרים נתונים ב-Firebase), `auth.accountUrl()`.

> ההרשאות (`features`) נבדקות בצד הלקוח. לפרויקט עם שרת/Firestore, אכפו אותן גם בצד השרת (למשל ב-Firestore rules).

---

## התקנה (פעם אחת, בערך 20 דקות, בלי טרמינל)

### 1. מסד נתונים (D1)
1. [dash.cloudflare.com](https://dash.cloudflare.com) → **Storage & Databases → D1 → Create database** → שם: `reem-sso`.
2. העתיקו את ה-**Database ID** ועדכנו אותו ב-`sso/wrangler.toml` בשורה `database_id` (אפשר לערוך ישירות ב-GitHub).
3. בתוך מסד הנתונים → לשונית **Console** → הדביקו את כל התוכן של `sso/schema.sql` → **Execute**.

### 2. חיבור ה-Worker ל-GitHub (פריסה אוטומטית)
1. **Workers & Pages → Create → Import a repository** → בחרו את `rb077858/rb077858.github.io`.
2. **Root directory:** `sso` · **Deploy command:** `npx wrangler deploy` · שם ה-Worker: `reem-sso`.
3. מעכשיו כל push ל-`main` שנוגע ב-`sso/` נפרס אוטומטית.
4. הדומיין `login.reembir.com` מתחבר לבד (מוגדר ב-`wrangler.toml`), כי reembir.com כבר מנוהל ב-Cloudflare.

### 3. משתנים סודיים
ב-Worker → **Settings → Variables and Secrets** → הוסיפו (סוג Secret):

| שם | ערך |
|---|---|
| `ADMIN_EMAILS` | המייל שלך (אפשר כמה, מופרדים בפסיק). חשבון עם המייל הזה הופך למנהל אחרי שהמייל מאומת |
| `RESEND_API_KEY` | משלב 4 |
| `GOOGLE_CLIENT_ID` | משלב 5 |
| `PAYPAL_CLIENT_ID` / `PAYPAL_CLIENT_SECRET` | משלב 7 |
| `CHAT_SERVICE_KEY` | (לא חובה) סוד משותף עם הצ׳אט — אותו ערך כמו `SSO_SERVICE_KEY` ב-Worker של chat.reembir.com. מאפשר לנציגים לשלוח בקשות תשלום ולשדרג תוכניות מתוך הצ׳אט |
| `FIREBASE_SERVICE_ACCOUNT` | משלב 6 (בשביל NeverLost) |

### 4. שליחת מיילים מ-no-reply@reembir.com (Resend, חינם)
1. נרשמים ב-[resend.com](https://resend.com) → **Domains → Add domain** → `reembir.com`.
2. לוחצים **Auto configure** (מתחבר ל-Cloudflare ומוסיף את רשומות ה-DNS לבד), או מעתיקים את הרשומות ידנית ל-Cloudflare DNS.
3. אחרי שהדומיין **Verified** → **API Keys → Create** (הרשאת Sending) → שומרים כ-`RESEND_API_KEY`.

עד שזה מוגדר, המערכת עובדת אבל לא שולחת מיילים (קישורי הקסם והאיפוס לא יגיעו).

### 5. התחברות עם Google
1. [console.cloud.google.com](https://console.cloud.google.com) (אפשר בפרויקט של Firebase, `lost-items-28167`) → **APIs & Services → OAuth consent screen** → מגדירים שם אפליקציה (External).
2. **Credentials → Create credentials → OAuth client ID** → סוג **Web application**.
3. **Authorized JavaScript origins:** `https://login.reembir.com`
4. את ה-**Client ID** שומרים כ-`GOOGLE_CLIENT_ID`. (אין צורך ב-Client secret.)

### 5א. reCAPTCHA (בדיקה שקטה ברקע)

reCAPTCHA v3: גוגל נותנת ציון לכל בקשה בלי חידה ובלי תיבת סימון. הציון נבדק בהרשמה, בהתחברות עם סיסמה, בקישור קסם, באיפוס סיסמה, בשליחה חוזרת של מייל אימות ובשליחת SMS לאימות טלפון.

1. https://www.google.com/recaptcha/admin ← **Create** ← סוג **reCAPTCHA v3** ← Domains: `login.reembir.com`.
2. את ה-**Site key** שומרים ב-Worker של reem-sso כמשתנה `RECAPTCHA_SITE_KEY`, ואת ה-**Secret key** כסוד `RECAPTCHA_SECRET`.
3. אופציונלי: `RECAPTCHA_MIN_SCORE` (ברירת מחדל 0.5). עד ששני המפתחות מוגדרים, הבדיקה כבויה.
- אם גוגל לא זמינה, הבקשה עוברת (אין נעילה של כולם בגלל תקלה אצלה).
- המנהל הראשי (`admin@reembir.com`, או `PRIMARY_ADMIN`) מגיע אחרי התחברות ישר לדשבורד. את הגדרות החשבון שלו (סיסמה, Passkeys) פותחים מ"החשבון שלי" בדשבורד.

### 5ב. אימות טלפון ב-SMS (Firebase)
כל משתמש מאמת מספר טלפון בקוד ב-SMS. ה-SMS נשלח ונבדק על ידי Firebase, והשרת שלנו מקבל ממנו הוכחה חתומה, בודק אותה ושומר את המספר. מספר אחד משויך לחשבון אחד.

**ב-Firebase Console** (אפשר באותו פרויקט של NeverLost):
1. **Authentication ← Get started ← Sign-in method ← Phone ← Enable.**
2. **שדרוג ל-Blaze** (Upgrade, בתחתית המסך משמאל). שליחת SMS אמיתי דורשת חשבון חיוב. כדאי להגדיר Budget alert ב-Google Cloud ← Billing ← Budgets.
3. **Authentication ← Settings ← Authorized domains ← Add domain:** `login.reembir.com`.
4. **Authentication ← Settings ← SMS region policy:** Allow ← בוחרים רק ישראל (ועוד מדינות אם צריך). זה ההגנה העיקרית מפני SMS לחו"ל.
5. **Project settings ← General ← Your apps:** אם אין אפליקציית Web, מוסיפים (`</>`). מעתיקים את `apiKey` ואת `projectId`.
6. (מומלץ) **console.cloud.google.com ← APIs & Services ← Credentials ← ה-Browser key:** Application restrictions ← Websites ← `https://login.reembir.com/*`.
7. לבדיקה: **Authentication ← Sign-in method ← Phone ← Phone numbers for testing:** מוסיפים מספר וקוד קבוע, שלא עולה כסף.

**ב-Cloudflare** (Worker `reem-sso` ← Settings ← Variables and Secrets), משתנים רגילים:
- `FIREBASE_API_KEY`: ה-`apiKey` מהשלב הקודם.
- `FIREBASE_PROJECT_ID`: ה-`projectId`.
- אופציונלי: `PHONE_COUNTRIES` (למשל `+972`, או רשימה עם פסיקים) להגביל לאילו קידומות מותר לאמת. `FIREBASE_AUTH_DOMAIN` רק אם הוא לא `<projectId>.firebaseapp.com`.

**בדשבורד** (login.reembir.com/admin ← סקירה ← **אימות טלפון**): בוחרים כמה ימים לתת למשתמשים הקיימים (3) ולוחצים **הפעלת אימות חובה**. מרגע ההפעלה:
- משתמשים קיימים: 3 ימים לאמת. אחרי זה חל עליהם מה שהוגדר בכל אתר (למטה): ברירת המחדל היא שהאתר לא נפתח להם עד האימות, והם עדיין נכנסים ל-login.reembir.com לנהל את החשבון ולאמת.
- בכל התחברות מוצע להם לאמת, ואפשר ללחוץ "אחר כך" (פעם ביום). רק אתר שסגור למי שלא אימת מציג מסך אימות בלי "אחר כך".
- **מה נחסם, לכל אתר בנפרד:** אתר ← הגדרות ← "משתמש שנגמר לו הזמן לאמת טלפון": שתי אפשרויות בלבד: יכול להיכנס, אבל בלי אף תוכנית, גם לא החינמית (ברירת המחדל), או לא יכול להיכנס לאתר בכלל. האתר מקבל `access.phone_blocked` (ו-`access.phone_restricted` כשנלקחה ממנו התוכנית).
- משתמשים שנרשמים אחרי ההפעלה: מוצע להם לאמת מיד (אפשר לדלג), וההגבלות של האתרים חלות עליהם מיד.
- מנהלים לא נחסמים אף פעם.
- **למשתמש מסוים:** משתמשים ← המשתמש ← פרטים ← **אימות טלפון**: דילוג על האימות, איפוס וחידוש (מוחק את המספר ונותן ימים חדשים, 0 = מיד), או הארכת מועד.
- **תזכורת במייל:** בכרטיס, "שליחת תזכורת במייל למי שלא אימת".
- **כיבוי:** בכרטיס. אף אחד לא נחסם. הפעלה מחדש מתחילה את הימים מחדש.

### 6. NeverLost (Firebase)
NeverLost שומר את התגים ב-Firestore, אז שרת ההתחברות מנפיק לו טוקן Firebase:
1. Firebase Console → ⚙️ **Project settings → Service accounts → Generate new private key**.
2. את **כל תוכן** קובץ ה-JSON שומרים כ-`FIREBASE_SERVICE_ACCOUNT`.
3. אחר כך מעדכנים את חוקי Firestore לפי `firestore.rules` שבמאגר של NeverLost (רק אחרי שהסוד הוגדר).

### 7. בקשות תשלום (PayPal)
1. היכנס ל-[developer.paypal.com](https://developer.paypal.com) עם חשבון ה-PayPal העסקי ← **Apps & Credentials**.
2. למעלה בחר **Live** (לא Sandbox) ← **Create App** ← שם: `reem.bi pay` ← סוג **Merchant** ← **Create App**.
3. העתק את ה-**Client ID** ואת ה-**Secret** ושמור אותם ב-Cloudflare כסודות `PAYPAL_CLIENT_ID` ו-`PAYPAL_CLIENT_SECRET`.
4. הכתובת `pay.reembir.com` מתחברת לבד בפריסה (מוגדרת ב-`wrangler.toml`), והאתר "תשלומים" (`pay`) נוצר לבד בדשבורד. **השאר אותו "פתוח"**: כל בקשה ממילא נעולה למשלם שלה, ומשלמים צריכים להיות מסוגלים להתחבר.
5. לבדיקה בלי כסף אמיתי: צור אפליקציה ב-**Sandbox**, שמור את הפרטים שלה, והוסף `PAYPAL_ENV` = `sandbox`. בסיום מחק את `PAYPAL_ENV` והחלף לפרטי ה-Live.

### 8. בדיקה
1. היכנסו ל-`https://login.reembir.com` → התחברו עם המייל שב-`ADMIN_EMAILS`.
2. יופיע כפתור **🛠 ניהול** → הדשבורד.
3. העבירו את משתמשי ה-Pro מהגיליון הישן: חפשו משתמש → NeverLost → תוכנית Pro/Unlimited → תאריך תפוגה.

---

## פיתוח מקומי

```bash
cd sso
npm install
cp .dev.vars.example .dev.vars     # DEV=1 → קישורי המייל מוצגים על המסך במקום להישלח
npm run db:local
npm run dev                        # http://localhost:8787
```

## מבנה

| קובץ | מה יש בו |
|---|---|
| `src/index.js` | כל ה-API: התחברות, זרימת ההרשאה לאתרים, חשבון, דשבורד |
| `src/jwt.js` | אימות טוקן של Google, הנפקת טוקן Firebase |
| `src/phone.js` | אימות טלפון ב-SMS (Firebase): המדיניות, ההוכחה, הדילוג והאיפוס |
| `src/passkeys.js` | Passkeys: הוספה, מחיקה והתחברות |
| `src/pay.js` | בקשות תשלום, PayPal, שדרוג אוטומטי אחרי תשלום |
| `src/service.js` | API פנימי לצ׳אט (chat.reembir.com): בקשות תשלום מתוך שיחה, חיפוש משתמשים ושדרוג תוכניות. מאובטח ב-`CHAT_SERVICE_KEY` |
| `src/mail.js` | תבניות המיילים ושליחה דרך Resend |
| `schema.sql` | טבלאות + האתרים והתוכניות הקיימים |
| `public/` | דף ההתחברות/חשבון, הדשבורד, דף התשלום (`pay.html`) ו-`sdk.js` |

**אבטחה:** סיסמאות ב-PBKDF2-SHA256 (100K סבבים) · טוקנים נשמרים רק כ-hash · קישורי מייל חד-פעמיים עם תפוגה · הגבלת ניסיונות · PKCE · הגנת CSRF · אתר מקבל גישה רק אחרי אימות מייל.

**מגבלות חינמיות:** Workers — 100K בקשות ביום · D1 — 5GB, 5M קריאות ביום · Resend — 100 מיילים ביום.

- מתנת הצטרפות (אתר ← תוכניות ← מתנת הצטרפות): תיבת סימון "רק למי שאימת טלפון". כשהיא מסומנת, משתמש חדש שלא אימת טלפון לא מקבל את המתנה בכניסה הראשונה, והיא נוספת לו אוטומטית ברגע שהוא מאמת (פעם אחת). כפתור "לתת גם למשתמשים הקיימים" מדלג על מי שלא אימת. אם אימות הטלפון כבוי במערכת, האפשרות לא חוסמת אף אחד.
