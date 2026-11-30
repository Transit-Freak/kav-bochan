/* האזור האישי (שלמה 30.11: "מקום נפרד לזה", ו"שפר את ההרשמה הידנית — נראה שהוא לא זוכר את ההרשמות"):
   כניסה / הרשמה בטופס אמיתי (כדי שהדפדפן יציע לשמור את הסיסמה ויזכור אותה), כניסה עם Google,
   ואחרי הכניסה — הלוחות השמורים (עם פעמון כשיש שינוי קרוב בקווים שלהם), העיר שלי, ויציאה.
   החשבון — ../account.js; הטבלה — line-changes/supabase-boards.sql; פתיחת לוח — ../line-changes/?board=<id> */
(function () {
  var K = window.KBAccount, app = document.getElementById('app');
  var mode = 'in', msg = '', ok = '', busy = false, boards = null, idx = null, showPw = false;
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function when(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getDate() + '.' + (d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  /* שינויים קרובים בקווים של לוח — מרשימת השינויים של המצגת (line-changes/data/index.json) */
  var KT = { route: 'שינוי מסלול', 'new': 'קו חדש', ended: 'קו מבוטל', timetable: 'שינוי בלו״ז', holiday: 'לו״ז לחג' };
  function news(q) {
    if (!idx) return [];
    var mks = {}, out = [];
    ((new URLSearchParams(q || '').get('c')) || '').split(',').forEach(function (id) { var m = String(id).match(/\d{4,6}/); if (m) mks[m[0]] = 1; });
    idx.changes.forEach(function (c) {
      var d = c.formal || c.eff;
      if (!mks[c.makat] || !d || d < idx.gen) return;
      out.push({ line: c.line, d: d, kind: KT[c.kind || 'route'] || 'שינוי' });
    });
    return out.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
  }
  function newsHtml(q) {
    var n = news(q); if (!n.length) return '';
    var t = n.slice(0, 2).map(function (x) { var p = x.d.split('-'); return 'קו ' + x.line + ' — ' + x.kind + ' מ-' + (+p[2]) + '.' + (+p[1]); }).join(' · ');
    return '<small class="news">🔔 ' + E(t) + (n.length > 2 ? ' · ועוד ' + (n.length - 2) : '') + '</small>';
  }

  function draw() {
    // מה שכבר הוקלד נשאר גם כשהטופס מצויר מחדש (הודעת שגיאה, מעבר בין כניסה להרשמה)
    var keep = {}; ['u', 'p', 'p2', 'c'].forEach(function (id) { var el = document.getElementById(id); if (el) keep[id] = el.value; });
    var u = K.user(), h = '';
    if (!u) {
      h += '<section class="card">' +
        '<div class="tabs" role="tablist" aria-label="כניסה או הרשמה">' +
        '<button type="button" role="tab" data-mode="in" aria-selected="' + (mode === 'in') + '">כניסה</button>' +
        '<button type="button" role="tab" data-mode="up" aria-selected="' + (mode === 'up') + '">הרשמה חדשה</button></div>';
      // טופס אמיתי עם autocomplete — הדפדפן מציע לשמור את הסיסמה ולמלא אותה בפעם הבאה
      h += '<form id="f" method="post" action="#" autocomplete="on" novalidate>' +
        '<label>שם משתמש<input id="u" name="username" autocomplete="username" dir="ltr" required minlength="3" maxlength="24" spellcheck="false" autocapitalize="none" inputmode="email">' +
        (mode === 'up' ? '<span class="hint">באנגלית קטנה, ספרות, נקודה, מקף או קו תחתון. 3–24 תווים</span>' : '') + '</label>' +
        '<label>סיסמה<span class="pw"><input id="p" name="password" type="' + (showPw ? 'text' : 'password') + '" autocomplete="' + (mode === 'up' ? 'new-password' : 'current-password') + '" dir="ltr" required minlength="6">' +
        '<button type="button" data-act="pw" aria-pressed="' + showPw + '">' + (showPw ? 'הסתרה' : 'הצגה') + '</button></span>' +
        (mode === 'up' ? '<span class="hint">לפחות 6 תווים. אין דרך לשחזר סיסמה שנשכחה — כדאי לשמור אותה בדפדפן</span>' : '') + '</label>' +
        (mode === 'up' ? '<label>הסיסמה שוב<input id="p2" name="password2" type="' + (showPw ? 'text' : 'password') + '" autocomplete="new-password" dir="ltr" required minlength="6"></label>' : '') +
        '<button type="submit" class="btn"' + (busy ? ' disabled' : '') + '>' + (mode === 'up' ? 'יצירת חשבון' : 'כניסה') + '</button></form>' +
        (K.GOOGLE ? '<div class="or">או</div><button type="button" class="btn2" data-act="google"' + (busy ? ' disabled' : '') + '>כניסה עם Google</button>' : '') +
        '<p class="muted">' + (mode === 'up' ? 'בהרשמה בשם משתמש לא נשמר מייל ולא פרטים אישיים.' : 'חשבון אחד לכל האתר — גם למשחק הקווים.') + '</p>' +
        '<p class="err" role="alert">' + E(msg) + '</p></section>';
    } else {
      h += '<section class="card"><div class="who"><div><p class="muted">מחוברים בתור</p><b dir="auto">' + E(K.name()) + '</b></div>' +
        '<button type="button" class="btn2" data-act="out"' + (busy ? ' disabled' : '') + '>יציאה</button></div>' +
        '<p class="ok" role="status">' + E(ok) + '</p><p class="err" role="alert">' + E(msg) + '</p></section>';
      h += '<section class="card"><h2>הלוחות שלי</h2>';
      if (boards === null) h += '<p class="muted">טוען…</p>';
      else if (!boards.length) h += '<p class="muted">עוד אין לוחות שמורים. בונים לוח ב"מצגת לשינוי בקו" ושומרים אותו בכפתור "הלוחות שלי".</p>';
      else h += '<ul class="boards">' + boards.map(function (b) {
        return '<li><span class="nm"><b dir="auto">' + E(b.name) + '</b><small>עודכן ' + E(when(b.updated_at)) + '</small>' + newsHtml(b.q) + '</span>' +
          '<a class="btn" href="../line-changes/?board=' + encodeURIComponent(b.id) + '">פתיחה</a></li>';
      }).join('') + '</ul>';
      h += '<a class="btn2" href="../line-changes/">ללוח חדש במצגת לשינוי בקו</a>';
      h += '<p class="muted">🔔 לא צריך להירשם להתראות: כל לוח שמור נבדק לבד, וכשיש שינוי קרוב בקווים שלו מופיע פעמון.</p></section>';
      var pf = (K.meta().lc || {});
      h += '<section class="card"><h2>ההעדפות שלי</h2>' +
        '<form id="fc" class="row"><label>העיר שלי<input id="c" maxlength="60" value="' + E(pf.city || '') + '" placeholder="למשל צפת" autocomplete="address-level2"></label>' +
        '<button type="submit" class="btn2"' + (busy ? ' disabled' : '') + '>שמירה</button></form>' +
        '<p class="muted">העיר נבחרת לבד כשנכנסים למצגת. העיצוב והאפשרויות של הלו״ז ללוח חדש: <b>' + (pf.ed || pf.look || pf.form ? 'נשמרו' : 'לא נבחרו') + '</b> (שומרים אותם במצגת: "הלוחות שלי" ← "ההעדפות שלי" ← "לקחת מהלוח הזה").</p></section>';
    }
    app.innerHTML = h;
    Object.keys(keep).forEach(function (id) { var el = document.getElementById(id); if (el && keep[id]) el.value = keep[id]; });
    var f = document.getElementById(u ? 'c' : 'u'); if (f && !u && !document.activeElement.closest('#app')) f.focus({ preventScroll: true });
  }
  function run(f, after) {
    if (busy) return; busy = true; msg = ''; ok = ''; draw();
    Promise.resolve().then(f).then(function (r) { return after ? after(r) : null; })
      .catch(function (e) { msg = String(e && e.message || e); })
      .then(function () { busy = false; draw(); });
  }
  function loadBoards() {
    return K.client().then(function (c) { return c.from('lc_boards').select('id,name,q,updated_at').order('updated_at', { ascending: false }); })
      .then(function (r) { boards = r.error ? [] : (r.data || []); });
  }
  app.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-mode],[data-act]'); if (!b) return;
    if (b.hasAttribute('data-mode')) { mode = b.getAttribute('data-mode'); msg = ''; draw(); return; }
    var a = b.getAttribute('data-act');
    if (a === 'pw') { showPw = !showPw; draw(); return; }
    if (a === 'google') run(function () { return K.google(); });
    if (a === 'out') run(function () { return K.signOut(); }, function () { boards = null; mode = 'in'; });
  });
  app.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (ev.target.id === 'fc') {
      var c = document.getElementById('c').value.trim(), pf = K.meta().lc || {}, o = {};
      Object.keys(pf).forEach(function (k) { o[k] = pf[k]; }); o.city = c || undefined;
      run(function () { return K.setMeta({ lc: o }); }, function () { ok = c ? 'העיר נשמרה: ' + c : 'העיר נמחקה'; });
      return;
    }
    var un = document.getElementById('u').value.trim().toLowerCase(), pw = document.getElementById('p').value, p2 = (document.getElementById('p2') || {}).value;
    if (!K.userOk(un)) { msg = 'שם משתמש: 3–24 תווים — אותיות באנגלית קטנות, ספרות, נקודה, מקף או קו תחתון'; draw(); return; }
    if (pw.length < 6) { msg = 'הסיסמה קצרה מדי — לפחות 6 תווים'; draw(); return; }
    if (mode === 'up' && pw !== p2) { msg = 'שתי הסיסמאות לא זהות'; draw(); return; }
    run(function () { return mode === 'up' ? K.signUp(un, pw) : K.signIn(un, pw); }, function (r) {
      if (r === 'confirm') { mode = 'in'; msg = 'נרשמתם. עכשיו נכנסים עם שם המשתמש והסיסמה'; return; }
      ok = mode === 'up' ? 'החשבון נוצר ונכנסתם. הדפדפן יזכור אתכם גם בפעם הבאה.' : 'נכנסתם.';
      return loadBoards();
    });
  });
  K.on(function (u) { if (u && boards === null) loadBoards().then(draw, draw); else draw(); });
  fetch('../line-changes/data/index.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { idx = j; if (K.user()) draw(); }).catch(function () {});
  K.ready().then(function (u) {
    var e = K.takeError && K.takeError(); if (e) msg = 'הכניסה עם Google לא הושלמה: ' + e;
    if (!u) return K.client().then(draw, draw);   // בלי חיבור שמור — טוענים את הספרייה כדי שהכניסה תהיה מיידית
    return loadBoards().then(draw, draw);
  });
})();
