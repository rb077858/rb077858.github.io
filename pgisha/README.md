# pgisha · קביעת פגישה איתי

הכתובת: **reembir.com/pgisha** · הניהול: **reembir.com/pgisha/admin/**

- מי שרוצה פגישה מתחבר עם **reem.bi** (login.reembir.com, מזהה האתר `pgisha`), בוחר זמן פנוי ושולח בקשה.
- הזמנים הפנויים = חלונות קבועים (ברירת המחדל לפי מערכת כיתה ט׳: הפסקת הצהריים ואחרי ערבית), בלי מה שתפוס ביומני Google שבחרת, ובלי זמנים שמישהו כבר ביקש.
- בניהול (כניסה עם Google של המנהל): אישור, דחייה וביטול. **מה שמאשרים נכנס ליומן Google**. "עדכון זמנים תפוסים" מעדכן את הדף מהיומן (קורה גם לבד בכל חיבור).

## איפה הנתונים
Firebase, הפרויקט `reembir-5` (אותו פרויקט של reembir.com/5 ושל אדיוס).
`config/meet` (החלונות), `config/meetbusy` (רק שעות תפוסות, בלי כותרות), `private/meet` (אילו יומנים), `meet_req` (הבקשות), `meet_slots` (נעילת זמן, בלי פרטים אישיים).
**כללי האבטחה נמצאים ב-`firestore.rules` במאגר `rb077858/5`** (יש קובץ כללים אחד לפרויקט), ומתפרסמים משם.

## הגדרה (פעם אחת)
1. **reem.bi:** בדשבורד ← אתרים ← + אתר חדש: מזהה `pgisha`, כתובת `https://reembir.com/pgisha/`, כתובות חזרה `https://reembir.com/pgisha/`, מי יכול להיכנס: פתוח. כתובת ממשק הניהול: `https://reembir.com/pgisha/admin/`.
2. **הסוד `FIREBASE_SA_PGISHA`** ב-Worker ‏`reem-sso` ב-Cloudflare: מפתח JSON של חשבון שירות מהפרויקט `reembir-5` (Firebase ← Project settings ← Service accounts ← Generate new private key). בלי זה הדף מראה זמנים אבל אי אפשר לשלוח בקשה.
3. **Google Calendar API** מופעל בפרויקט `reembir-5` ב-Google Cloud (APIs & Services ← Library ← Google Calendar API ← Enable). בכניסה הראשונה לניהול Google יראה שהאפליקציה לא מאומתת: Advanced ← להמשיך.
