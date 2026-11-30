/* "הלוחות שלי" (שלמה 30.11, בקשה של משתמש מצפת): לוח שמור בחשבון — הקווים, העיצוב, העריכות והתמונות — ונפתח מכל מחשב
   או טלפון, עם הלו"ז העדכני של אותו יום. החשבון — ../account.js (חשבון אחד לכל האתר); הטבלה והתמונות — supabase-boards.sql.
   לוח = { name, q: הכתובת (?m=tt&c=...), edits: A.edits, imgs: מזהי התמונות }. התמונות עולות ל-lc-images/<user_id>/<מזהה>
   רק כששומרים לוח; בלי חשבון — הכול נשאר בדפדפן, כמו קודם.
   פתיחה: העריכות נכנסות ל-sessionStorage (lc-board-ed), הדף נטען בכתובת של הלוח, ו-render ב-app.js לוקח אותן במקום
   העריכות שבדפדפן. חלק מ-app.js: נטען לפני app.js, ו-app.js מריץ אותו (LCAppParts.account) ומעביר את A. */
(window.LCAppParts = window.LCAppParts || {})["account"] = function (A) {
  var K = window.KBAccount, BUCKET = 'lc-images', PEND = 'lc-board-ed';
  var btn = document.getElementById('acctbtn');
  if (!K || !btn) return { pending: function () { return null; } };
  var E = function (s) { return A.E(s); };
  var dlg = null, body = null, list = null, msg = '', busy = false, ask = null;

  /* העריכות של לוח שנפתח — פעם אחת, בציור הראשון אחרי הטעינה */
  function pending() {
    var p = null;
    try { p = JSON.parse(sessionStorage.getItem(PEND) || 'null'); sessionStorage.removeItem(PEND); } catch (e) { /* בלי אחסון */ }
    return p && p.edits ? p : null;
  }

  function usedIds(ed) {
    var o = {};
    Object.keys(ed.imgs || {}).forEach(function (sid) { (ed.imgs[sid] || []).forEach(function (b) { if (b && b.img) o[b.img] = 1; }); });
    (ed.xslides || []).forEach(function (x) { if (x && x.img) o[x.img] = 1; });
    return Object.keys(o).filter(function (id) { return /^[a-z0-9]{2,40}$/i.test(id); });
  }
  function when(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getDate() + '.' + (d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function canSave() { return A.step === 3 && A.curPages && A.curPages.length; }
  function dflt() { var t = (document.getElementById('decktitle') || {}).textContent || ''; return t.trim().slice(0, 80) || 'הלוח שלי'; }

  /* ---------- שמירה, פתיחה ומחיקה ---------- */
  function upImgs(c, uid, ids) {
    // כל תמונה פעם אחת: מה שכבר עלה (מכל לוח) — לא עולה שוב
    return c.storage.from(BUCKET).list(uid, { limit: 1000 }).then(function (r) {
      var have = {}; (r.data || []).forEach(function (f) { have[f.name] = 1; });
      return ids.filter(function (id) { return !have[id] && A.getImg(id); }).reduce(function (pr, id) {
        return pr.then(function () {
          return fetch(A.getImg(id)).then(function (x) { return x.blob(); }).then(function (b) {
            return c.storage.from(BUCKET).upload(uid + '/' + id, b, { upsert: true, contentType: b.type || 'image/jpeg' });
          }).then(function (u) { if (u.error) throw u.error; });
        });
      }, Promise.resolve());
    });
  }
  function save(id, name) {
    var u = K.user(); if (!u || !canSave()) return Promise.resolve();
    var ed = JSON.parse(JSON.stringify(A.edits || {})), ids = usedIds(ed);
    var row = { name: name, q: location.search, edits: ed, imgs: ids };
    return K.client().then(function (c) {
      return upImgs(c, u.id, ids).then(function () {
        return id ? c.from('lc_boards').update(row).eq('id', id) : c.from('lc_boards').insert(row);
      }).then(function (r) { if (r.error) throw r.error; });
    });
  }
  function open(id) {
    var u = K.user(); if (!u) return Promise.resolve();
    return K.client().then(function (c) {
      return c.from('lc_boards').select('q,edits,imgs').eq('id', id).single().then(function (r) {
        if (r.error) throw r.error;
        var b = r.data, miss = (b.imgs || []).filter(function (x) { return !A.getImg(x); });
        return miss.reduce(function (pr, x) {
          return pr.then(function () {
            return c.storage.from(BUCKET).download(u.id + '/' + x).then(function (d) {
              if (d.error || !d.data) return;   // תמונה שנמחקה — הלוח נפתח בלעדיה
              return new Promise(function (ok) { var fr = new FileReader(); fr.onload = function () { A.putImg(x, fr.result).then(ok, ok); }; fr.onerror = ok; fr.readAsDataURL(d.data); });
            });
          });
        }, Promise.resolve()).then(function () {
          try { sessionStorage.setItem(PEND, JSON.stringify({ edits: b.edits })); } catch (e) { /* בלי אחסון — הלוח ייפתח בלי העיצוב */ }
          location.href = location.pathname + (b.q || '');
        });
      });
    });
  }
  function del(id) {
    var u = K.user();
    return K.client().then(function (c) {
      return c.from('lc_boards').select('id,imgs').then(function (r) {
        if (r.error) throw r.error;
        var mine = (r.data || []).filter(function (x) { return x.id === id; })[0], keep = {};
        (r.data || []).forEach(function (x) { if (x.id !== id) (x.imgs || []).forEach(function (i) { keep[i] = 1; }); });
        return c.from('lc_boards').delete().eq('id', id).then(function (d) {
          if (d.error) throw d.error;
          var drop = ((mine && mine.imgs) || []).filter(function (i) { return !keep[i]; }).map(function (i) { return u.id + '/' + i; });
          if (drop.length) return c.storage.from(BUCKET).remove(drop);
        });
      });
    });
  }
  function rename(id, name) { return K.client().then(function (c) { return c.from('lc_boards').update({ name: name }).eq('id', id); }).then(function (r) { if (r.error) throw r.error; }); }
  function load() {
    return K.client().then(function (c) { return c.from('lc_boards').select('id,name,q,updated_at').order('updated_at', { ascending: false }); })
      .then(function (r) { if (r.error) throw r.error; list = r.data || []; badge(); });
  }

  /* ---------- שינויים קרובים בקווים של הלוחות (התראה בתוך האתר) ---------- */
  function news(b) { return (A.boardNews && A.boardNews(b.q)) || []; }
  function newsHtml(b) {
    var n = news(b); if (!n.length) return '';
    var t = n.slice(0, 2).map(function (x) { var p = x.d.split('-'); return 'קו ' + x.line + ' — ' + x.kind + ' מ-' + (+p[2]) + '.' + (+p[1]); }).join(' · ');
    return '<p class="acct-news"><span aria-hidden="true">🔔</span> יש שינוי קרוב: <span dir="auto">' + E(t) + '</span>' + (n.length > 2 ? ' · ועוד ' + (n.length - 2) : '') + '</p>';
  }
  var badgeT = 0;
  function badge(tries) {
    clearTimeout(badgeT);
    var old = btn.querySelector('.acct-dot'); if (old) old.remove();
    if (!K.user() || !list) return;
    if (!A.boardNews || A.boardNews('') === null) { if ((tries || 0) < 20) badgeT = setTimeout(function () { badge((tries || 0) + 1); }, 1500); return; }
    var n = list.filter(function (b) { return news(b).length; }).length;
    if (!n) return;
    // פעמון (שלמה 30.11: "בצורת פעמון, לא עיגול אדום")
    var d = document.createElement('b'); d.className = 'acct-dot';
    d.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M12 2a6 6 0 0 0-6 6v3.6L4.3 15a1 1 0 0 0 .9 1.5h13.6a1 1 0 0 0 .9-1.5L18 11.6V8a6 6 0 0 0-6-6Zm0 20a3 3 0 0 0 2.8-2h-5.6A3 3 0 0 0 12 22Z"/></svg>';
    d.setAttribute('role', 'img');
    d.setAttribute('aria-label', n === 1 ? 'יש שינוי קרוב בלוח אחד' : 'יש שינוי קרוב ב-' + n + ' לוחות');
    btn.appendChild(d);
  }
  /* ---------- העדפות בחשבון: העיר שלי (נבחרת בשלב 1), והצורה, העיצוב ושפת הלוח ללוח חדש ---------- */
  /* האפשרויות של הלו"ז והמצגת שנשמרות כהעדפה (שלמה 30.11: "גם ההעדפות של עריכת הלו"ז") — רק הגדרות, לא תוכן של לוח מסוים:
     בלי טקסטים שנערכו, תמונות, תאריכים שנבחרו, סדר ידני של קווים, רוחב עמודות ומעברי עמוד */
  var PREF_KEYS = ['form', 'look', 'blang', 'tv', 'tall', 'tt', 'ttc', 'ttper', 'tord', 'zm', 'rc', 'a4full',
    'bclr', 'btal', 'bt1', 'bord', 'bk', 'bsub', 'bops', 'btypes', 'bthide', 'bltr', 'bflat', 'bcols', 'bx2', 'bsplit',
    'bop', 'bend', 'bdense', 'bstop', 'bpages', 'bwk'];
  function edPrefs(ed) {
    var o = {};
    PREF_KEYS.forEach(function (k) { if (ed && ed[k] !== undefined && ed[k] !== null && ed[k] !== '') o[k] = JSON.parse(JSON.stringify(ed[k])); });
    return Object.keys(o).length ? o : null;
  }
  function prefs() { return K.meta().lc || {}; }
  function setPrefs(p) { var o = {}; Object.keys(p).forEach(function (k) { if (p[k]) o[k] = p[k]; }); return K.setMeta({ lc: o }); }
  function myPlace() { var p = prefs(); return p.place || (p.city ? { k: 'c', n: p.city, c: p.city } : null); }
  function placeTxt(pp) { return pp ? pp.n + (pp.k !== 'c' && pp.c && pp.c !== pp.n ? ', ' + pp.c : '') : ''; }
  // שומר בלי לאבד את שאר ההעדפות
  function setPref(k, v) { var o = {}, p = prefs(); Object.keys(p).forEach(function (x) { o[x] = p[x]; }); o[k] = v; if (k === 'place') o.city = undefined; return setPrefs(o); }
  A.signedIn = function () { return !!K.user(); };
  A.myPlace = myPlace;
  A.starPlace = function (pp) { var cur = myPlace(), same = cur && cur.k === pp.k && cur.n === pp.n && (cur.c || '') === (pp.c || ''); return setPref('place', same ? undefined : pp).catch(function () {}); };
  A.prefsOf = function () { var p = prefs(); return p.ed || (p.form || p.look || p.blang ? { form: p.form, look: p.look, blang: p.blang } : null); };
  function prefsHtml() {
    var p = prefs(), cs = (A.cityNames && A.cityNames()) || [], has = !!A.prefsOf();
    return '<details class="acct-pf"' + (askPf ? ' open' : '') + '><summary>ההעדפות שלי</summary>' +
      '<p class="acct-s">📍 המקום שלי: <b dir="auto">' + E(placeTxt(myPlace()) || 'לא נבחר') + '</b>' + (myPlace() ? ' <button type="button" class="lnk" data-acct="pl-clear">ניקוי</button>' : '') + '</p>' +
      '<p class="acct-s">בוחרים בשלב "איזה קו?": מחפשים עיר, שכונה או רחוב, פותחים אותו ולוחצים ☆ המקום שלי. כשנכנסים — הוא נבחר לבד.</p>' +
      '<p class="acct-s">⚙️ העדפות הלוח (צורה, עיצוב, סדר הקווים, עמודות, ×2 ועוד) ללוח חדש: <b>' + (has ? 'נשמרו' : 'לא נבחרו') + '</b></p>' +
      '<div class="acct-row">' + (canSave() ? '<button type="button" class="btn2" data-acct="pf-take"' + (busy ? ' disabled' : '') + '>שמירת האפשרויות של הלוח הזה</button>' : '') +
      (has ? '<button type="button" class="lnk" data-acct="pf-clear">ניקוי</button>' : '') + '</div>' +
      '<p class="acct-s">או: בוחרים את כל האפשרויות בלוח לדוגמה, ב<a class="lnk" href="?prefs=1">עריכת העדפות הלוח</a>.</p></details>';
  }
  var askPf = false;

  /* ---------- החלון ---------- */
  function errText(e) {
    var m = String(e && e.message || e || '');
    if (/too many boards/.test(m)) return 'אפשר לשמור עד 50 לוחות. מחקו לוח ישן ונסו שוב';
    if (/lc_boards|relation|schema cache|bucket/i.test(m)) return 'השמירה בחשבון עוד לא פעילה באתר. נסו שוב מאוחר יותר';
    return m || 'שגיאה';
  }
  function run(f, after) {
    if (busy) return; busy = true; msg = ''; draw();
    Promise.resolve().then(f).then(function () { return after ? after() : null; })
      .catch(function (e) { msg = errText(e); })
      .then(function () { busy = false; draw(); });
  }
  function draw() {
    if (!body) return;
    var u = K.user(), h = '';
    if (!u) {
      h += '<p class="acct-p">שומרים לוח — הקווים, העיצוב והתמונות — בחשבון, ופותחים אותו מכל מחשב או טלפון עם הלו״ז העדכני.</p>' +
        '<form class="acct-f" id="acct-f" autocomplete="on">' +
        '<label>שם משתמש<input id="acct-u" name="username" autocomplete="username" dir="auto" required minlength="2" maxlength="16" spellcheck="false" autocapitalize="none"></label>' +
        '<label>סיסמה<input id="acct-p" name="password" type="password" autocomplete="current-password" dir="ltr" required minlength="6"></label>' +
        '<div class="acct-row"><button type="submit" class="btn" data-acct="in"' + (busy ? ' disabled' : '') + '>כניסה</button>' +
        '<button type="button" class="btn2" data-acct="up"' + (busy ? ' disabled' : '') + '>הרשמה</button></div>' +
        (K.GOOGLE ? '<button type="button" class="btn2 acct-g" data-acct="google"' + (busy ? ' disabled' : '') + '>כניסה עם Google</button>' : '') +
        '</form><p class="acct-s">שם משתמש: 2–16 תווים, בעברית או באנגלית. בלי מייל ובלי פרטים אישיים. חשבון אחד לכל האתר של הקו הבוחן.</p>';
    } else {
      h += '<p class="acct-who">מחוברים בתור <b dir="auto">' + E(K.name()) + '</b> · <a class="lnk" href="../account/">האזור האישי</a> · <button type="button" class="lnk" data-acct="out">יציאה</button></p>';
      h += prefsHtml();
      h += '<p class="acct-s acct-bell"><span aria-hidden="true">🔔</span> התראות: לא צריך להירשם. כל לוח שמור נבדק לבד, וכשיש שינוי קרוב בקווים שלו מופיע פעמון על הכפתור "הלוחות שלי" ושורה צהובה ליד הלוח.</p>';
      if (canSave()) h += '<form class="acct-save" id="acct-save"><label>שם ללוח הזה<input id="acct-n" maxlength="80" required value="' + E(dflt()) + '"></label>' +
        '<button type="submit" class="btn"' + (busy ? ' disabled' : '') + '>שמירה כלוח חדש</button></form>';
      else h += '<p class="acct-s">כדי לשמור לוח — בונים אותו (בוחרים קווים ועוברים לשלב "המצגת"), ופותחים כאן.</p>';
      if (list === null) h += '<p class="acct-s">טוען את הלוחות…</p>';
      else if (!list.length) h += '<p class="acct-s">עוד אין לוחות שמורים.</p>';
      else h += '<ul class="acct-l">' + list.map(function (b) {
        var conf = ask && ask.id === b.id;
        return '<li><div class="acct-bn"><b dir="auto">' + E(b.name) + '</b><small>עודכן ' + E(when(b.updated_at)) + '</small></div>' + newsHtml(b) +
          (conf && ask.k === 'del' ? '<div class="acct-row"><span>למחוק את הלוח?</span><button type="button" class="btn danger" data-acct="del-yes" data-id="' + b.id + '">מחיקה</button><button type="button" class="lnk" data-acct="no">ביטול</button></div>'
            : conf && ask.k === 'ren' ? '<form class="acct-row" data-acct-ren="' + b.id + '"><input maxlength="80" required value="' + E(b.name) + '" aria-label="שם חדש ללוח"><button type="submit" class="btn">שמירה</button><button type="button" class="lnk" data-acct="no">ביטול</button></form>'
            : '<div class="acct-row"><button type="button" class="btn" data-acct="open" data-id="' + b.id + '"' + (busy ? ' disabled' : '') + '>פתיחה</button>' +
              (canSave() ? '<button type="button" class="btn2" data-acct="over" data-id="' + b.id + '"' + (busy ? ' disabled' : '') + ' title="שומר בלוח הזה את מה שעל המסך עכשיו">עדכון מהמסך</button>' : '') +
              '<button type="button" class="lnk" data-acct="ren" data-id="' + b.id + '">שינוי שם</button><button type="button" class="lnk" data-acct="del" data-id="' + b.id + '">מחיקה</button></div>') + '</li>';
      }).join('') + '</ul>';
    }
    if (busy) h += '<p class="acct-s" role="status">רגע…</p>';
    h += '<p class="acct-err" role="alert">' + E(msg) + '</p>';
    body.innerHTML = h;
  }
  function make() {
    if (dlg) return;
    dlg = document.createElement('dialog');
    dlg.className = 'acctdlg noprint'; dlg.setAttribute('aria-labelledby', 'acct-h');
    dlg.innerHTML = '<div class="acct-h"><h2 id="acct-h">הלוחות שלי</h2><button type="button" class="acct-x" data-acct="close" aria-label="סגירה">×</button></div><div class="acct-b" id="acct-b"></div>';
    document.body.appendChild(dlg);
    body = dlg.querySelector('#acct-b');
    dlg.addEventListener('click', function (ev) {
      if (ev.target === dlg) { dlg.close(); return; }
      var b = ev.target.closest('[data-acct]'); if (!b) return;
      var k = b.getAttribute('data-acct'), id = b.getAttribute('data-id');
      var uf = function () { return [(dlg.querySelector('#acct-u') || {}).value || '', (dlg.querySelector('#acct-p') || {}).value || '']; };
      if (k === 'close') dlg.close();
      else if (k === 'up') {
        var v = uf(), un = v[0].trim().toLowerCase();
        if (!K.userOk(un)) { msg = 'שם משתמש: 2–16 תווים — אותיות בעברית או באנגלית, ספרות ורווח'; draw(); return; }
        if (v[1].length < 6) { msg = 'הסיסמה קצרה מדי — לפחות 6 תווים'; draw(); return; }
        run(function () { return K.signUp(un, v[1]).then(function (r) { if (r === 'confirm') msg = 'נרשמתם. אפשר להיכנס עכשיו עם שם המשתמש והסיסמה'; }); }, load);
      }
      else if (k === 'google') run(function () { return K.google(); });
      else if (k === 'out') run(function () { return K.signOut(); }, function () { list = null; });
      else if (k === 'open') run(function () { return open(id); });
      else if (k === 'over') run(function () { var x = list.filter(function (y) { return y.id === id; })[0]; return save(id, x ? x.name : dflt()); }, load);
      else if (k === 'del') { ask = { id: id, k: 'del' }; draw(); }
      else if (k === 'ren') { ask = { id: id, k: 'ren' }; draw(); var i = dlg.querySelector('[data-acct-ren] input'); if (i) i.focus(); }
      else if (k === 'no') { ask = null; draw(); }
      else if (k === 'pf-take') { askPf = true; run(function () { return setPref('ed', edPrefs(A.edits) || undefined); }); }
      else if (k === 'pf-clear') { askPf = true; run(function () { var p = prefs(), o = {}; Object.keys(p).forEach(function (x) { if (x === 'city' || x === 'place') o[x] = p[x]; }); return setPrefs(o); }); }
      else if (k === 'pl-clear') { askPf = true; run(function () { return setPref('place', undefined); }); }
      else if (k === 'del-yes') { ask = null; run(function () { return del(id); }, load); }
    });
    dlg.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var f = ev.target;
      if (f.id === 'acct-f') {
        var un = (dlg.querySelector('#acct-u').value || '').trim().toLowerCase(), pw = dlg.querySelector('#acct-p').value || '';
        run(function () { return K.signIn(un, pw); }, load);
      } else if (f.id === 'acct-save') {
        var nm = (dlg.querySelector('#acct-n').value || '').trim(); if (!nm) return;
        run(function () { return save(null, nm); }, load);
      } else if (f.id === 'acct-city') {
        var c = (dlg.querySelector('#acct-c').value || '').trim(), pp = prefs(); askPf = true;
        run(function () { return setPrefs({ city: c, ed: pp.ed, form: pp.form, look: pp.look, blang: pp.blang }); }, function () { if (c && A.pickCity) A.pickCity(c); });
      } else if (f.hasAttribute('data-acct-ren')) {
        var rid = f.getAttribute('data-acct-ren'), rn = (f.querySelector('input').value || '').trim(); if (!rn) return;
        ask = null; run(function () { return rename(rid, rn); }, load);
      }
    });
  }
  btn.addEventListener('click', function () {
    make(); msg = ''; ask = null; draw();
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    run(function () { return K.client().then(function () { return K.user() ? load() : null; }); });
  });
  var lastUid = null;
  K.on(function (u) {
    btn.classList.toggle('on', !!u); btn.setAttribute('title', u ? 'מחוברים בתור ' + K.name() : 'שמירת לוחות בחשבון');
    A.prefs = u ? A.prefsOf() : null;
    if (u && u.id !== lastUid) {
      // כניסה (או חיבור שמור): העיר שלי בשלב 1, והלוחות — לתג של "יש שינוי"
      var pp = myPlace(); if (pp && A.pickPlace && !wantPrefs) A.pickPlace(pp);
      load().catch(function () { /* בלי טבלה או בלי רשת — בלי תג */ });
    }
    if (!u) { list = null; badge(); }
    lastUid = u ? u.id : null;
    if (dlg && dlg.open) draw();
  });
  // חזרה מ-Google, או חיבור שמור — מחברים בשקט (בלי לפתוח את החלון). ?acct=1 (הקישור "האזור האישי" בדף הבית) — פותח את החלון
  var wantPrefs = /[?&]prefs=1/.test(location.search);
  var wantOpen = /[?&]acct=1/.test(location.search), wantBoard = (location.search.match(/[?&]board=([\w-]{4,40})/) || [])[1];
  K.ready().then(function () {
    // ?board=<id> — פתיחת לוח מהאזור האישי (account/)
    if (wantPrefs) { prefsMode(); return; }
    if (wantBoard && K.user()) { open(wantBoard).catch(function (e) { make(); btn.click(); msg = errText(e); draw(); }); return; }
    var e = K.takeError && K.takeError();
    if (e || wantOpen) { btn.click(); if (e) { msg = 'הכניסה עם Google לא הושלמה: ' + e; draw(); } }
  });
  /* עריכת העדפות הלוח (שלמה 30.11: "אין מקום לבחור העדפות"): לוח לדוגמה עם כל האפשרויות הרגילות, ופס למעלה —
     כל מה שבוחרים כאן נשמר כהעדפה (רק אפשרויות, PREF_KEYS — לא הטקסטים והקווים של הלוח לדוגמה) */
  function prefsMode() {
    var bar = document.createElement('div');
    bar.className = 'prefbar noprint'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'עריכת העדפות הלוח');
    var nav = document.querySelector('nav.steps');
    if (nav && nav.parentNode) nav.parentNode.insertBefore(bar, nav.nextSibling); else document.body.appendChild(bar);
    var drawBar = function (note) {
      if (!K.user()) { bar.innerHTML = '<b>עריכת העדפות הלוח</b><span>כדי לשמור העדפות צריך להיכנס לחשבון.</span><button type="button" class="btn2" data-pb="in">כניסה</button>'; return; }
      bar.innerHTML = '<b>⚙️ עריכת העדפות הלוח</b><span>' + E(note || 'בוחרים למטה את האפשרויות (צורה, עיצוב, סדר, עמודות ועוד). כל לוח חדש יתחיל איתן.') + '</span>' +
        '<button type="button" class="btn" data-pb="save">' + (note && note.charAt(0) === '✓' ? '✓ נשמר' : 'שמירת ההעדפות') + '</button><a class="lnk" href="../account/">לאזור האישי</a>';
    };
    bar.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-pb]'); if (!b) return;
      if (b.getAttribute('data-pb') === 'in') { btn.click(); return; }
      b.disabled = true;
      setPref('ed', edPrefs(A.edits) || undefined).then(function () { drawBar('✓ נשמר. כל לוח חדש יתחיל עם האפשרויות האלה.'); }, function (e) { drawBar(errText(e)); });
    });
    drawBar();
    K.on(function () { drawBar(); });
    // הלוח לדוגמה מתחיל מההעדפות השמורות
    var tries = 0, apply = function () {
      if (!A.curPages || !A.curPages.length) { if (tries++ < 60) setTimeout(apply, 500); return; }
      var pf = A.prefsOf && A.prefsOf();
      if (pf) { Object.keys(pf).forEach(function (k) { A.edits[k] = JSON.parse(JSON.stringify(pf[k])); }); A.saveEdits(); A.render(A.curPages); }
    };
    apply();
  }
  return { pending: pending };
};
