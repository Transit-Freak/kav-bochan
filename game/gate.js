/* משחק הקווים · גרסת בטא — הכניסה (שלמה 09.11.2026; חשבון אחד עם האתר — שלמה 05.12.2026).
   הכניסה היא החשבון של האתר (../account.js, KBAccount): מי שמחובר באזור האישי נכנס ישר, שמות בעברית ו-Google עובדים גם כאן.
   Supabase דורש מייל, אז שם המשתמש הופך לכתובת פנימית ב-players.kavbochan.app (ראו toEmail ב-account.js) — שם באנגלית
   מהכניסה הישנה של המשחק נשאר אותה כתובת, ולכן בודקים ותיקים נכנסים כרגיל.
   בכל שבוע (מיום ראשון, שעון ישראל) נכנסים 2 בודקים חדשים: הטבלה public.beta_testers, וטריגר בצד השרת דוחה
   את השלישי באותו שבוע ('beta full'). כשהשבוע מלא, "הרשמה לבודקים" נעלמת (beta_count). ה-SQL ב-supabase-beta.sql.
   המשחק עצמו (js/main.js) נטען רק אחרי שבודק מאושר נכנס.
   חשוב לדעת: קבצי המשחק סטטיים ב-GitHub Pages — הכניסה שולטת בגישה דרך האתר, אבל לא מסתירה את הקבצים עצמם. */
