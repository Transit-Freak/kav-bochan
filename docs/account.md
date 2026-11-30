# החשבון והאזור האישי

חשבון אחד לכל האתר, באותו פרויקט Supabase של משחק הקווים (`kav-bochan-game`). באתר יש רק המפתח הציבורי (publishable). מה שכל משתמש רואה ומשנה נקבע לפי RLS.

## הקבצים

| קובץ | מה יש בו |
|---|---|
| `account.js` | הכניסה, ההרשמה, Google, ושם המשתמש שהופך לכתובת פנימית |
| `account/` | הדף "האזור האישי": כניסה, הרשמה, הלוחות השמורים, ההעדפות |
| `line-changes/app-account.js` | "הלוחות שלי" במצגת: שמירה, פתיחה, פעמון, ☆ המקום שלי ועריכת העדפות (`?prefs=1`) |
| `line-changes/supabase-boards.sql` | הטבלה `lc_boards` וה-bucket `lc-images`. רץ פעם אחת ב-SQL Editor (הורץ ב-30.11.2026) |

## שם משתמש

- **מה מותר:** 2–16 תווים. אותיות בעברית או באנגלית, ספרות, רווח, נקודה, מקף וקו תחתון.
- **למה צריך כתובת פנימית:** Supabase דורש מייל, ולכן השם הופך לכתובת ב-`players.kavbochan.app`.
- **שם ישן באנגלית**, כמו במשחק (`a-z0-9._-`, 3–24 תווים), נשמר כמו שהוא.
- **כל שם אחר** נשמר כ-`u+` ואחריו קידוד base32hex של השם. ראו `toEmail` ו-`fromLocal`.

## העדפות

| מה | איפה | מה יש בו |
|---|---|---|
| המקום שלי | `user_metadata.lc.place` | `{k: c/h/s, n, c}`. נבחר עם ☆ בשלב "איזה קו?" |
| העדפות הלוח | שורה בטבלה `lc_boards` בשם `__prefs__`, והתמונות שלה ב-Storage | עותק של **הכל**: כל האפשרויות, הטקסטים שנערכו, הכותרת, ההערות והתמונות |

- **מה לא נכנס להעדפות:** התאריכים שנבחרו, הסדר של הקווים שנבחרו, שם המקום ושם הקובץ.
- **לוח חדש:** כל מפתח שריק בו מקבל את הערך מההעדפות.
- **מפתחות ישנים** (מלפני השורה `__prefs__`): `lc.city` ו-`lc.ed`.

## Google: נעול

`GOOGLE = false` ב-`account.js`.

**מה כבר הוגדר:**
- **Google Cloud:** הפרויקט "My First Project", לקוח OAuth בשם `kavbochan`, האפליקציה מפורסמת (In production). דומיינים: `kavbochan.app` ו-`nisqpjkxrltodvuicieg.supabase.co`.
- **Supabase:**
  - Google דולק.
  - Site URL הוא `https://kavbochan.app`.
  - Redirect URLs: `https://kavbochan.app/**`.

**מה חסר:** הכניסה נכשלת בהודעה "Unable to exchange external code". הסיבה: הסוד (Client Secret) ששמור ב-Supabase לא תואם ללקוח ב-Google.

**איך פותחים:**
1. ב-Google Cloud: Clients ← kavbochan ← **Add secret**. בטלפון צריך "אתר למחשב".
2. ב-Supabase: Authentication ← Sign In / Providers ← Google. מדביקים את הסוד ב-**Client Secret** ולוחצים **Save**.
3. בודקים כניסה בקישור `https://nisqpjkxrltodvuicieg.supabase.co/auth/v1/authorize?provider=google&redirect_to=https://kavbochan.app/account/`.
4. אם עבד, מעדכנים ל-`GOOGLE = true`.
