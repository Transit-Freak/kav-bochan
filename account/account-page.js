/* האזור האישי (שלמה 30.11: "מקום נפרד לזה", ו"שפר את ההרשמה הידנית — נראה שהוא לא זוכר את ההרשמות"):
   כניסה / הרשמה בטופס אמיתי (כדי שהדפדפן יציע לשמור את הסיסמה ויזכור אותה), כניסה עם Google,
   ואחרי הכניסה — הלוחות השמורים (עם פעמון כשיש שינוי קרוב בקווים שלהם), העיר שלי, ויציאה.
   החשבון — ../account.js; הטבלה — line-changes/supabase-boards.sql; פתיחת לוח — ../line-changes/?board=<id> */
(function () {
  var K = window.KBAccount, app = document.getElementById('app');
  var prefRow = null, mode = 'in', msg = '', ok = '', busy = false, boards = null, idx = null, showPw = false;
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

  /* הכלים המועדפים (שלמה 05.12): רק הם מסתובבים סביב העין בדף הבית, והם ראשונים ברשימת הכלים (home/home.js, applyFav).
     נשמרים בדפדפן (kb.fav), ובחשבון כשמחוברים (user_metadata.fav) — כדי שיופיעו גם במכשיר אחר */
  var H = window.KBH, favMsg = '', hagMsg = '';
  // kb.fav.pin = הבחירה בדפדפן עוד לא נשמרה בחשבון — כמו בחגים (kb.hagim.pin). אותו סדר ב-home/home.js (favTools)
  function favs() {
    var l = null; try { l = JSON.parse(localStorage.getItem('kb.fav') || 'null'); } catch (e) { }
    var pin = false; try { pin = !!localStorage.getItem('kb.fav.pin'); } catch (e) { }
    if (pin && Array.isArray(l)) return l.slice();
    var m = K.user() && K.meta().fav; if (Array.isArray(m)) return m.slice();
    return Array.isArray(l) ? l : [];
  }
  var favSeq = 0, favQ = Promise.resolve();
  function setFavs(f) {
    try { localStorage.setItem('kb.fav', JSON.stringify(f)); if (K.user()) localStorage.setItem('kb.fav.pin', '1'); } catch (e) { }
    favMsg = f.length ? 'נשמר. בדף הבית יופיעו ' + (f.length === 1 ? 'הכלי שבחרת' : f.length + ' הכלים שבחרת') : 'נוקה. בדף הבית יופיעו כל הכלים';
    if (K.user()) {
      var my = ++favSeq, v = f.slice();
      favQ = favQ.then(function () {
        if (my !== favSeq) return;
        return K.setMeta({ fav: v }).then(function () {
          if (my === favSeq) { try { localStorage.removeItem('kb.fav.pin'); } catch (e) { } }
        }, function () { if (my === favSeq) { favMsg = 'נשמר רק בדפדפן הזה — השמירה בחשבון לא הצליחה'; draw(); } });
      });
    }
    draw();
  }
  function favHtml() {
    if (!H || !H.ALL) return '';
    var f = favs();
    return '<section class="card" id="fav"><h2>הכלים המועדפים שלי</h2>' +
      '<p class="muted">הכלים שבוחרים כאן מסתובבים סביב העין בדף הבית ומופיעים ראשונים ברשימת הכלים. בלי בחירה — כל הכלים.</p>' +
      '<div class="favs">' + H.ALL.map(function (t) {
        var on = f.indexOf(t.k) >= 0;
        return '<button type="button" class="fv" data-act="fav" data-k="' + E(t.k) + '" aria-pressed="' + on + '"><span class="fi" data-icon="' + E(t.k) + '"></span><span>' + E(t.n.replace(/^🔒\s*/, '')) + '</span></button>';
      }).join('') + '</div>' +
      (f.length ? '<button type="button" class="lnk" data-act="favclr">ניקוי הבחירה</button>' : '') +
      '<p class="ok" role="status">' + E(favMsg) + '</p></section>';
  }
  // החגים באתר (שלמה 08.12): שמות, סמלים וברכות של החגים — אפשר לכבות ולראות את האתר כרגיל (hagim.js)
  // kb.hagim = 'on' / 'off' בדפדפן. kb.hagim.pin = הבחירה בדפדפן עוד לא נשמרה בחשבון (שמירה שנכשלה או שלא הסתיימה):
  // כל עוד הוא קיים, הבחירה בדפדפן קובעת ולא הערך הישן שבחשבון. אותו סדר ב-hagim.js
  function hagOn() {
    try {
      var l = localStorage.getItem('kb.hagim');
      if (localStorage.getItem('kb.hagim.pin') && l) return l !== 'off';
      var m = K.user() && K.meta().hagim; if (typeof m === 'boolean') return m;
      return l !== 'off';
    } catch (e) { var m2 = K.user() && K.meta().hagim; return typeof m2 === 'boolean' ? m2 : true; }
  }
  // שמירות בחשבון בתור, אחת אחרי השנייה, כדי ששמירה ישנה לא תסתיים אחרי חדשה. הסימן kb.hagim.pin נמחק
  // רק כשהשמירה של הבחירה האחרונה הצליחה
  var hagSeq = 0, hagQ = Promise.resolve();
  function setHag(on) {
    try { localStorage.setItem('kb.hagim', on ? 'on' : 'off'); if (K.user()) localStorage.setItem('kb.hagim.pin', '1'); } catch (e) { }
    hagMsg = on ? 'החגים חזרו. מהדף הבא יופיעו שוב בחגים' : 'כבוי. מהדף הבא האתר נראה כרגיל גם בחגים';
    if (K.user()) {
      var my = ++hagSeq;
      hagQ = hagQ.then(function () {
        if (my !== hagSeq) return;   // כבר נבחר משהו חדש יותר — רק הבחירה האחרונה נשמרת
        return K.setMeta({ hagim: on }).then(function () {
          if (my === hagSeq) { try { localStorage.removeItem('kb.hagim.pin'); } catch (e) { } }
        }, function () {
          if (my === hagSeq) { hagMsg = 'נשמר רק בדפדפן הזה — השמירה בחשבון לא הצליחה'; draw(); }
        });
      });
    }
    draw();
  }
  function hagHtml() {
    var on = hagOn();
    return '<section class="card" id="hag"><h2>החגים באתר</h2>' +
      '<p class="muted">בחגים הכלים מקבלים שמות וסמלים חגיגיים, ויש ברכה בתחתית המסך. אפשר לכבות ולראות את האתר כמו ביום רגיל.</p>' +
      '<button type="button" class="btn2" data-act="hag" aria-pressed="' + !on + '">' + (on ? 'כיבוי החגים' : 'הפעלת החגים מחדש') + '</button>' +
      '<p class="ok" role="status">' + E(hagMsg) + '</p></section>';
  }
  // העיר שלי (שלמה 08.12) — my-place.js. עיר אחת לכל הכלים, ולכל כלי אפשר עיר אחרת או "בלי".
  // נשמרת בדפדפן (kb.myc) ובחשבון (user_metadata.myc). השמירות בחשבון בתור, ו-kb.myc.pin נמחק רק
  // כשהשמירה של הבחירה האחרונה הצליחה — כמו בכיבוי החגים
  var MYC = ['fleet', 'bus', 'bus-speed', 'next-station', 'skip-stops', 'ratzif', 'fares', 'alerts'];
  var mycMsg = '', mycErr = '', mycForm = {}, mycSeq = 0, mycQ = Promise.resolve(), cities = null;
  function mycPref() { var p = window.KBMyCityPref ? KBMyCityPref() : { c: '', t: {}, lc: '' }; if (K.user() && K.meta().myc) { var m = K.meta().myc; p.c = m.c || ''; p.t = m.t || {}; } try { if (localStorage.getItem('kb.myc.pin')) { var l = JSON.parse(localStorage.getItem('kb.myc') || 'null'); if (l) { p.c = l.c || ''; p.t = l.t || {}; } } } catch (e) { } return p; }
  function setMyc(o, msg) {
    var v = { c: o.c || '', t: {} }; Object.keys(o.t || {}).forEach(function (k) { if (o.t[k]) v.t[k] = o.t[k]; });
    try { localStorage.setItem('kb.myc', JSON.stringify(v)); if (K.user()) localStorage.setItem('kb.myc.pin', '1'); } catch (e) { }
    mycMsg = msg; mycErr = '';
    if (K.user()) {
      var my = ++mycSeq;
      mycQ = mycQ.then(function () {
        if (my !== mycSeq) return;
        return K.setMeta({ myc: v }).then(function () {
          if (my === mycSeq) { try { localStorage.removeItem('kb.myc.pin'); } catch (e) { } }
        }, function () { if (my === mycSeq) { mycMsg = 'נשמר רק בדפדפן הזה — השמירה בחשבון לא הצליחה'; draw(); } });
      });
    }
    draw();
  }
  function cityOk(c) { return !c || !cities || cities.indexOf(c) >= 0; }
  function toolName(k) { var t = H && H.ALL && H.ALL.filter(function (x) { return x.k === k; })[0]; return t ? t.n.replace(/^🔒\s*/, '') : k; }
  function mycHtml() {
    var p = mycPref(), main = p.c || p.lc;
    var opts = '<datalist id="myccl">' + (cities || []).map(function (c) { return '<option value="' + E(c) + '">'; }).join('') + '</datalist>';
    var rows = MYC.map(function (k) {
      var v = p.t[k] || '', mode = v === '-' ? 'none' : (v || mycForm[k]) ? 'other' : 'same';
      return '<li class="mycr"><span class="mycn">' + E(toolName(k)) + '</span>' +
        '<select id="mycs-' + E(k) + '" data-myc="' + E(k) + '" aria-label="העיר ב' + E(toolName(k)) + '">' +
        '<option value="same"' + (mode === 'same' ? ' selected' : '') + '>' + 'כמו העיר שלי' + '</option>' +
        '<option value="other"' + (mode === 'other' ? ' selected' : '') + '>עיר אחרת</option>' +
        '<option value="none"' + (mode === 'none' ? ' selected' : '') + '>בלי עיר בכלי הזה</option></select>' +
        (mode === 'other' ? '<input id="myci-' + E(k) + '" data-myci="' + E(k) + '" list="myccl" dir="auto" value="' + E(v) + '" placeholder="שם העיר" aria-label="העיר ב' + E(toolName(k)) + '">' : '') + '</li>';
    }).join('');
    return '<section class="card" id="myc"><h2>העיר שלי</h2>' +
      '<p class="muted">העיר שלך מופיעה ראשונה בכלים: בצי הרכבים, במדד הדיוק, במפות ועוד. שאר הערים נשארות כרגיל, וקישור עם עיר אחרת תמיד קובע.</p>' + opts +
      '<label>העיר שלי לכל הכלים<input id="mycc" data-mycc="1" list="myccl" dir="auto" value="' + E(p.c) + '" placeholder="' + E(p.lc ? p.lc + ' (המקום שלי במצגת)' : 'למשל קרית מלאכי') + '"></label>' +
      (p.c ? '<button type="button" class="lnk" data-act="mycclr">ניקוי</button>' : '') +
      '<details' + (Object.keys(p.t).length ? ' open' : '') + '><summary>עיר אחרת לכלי מסוים</summary>' +
      '<p class="muted">אפשר לבחור לכל כלי עיר אחרת, אותה עיר לכמה כלים, או בלי עיר בכלל.</p><ul class="mycl">' + rows + '</ul></details>' +
      '<p class="err" role="alert">' + E(mycErr) + '</p><p class="ok" role="status">' + E(mycMsg) + '</p></section>';
  }
  function draw() {
    // מה שכבר הוקלד נשאר גם כשהטופס מצויר מחדש (הודעת שגיאה, מעבר בין כניסה להרשמה)
    var keep = {}; ['u', 'p', 'p2', 'c', 'nu', 'op', 'np', 'mycc'].concat(MYC.map(function (k) { return 'myci-' + k; })).forEach(function (id) { var el = document.getElementById(id); if (el) keep[id] = el.value; });
    var u = K.user(), h = '';
    if (!u) {
      h += '<section class="card">' +
        '<div class="tabs" role="tablist" aria-label="כניסה או הרשמה">' +
        '<button type="button" role="tab" data-mode="in" aria-selected="' + (mode === 'in') + '">כניסה</button>' +
        '<button type="button" role="tab" data-mode="up" aria-selected="' + (mode === 'up') + '">הרשמה חדשה</button></div>';
      // טופס אמיתי עם autocomplete — הדפדפן מציע לשמור את הסיסמה ולמלא אותה בפעם הבאה
      h += '<form id="f" method="post" action="#" autocomplete="on" novalidate>' +
        '<label>שם משתמש<input id="u" name="username" autocomplete="username" dir="auto" required minlength="2" maxlength="16" spellcheck="false" autocapitalize="none">' +
        (mode === 'up' ? '<span class="hint">2–16 תווים: אותיות בעברית או באנגלית, ספרות ורווח. למשל: שלמה ה</span>' : '') + '</label>' +
        '<label>סיסמה<span class="pw"><input id="p" name="password" type="' + (showPw ? 'text' : 'password') + '" autocomplete="' + (mode === 'up' ? 'new-password' : 'current-password') + '" dir="ltr" required minlength="6">' +
        '<button type="button" data-act="pw" aria-pressed="' + showPw + '">' + (showPw ? 'הסתרה' : 'הצגה') + '</button></span>' +
        (mode === 'up' ? '<span class="hint">לפחות 6 תווים. אין דרך לשחזר סיסמה שנשכחה — כדאי לשמור אותה בדפדפן</span>' : '') + '</label>' +
        (mode === 'up' ? '<label>הסיסמה שוב<input id="p2" name="password2" type="' + (showPw ? 'text' : 'password') + '" autocomplete="new-password" dir="ltr" required minlength="6"></label>' : '') +
        '<button type="submit" class="btn"' + (busy ? ' disabled' : '') + '>' + (mode === 'up' ? 'יצירת חשבון' : 'כניסה') + '</button></form>' +
        (K.GOOGLE ? '<div class="or">או</div><button type="button" class="btn2" data-act="google"' + (busy ? ' disabled' : '') + '>' + (mode === 'up' ? 'הרשמה עם Google' : 'כניסה עם Google') + '</button>' : '') +
        '<p class="muted">' + (mode === 'up' ? 'בהרשמה בשם משתמש לא נשמר מייל ולא פרטים אישיים.' : 'חשבון אחד לכל האתר — גם למשחק הקווים.') + '</p>' +
        '<p class="err" role="alert">' + E(msg) + '</p></section>';
    } else {
      h += '<section class="card"><div class="who"><div><p class="muted">מחוברים בתור</p><b dir="auto">' + E(K.name()) + '</b></div>' +
        '<button type="button" class="btn2" data-act="out"' + (busy ? ' disabled' : '') + '>יציאה</button></div>' +
        '<p class="ok" role="status">' + E(ok) + '</p><p class="err" role="alert">' + E(msg) + '</p></section>';
      // שינוי שם משתמש וסיסמה (שלמה 05.12) — רק בחשבון בשם משתמש; בחשבון Google נכנסים דרך Google
      if (K.local()) {
        var ty = showPw ? 'text' : 'password';
        h += '<section class="card"><h2>שם המשתמש והסיסמה</h2>' +
          '<form id="fn" method="post" action="#" autocomplete="on" novalidate>' +
          '<label>שם משתמש חדש<input id="nu" name="username" autocomplete="username" dir="auto" required minlength="2" maxlength="16" spellcheck="false" autocapitalize="none">' +
          '<span class="hint">2–16 תווים: אותיות בעברית או באנגלית, ספרות ורווח. מהכניסה הבאה נכנסים בשם החדש</span></label>' +
          '<button type="submit" class="btn2"' + (busy ? ' disabled' : '') + '>שינוי השם</button></form>' +
          '<form id="fp" method="post" action="#" autocomplete="on" novalidate>' +
          '<input type="text" name="username" autocomplete="username" value="' + E(K.name()) + '" hidden>' +
          '<label>הסיסמה הנוכחית<span class="pw"><input id="op" name="current-password" type="' + ty + '" autocomplete="current-password" dir="ltr" required minlength="6">' +
          '<button type="button" data-act="pw" aria-pressed="' + showPw + '">' + (showPw ? 'הסתרה' : 'הצגה') + '</button></span></label>' +
          '<label>סיסמה חדשה<input id="np" name="new-password" type="' + ty + '" autocomplete="new-password" dir="ltr" required minlength="6">' +
          '<span class="hint">לפחות 6 תווים</span></label>' +
          '<button type="submit" class="btn2"' + (busy ? ' disabled' : '') + '>שינוי הסיסמה</button></form></section>';
      }
      // משחק הקווים · בטא — אותו חשבון (game/gate.js)
      h += '<section class="card"><h2>משחק הקווים · בטא</h2><p class="muted">אותו חשבון: נכנסים ישר, בלי שם משתמש וסיסמה נוספים. בכל שבוע נפתחים 2 מקומות לבודקים.</p>' +
        '<a class="btn2" href="../game/">למשחק הקווים</a></section>';
      h += '<section class="card"><h2>הלוחות שלי</h2>';
      if (boards === null) h += '<p class="muted">טוען…</p>';
      else if (!boards.length) h += '<p class="muted">עוד אין לוחות שמורים. בונים לוח ב"מצגת לשינוי בקו" ושומרים אותו בכפתור "הלוחות שלי".</p>';
      else h += '<ul class="boards">' + boards.map(function (b) {
        return '<li><span class="nm"><b dir="auto">' + E(b.name) + '</b><small>עודכן ' + E(when(b.updated_at)) + '</small>' + newsHtml(b.q) + '</span>' +
          '<a class="btn" href="../line-changes/?board=' + encodeURIComponent(b.id) + '">פתיחה</a></li>';
      }).join('') + '</ul>';
      h += '<a class="btn2" href="../line-changes/">ללוח חדש במצגת לשינוי בקו</a>';
      h += '<p class="muted">🔔 לא צריך להירשם להתראות: כל לוח שמור נבדק לבד, וכשיש שינוי קרוב בקווים שלו מופיע פעמון.</p></section>';
      var pf = (K.meta().lc || {}), pl = pf.place || (pf.city ? { k: 'c', n: pf.city, c: pf.city } : null), hasEd = !!(prefRow || pf.ed || pf.look || pf.form);
      // הלוח לדוגמה לעריכת ההעדפות: הקווים של הלוח השמור האחרון, או קו אחד
      h += '<section class="card"><h2>ההעדפות שלי</h2>' +
        '<p>📍 <b>המקום שלי:</b> <span dir="auto">' + E(pl ? pl.n + (pl.k !== 'c' && pl.c && pl.c !== pl.n ? ', ' + pl.c : '') : 'לא נבחר') + '</span>' +
        (pl ? ' <button type="button" class="lnk" data-act="plclr">ניקוי</button>' : '') + '</p>' +
        '<p class="muted">עיר, שכונה או רחוב שנבחרים לבד כשנכנסים למצגת. בוחרים במצגת: מחפשים את המקום, פותחים אותו ולוחצים ☆ המקום שלי.</p>' +
        '<a class="btn2" href="../line-changes/?m=tt">לבחירת המקום במצגת</a>' +
        '<p>⚙️ <b>העדפות הלוח:</b> ' + (hasEd ? 'נשמרו' : 'לא נבחרו') + (hasEd ? ' <button type="button" class="lnk" data-act="edclr">ניקוי</button>' : '') + '</p>' +
        '<p class="muted">עותק של הכל: כל האפשרויות של הלוח, הטקסטים שנערכו, הכותרת, ההערות והתמונות. כל לוח חדש מתחיל מהן. שומרים במצגת: בונים לוח כמו שרוצים ← "הלוחות שלי" ← "ההעדפות שלי" ← "שמירת הלוח הזה כהעדפה".</p></section>';
    }
    h += mycHtml() + favHtml() + hagHtml();
    app.innerHTML = h;
    if (H && H.fillIcons) { H.fillIcons(app); var pk = app.querySelector('.fi[data-icon="parks"] img'); if (pk) pk.src = '../parks/icon-180.png'; }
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
      .then(function (r) {
        var all = r.error ? [] : (r.data || []);
        prefRow = all.filter(function (b) { return b.name === '__prefs__'; })[0] || null;   // העדפות הלוח (line-changes/app-account.js, PREF_ROW)
        boards = all.filter(function (b) { return b.name !== '__prefs__'; });
      });
  }
  app.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-mode],[data-act]'); if (!b) return;
    if (b.hasAttribute('data-mode')) { mode = b.getAttribute('data-mode'); msg = ''; draw(); return; }
    var a = b.getAttribute('data-act');
    if (a === 'pw') { showPw = !showPw; draw(); return; }
    if (a === 'fav') { var f = favs(), k = b.getAttribute('data-k'), i = f.indexOf(k); if (i >= 0) f.splice(i, 1); else f.push(k); setFavs(f); return; }
    if (a === 'favclr') { setFavs([]); return; }
    if (a === 'mycclr') { var pc = mycPref(); setMyc({ c: '', t: pc.t }, 'נוקה'); return; }
    if (a === 'hag') { setHag(!hagOn()); return; }
    if (a === 'google') run(function () { return K.google(); });
    if (a === 'plclr' || a === 'edclr') {
      var pf = K.meta().lc || {}, o = {}; Object.keys(pf).forEach(function (k) { o[k] = pf[k]; });
      if (a === 'plclr') { o.place = undefined; o.city = undefined; } else { o.ed = o.look = o.form = o.blang = undefined; }
      run(function () {
        return K.setMeta({ lc: o }).then(function () {
          if (a !== 'edclr' || !prefRow) return;
          return K.client().then(function (c) { return c.from('lc_boards').delete().eq('id', prefRow.id); }).then(function () { prefRow = null; });
        });
      }, function () { ok = a === 'plclr' ? 'המקום נמחק' : 'העדפות הלוח נמחקו'; });
    }
    if (a === 'out') run(function () { return K.signOut(); }, function () { boards = null; mode = 'in'; });
  });
  app.addEventListener('change', function (ev) {
    var el = ev.target, p = mycPref(), o = { c: p.c, t: {} }; Object.keys(p.t).forEach(function (k) { o.t[k] = p.t[k]; });
    if (el.hasAttribute('data-mycc')) {
      var c = el.value.trim();
      if (!cityOk(c)) { mycErr = 'לא מצאתי עיר בשם "' + c + '". בוחרים מהרשימה שנפתחת כשמקלידים'; mycMsg = ''; draw(); return; }
      o.c = c; setMyc(o, c ? 'נשמר. ' + c + ' תופיע ראשונה בכלים' : 'נוקה');
    } else if (el.hasAttribute('data-myc')) {
      var k = el.getAttribute('data-myc');
      if (el.value === 'same') delete o.t[k]; else if (el.value === 'none') o.t[k] = '-';
      else { mycMsg = ''; mycErr = ''; o.t[k] = p.t[k] && p.t[k] !== '-' ? p.t[k] : ''; mycForm[k] = 1; draw(); var i = document.getElementById('myci-' + k); if (i) i.focus(); return; }
      delete mycForm[k]; setMyc(o, el.value === 'none' ? 'ב' + toolName(k) + ' לא תופיע עיר' : 'ב' + toolName(k) + ' — כמו העיר שלי');
    } else if (el.hasAttribute('data-myci')) {
      var k2 = el.getAttribute('data-myci'), c2 = el.value.trim();
      if (!cityOk(c2)) { mycErr = 'לא מצאתי עיר בשם "' + c2 + '". בוחרים מהרשימה שנפתחת כשמקלידים'; mycMsg = ''; draw(); return; }
      if (c2) o.t[k2] = c2; else delete o.t[k2];
      delete mycForm[k2]; setMyc(o, c2 ? 'ב' + toolName(k2) + ' תופיע ראשונה ' + c2 : 'ב' + toolName(k2) + ' — כמו העיר שלי');
    }
  });
  app.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var clr = function (ids) { ids.forEach(function (id) { var el = document.getElementById(id); if (el) el.value = ''; }); };
    if (ev.target.id === 'fn') {
      var nn = document.getElementById('nu').value.trim();
      if (!K.userOk(nn)) { msg = 'שם משתמש: 2–16 תווים — אותיות בעברית או באנגלית, ספרות ורווח'; draw(); return; }
      if (nn.normalize('NFC').toLowerCase().replace(/\s+/g, ' ') === K.name()) { msg = 'זה כבר שם המשתמש שלך'; draw(); return; }
      run(function () { return K.rename(nn); }, function (r) {
        clr(['nu']);
        if (r === 'pending') { msg = 'השם עוד לא השתנה — צריך אישור בהגדרות של Supabase'; return; }
        ok = 'שם המשתמש הוא עכשיו ' + K.name() + '. בכניסה הבאה נכנסים בשם החדש.';
      });
      return;
    }
    if (ev.target.id === 'fp') {
      var op = document.getElementById('op').value, np = document.getElementById('np').value;
      if (!op) { msg = 'צריך את הסיסמה הנוכחית'; draw(); return; }
      if (np.length < 6) { msg = 'הסיסמה החדשה קצרה מדי — לפחות 6 תווים'; draw(); return; }
      run(function () { return K.setPassword(op, np); }, function () { clr(['op', 'np']); ok = 'הסיסמה השתנתה.'; });
      return;
    }
    var un = document.getElementById('u').value.trim(), pw = document.getElementById('p').value, p2 = (document.getElementById('p2') || {}).value;
    if (!K.userOk(un)) { msg = 'שם משתמש: 2–16 תווים — אותיות בעברית או באנגלית, ספרות ורווח'; draw(); return; }
    if (pw.length < 6) { msg = 'הסיסמה קצרה מדי — לפחות 6 תווים'; draw(); return; }
    if (mode === 'up' && pw !== p2) { msg = 'שתי הסיסמאות לא זהות'; draw(); return; }
    run(function () { return mode === 'up' ? K.signUp(un, pw) : K.signIn(un, pw); }, function (r) {
      if (r === 'confirm') { mode = 'in'; msg = 'נרשמתם. עכשיו נכנסים עם שם המשתמש והסיסמה'; return; }
      ok = mode === 'up' ? 'החשבון נוצר ונכנסתם. הדפדפן יזכור אתכם גם בפעם הבאה.' : 'נכנסתם.';
      return loadBoards();
    });
  });
  K.on(function (u) { if (u && boards === null) loadBoards().then(draw, draw); else draw(); });
  fetch('../line-changes/data/places.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.cities) { cities = j.cities.slice().sort(function (a, b) { return a.localeCompare(b, 'he'); }); draw(); } }).catch(function () {});
  fetch('../line-changes/data/index.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { idx = j; if (K.user()) draw(); }).catch(function () {});
  K.ready().then(function (u) {
    var e = K.takeError && K.takeError(); if (e) msg = 'הכניסה עם Google לא הושלמה: ' + e;
    if (!u) return K.client().then(draw, draw);   // בלי חיבור שמור — טוענים את הספרייה כדי שהכניסה תהיה מיידית
    return loadBoards().then(draw, draw);
  });
})();
