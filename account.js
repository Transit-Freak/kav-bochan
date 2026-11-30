/* חשבון באתר של הקו הבוחן (שלמה 30.11): חשבון אחד לכל האתר — אותו Supabase של משחק הקווים, אותם שמות משתמש.
   כניסה בשם משתמש וסיסמה (נשמר כ-<שם>@players.kavbochan.app, בלי מייל אמיתי), או עם חשבון Google (מוסתר עד שמגדירים
   אותו ב-Supabase — KB_GOOGLE). רק המפתח הציבורי (publishable) כאן; מה שכל אחד רואה ומשנה — לפי RLS בטבלאות.
   הספרייה נטענת רק כשצריך: מי שלא נכנס לחשבון — לא מוריד אותה ולא פונה לרשת.
   שימוש: KBAccount.ready() → המשתמש (או null); KBAccount.on(fn) — כשהחיבור משתנה; KBAccount.client() — ה-Supabase.
   מצגת לשינוי בקו ("הלוחות שלי") — line-changes/app-account.js; הטבלאות — line-changes/supabase-boards.sql. */
(function (g) {
  var SB_URL = 'https://nisqpjkxrltodvuicieg.supabase.co';
  var SB_KEY = 'sb_publishable_XM85T3S1d5WOZrWd6go0hQ_k4R9kWoX';
  var GOOGLE = false;                 // להדליק אחרי שמגדירים Google ב-Supabase (Authentication → Providers → Google)
  var DOMAIN = 'players.kavbochan.app';
  var STORE = 'kb.auth';
  var SCRIPT = (function () {
    // הכתובת של הספרייה — יחסית לקובץ הזה (account.js בשורש האתר)
    var s = document.currentScript && document.currentScript.src;
    return (s ? s.replace(/[^/]*$/, '') : '/') + 'vendor/supabase/supabase-js-2.118.0.umd.js';
  })();
  var sb = null, user = null, subs = [], loading = null;

  function userOk(u) { return /^[a-z0-9][a-z0-9_.-]{2,23}$/.test(u); }
  function toEmail(u) { return u + '@' + DOMAIN; }
  function nameOf(u) {
    if (!u) return '';
    var e = u.email || '';
    if (e.slice(-DOMAIN.length - 1) === '@' + DOMAIN) return e.slice(0, -DOMAIN.length - 1);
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
      sb = g.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: STORE } });
      sb.auth.onAuthStateChange(function (ev, session) { var u = session && session.user || null; if ((u && u.id) !== (user && user.id)) { user = u; emit(); } });
      return sb.auth.getSession().then(function (r) { user = r.data.session && r.data.session.user || null; emit(); return sb; });
    });
    loading.catch(function () { loading = null; });
    return loading;
  }
  // חיבור שמור במכשיר, או חזרה מ-Google (#access_token / ?code= בכתובת) — רק אז נטען בלי שביקשו
  function had() {
    try { if (localStorage.getItem(STORE)) return true; } catch (e) { /* בלי אחסון */ }
    return /access_token=/.test(location.hash) || /[?&]code=/.test(location.search);
  }
  function ready() { return had() ? lib().then(function () { return user; }).catch(function () { return null; }) : Promise.resolve(null); }
  function err(e) {
    var m = String(e && e.message || e || '');
    if (/Invalid login credentials/i.test(m)) return 'שם המשתמש או הסיסמה לא נכונים';
    if (/already registered|already exists/i.test(m)) return 'שם המשתמש הזה כבר תפוס';
    if (/Password should be/i.test(m)) return 'הסיסמה קצרה מדי — לפחות 6 תווים';
    if (/load|fetch|network/i.test(m)) return 'אין חיבור לשרת. בדקו את האינטרנט ונסו שוב';
    return m || 'שגיאה';
  }
  function act(f) { return lib().then(f).then(function (r) { if (r && r.error) throw r.error; return r; }).catch(function (e) { throw new Error(err(e)); }); }

  g.KBAccount = {
    GOOGLE: GOOGLE, userOk: userOk, ready: ready, client: lib,
    user: function () { return user; }, name: function () { return nameOf(user); },
    on: function (f) { subs.push(f); return function () { subs = subs.filter(function (x) { return x !== f; }); }; },
    signIn: function (u, p) { return act(function (c) { return c.auth.signInWithPassword({ email: toEmail(u), password: p }); }); },
    signUp: function (u, p) {
      return act(function (c) { return c.auth.signUp({ email: toEmail(u), password: p }); }).then(function (r) { return r.data && r.data.session ? true : 'confirm'; });
    },
    google: function () { return act(function (c) { return c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.href } }); }); },
    signOut: function () { return act(function (c) { return c.auth.signOut(); }).then(function () { user = null; emit(); }); }
  };
})(window);