(function () {
  'use strict';
  var K = window.KBAccount;
  var FULL_MSG = 'המקומות לבודקים השבוע מלאים. בכל שבוע נפתחים 2 מקומות חדשים, ביום ראשון — נסו שוב אז עם אותו חשבון.';
  var USER_MSG = 'שם משתמש: 2–16 תווים — אותיות בעברית או באנגלית, ספרות ורווח';

  /* מי שנכנס לבטא לפני 05.12 — החיבור שלו נשמר במפתח הישן של המשחק. מעבירים אותו לחשבון של האתר (אותו פרויקט), פעם אחת */
  try {
    var old = localStorage.getItem('kb-game-auth');
    if (old && !localStorage.getItem('kb.auth')) localStorage.setItem('kb.auth', old);
    if (old) localStorage.removeItem('kb-game-auth');
  } catch (e) { /* בלי אחסון */ }

  var $ = function (s) { return document.querySelector(s); };
  var gate = $('#gate'), wait = $('#gWait'), forms = $('#gForms'), err = $('#gErr'), msg = $('#gMsg');
  var who = $('#gWho'), out = $('#gOut'), gBtn = $('#gGoogle');
  var fLogin = $('#fLogin'), fSignup = $('#fSignup'), tLogin = $('#tLogin'), tSignup = $('#tSignup');
  var sb = null;

  var isFull = function (e) { return !!e && /beta full/i.test((e.message || '') + ' ' + (e.details || '') + ' ' + (e.hint || '')); };

  function show(state) {
    wait.hidden = state !== 'wait';
    forms.hidden = state !== 'forms';
    msg.hidden = state !== 'msg';
  }
  function setErr(t) { err.textContent = t || ''; err.hidden = !t; }
  function setUser(user) {
    who.hidden = out.hidden = !user;
    who.textContent = user ? 'מחובר/ת: ' + K.name() : '';
  }
  function message(t) { msg.textContent = t; show('msg'); }
  function tab(which) {
    var login = which === 'login';
    tLogin.setAttribute('aria-selected', login); tSignup.setAttribute('aria-selected', !login);
    fLogin.hidden = !login; fSignup.hidden = login; setErr('');
    if (gBtn) gBtn.textContent = login ? 'כניסה עם Google' : 'הרשמה עם Google';
  }
  tLogin.addEventListener('click', function () { tab('login'); });
  tSignup.addEventListener('click', function () { tab('signup'); });

  var started = false;
  function startGame() {
    if (started) return; started = true;
    gate.hidden = true;
    // "יציאה" ו"משחק הקווים · גרסה 0.1" עוברים ללשונית "קופה", בתיבה "משחק" (נראית גם בטלפון)
    var box = document.querySelector('#moneyPane .game-box');
    if (box) {
      var row = document.createElement('div'); row.className = 'g-acct';
      var t = document.createElement('span'); t.textContent = 'מחובר/ת: ' + K.name();
      var b = document.createElement('button'); b.type = 'button'; b.className = 'g-out'; b.textContent = 'יציאה';
      b.addEventListener('click', logout);
      row.appendChild(t); row.appendChild(b);
      var v = document.getElementById('kb-ver'); if (v) row.appendChild(v);
      box.appendChild(row);
    }
    import('./js/main.js?v=24').catch(function (e) {
      var lm = document.getElementById('loadMsg'); if (lm) lm.textContent = 'המשחק לא נטען: ' + (e && e.message || e);
    });
  }

  async function logout() {
    try { await K.signOut(); } catch (e) { }
    location.reload();
  }
  out.addEventListener('click', logout);

  /* האם המשתמש בין הבודקים? אם לא, ואינו ברשימת ההמתנה — מנסים לתפוס מקום (למשל אם ההרשמה נקטעה באמצע) */
  var checking = false;
  async function access(user) {
    if (checking || started) return; checking = true;
    try {
      setUser(user); show('wait');
      var r = await sb.from('beta_testers').select('user_id').eq('user_id', user.id).maybeSingle();
      if (r.error) return fail('לא הצלחנו לבדוק את ההרשאה: ' + r.error.message);
      if (r.data) return startGame();
      var w = await sb.from('beta_waitlist').select('user_id').eq('user_id', user.id).maybeSingle();
      var name = K.name();   // גם מי שברשימת ההמתנה מנסה שוב — אולי נפתח מקום השבוע
      var ins = await sb.from('beta_testers').insert({ user_id: user.id, username: name });
      if (!ins.error) return startGame();
      if (isFull(ins.error)) {
        if (!w.data) await sb.from('beta_waitlist').insert({ user_id: user.id, username: name });
        return message(FULL_MSG);
      }
      return fail('לא הצלחנו לרשום אותך לבטא: ' + ins.error.message);
    } finally { checking = false; }
  }
  function fail(t) { show('forms'); setErr(t); }

  function busy(form, on) { [].forEach.call(form.querySelectorAll('button,input'), function (x) { x.disabled = on; }); }

  fLogin.addEventListener('submit', async function (e) {
    e.preventDefault(); setErr('');
    var u = fLogin.u.value.trim(), p = fLogin.p.value;
    if (!K.userOk(u)) return setErr(USER_MSG);
    if (!p) return setErr('חסרה סיסמה');
    busy(fLogin, true);
    try { await K.signIn(u, p); if (K.user()) await access(K.user()); }
    catch (x) { setErr(x && x.message || String(x)); }
    finally { busy(fLogin, false); }
  });

  fSignup.addEventListener('submit', async function (e) {
    e.preventDefault(); setErr('');
    var u = fSignup.u.value.trim(), p = fSignup.p.value;
    if (!K.userOk(u)) return setErr(USER_MSG);
    if (p.length < 6) return setErr('הסיסמה קצרה מדי — לפחות 6 תווים');
    if (!fSignup.ok.checked) return setErr('צריך לאשר את הודעת הפרטיות');
    busy(fSignup, true);
    try {
      var r = await K.signUp(u, p);
      if (r === 'confirm' || !K.user()) return setErr('ההרשמה נקלטה אבל לא הושלמה (אימות מייל פעיל בהגדרות). כתבו לשלמה.');
      await access(K.user());
    } catch (x) { setErr(x && x.message || String(x)); }
    finally { busy(fSignup, false); }
  });

  if (gBtn) {
    if (!K.GOOGLE) gBtn.parentNode.hidden = true;
    gBtn.addEventListener('click', function () {
      setErr('');
      // הרשמה חדשה לבטא עם Google — גם כאן מאשרים את הודעת הפרטיות
      if (!fSignup.hidden && !fSignup.ok.checked) return setErr('צריך לאשר את הודעת הפרטיות');
      K.google().catch(function (x) { setErr(x && x.message || String(x)); }); });
  }

  /* מקומות השבוע מלאים — מסתירים את "הרשמה לבודקים" וכותבים את זה בבולט */
  async function checkFull() {
    try {
      var r = await sb.rpc('beta_count');
      if (typeof r.data === 'number' && r.data >= 2) {
        $('#gFull').hidden = false; tSignup.hidden = true; tab('login');
      }
    } catch (e) { }
  }

  (async function boot() {
    if (!K) { show('forms'); return setErr('שירות הכניסה לא נטען. נסו לרענן את הדף.'); }
    try { sb = await K.client(); }
    catch (e) { show('forms'); return setErr('שירות הכניסה לא נטען. נסו לרענן את הדף.'); }
    checkFull();
    // כניסה בחלון אחר של האתר (או חזרה מ-Google) — נכנסים בלי לרענן
    K.on(function (u) { if (u && !started) access(u); else if (!u) setUser(null); });
    var user = await K.ready();
    var ge = K.takeError && K.takeError(); if (ge) { show('forms'); setErr('הכניסה עם Google לא הושלמה: ' + ge); }
    if (user) return access(user);
    if (!ge) show('forms');
  })();
})();
