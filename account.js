/* חשבון באתר של הקו הבוחן (שלמה 30.11): חשבון אחד לכל האתר — אותו Supabase של משחק הקווים, אותם שמות משתמש.
   כניסה בשם משתמש וסיסמה (נשמר ככתובת פנימית ב-players.kavbochan.app, בלי מייל אמיתי — ראו toEmail), או עם חשבון Google
   (ראו GOOGLE). רק המפתח הציבורי (publishable) כאן; מה שכל אחד רואה ומשנה — לפי RLS בטבלאות.
   הספרייה נטענת רק כשצריך: מי שלא נכנס לחשבון — לא מוריד אותה ולא פונה לרשת.
   שימוש: KBAccount.ready() → המשתמש (או null); KBAccount.on(fn) — כשהחיבור משתנה; KBAccount.client() — ה-Supabase.
   מצגת לשינוי בקו ("הלוחות שלי") — line-changes/app-account.js; הטבלאות — line-changes/supabase-boards.sql. */
(function (g) {
  var SB_URL = 'https://nisqpjkxrltodvuicieg.supabase.co';
  var SB_KEY = 'sb_publishable_XM85T3S1d5WOZrWd6go0hQ_k4R9kWoX';
  /* Google — פתוח (שלמה 05.12): סוד חדש ב-Google Cloud הודבק ב-Supabase, והכניסה נבדקה. מוגדר ב-Google Cloud (פרויקט
     "My First Project", לקוח kavbochan) וב-Supabase (Authentication → Sign In / Providers → Google, Redirect URLs של kavbochan.app).
     אם שוב "Unable to exchange external code" — הסוד ב-Supabase לא תואם: סוד חדש (Clients ← kavbochan ← Add secret) והדבקה ב-Supabase. */
  var GOOGLE = true;
  var DOMAIN = 'players.kavbochan.app';
  var STORE = 'kb.auth';
  var SCRIPT = (function () {
    // הכתובת של הספרייה — יחסית לקובץ הזה (account.js בשורש האתר)
    var s = document.currentScript && document.currentScript.src;
    return (s ? s.replace(/[^/]*$/, '') : '/') + 'vendor/supabase/supabase-js-2.118.0.umd.js';
  })();
  var sb = null, user = null, subs = [], loading = null;
  /* חזרה מ-Google: Supabase מחזיר את החיבור ב-#access_token=…&refresh_token=… בכתובת. הדפים באתר משנים את הכתובת מיד
     בטעינה (history.replaceState), עוד לפני שהספרייה נטענה — ולכן קוראים את הכתובת כאן, כשהקובץ נטען, ומנקים אותה
     (כך גם המפתחות לא נשארים בהיסטוריה של הדפדפן). בלי זה: "נכנסתי עם Google ונראה שלא נכנסתי" (שלמה 30.11) */
  var RET = (function () {
    var h = location.hash || '';
    if (!/access_token=|error_description=/.test(h)) return null;
    var p = new URLSearchParams(h.slice(1)), r = { at: p.get('access_token'), rt: p.get('refresh_token'), err: p.get('error_description') };
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) { /* בלי היסטוריה */ }
    return r;
  })();

  /* שם משתמש (שלמה 30.11: "גם בעברית, ולא כזה מסובך"): 2–16 תווים — אותיות בכל שפה, ספרות, רווח, נקודה, מקף, קו תחתון.
     Supabase דורש מייל, ולכן השם הופך לכתובת פנימית: שם ישן באנגלית (כמו במשחק: a-z, 0-9, ._- , 3–24, גם עם _ בהתחלה כמו בכניסה הישנה של המשחק) — כמו שהוא;
     כל שם אחר — "u+" ואחריו השם בקידוד base32hex של UTF-8 (רק אותיות קטנות וספרות, ו-"+" לא מותר בשם ישן — אין התנגשות) */
  var OLD = /^[a-z0-9_][a-z0-9_.-]{2,23}$/, B32 = '0123456789abcdefghijklmnopqrstuv';
  function norm(u) { return String(u || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase(); }
  // שם חדש: לא נגמר בנקודה ובלי שתי נקודות ברצף — שרת הכניסה דוחה כתובת כזו ("Email address … is invalid").
  // שמות ישנים כאלה עדיין נכנסים (toEmail לא השתנה)
  function userOk(u) { u = norm(u); if (/\.$|\.\./.test(u)) return false; return OLD.test(u) || (/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,14}[\p{L}\p{N}]$/u.test(u) && [...u].length <= 16); }
  function b32(bytes) { var out = '', bits = 0, v = 0; bytes.forEach(function (b) { v = (v << 8) | b; bits += 8; while (bits >= 5) { out += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } }); if (bits) out += B32[(v << (5 - bits)) & 31]; return out; }
  function unb32(s) { var out = [], bits = 0, v = 0; for (var i = 0; i < s.length; i++) { var k = B32.indexOf(s[i]); if (k < 0) return null; v = (v << 5) | k; bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } return out; }
  function toEmail(u) { u = norm(u); return (OLD.test(u) ? u : 'u+' + b32(Array.from(new TextEncoder().encode(u)))) + '@' + DOMAIN; }
  function fromLocal(l) {
    if (l.slice(0, 2) !== 'u+') return l;
    try { var b = unb32(l.slice(2)); return b ? new TextDecoder().decode(new Uint8Array(b)) : l; } catch (e) { return l; }
  }
  function nameOf(u) {
    if (!u) return '';
    var e = u.email || '';
    if (e.slice(-DOMAIN.length - 1) === '@' + DOMAIN) return fromLocal(e.slice(0, -DOMAIN.length - 1));
    var m = u.user_metadata || {};
    return m.full_name || m.name || e;
  }
  function emit() { subs.slice().forEach(function (f) { try { f(user); } catch (e) { /* מאזין שנכשל לא עוצר את האחרים */ } }); }
  function lib() {
    if (sb) return Promise.resolve(sb);
    if (loading) return loading;
    loading = new Promise(function (ok, no) {
      if (g.supabase) return ok();
      var s = document.createElement('script'); s.src = SCRIPT; s.onload = ok; s.onerror = function () { no(new Error('load')); };
      document.head.appendChild(s);
    }).then(function () {
      sb = g.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: STORE } });
      sb.auth.onAuthStateChange(function (ev, session) { var u = session && session.user || null; if ((u && u.id) !== (user && user.id) || (u && (ev === 'USER_UPDATED' || ev === 'TOKEN_REFRESHED') && JSON.stringify(u.user_metadata) !== JSON.stringify(user.user_metadata))) { user = u; emit(); } });
      var ret = RET; RET = null;
      var first = ret && ret.at && ret.rt ? sb.auth.setSession({ access_token: ret.at, refresh_token: ret.rt }).catch(function () { return null; }) : Promise.resolve();
      if (ret && ret.err) { lastErr = ret.err; try { lastErr = decodeURIComponent(lastErr.replace(/\+/g, ' ')); } catch (e) { /* כמו שהוא */ } }
      return first.then(function () { return sb.auth.getSession(); }).then(function (r) { user = r.data.session && r.data.session.user || null; emit(); return sb; });
    });
    loading.catch(function () { loading = null; });
    return loading;
  }
  // חיבור שמור במכשיר, או חזרה מ-Google (#access_token / ?code= בכתובת) — רק אז נטען בלי שביקשו
  function had() {
    if (RET) return true;
    try { if (localStorage.getItem(STORE)) return true; } catch (e) { /* בלי אחסון */ }
    return false;
  }
  var lastErr = '';
  function ready() { return had() ? lib().then(function () { return user; }).catch(function () { return null; }) : Promise.resolve(null); }
  function err(e) {
    var m = String(e && e.message || e || '');
    if (/Invalid login credentials/i.test(m)) return 'שם המשתמש או הסיסמה לא נכונים';
    if (/already (been )?registered|already exists|email_exists/i.test(m)) return 'שם המשתמש הזה כבר תפוס';
    if (/Password should be/i.test(m)) return 'הסיסמה קצרה מדי — לפחות 6 תווים';
    if (/different from the old|same.password/i.test(m)) return 'הסיסמה החדשה זהה לישנה';
    if (/load|fetch|network/i.test(m)) return 'אין חיבור לשרת. בדקו את האינטרנט ונסו שוב';
    return m || 'שגיאה';
  }
  function act(f) { return lib().then(f).then(function (r) { if (r && r.error) throw r.error; return r; }).catch(function (e) { throw new Error(err(e)); }); }

  g.KBAccount = {
    GOOGLE: GOOGLE, userOk: userOk, ready: ready, client: lib,
    user: function () { return user; }, name: function () { return nameOf(user); },
    // שגיאה בחזרה מ-Google (למשל ביטול) — פעם אחת, להצגה בחלון
    takeError: function () { var e = lastErr; lastErr = ''; return e; },
    on: function (f) { subs.push(f); return function () { subs = subs.filter(function (x) { return x !== f; }); }; },
    signIn: function (u, p) { return act(function (c) { return c.auth.signInWithPassword({ email: toEmail(u), password: p }); }); },
    signUp: function (u, p) {
      return act(function (c) { return c.auth.signUp({ email: toEmail(u), password: p, options: { data: { name: norm(u) } } }); }).then(function (r) { return r.data && r.data.session ? true : 'confirm'; });
    },
    google: function () { return act(function (c) { return c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.href } }); }); },
    // נתונים קטנים של המשתמש (user_metadata) — העדפות, בלי טבלה. ממזג במפתח העליון
    // Read current metadata without changing sessions or overwriting an in-flight edit.
    refreshProfile: function () {
      var before = user;
      if (!before) return Promise.resolve(null);
      return lib().then(function (c) { return c.auth.getUser(); }).then(function (r) {
        var u = r && !r.error && r.data && r.data.user;
        if (!u || user !== before || u.id !== before.id) return null;
        if (JSON.stringify(u.user_metadata) !== JSON.stringify(user.user_metadata)) { user = u; emit(); }
        return u;
      });
    },
    meta: function () { return (user && user.user_metadata) || {}; },
    setMeta: function (d) { return act(function (c) { return c.auth.updateUser({ data: d }); }).then(function (r) { if (r.data && r.data.user) { user = r.data.user; emit(); } }); },
    // חשבון בשם משתמש (לא Google) — אפשר לשנות בו שם וסיסמה
    local: function () { return !!(user && /@/.test(user.email || '') && user.email.slice(-DOMAIN.length - 1) === '@' + DOMAIN); },
    /* שינוי שם משתמש (שלמה 05.12) = שינוי הכתובת הפנימית. האישור במייל כבוי בפרויקט, ולכן השינוי מיידי (כמו ב-game/js/cloud.js);
       אם הכתובת לא השתנתה — Supabase מחכה לאישור, ומחזירים 'pending'. השם הישן מתפנה; שם תפוס — שגיאה "כבר תפוס" */
    rename: function (u) {
      var d = { name: norm(u) }; if (user && user.user_metadata && user.user_metadata.username) d.username = norm(u);
      return act(function (c) { return c.auth.updateUser({ email: toEmail(u), data: d }); }).then(function (r) {
        if (r.data && r.data.user) { user = r.data.user; emit(); }
        return user && user.email === toEmail(u) ? true : 'pending';
      });
    },
    // שינוי סיסמה: קודם בודקים את הסיסמה הנוכחית (כניסה מחדש), ורק אז קובעים חדשה
    setPassword: function (old, pw) {
      var em = user && user.email;
      return act(function (c) { return c.auth.signInWithPassword({ email: em, password: old }); })
        .catch(function (e) { throw /לא נכונים/.test(e.message) ? new Error('הסיסמה הנוכחית לא נכונה') : e; })
        .then(function () { return act(function (c) { return c.auth.updateUser({ password: pw }); }); });
    },
    signOut: function () { return act(function (c) { return c.auth.signOut(); }).then(function () { user = null; emit(); }); }
  };
})(window);
