/* הקו הבוחן באנגלית (שלמה 28.12): מתג "English | עברית" ותרגום של הדף בדפדפן.
   הקוד והדפים נשארים בעברית (המקור). כשבוחרים אנגלית, הסקריפט הזה מתרגם כל טקסט ותכונה בדף
   (placeholder, aria-label, title, alt) — גם מה שנוסף לדף אחר כך (MutationObserver), כמו ב-line-changes/ui-en.js.
   המילונים: i18n/common-en.js (מונחים וחלקים משותפים לכל האתר) ו-i18n/<כלי>-en.js, לפי data-dict בתגית:
     <script src="../i18n/i18n.js" data-dict="bus"></script>   (בראש ה-head, לפני version.js)
   שמות של תחנות, ערים, חברות ויעדים — רק מהתרגומים של משרד התחבורה ב-GTFS (translations.txt), בקובץ
   i18n/names-en.json שנבנה ב-tools/names_en.py. שם בלי תרגום נשאר בעברית.
   ?i18n=debug מסמן באדום כל טקסט בעברית שלא תורגם; KBI18N.missing() מחזיר את הרשימה. */
(function (g) {
  'use strict';
  var KEY = 'kb-lang', lang = 'he', doc = g.document;
  try {
    var q = (/[?&]lang=(en|he)\b/.exec(location.search) || [])[1];
    if (q) { lang = q; localStorage.setItem(KEY, q); } else lang = localStorage.getItem(KEY) === 'en' ? 'en' : 'he';
  } catch (e) { /* בלי אחסון — עברית */ }
  var me = doc && doc.currentScript, base = me && me.src ? me.src.replace(/[^/]*$/, '') : '/i18n/';
  var dicts = ((me && me.getAttribute('data-dict')) || '').split(/\s+/).filter(Boolean);
  // בדף הבית, קו פח והקו המוזהב (#kavpach / #מוזהב) עוד לא מתורגמים — שם הדף נשאר בעברית
  var scopeOut = (me && me.getAttribute('data-skip-hash')) ? new RegExp(me.getAttribute('data-skip-hash')) : null;
  function hashNow() { try { return decodeURIComponent(location.hash || '').replace(/^#/, ''); } catch (e) { return (location.hash || '').replace(/^#/, ''); } }
  var out = !!(scopeOut && scopeOut.test(hashNow()));
  var EN = lang === 'en' && !out;
  var UI = {}, UIP = [], NAMES = null, MISS = {};
  var HE = /[\u0590-\u05FF]/;
  function key(s) { return String(s).replace(/''/g, '"').replace(/[״”“]/g, '"').replace(/׳/g, "'").replace(/\s+/g, ' ').trim(); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  /* שם מ-GTFS באנגלית, או null. יעד "עיר_תחנה" — "City, Stop" כשלשני החלקים יש תרגום */
  function name(s) {
    if (!NAMES || s == null) return null;
    var k = key(s);
    if (own(NAMES, k)) return NAMES[k];
    if (k.indexOf('_') > 0) { var p = k.split('_'), a = name(p[0]), b = name(p.slice(1).join('_')); if (a && b) return a + ', ' + b; }
    // תחנה ועיר כמו בנתוני האתר: "מסוף וולפסון-חולון" → "Wolfson Terminal, Holon" (גם עיר עם מקף: "…-פרדס חנה-כרכור")
    for (var i = k.indexOf('-'); i > 0; i = k.indexOf('-', i + 1)) {
      var st = k.slice(0, i).trim(), ct = k.slice(i + 1).trim();
      if (st && ct && own(NAMES, st) && own(NAMES, ct)) return NAMES[st] + ', ' + NAMES[ct];
    }
    return null;
  }
  // חלק בלי תרגום (שם בלי תרגום ב-GTFS, אשכול) שתבנית עטפה ב-U+2068…U+2069 — נשאר בעברית, ושאר המשפט מתורגם
  var ISO = /\u2068[^\u2069]*\u2069/g;
  var SEP = [' · ', ' – ', ' — ', ' ← ', ' → ', ' | ', ', '];
  function tr(s, sub) {
    var t = String(s), k = t.replace(/\s+/g, ' ').trim();
    if (!k || !HE.test(k)) return null;
    var r = null;
    var kk = key(k);
    if (own(UI, kk)) r = UI[kk];
    if (r == null) r = name(k);
    // התבניות — על הטקסט כמו שהוא, ואם לא — על הטקסט עם גרשיים אחידים (״→" ׳→')
    for (var i = 0, x; r == null && i < UIP.length; i++) {
      if (UIP[i][0].test(k) && (x = k.replace(UIP[i][0], UIP[i][1])) !== k && !HE.test(x.replace(ISO, ''))) r = x;
      else if (kk !== k && UIP[i][0].test(kk) && (x = kk.replace(UIP[i][0], UIP[i][1])) !== kk && !HE.test(x.replace(ISO, ''))) r = x;
    }
    // נקודה מפרידה בקצה ("… ·", "· …") — מתרגמים את מה שבפנים
    if (r == null) { var e = /^(·\s*)?(.*?)(\s*·)?$/.exec(k); if (e && (e[1] || e[3]) && e[2] && HE.test(e[2])) { var y = tr(e[2], 1); if (y != null) r = (e[1] || '') + y.trim() + (e[3] || ''); } }
    // כמה חלקים עם מפריד ביניהם — כל חלק בנפרד, רק כשלכולם יש תרגום
    for (var j = 0; r == null && j < SEP.length; j++) {
      if (k.indexOf(SEP[j]) <= 0) continue;
      var ok = true, ps = k.split(SEP[j]).map(function (p) { if (!HE.test(p)) return p; var y = tr(p, 1); if (y == null) ok = false; return y == null ? p : y.trim(); });
      // חץ בין שני חלקים ("א ← ב"): משמאל-לימין הוא מתהפך, כדי שימשיך להצביע מהמוצא אל היעד
      if (ok) r = ps.join(SEP[j] === ' ← ' ? ' → ' : SEP[j] === ' → ' ? ' ← ' : SEP[j]);
    }
    if (r == null) { if (!sub) MISS[k] = (MISS[k] || 0) + 1; return null; }
    return t.replace(t.trim(), r);
  }
  /* בתוך תבנית: חלק שהוא שם או מונח — מתורגם, ואם אין — כמו שהוא */
  function part(s) { var x = tr(s, 1); return x == null ? s : x.trim(); }
  /* עיצוב שרק הדף באנגלית צריך (למשל חץ "קדימה" שפונה ימינה) — ממילון של כלי: I.css('...') */
  function css2(t) { if (!EN || !doc) return; var st = doc.createElement('style'); st.textContent = t; (doc.head || doc.documentElement).appendChild(st); }
  var I = g.KBI18N = { lang: lang, en: EN, UI: UI, UIP: UIP, add: add, tr: tr, part: part, name: name, set: set, css: css2,
    missing: function () { return Object.keys(MISS).sort(function (a, b) { return MISS[b] - MISS[a]; }); } };
  function add(d) {
    if (d && d.UI) for (var k in d.UI) if (own(d.UI, k)) UI[key(k)] = d.UI[k];
    if (d && d.UIP) Array.prototype.push.apply(UIP, d.UIP);
    if (ready) rerun();
  }
  function set(l) {
    try { localStorage.setItem(KEY, l); } catch (e) { /* בלי אחסון */ }
    var u = new URL(location.href); u.searchParams.set('lang', l); location.replace(u.toString());
  }
  if (!doc) return;

  /* המתג — בכל דף שטוען את הסקריפט, גם בעברית */
  // data-toggle-before="<selector>": המתג נכנס לפני האלמנט הזה (למשל בסרגל העליון של דף הבית); בלי — בפינה העליונה
  var before = me && me.getAttribute('data-toggle-before');
  function toggle() {
    if (out || !doc.body || doc.querySelector('.kb-lang')) return;
    var at = before && doc.querySelector(before);
    if (before && !at) return;
    var b = doc.createElement('button');
    b.type = 'button'; b.className = 'kb-lang' + (at ? ' kb-lang-in' : ''); b.setAttribute('data-noi18n', '');
    b.textContent = lang === 'en' ? 'עברית' : 'English';
    b.lang = lang === 'en' ? 'he' : 'en';
    b.setAttribute('aria-label', lang === 'en' ? 'לעבור לעברית' : 'Switch to English');
    b.onclick = function () { set(lang === 'en' ? 'he' : 'en'); };
    if (at) at.parentNode.insertBefore(b, at); else doc.body.appendChild(b);
  }
  var css = '.kb-lang{position:absolute;top:10px;right:10px;z-index:9999;display:inline-flex;align-items:center;border:1px solid #cbd5e1;background:#fff;color:#0f172a;' +
    'font:700 12.5px/1 "Rubik","Heebo",system-ui,sans-serif;padding:8px 12px;border-radius:999px;cursor:pointer;box-shadow:0 1px 6px rgba(15,23,42,.12)}' +
    '.kb-lang.kb-lang-in{position:static;box-shadow:none;flex:none;height:36px}.kb-lang:hover{border-color:#94a3b8}.kb-lang:focus-visible{outline:2px solid #2563eb;outline-offset:2px}' +
    'html.kb-dark .kb-lang{background:#1e293b;color:#e2e8f0;border-color:#334155}@media print{.kb-lang{display:none}}' +
    'html.kb-i18n-wait body{opacity:0}' +
    // עיצוב שכתב direction:rtl במפורש — באנגלית הכול משמאל לימין (חוץ מ"מה חדש", שנשאר בעברית)
    'html[data-kb-lang="en"] body,html[data-kb-lang="en"] body *:not(#kb-ver-card):not(#kb-ver-card *){direction:ltr}' +
    'html.kb-i18n-debug .kb-i18n-miss{outline:2px solid #dc2626!important;outline-offset:1px}';
  doc.write ? doc.write('<style>' + css + '</style>') : 0;
  function onBody(f) { if (doc.body) f(); else doc.addEventListener('DOMContentLoaded', f); }
  onBody(function () {
    toggle();
    // דף שבונה את עצמו מחדש (React) עלול להוריד את המתג — מחזירים אותו
    var t = 0; new MutationObserver(function () { if (!t) t = setTimeout(function () { t = 0; toggle(); }, 200); }).observe(doc.body, { childList: true, subtree: true });
  });
  if (scopeOut) g.addEventListener('hashchange', function () { if (lang === 'en' && scopeOut.test(hashNow()) !== out) location.reload(); });
  if (!EN) return;

  var root = doc.documentElement;
  root.lang = 'en'; root.dir = 'ltr'; root.setAttribute('data-kb-lang', 'en');
  root.className += ' kb-i18n-wait';
  var DBG = /[?&]i18n=debug\b/.test(location.search);
  if (DBG) root.className += ' kb-i18n-debug';
  // המילונים — נטענים לפני שהדף ממשיך (באותו סדר): המשותף ואז של הכלי
  var v = (me && me.getAttribute('data-v')) || '';
  ['common'].concat(dicts).forEach(function (d) { doc.write('<script src="' + base + d + '-en.js' + (v ? '?v=' + v : '') + '"><\/script>'); });

  var SKIP = 'script,style,textarea,[data-noi18n],[translate="no"],.notranslate,#kb-ver-card';
  function skip(el) { return !el || (el.closest ? !!el.closest(SKIP) : false); }
  var SKIPA = SKIP.replace('textarea,', '');
  function skipAttr(el) { return !el || (el.closest ? !!el.closest(SKIPA) : false); }
  var ATTR = ['placeholder', 'aria-label', 'title', 'alt', 'label'];
  var DONE = new WeakMap();
  var ORIG = new WeakMap();
  // חץ "קדימה" בטקסט בלי עברית ("77 ← 70", "08:10 ← 08:40"): באנגלית קדימה זה ימינה
  var ARROW = /(^|\s)←(\s|$)/g;
  function text(x) {
    var p = x.parentElement;
    if (skip(p) || DONE.get(x) === x.nodeValue) return;
    var v = x.nodeValue;
    if (!HE.test(v)) { if (v.indexOf('←') >= 0 && ARROW.test(v)) { ARROW.lastIndex = 0; var a = v.replace(ARROW, '$1→$2'); x.nodeValue = a; DONE.set(x, a); } ARROW.lastIndex = 0; return; }
    var t = tr(v);
    if (t != null && t !== v) { x.nodeValue = t; DONE.set(x, t); if (t.indexOf('\u2068') >= 0) ORIG.set(x, v); if (DBG && p) p.classList.remove('kb-i18n-miss'); }
    else if (DBG && p && HE.test(x.nodeValue)) p.classList.add('kb-i18n-miss');
  }
  function attr(el, a) {
    var val = el.getAttribute(a), d = DONE.get(el);
    if (!val || (d && d[a] === val)) return;
    var t = tr(val);
    if (t != null && t !== val) { el.setAttribute(a, t); if (!d) DONE.set(el, (d = {})); d[a] = t; }
  }
  function run(n) {
    if (!n) return;
    if (n.nodeType === 3) return text(n);
    if (n.nodeType !== 1) return;
    if (skip(n)) { if (!skipAttr(n)) ATTR.forEach(function (at) { attr(n, at); }); return; }
    var els = [n].concat(Array.prototype.slice.call(n.querySelectorAll('[placeholder],[aria-label],[title],[alt],optgroup[label]')));
    // התוכן של textarea הוא מה שהמשתמש כתב — לא מתרגמים; ה-placeholder שלו כן
    els.forEach(function (el) { if (!skipAttr(el)) ATTR.forEach(function (a) { attr(el, a); }); });
    var w = doc.createTreeWalker(n, 4, null), x, list = [];
    while ((x = w.nextNode())) list.push(x);
    list.forEach(text);
  }
  function title() { var t = tr(doc.title); if (t) doc.title = t; }
  var ready = false;
  function rerun() { run(doc.body); title(); }
  // מתרגמים כבר בזמן שהדף נבנה, כדי שלא יופיע עברית לרגע
  new MutationObserver(function (ms) {
    ms.forEach(function (m) {
      if (m.type === 'characterData' || m.type === 'attributes') run(m.target);
      else for (var i = 0; i < m.addedNodes.length; i++) run(m.addedNodes[i]);
    });
  }).observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR });
  function show() { root.className = root.className.replace(/\s*kb-i18n-wait/g, ''); }
  setTimeout(show, 1500);   // גם אם משהו נכשל — לא משאירים דף ריק
  doc.addEventListener('DOMContentLoaded', function () { ready = true; rerun(); show(); });
  // השמות מ-GTFS (בערך 0.5MB) — אחרי שהדף עלה; אז עוברים על הדף שוב
  fetch(base + 'names-en.json' + (v ? '?v=' + v : '')).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
    if (!j) return; NAMES = {}; for (var k in j) if (own(j, k)) NAMES[key(k)] = j[k];
    for (var m in MISS) delete MISS[m];
    if (!doc.body) return;
    // מה שתורגם לפני שהשמות הגיעו, עם שם שנשאר בעברית — מתרגמים שוב מהטקסט המקורי
    var w = doc.createTreeWalker(doc.body, 4, null), n2, again = [];
    while ((n2 = w.nextNode())) if (ORIG.has(n2) && DONE.get(n2) === n2.nodeValue) again.push(n2);
    again.forEach(function (x2) { var t2 = tr(ORIG.get(x2)); if (t2 != null) { x2.nodeValue = t2; DONE.set(x2, t2); if (t2.indexOf('\u2068') < 0) ORIG.delete(x2); } });
    rerun();
  }).catch(function () { /* בלי שמות — נשארים בעברית */ });
  if (DBG) g.addEventListener('load', function () { setTimeout(function () { console.log('[i18n] missing:', I.missing()); }, 3000); });
})(typeof window !== 'undefined' ? window : this);
