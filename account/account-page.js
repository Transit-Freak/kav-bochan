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
      out.push({ line: c.line, d: d, kind: KT[c.kind || 'route'] || 'שינוי', id: c.id });
    });
    return out.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
  }
  // "לפתוח עם השינוי" — אותו לוח (הקווים והעיצוב), עם השינויים הקרובים במקום הלו"ז הנוכחי (line-changes/app-account.js, with=)
  function newsHtml(q, bid) {
    var n = news(q); if (!n.length) return '';
    var w = n.map(function (x) { return x.id; }).join(',');
    var t = n.slice(0, 2).map(function (x) { var p = x.d.split('-'); return 'קו ' + x.line + ' — ' + x.kind + ' מ-' + (+p[2]) + '.' + (+p[1]); }).join(' · ');
    return '<small class="news">🔔 ' + E(t) + (n.length > 2 ? ' · ועוד ' + (n.length - 2) : '') +
      (bid ? ' · <a href="../line-changes/?board=' + encodeURIComponent(bid) + '&with=' + encodeURIComponent(w) + '">לפתוח עם השינוי</a>' : '') + '</small>';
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
  var MYC = ['kavpach', 'golden', 'kavbug', 'fleet', 'bus', 'bus-speed', 'next-station', 'skip-stops', 'line-history', 'live-bus', 'alerts', 'ratzif', 'fares', 'feeder'];
  var mycMsg = '', mycErr = '', mycForm = {}, mycSeq = 0, mycQ = Promise.resolve(), cities = null;
  function mycPref() {
    var p = window.KBMyCityPref ? KBMyCityPref() : { c: '', cs: [], t: {}, lc: '' }, set = function (m) { p.c = m.c || ''; p.cs = Array.isArray(m.cs) ? m.cs.filter(Boolean) : (m.c ? [m.c] : []); p.t = m.t || {}; };
    if (K.user() && K.meta().myc) set(K.meta().myc);
    try { if (localStorage.getItem('kb.myc.pin')) { var l = JSON.parse(localStorage.getItem('kb.myc') || 'null'); if (l) set(l); } } catch (e) { }
    return p;
  }
  function setMyc(o, msg) {
    var cs = (o.cs || (o.c ? [o.c] : [])).filter(Boolean), v = { c: cs[0] || '', cs: cs, t: {} }; Object.keys(o.t || {}).forEach(function (k) { if (o.t[k]) v.t[k] = o.t[k]; });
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
    later(draw);
  }
  function cityOk(c) { return !c || !cities || cities.indexOf(c) >= 0; }
  function toolName(k) { var t = H && H.ALL && H.ALL.filter(function (x) { return x.k === k; })[0]; return t ? t.n.replace(/^🔒\s*/, '') : k; }
  /* העיר שלי — כמה ערים (שלמה 21.12). הראשונה היא "העיר שלי" של כל הכלים (KBMyCity) */
  function cityBar() {
    var p = mycPref(), cs = p.cs;
    return '<section class="bar" id="myc"><div class="barh"><h2>📍 הערים שלי</h2>' +
      '<p class="muted">' + (cs.length ? 'הראשונה ברשימה היא העיר הראשית של הכלים. חלק מהכלים משתמשים בכל הערים ברשימה. בכל כלי למטה קובעים מה לעשות איתן' : 'עוד לא בחרת עיר. בלי עיר הכלים נפתחים על כל הארץ') + '</p></div>' +
      '<div class="chips">' + cs.map(function (c, i) {
        return '<span class="chip"><span dir="auto">' + E(c) + '</span>' + (i === 0 && cs.length > 1 ? '<small>ראשית</small>' : '') +
          '<button type="button" data-act="cdel" data-i="' + i + '" aria-label="להוריד את ' + E(c) + '">✕</button></span>';
      }).join('') +
      '<datalist id="myccl">' + (cities || []).map(function (c) { return '<option value="' + E(c) + '">'; }).join('') + '</datalist>' +
      '<input id="mycc" data-mycc="1" class="addin" list="myccl" dir="auto" placeholder="+ עיר" aria-label="להוסיף עיר"></div>' +
      (!cs.length && p.lc ? '<p class="muted">המקום שלי במצגת: ' + E(p.lc) + '. הכלים משתמשים בו עד שבוחרים עיר</p>' : '') +
      '<p class="err" role="alert">' + E(mycErr) + '</p><p class="ok" role="status">' + E(mycMsg) + '</p></section>';
  }
  // עיר אחרת לכלי מסוים (my-place.js, myc.t)
  function cityRow(k) {
    var p = mycPref(), v = p.t[k] || '', mode = v === '-' ? 'none' : (v || mycForm[k]) ? 'other' : 'same';
    return '<div class="o"><b>📍 העיר בכלי הזה</b><div class="sr"><select id="mycs-' + E(k) + '" data-myc="' + E(k) + '" aria-label="העיר ב' + E(toolName(k)) + '">' +
      '<option value="same"' + (mode === 'same' ? ' selected' : '') + '>' + E(p.c ? 'כמו הערים שלי (' + p.c + ')' : 'כמו הערים שלי') + '</option>' +
      '<option value="other"' + (mode === 'other' ? ' selected' : '') + '>עיר אחרת</option>' +
      '<option value="none"' + (mode === 'none' ? ' selected' : '') + '>בלי עיר בכלי הזה</option></select>' +
      (mode === 'other' ? '<input id="myci-' + E(k) + '" data-myci="' + E(k) + '" list="myccl" dir="auto" value="' + E(v) + '" placeholder="שם העיר" aria-label="העיר ב' + E(toolName(k)) + '">' : '') + '</div></div>';
  }

  /* הקווים שלי (שלמה 21.12) — my-place.js (KBMyLines). נשמרים בדפדפן (kb.myl) ובחשבון (user_metadata.myl), כמו הערים */
  var LN = null, lnLoading = null, lnQ = '', mylMsg = '', mylSeq = 0, mylQ = Promise.resolve();
  function myls() {
    var l = null, pin = false;
    try { l = JSON.parse(localStorage.getItem('kb.myl') || 'null'); pin = !!localStorage.getItem('kb.myl.pin'); } catch (e) { }
    var m = K.user() && K.meta().myl, o = (pin && l) || m || l || [];
    return Array.isArray(o) ? o.filter(function (x) { return x && x.m; }).map(function (x) { return { m: x.m, n: x.n, o: x.o, f: x.f, t: x.t }; }) : [];
  }
  function setMyl(l, msg) {
    var v = l.slice(0, 40);
    try { localStorage.setItem('kb.myl', JSON.stringify(v)); if (K.user()) localStorage.setItem('kb.myl.pin', '1'); } catch (e) { }
    mylMsg = msg;
    if (K.user()) {
      var my = ++mylSeq;
      mylQ = mylQ.then(function () {
        if (my !== mylSeq) return;
        return K.setMeta({ myl: v }).then(function () {
          if (my === mylSeq) { try { localStorage.removeItem('kb.myl.pin'); } catch (e) { } }
        }, function () { if (my === mylSeq) { mylMsg = 'נשמר רק בדפדפן הזה — השמירה בחשבון לא הצליחה'; draw(); } });
      });
    }
    draw();
  }
  // רשימת הקווים של המצגת (line-changes/data/lines.json) — נטענת רק כשמחפשים קו
  function loadLines() {
    if (LN || lnLoading) return lnLoading || Promise.resolve(LN);
    lnLoading = fetch('../line-changes/data/lines.json').then(function (r) { return r.json(); }).then(function (j) {
      LN = j.lines.map(function (a) { return { m: a[0], n: a[1], o: j.ops[a[2]] || '', f: a[3], t: a[4], c: (a[5] || []).map(function (i) { return j.cities[i]; }) }; });
      return LN;
    }).catch(function () { lnLoading = null; return null; });
    return lnLoading;
  }
  function lineLabel(l) { return l.f === l.t ? l.f : l.f + ' ← ' + l.t; }
  function lineMatches() {
    if (!LN) return [];
    var q = lnQ.trim(), mine = {}; myls().forEach(function (x) { mine[x.m] = 1; });
    var cs = mycPref().cs, out;
    if (q) {
      var num = /^\d+\S*$/.test(q);
      out = LN.filter(function (l) { return num ? l.n === q || l.n.indexOf(q) === 0 : (l.f + ' ' + l.t + ' ' + l.o + ' ' + l.c.join(' ')).indexOf(q) >= 0; });
      if (num) out.sort(function (a, b) { return (a.n === q ? 0 : 1) - (b.n === q ? 0 : 1) || (cs.some(function (c) { return b.c.indexOf(c) >= 0; }) ? 1 : 0) - (cs.some(function (c) { return a.c.indexOf(c) >= 0; }) ? 1 : 0); });
    } else if (cs.length) {
      out = LN.filter(function (l) { return l.c.indexOf(cs[0]) >= 0; }).sort(function (a, b) { return (parseInt(a.n, 10) || 999) - (parseInt(b.n, 10) || 999); });
    } else out = [];
    return out.filter(function (l) { return !mine[l.m]; }).slice(0, 12);
  }
  function lineBar() {
    var l = myls(), open = lnQ !== null && lnOpen;
    var h = '<section class="bar" id="myl"><div class="barh"><h2>⭐ הקווים שלי</h2>' +
      '<p class="muted">' + (l.length ? 'הכלים מסמנים את הקווים שלך או מסננים לפיהם. בכל כלי למטה קובעים מה לעשות איתם' : 'עוד לא בחרת קווים') + '</p></div>' +
      '<div class="chips">' + l.map(function (x, i) {
        return '<span class="chip ln"><b>' + E(x.n || x.m) + '</b><small dir="auto">' + E((x.o || '') + (x.f ? ' · ' + (x.f === x.t ? x.f : x.f + ' ← ' + x.t) : '')) + '</small>' +
          '<button type="button" data-act="ldel" data-i="' + i + '" aria-label="להוריד את קו ' + E(x.n) + '">✕</button></span>';
      }).join('') + '<button type="button" class="addb" data-act="ladd" aria-expanded="' + !!open + '">+ קו</button></div>';
    if (open) {
      var m = lineMatches();
      h += '<div class="lsrch"><input id="lnq" data-lnq="1" dir="auto" placeholder="מספר קו, עיר או חברה" aria-label="חיפוש קו" value="' + E(lnQ) + '">' +
        (!LN ? '<p class="muted">טוען את רשימת הקווים…</p>' : !m.length ? '<p class="muted">' + (lnQ ? 'לא נמצא קו' : 'מקלידים מספר קו או שם עיר') + '</p>' :
          '<p class="muted">' + (lnQ ? 'לוחצים על קו כדי להוסיף אותו' : 'הצעות מהעיר שלך:') + '</p><div class="sug">' + m.map(function (x) {
            return '<button type="button" data-act="lpick" data-m="' + E(x.m) + '"><b>' + E(x.n) + '</b><small dir="auto">' + E(x.o + ' · ' + lineLabel(x)) + '</small></button>';
          }).join('') + '</div>') + '</div>';
    }
    return h + '<p class="ok" role="status">' + E(mylMsg) + '</p></section>';
  }
  var lnOpen = false;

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
      h += '<div class="who"><span class="muted">מחוברים בתור</span> <b dir="auto">' + E(K.name()) + '</b>' +
        '<button type="button" class="lnk" data-act="out"' + (busy ? ' disabled' : '') + '>יציאה</button></div>' +
        '<p class="ok" role="status">' + E(ok) + '</p><p class="err" role="alert">' + E(msg) + '</p>';
      h += cityBar() + lineBar();
      var ts = tools(), cur = ts.filter(function (t) { return t.k === sel; })[0] || ts[0];
      h += '<h2 class="tth">מה תרצו לשמור? לוחצים על כלי</h2><div class="tiles" role="tablist" aria-label="הכלים">' + ts.map(function (t) {
        var on = t.k === cur.k;
        return '<button type="button" class="t" role="tab" aria-selected="' + on + '" aria-controls="tp" data-act="tool" data-k="' + E(t.k) + '" style="--a:' + E(t.a) + '">' +
          '<span class="ic" data-icon="' + E(t.icon || t.k) + '">' + (t.glyph || '') + '</span><span class="tn">' + E(t.n) + '</span><small>' + E(sub(t.k)) + '</small></button>';
      }).join('') + '</div>';
      h += '<section class="panel" id="tp" role="tabpanel" style="--a:' + E(cur.a) + '"><div class="ph"><h2>' + E(cur.n) + '</h2>' +
        (cur.h ? '<a class="btn2" href="../' + E(cur.h) + '">לפתיחת הכלי</a>' : '') + '</div>' + panel(cur.k) + '</section>';
    }
    app.innerHTML = h;
    if (H && H.fillIcons) { H.fillIcons(app); var pk = app.querySelector('.fi[data-icon="parks"] img'); if (pk) pk.src = '../parks/icon-180.png'; }
    Object.keys(keep).forEach(function (id) { var el = document.getElementById(id); if (el && keep[id]) el.value = keep[id]; });
    var f = document.getElementById(u ? 'lnq' : 'u');
    if (f && (u ? lnOpen && focusLn : !document.activeElement.closest('#app'))) { f.focus({ preventScroll: true }); if (u) { var v = f.value; f.value = ''; f.value = v; } }
    focusLn = false;
    if (legacyHash && u) { var lh = document.getElementById(legacyHash); if (lh) { lh.scrollIntoView({ block: 'start' }); legacyHash = ''; } }
  }
  var focusLn = false;


  /* קו באג — התראות על תקלות חדשות (שלמה 21.12): בקווים שלי ו/או בערים שלי, לפי סוג ובסף. "חדשה" = תקלה שעוד לא
     סומנה כנקראה. ההגדרות בחשבון: user_metadata.tp.kavbug = { on, sc: lines|cities|both, ty: {cmp, nav, gps}, real, km, day, seen: [] }.
     הנתונים — הסריקה של קו באג (country-scan-lite.json, gps-scan.json), נטענים רק כשההתראות פעילות */
  var KB_DATA = 'https://transit-freak.github.io/kav-bug/', KB_DEF = { on: false, sc: 'both', ty: { cmp: 1, nav: 1, gps: 0 }, real: true, km: 1, day: 20, seen: [] };
  var kbIssues = null, kbLoading = null, kbMsg = '';
  var KB_CMP = { detour: 'עיקוף', spur: 'שלוחה', selfloop: 'סיבוב במקום', repeat: 'מקטע כפול' };
  function tp() { return (K.user() && K.meta().tp) || {}; }
  function tprefs(tool) { var o = tpAll()[tool]; return o && typeof o === 'object' ? o : {}; }
  function kbPref() { var o = tprefs('kavbug'), r = {}; Object.keys(KB_DEF).forEach(function (k) { r[k] = o[k] !== undefined ? o[k] : KB_DEF[k]; }); r.ty = Object.assign({}, KB_DEF.ty, o.ty || {}); return r; }
  /* שמירת ההגדרות של כלי (שלמה 21.12): user_metadata.tp[tool], ובדפדפן kb.tp + kb.tp.pin עד שהשמירה בחשבון מצליחה
     (my-place.js → KBToolPrefs). v = כל ההגדרות של הכלי, או null למחיקה */
  var tpQ = Promise.resolve(), tpSeq = 0, tpMsg = {}, tpDirty = {};
  function tpLocal() {
    try { var l = JSON.parse(localStorage.getItem('kb.tp') || 'null'); if (l && localStorage.getItem('kb.tp.pin')) return l; } catch (e) { }
    return null;
  }
  function tpAll() { return tpLocal() || tp(); }
  function setTp(tool, v, msg) {
    var all = {}, cur = tpAll(); Object.keys(cur).forEach(function (k) { all[k] = cur[k]; });
    v = v || {}; v.at = Date.now(); all[tool] = v;   // גם איפוס נשמר עם at חדש, כדי שהכלי יידע שהשתנה משהו
    tpMsg[tool] = msg || '';
    try { localStorage.setItem('kb.tp', JSON.stringify(all)); localStorage.setItem('kb.tp.pin', '1'); } catch (e) { }
    var my = ++tpSeq; tpDirty[tool] = 1;
    tpQ = tpQ.then(function () {
      if (my !== tpSeq) return;
      // קוראים את החשבון מהשרת ומעדכנים רק את הכלים ששונו כאן — שינוי ממכשיר אחר בכלי אחר לא נדרס
      var dirty = Object.keys(tpDirty);
      return K.client().then(function (c) { return c.auth.getUser(); }).then(function (r) {
        var fresh = (r && r.data && r.data.user && r.data.user.user_metadata && r.data.user.user_metadata.tp) || {};
        return fresh && typeof fresh === 'object' ? fresh : {};
      }, function () { return null; }).then(function (fresh) {
        var out = {}; Object.keys(fresh || all).forEach(function (k) { out[k] = (fresh || all)[k]; });
        dirty.forEach(function (k) { out[k] = all[k]; });
        return K.setMeta({ tp: out }).then(function () {
          dirty.forEach(function (k) { delete tpDirty[k]; });
          if (my === tpSeq) { try { localStorage.setItem('kb.tp', JSON.stringify(out)); localStorage.removeItem('kb.tp.pin'); } catch (e) { } }
        });
      }).catch(function () { if (my === tpSeq) { tpMsg[tool] = 'נשמר רק בדפדפן הזה — השמירה בחשבון לא הצליחה'; draw(); } });
    });
    later(draw);
  }
  function setKb(ch, msg) {
    var v = kbPref(); Object.keys(ch).forEach(function (k) { v[k] = ch[k]; });
    v.seen = (v.seen || []).slice(-400); kbMsg = msg || '';
    setTp('kavbug', v, msg);
    if (v.on) loadKb();
  }
  function loadKb() {
    if (kbIssues || kbLoading) return kbLoading;
    var get = function (f) { return fetch(KB_DATA + f).then(function (r) { if (!r.ok) throw 0; return r.json(); }).catch(function () { return { issues: [] }; }); };
    kbLoading = Promise.all([get('country-scan-lite.json'), get('gps-scan.json')]).then(function (r) {
      kbIssues = (r[0].issues || []).map(function (x) {
        return { k: x._k || (x.rd + '@' + x.lat + ',' + x.lng), ty: x.type === 'ניווט' ? 'nav' : 'cmp', kind: x.type === 'ניווט' ? 'ניווט ברכב' : (KB_CMP[x.type] || 'השוואה לקווים'), v: x.verdict,
          n: x.line, o: x.operator, mk: String(x.rd || '').split('-')[0], city: x.city || '', from: x.from, to: x.to, km: +x.excessKm || 0, day: +x.wasteDayKm || 0 };
      }).concat((r[1].issues || []).map(function (x) {
        return { k: 'gps:' + x.rd + '@' + (x.firstDate || x.lat), ty: 'gps', kind: 'GPS בפועל', v: x.verdict, n: x.line, o: x.operator, mk: String(x.rd || '').split('-')[0],
          city: x.city || '', from: x.from, to: x.to, km: +x.excessKm || 0, day: +x.wasteDayKm || 0 };
      }));
      draw(); return kbIssues;
    });
    return kbLoading;
  }
  function kbMatches() {
    if (!kbIssues) return [];
    var p = kbPref(), mks = {}, cs = mycPref().cs;
    myls().forEach(function (l) { mks[l.m] = 1; });
    return kbIssues.filter(function (x) {
      if (!p.ty[x.ty]) return false;
      if (x.ty !== 'gps' && x.v !== 'אמיתי' && !(x.v === 'ספק' && !p.real)) return false;
      if (x.km < (+p.km || 0) || x.day < (+p.day || 0)) return false;
      var inL = !!mks[x.mk], inC = cs.some(function (c) { return x.city.split(' ↔ ').indexOf(c) >= 0; });
      return p.sc === 'lines' ? inL : p.sc === 'cities' ? inC : inL || inC;
    }).sort(function (a, b) { return b.day - a.day; });
  }
  function kbNew() { var seen = {}; kbPref().seen.forEach(function (k) { seen[k] = 1; }); return kbMatches().filter(function (x) { return !seen[x.k]; }); }
  function segBtns(act, cur, opts) {
    return '<span class="seg" role="group">' + opts.map(function (o) { return '<button type="button" data-act="' + act + '" data-v="' + o[0] + '" aria-pressed="' + (String(cur) === String(o[0])) + '">' + o[1] + '</button>'; }).join('') + '</span>';
  }
  function kbPanel() {
    var p = kbPref(), h = '<div class="opts"><div class="o"><b>🔔 התראות על תקלות חדשות</b>' +
      '<div class="sr"><span>התראות</span>' + segBtns('kbon', p.on ? 1 : 0, [[1, 'פעיל'], [0, 'כבוי']]) + '</div>';
    if (p.on) {
      h += '<div class="sr"><span>על מה</span>' + segBtns('kbsc', p.sc, [['lines', 'הקווים שלי'], ['cities', 'הערים שלי'], ['both', 'שניהם']]) + '</div>' +
        '<div class="sr"><span>איזה סוג</span><span class="chks">' + [['cmp', 'השוואה לקווים'], ['nav', 'ניווט ברכב'], ['gps', 'GPS בפועל']].map(function (t) {
          return '<label><input type="checkbox" data-kbty="' + t[0] + '"' + (p.ty[t[0]] ? ' checked' : '') + '> ' + t[1] + '</label>';
        }).join('') + '</span></div>' +
        '<div class="sr"><span>רק תקלות אמיתיות</span>' + segBtns('kbreal', p.real ? 1 : 0, [[1, 'כן'], [0, 'גם ספק']]) + '</div>' +
        '<div class="sr"><span>סף: עיקוף של לפחות</span><span class="num"><input type="number" min="0" step="0.5" data-kbn="km" value="' + E(p.km) + '" aria-label="עיקוף מינימלי בק&quot;מ"> ק"מ</span></div>' +
        '<div class="sr"><span>סף: בזבוז של לפחות</span><span class="num"><input type="number" min="0" step="5" data-kbn="day" value="' + E(p.day) + '" aria-label="בזבוז מינימלי בק&quot;מ ליום"> ק"מ ביום</span></div>' +
        (p.sc !== 'cities' && !myls().length ? '<p class="muted">עוד לא בחרת קווים — בוחרים למעלה ב"הקווים שלי".</p>' : '') +
        (p.sc !== 'lines' && !mycPref().cs.length ? '<p class="muted">עוד לא בחרת עיר — בוחרים למעלה ב"הערים שלי".</p>' : '');
    } else h += '<p class="muted">כשמפעילים, מופיע כאן פעמון על כל תקלה חדשה שקו באג מוצא בקווים או בערים שלך.</p>';
    h += '<p class="ok" role="status">' + E(kbMsg) + '</p></div>';
    if (p.on) {
      var all = kbMatches(), nw = kbNew(), nk = {}; nw.forEach(function (x) { nk[x.k] = 1; });
      h += '<div class="o"><b>התקלות שמתאימות להגדרות' + (kbIssues ? ' (' + all.length + ')' : '') + '</b>' +
        (!kbIssues ? '<p class="muted">טוען את הסריקה של קו באג…</p>' : !all.length ? '<p class="muted">אין כרגע תקלות שמתאימות להגדרות.</p>' :
          (nw.length ? '<div class="sr"><span class="news">🔔 ' + nw.length + (nw.length === 1 ? ' תקלה חדשה' : ' תקלות חדשות') + '</span><button type="button" class="lnk" data-act="kbseen">סימון הכל כנקרא</button></div>' : '<p class="muted">אין תקלות חדשות מאז הביקור האחרון.</p>') +
          '<ul class="kbl">' + all.slice(0, 30).map(function (x) {
            return '<li' + (nk[x.k] ? ' class="nw"' : '') + '><a href="../kavbug/' + (x.ty === 'nav' ? '#nav' : x.ty === 'gps' ? '#gps' : '') + '"><b>קו ' + E(x.n) + '</b></a> <span dir="auto">' + E(x.o + ' · ' + x.city) + '</span>' +
              '<small>' + E(x.kind + ' · ' + (x.v || '') + ' · עיקוף ' + x.km.toFixed(1) + ' ק"מ · ' + Math.round(x.day) + ' ק"מ ביום') + (nk[x.k] ? ' · <em>חדש</em>' : '') + '</small></li>';
          }).join('') + '</ul>' + (all.length > 30 ? '<p class="muted">ועוד ' + (all.length - 30) + '. הרשימה המלאה בקו באג.</p>' : '')) + '</div>';
    }
    return h + '</div>';
  }
  /* האריחים: כל הכלים של דף הבית (בלי נגישות אזורי תעשייה), המשחק רק לבודקים, ו"כל האתר" */
  var sel = (location.hash.match(/^#t=([\w-]+)/) || [])[1] || (/^#(fav|hag|pw|name)$/.test(location.hash) ? 'site' : '') || 'line-changes', tester = null;
  var legacyHash = /^#(fav|hag|myc|myl|pw|name)$/.test(location.hash) ? location.hash.slice(1) : '';

  /* פאנל שנבנה מרשימת אפשרויות (שלמה 21.12). כל כלי מגדיר את שלו ב-account/panels/<כלי>.js:
     KBPanels[k] = { sections: [{ t: 'כותרת', note: 'הסבר', rows: [{ k: 'sort', l: 'מיון', type: 'seg'|'select'|'num'|'bool'|'chk'|'order'|'list'|'text',
       o: [[ערך, 'תווית'], …], def: ברירת מחדל, hint: 'הסבר', min, max, step, unit, ph, max_items }] }] }
     הערכים נשמרים ב-tp[k][row.k]. הכלי קורא אותם ב-KBToolPrefs(k) (my-place.js). */
  window.KBPanels = window.KBPanels || {};
  function tpVal(r, p) { return p[r.k] !== undefined ? p[r.k] : r.def; }
  function tpRow(k, r, p) {
    var v = tpVal(r, p), id = 'tp-' + k + '-' + r.k.replace(/[^\w-]/g, '_'), lab = E(r.l), h = '';
    var att = ' data-tpk="' + E(k) + '" data-tpr="' + E(r.k) + '"';
    var opts = r.o || [];
    if (r.type === 'seg' || r.type === 'bool') {
      if (r.type === 'bool') opts = r.o || [[true, 'כן'], [false, 'לא']];
      h = '<span class="seg" role="group" aria-label="' + lab + '">' + opts.map(function (o) {
        return '<button type="button" data-act="tpset"' + att + ' data-v="' + E(JSON.stringify(o[0])) + '" aria-pressed="' + (JSON.stringify(o[0]) === JSON.stringify(v)) + '">' + E(o[1]) + '</button>';
      }).join('') + '</span>';
    } else if (r.type === 'select') {
      h = '<select id="' + id + '"' + att + ' data-tpin="sel">' + opts.map(function (o) {
        return '<option value="' + E(JSON.stringify(o[0])) + '"' + (JSON.stringify(o[0]) === JSON.stringify(v) ? ' selected' : '') + '>' + E(o[1]) + '</option>';
      }).join('') + '</select>';
    } else if (r.type === 'num') {
      h = '<span class="num"><input id="' + id + '" type="number" inputmode="decimal"' + att + ' data-tpin="num" value="' + (v == null ? '' : E(v)) + '"' +
        (r.min != null ? ' min="' + r.min + '"' : '') + (r.max != null ? ' max="' + r.max + '"' : '') + ' step="' + (r.step || 1) + '" placeholder="' + E(r.ph || '') + '">' + (r.unit ? ' ' + E(r.unit) : '') + '</span>';
    } else if (r.type === 'text') {
      h = '<input id="' + id + '" type="text" dir="auto"' + att + ' data-tpin="text" value="' + E(v == null ? '' : v) + '" placeholder="' + E(r.ph || '') + '">';
    } else if (r.type === 'chk') {
      var arr = Array.isArray(v) ? v : [];
      h = '<span class="chks">' + opts.map(function (o) {
        return '<label><input type="checkbox"' + att + ' data-tpin="chk" data-v="' + E(JSON.stringify(o[0])) + '"' + (arr.some(function (x) { return JSON.stringify(x) === JSON.stringify(o[0]); }) ? ' checked' : '') + '> ' + E(o[1]) + '</label>';
      }).join('') + '</span>';
    } else if (r.type === 'order') {
      var ord = (Array.isArray(v) ? v : []).filter(function (x) { return opts.some(function (o) { return o[0] === x; }); });
      opts.forEach(function (o) { if (ord.indexOf(o[0]) < 0) ord.push(o[0]); });
      var name = function (x) { return (opts.filter(function (o) { return o[0] === x; })[0] || [x, x])[1]; };
      h = '<ol class="ord">' + ord.map(function (x, i) {
        return '<li><span>' + E(name(x)) + '</span><button type="button" data-act="tpmv"' + att + ' data-i="' + i + '" data-d="-1"' + (i ? '' : ' disabled') + ' aria-label="להעלות את ' + E(name(x)) + '">▲</button>' +
          '<button type="button" data-act="tpmv"' + att + ' data-i="' + i + '" data-d="1"' + (i < ord.length - 1 ? '' : ' disabled') + ' aria-label="להוריד את ' + E(name(x)) + '">▼</button></li>';
      }).join('') + '</ol>';
    } else if (r.type === 'list') {
      var lst = Array.isArray(v) ? v : [];
      h = '<div class="chips">' + lst.map(function (x, i) {
        return '<span class="chip"><span dir="auto">' + E(x) + '</span><button type="button" data-act="tpdel"' + att + ' data-i="' + i + '" aria-label="להוריד את ' + E(x) + '">✕</button></span>';
      }).join('') + '<span class="addin"><input id="' + id + '" type="text" dir="auto"' + att + ' data-tpin="list" placeholder="' + E(r.ph || '+ להוסיף') + '" aria-label="' + lab + '"></span></div>';
    }
    return '<div class="sr' + (r.type === 'order' || r.type === 'list' || r.type === 'chk' ? ' wide' : '') + '"><span>' + (r.type === 'num' || r.type === 'select' || r.type === 'text' ? '<label for="' + id + '">' + lab + '</label>' : lab) +
      (r.hint ? '<small class="muted">' + E(r.hint) + '</small>' : '') + '</span>' + h + '</div>';
  }
  function genPanel(k) {
    var spec = window.KBPanels[k], p = tprefs(k);
    if (!spec) return '';
    var keys = tpKeys(k), changed = Object.keys(p).some(function (x) { return keys.indexOf(x) >= 0; });
    return (spec.intro ? '<p class="muted">' + E(spec.intro) + '</p>' : '') + '<div class="opts">' + spec.sections.map(function (s) {
      return '<div class="o"><b>' + E(s.t) + '</b>' + (s.note ? '<p class="muted">' + E(s.note) + '</p>' : '') + s.rows.map(function (r) { return tpRow(k, r, p); }).join('') + '</div>';
    }).join('') + '</div><div class="tpf"><p class="ok" role="status">' + E(tpMsg[k] || '') + '</p>' +
      (changed ? '<button type="button" class="lnk" data-act="tpreset" data-tpk="' + E(k) + '">לחזור לברירת המחדל של הכלי</button>' : '') + '</div>';
  }
  function tpKeys(k) { var s = window.KBPanels[k]; return s ? [].concat.apply([], s.sections.map(function (x) { return x.rows.map(function (r) { return r.k; }); })) : []; }
  function tpReset(k) {   // רק המפתחות של הפאנל — בקו באג אותו tp שומר גם את ההתראות
    var v = {}, p = tprefs(k), keys = tpKeys(k); Object.keys(p).forEach(function (x) { if (x !== 'at' && keys.indexOf(x) < 0) v[x] = p[x]; });
    setTp(k, v, 'חזרנו לברירת המחדל');
  }
  function tpSet(k, key, val, msg) {
    var v = {}, p = tprefs(k); Object.keys(p).forEach(function (x) { if (x !== 'at') v[x] = p[x]; });
    if (val === undefined || val === null || val === '') delete v[key]; else v[key] = val;
    setTp(k, v, msg || 'נשמר');
  }
  function tpRowSpec(k, key) { var s = window.KBPanels[k]; return s && [].concat.apply([], s.sections.map(function (x) { return x.rows; })).filter(function (r) { return r.k === key; })[0]; }
  function tools() {
    var all = (H && H.ALL ? H.ALL : []).filter(function (t) { return t.k !== 'parks' && (t.k !== 'game' || tester); }).map(function (t) {
      var h = t.h && t.h.charAt(0) !== '#' ? t.h : (t.k === 'kavpach' ? '#פח' : t.k === 'golden' ? '#מוזהב' : '');
      return { k: t.k, n: t.n.replace(/^🔒\s*/, ''), a: t.a || '#0ea5e9', h: h };
    });
    return all.concat([{ k: 'site', n: 'כל האתר', a: '#0ea5e9', h: '', glyph: '⚙', icon: '-' }]);
  }
  function sub(k) {
    if (k === 'line-changes') return boards ? (boards.length ? boards.length + (boards.length === 1 ? ' לוח' : ' לוחות') : 'אין לוחות') : '';
    if (k === 'site') return 'מראה, חשבון, מועדפים';
    if (k === 'game') return 'בודק בטא';
    if (k === 'kavbug') { var kp = kbPref(); if (!kp.on) return ''; if (!kbIssues) return '🔔 …'; var nn = kbNew().length; return nn ? '🔔 ' + nn + (nn === 1 ? ' חדשה' : ' חדשות') : '🔔 פעיל'; }
    var sv = Object.keys(tprefs(k)).some(function (x) { return tpKeys(k).indexOf(x) >= 0; }) ? 'הגדרות שמורות' : '';
    if (MYC.indexOf(k) >= 0) { var v = mycPref().t[k]; v = v === '-' ? 'בלי עיר' : v ? '📍 ' + v : ''; return [v, sv].filter(Boolean).join(' · '); }
    return sv;
  }
  // מה כל כלי כבר עושה עם הערים והקווים שלי — רק מה שקיים באתר היום
  var USES = {
    fleet: 'העיר שלי מופיעה ראשונה בכרטיסי הערים.', bus: 'העיר שלי מופיעה ראשונה ברשימת הערים.', 'bus-speed': 'המפה נפתחת על העיר שלי, והיא ראשונה בהשוואת הערים.',
    'next-station': 'העיר שלי נבחרת במכתב לרשות ומסומנת ברשימת הערים.', 'skip-stops': 'העיר שלי ראשונה ברשימת הערים.', ratzif: 'העיר שלי ראשונה ברשימה, עם כפתור 📍.',
    fares: 'העיר שלי ממולאת בבדיקת ההנחה.', alerts: 'כפתור 📍 ממלא את העיר שלי בחיפוש.'
  };
  function panel(k) {
    var h = '';
    if (k === 'site') {
      var th = window.kbTheme ? kbTheme.get() : 'auto';
      h += '<div class="opts"><div class="o"><b>מראה</b><div class="sr"><span>ערכת צבעים</span><span class="seg" role="group" aria-label="ערכת צבעים">' +
        [['auto', 'לפי המכשיר'], ['light', 'בהיר'], ['dark', 'כהה']].map(function (x) { return '<button type="button" data-act="theme" data-v="' + x[0] + '" aria-pressed="' + (th === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</span></div>' +
        '<p class="muted">נגישות (גודל טקסט, ניגודיות ועוד) — בכפתור הנגישות בראש כל דף.</p></div>' + hagHtml() + '</div>' + favHtml() + (K.local() ? '<div class="o">' + namePw() + '</div>' : '');
      return h;
    }
    if (k === 'line-changes') return lcPanel();
    if (k === 'kavbug') return '<div class="opts">' + cityRow(k) + '</div>' + kbPanel() + genPanel('kavbug');
    if (k === 'game') return '<div class="o"><b>משחק הקווים · בטא</b><p class="muted">אותו חשבון: נכנסים ישר, בלי שם משתמש וסיסמה נוספים. השמירות שלך נשמרות במשחק עצמו.</p></div>';
    if (MYC.indexOf(k) >= 0) h += '<div class="opts">' + cityRow(k) + '</div>';
    if (window.KBPanels[k]) h += genPanel(k);
    else h += '<p class="muted soon">עוד הגדרות לכלי הזה נכנסות לכאן בעדכונים הבאים של האזור האישי.</p>';
    return h;
  }
  function namePw() {
    var s = '';
        var ty = showPw ? 'text' : 'password';
        s += '<h3>שם המשתמש והסיסמה</h3>' +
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
          '<button type="submit" class="btn2"' + (busy ? ' disabled' : '') + '>שינוי הסיסמה</button></form>';
      
    return s;
  }
  function lcPanel() {
    var h = '';
      h += '<div class="o"><b>הלוחות שלי</b><p class="muted">לוח שמור = הקווים שבחרת וכל העיצוב. לוחצים "פתיחה" ומקבלים את המצגת עם הלו״ז העדכני של היום.</p>';
      if (boards === null) h += '<p class="muted">טוען…</p>';
      else if (!boards.length) h += '<p class="muted">עוד אין לוחות שמורים. בונים לוח ב"מצגת לשינוי בקו" ושומרים אותו בכפתור "הלוחות שלי".</p>';
      else h += '<ul class="boards">' + boards.map(function (b) {
        return '<li><span class="nm"><b dir="auto">' + E(b.name) + '</b><small>עודכן ' + E(when(b.updated_at)) + '</small>' + newsHtml(b.q, b.id) + '</span>' +
          '<a class="btn" href="../line-changes/?board=' + encodeURIComponent(b.id) + '">פתיחה</a></li>';
      }).join('') + '</ul>';
      h += '<a class="btn2" href="../line-changes/">ללוח חדש במצגת לשינוי בקו</a>';
      h += '<p class="muted">🔔 לא צריך להירשם להתראות: כל לוח שמור נבדק לבד, וכשיש שינוי קרוב בקווים שלו מופיע פעמון.</p></div>';
      var pf = (K.meta().lc || {}), pl = pf.place || (pf.city ? { k: 'c', n: pf.city, c: pf.city } : null), hasEd = !!(prefRow || pf.ed || pf.look || pf.form);
      // הלוח לדוגמה לעריכת ההעדפות: הקווים של הלוח השמור האחרון, או קו אחד
      h += '<div class="o"><b>ההעדפות שלי</b>' +
        '<p>📍 <b>המקום שלי:</b> <span dir="auto">' + E(pl ? pl.n + (pl.k !== 'c' && pl.c && pl.c !== pl.n ? ', ' + pl.c : '') : 'לא נבחר') + '</span>' +
        (pl ? ' <button type="button" class="lnk" data-act="plclr">ניקוי</button>' : '') + '</p>' +
        '<p class="muted">עיר, שכונה או רחוב שנבחרים לבד כשנכנסים למצגת. בוחרים במצגת: מחפשים את המקום, פותחים אותו ולוחצים ☆ המקום שלי.</p>' +
        '<a class="btn2" href="../line-changes/?m=tt">לבחירת המקום במצגת</a>' +
        '<p>⚙️ <b>העדפות הלוח:</b> ' + (hasEd ? 'נשמרו' : 'לא נבחרו') + (hasEd ? ' <button type="button" class="lnk" data-act="edclr">ניקוי</button>' : '') + '</p>' +
        '<p class="muted">עותק של הכל: כל האפשרויות של הלוח, הטקסטים שנערכו, הכותרת, ההערות והתמונות. כל לוח חדש מתחיל מהן. שומרים במצגת: בונים לוח כמו שרוצים ← "הלוחות שלי" ← "ההעדפות שלי" ← "שמירת הלוח הזה כהעדפה".</p></div>';
    return '<div class="opts">' + h + '</div>';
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
    if (a === 'tool') {
      sel = b.getAttribute('data-k');
      try { history.replaceState(history.state, '', location.pathname + location.search + '#t=' + sel); } catch (e) { }
      draw(); var tp = document.getElementById('tp'); if (tp && tp.getBoundingClientRect().top > innerHeight * .6) tp.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (a === 'tpset') { var tk = b.getAttribute('data-tpk'), tr = b.getAttribute('data-tpr'), tv; try { tv = JSON.parse(b.getAttribute('data-v')); } catch (e) { return; }
      var rs = tpRowSpec(tk, tr); tpSet(tk, tr, rs && JSON.stringify(rs.def) === JSON.stringify(tv) ? undefined : tv); return; }
    if (a === 'tpmv') { var mk = b.getAttribute('data-tpk'), mr = b.getAttribute('data-tpr'), ms = tpRowSpec(mk, mr); if (!ms) return;
      var cur = tpVal(ms, tprefs(mk)), ord = (Array.isArray(cur) ? cur : []).filter(function (x) { return ms.o.some(function (o) { return o[0] === x; }); });
      ms.o.forEach(function (o) { if (ord.indexOf(o[0]) < 0) ord.push(o[0]); });
      var i = +b.getAttribute('data-i'), j = i + (+b.getAttribute('data-d')); if (j < 0 || j >= ord.length) return;
      var t = ord[i]; ord[i] = ord[j]; ord[j] = t; tpSet(mk, mr, ord); return; }
    if (a === 'tpdel') { var dk = b.getAttribute('data-tpk'), dr = b.getAttribute('data-tpr'), dl = (tprefs(dk)[dr] || []).slice(); dl.splice(+b.getAttribute('data-i'), 1); tpSet(dk, dr, dl.length ? dl : undefined, 'הוסר'); return; }
    if (a === 'tpreset') { tpReset(b.getAttribute('data-tpk')); return; }
    if (a === 'kbon') { setKb({ on: b.getAttribute('data-v') === '1' }, b.getAttribute('data-v') === '1' ? 'ההתראות פעילות' : 'ההתראות כבויות'); return; }
    if (a === 'kbsc') { setKb({ sc: b.getAttribute('data-v') }, 'נשמר'); return; }
    if (a === 'kbreal') { setKb({ real: b.getAttribute('data-v') === '1' }, 'נשמר'); return; }
    if (a === 'kbseen') { var sn = kbPref().seen.concat(kbNew().map(function (x) { return x.k; })); setKb({ seen: sn }, 'סומן כנקרא'); return; }
    if (a === 'theme') { if (window.kbTheme) kbTheme.set(b.getAttribute('data-v')); draw(); return; }
    if (a === 'cdel') { var pd = mycPref(), cs = pd.cs.slice(), gone = cs.splice(+b.getAttribute('data-i'), 1)[0]; setMyc({ cs: cs, t: pd.t }, gone + ' הוסרה'); return; }
    if (a === 'ladd') { lnOpen = !lnOpen; focusLn = lnOpen; draw(); if (lnOpen) loadLines().then(function () { focusLn = true; draw(); }); return; }
    if (a === 'ldel') { var l0 = myls(), x0 = l0.splice(+b.getAttribute('data-i'), 1)[0]; setMyl(l0, 'קו ' + x0.n + ' הוסר'); return; }
    if (a === 'lpick') {
      var mk = b.getAttribute('data-m'), ln = (LN || []).filter(function (x) { return x.m === mk; })[0]; if (!ln) return;
      var l1 = myls(); l1.push({ m: ln.m, n: ln.n, o: ln.o, f: ln.f, t: ln.t }); lnQ = ''; focusLn = true;
      setMyl(l1, 'קו ' + ln.n + ' נוסף לקווים שלי'); return;
    }
    if (a === 'fav') { var f = favs(), k = b.getAttribute('data-k'), i = f.indexOf(k); if (i >= 0) f.splice(i, 1); else f.push(k); setFavs(f); return; }
    if (a === 'favclr') { setFavs([]); return; }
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
    if (a === 'out') run(function () { return K.signOut(); }, function () { boards = null; mode = 'in'; try { localStorage.removeItem('kb.tp'); localStorage.removeItem('kb.tp.pin'); } catch (e) { } });
  });
  /* אירוע change נורה כשהשדה מאבד פוקוס, כלומר באמצע לחיצה על כפתור. ציור מיידי מחליף את הכפתור לפני ה-click
     ו"בולע" אותו, אז מציירים רק אחרי שהלחיצה הסתיימה */
  var laterT = 0;
  function later(f) {
    clearTimeout(laterT);
    var go = function () { window.removeEventListener('pointerup', up, true); clearTimeout(laterT); f(); };
    var up = function () { setTimeout(go, 0); };
    window.addEventListener('pointerup', up, true); laterT = setTimeout(go, 400);
  }
  app.addEventListener('change', function (ev) {
    var tin = ev.target.getAttribute && ev.target.getAttribute('data-tpin');
    if (tin) {
      var ck = ev.target.getAttribute('data-tpk'), cr = ev.target.getAttribute('data-tpr'), spec = tpRowSpec(ck, cr) || {}, val;
      if (tin === 'sel') { try { val = JSON.parse(ev.target.value); } catch (e) { return; } if (JSON.stringify(val) === JSON.stringify(spec.def)) val = undefined; }
      else if (tin === 'num') { val = ev.target.value === '' || isNaN(+ev.target.value) ? undefined : +ev.target.value;
        if (val !== undefined) { var st = +spec.step || 1; val = Math.round(val / st) * st; val = +val.toFixed(4);
          if (spec.min != null && val < spec.min) val = spec.min; if (spec.max != null && val > spec.max) val = spec.max; if (val === spec.def) val = undefined; } }
      else if (tin === 'text') val = ev.target.value.trim() || undefined;
      else if (tin === 'chk') { var cv; try { cv = JSON.parse(ev.target.getAttribute('data-v')); } catch (e) { return; }
        var arr = (Array.isArray(tpVal(spec, tprefs(ck))) ? tpVal(spec, tprefs(ck)) : []).filter(function (x) { return JSON.stringify(x) !== JSON.stringify(cv); });
        if (ev.target.checked) arr.push(cv); val = arr; }
      else if (tin === 'list') { var lv = ev.target.value.trim(); if (!lv) return; var cur2 = (tprefs(ck)[cr] || []).slice();
        if (spec.pat && !new RegExp(spec.pat).test(lv)) { tpMsg[ck] = 'לא נראה כמו ' + (spec.what || 'ערך תקין') + ': "' + lv + '"'; later(draw); return; }
        if (cur2.indexOf(lv) < 0) cur2.push(lv); if (spec.max_items) cur2 = cur2.slice(-spec.max_items); ev.target.value = ''; val = cur2; }
      tpSet(ck, cr, val); return;
    }
    if (ev.target.hasAttribute('data-kbty')) { var ty = Object.assign({}, kbPref().ty); ty[ev.target.getAttribute('data-kbty')] = ev.target.checked ? 1 : 0; setKb({ ty: ty }, 'נשמר'); return; }
    if (ev.target.hasAttribute('data-kbn')) { var o2 = {}; o2[ev.target.getAttribute('data-kbn')] = Math.max(0, +ev.target.value || 0); setKb(o2, 'נשמר'); return; }
    var el = ev.target, p = mycPref(), o = { cs: p.cs.slice(), t: {} }; Object.keys(p.t).forEach(function (k) { o.t[k] = p.t[k]; });
    if (el.hasAttribute('data-mycc')) {
      var c = el.value.trim();
      if (!cityOk(c)) { mycErr = 'לא מצאתי עיר בשם "' + c + '". בוחרים מהרשימה שנפתחת כשמקלידים'; mycMsg = ''; later(draw); return; }
      if (!c) return;
      if (p.cs.indexOf(c) >= 0) { el.value = ''; mycErr = ''; mycMsg = c + ' כבר ברשימה'; later(draw); return; }
      o.cs = p.cs.concat([c]); el.value = '';
      setMyc(o, o.cs.length === 1 ? 'נשמר. ' + c + ' תופיע ראשונה בכלים' : c + ' נוספה לערים שלי');
    } else if (el.hasAttribute('data-myc')) {
      var k = el.getAttribute('data-myc');
      if (el.value === 'same') delete o.t[k]; else if (el.value === 'none') o.t[k] = '-';
      else { mycMsg = ''; mycErr = ''; o.t[k] = p.t[k] && p.t[k] !== '-' ? p.t[k] : ''; mycForm[k] = 1; draw(); var i = document.getElementById('myci-' + k); if (i) i.focus(); return; }
      delete mycForm[k]; setMyc(o, el.value === 'none' ? 'ב' + toolName(k) + ' לא תופיע עיר' : 'ב' + toolName(k) + ' — כמו העיר שלי');
    } else if (el.hasAttribute('data-myci')) {
      var k2 = el.getAttribute('data-myci'), c2 = el.value.trim();
      if (!cityOk(c2)) { mycErr = 'לא מצאתי עיר בשם "' + c2 + '". בוחרים מהרשימה שנפתחת כשמקלידים'; mycMsg = ''; later(draw); return; }
      if (c2) o.t[k2] = c2; else delete o.t[k2];
      delete mycForm[k2]; setMyc(o, c2 ? 'ב' + toolName(k2) + ' תופיע ראשונה ' + c2 : 'ב' + toolName(k2) + ' — כמו העיר שלי');
    }
  });
  app.addEventListener('input', function (ev) {
    if (!ev.target.hasAttribute('data-lnq')) return;
    lnQ = ev.target.value; focusLn = true; draw();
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
  // משחק הקווים מופיע רק לבודקי הבטא (game/gate.js, הטבלה beta_testers)
  function loadTester() {
    var u = K.user(); if (!u) { tester = null; return Promise.resolve(); }
    return K.client().then(function (c) { return c.from('beta_testers').select('user_id').eq('user_id', u.id).maybeSingle(); })
      .then(function (r) { tester = !!(r && r.data); }, function () { tester = false; });
  }
  var tpRetried = false;
  K.on(function (u) {
    // שמירה שנכשלה בפעם הקודמת (kb.tp.pin) — מנסים שוב פעם אחת כשנכנסים
    if (u && !tpRetried) { tpRetried = true; var loc = tpLocal(); if (loc) tpQ = tpQ.then(function () { return K.setMeta({ tp: loc }).then(function () { try { localStorage.removeItem('kb.tp.pin'); } catch (e) { } }, function () { }); }); }
    if (u && boards === null) Promise.all([loadBoards(), loadTester()]).then(draw, draw); else draw(); if (u && kbPref().on) loadKb(); });
  fetch('../line-changes/data/places.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.cities) { cities = j.cities.slice().sort(function (a, b) { return a.localeCompare(b, 'he'); }); draw(); } }).catch(function () {});
  fetch('../line-changes/data/index.json').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { idx = j; if (K.user()) draw(); }).catch(function () {});
  K.ready().then(function (u) {
    var e = K.takeError && K.takeError(); if (e) msg = 'הכניסה עם Google לא הושלמה: ' + e;
    if (!u) return K.client().then(draw, draw);   // בלי חיבור שמור — טוענים את הספרייה כדי שהכניסה תהיה מיידית
    if (kbPref().on) loadKb();
    return Promise.all([loadBoards(), loadTester()]).then(draw, draw);
  });
})();
