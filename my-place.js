/* העיר שלי (שלמה 08.12). נבחרת באזור האישי (account/account-page.js): עיר אחת לכל הכלים, ולכל כלי
   אפשר עיר אחרת או "בלי". נשמרת בחשבון (user_metadata.myc) ובדפדפן (kb.myc), כמו כיבוי החגים:
   kb.myc.pin = הבחירה בדפדפן עוד לא נשמרה בחשבון, ולכן היא קובעת. בלי בחירה — "המקום שלי" של המצגת
   לשינוי בקו (user_metadata.lc.place). נקרא מ-kb.auth בלי לטעון את ספריית החשבון.
   myc = { c: "קרית מלאכי", t: { rail: "אשדוד", bus: "-" } } — "-" = בלי עיר בכלי הזה.
   KBMyCity("fleet") מחזיר את שם העיר כמו ב-GTFS, או "" כשאין. כלי מציג אותה ראשונה, ולא במקום שאר הערים.
   myc.cs = כל הערים שלי (הראשונה = c). KBMyCities(tool) — כולן; KBMyLines() — הקווים שלי. */
(function () {
  function meta() {
    try {
      var s = JSON.parse(localStorage.getItem("kb.auth") || "null"), u = s && (s.user || (s.currentSession && s.currentSession.user));
      return (u && u.user_metadata) || null;
    } catch (e) { return null; }
  }
  window.KBMyCityPref = function () {
    var m = meta(), l = null, pin = false;
    try { l = JSON.parse(localStorage.getItem("kb.myc") || "null"); pin = !!localStorage.getItem("kb.myc.pin"); } catch (e) { }
    var o = (pin && l) || (m && m.myc) || l || null;
    if (!o || typeof o !== "object") o = {};
    var lc = m && m.lc, p = lc && lc.place;
    var cs = Array.isArray(o.cs) ? o.cs.filter(Boolean) : (o.c ? [o.c] : []);
    return { c: o.c || cs[0] || "", cs: cs, t: o.t || {}, lc: (p && (p.k === "c" ? p.n : p.c)) || (lc && lc.city) || "" };
  };
  // התווית "📍 העיר שלי" — אותו עיצוב בכל הכלים (KBMyCityTag)
  try {
    var st = document.createElement("style");
    st.textContent = ".kb-mycity{display:inline-block;font:800 11.5px/1.5 Heebo,system-ui,sans-serif;color:#0369a1;background:#e0f2fe;border-radius:999px;padding:0 8px;margin-inline-start:6px;vertical-align:1px;white-space:nowrap}" +
      "html.kb-dark .kb-mycity{background:#0c4a6e;color:#e0f2fe}";
    (document.head || document.documentElement).appendChild(st);
  } catch (e) { }
  window.KBMyCityTag = function () { return '<span class="kb-mycity">📍 העיר שלי</span>'; };
  // כל הערים שלי (שלמה 21.12: "אפשר כמה ערים") — הראשונה היא KBMyCity. עיר אחרת לכלי מסוים — רק היא
  window.KBMyCities = function (tool) {
    var o = window.KBMyCityPref(), v = tool && o.t[tool];
    if (v === "-") return [];
    if (v) return [v];
    return o.cs.length ? o.cs.slice() : (o.lc ? [o.lc] : []);
  };
  /* הקווים שלי (שלמה 21.12) — נבחרים באזור האישי. user_metadata.myl ובדפדפן kb.myl (+ kb.myl.pin, כמו בערים).
     כל קו: { m: מק"ט, n: מספר הקו, o: המפעיל, f: מוצא, t: יעד } */
  window.KBMyLines = function () {
    var m = meta(), l = null, pin = false;
    try { l = JSON.parse(localStorage.getItem("kb.myl") || "null"); pin = !!localStorage.getItem("kb.myl.pin"); } catch (e) { }
    var o = (pin && l) || (m && m.myl) || l || [];
    return Array.isArray(o) ? o.filter(function (x) { return x && x.m; }) : [];
  };
  /* הגדרות של כל כלי (שלמה 21.12) — נבחרות באזור האישי. user_metadata.tp[tool] ובדפדפן kb.tp (+ kb.tp.pin, כמו בערים).
     KBToolPrefs("fleet") → { מפתח: ערך, …, at: זמן השמירה }. מפתח חסר = ברירת המחדל של הכלי. הכלי רק קורא. */
  window.KBToolPrefs = function (tool) {
    var m = meta(), l = null, pin = false;
    try { l = JSON.parse(localStorage.getItem("kb.tp") || "null"); pin = !!localStorage.getItem("kb.tp.pin"); } catch (e) { }
    // A pending write belongs to the account that made it, even on shared devices.
    try {
      var owner = localStorage.getItem("kb.tp.owner"), session = JSON.parse(localStorage.getItem("kb.auth") || "null");
      var u = session && (session.user || (session.currentSession && session.currentSession.user));
      if (owner && (!u || u.id !== owner)) { l = null; pin = false; }
      else if (!owner && u) pin = false;
    } catch (e) { l = null; pin = false; }
    var all = (pin && l) || (m && m.tp) || (!m && l) || {}, o = all && all[tool];
    if (owner && l && l[tool] && (+l[tool].at || 0) > (o && +o.at || 0)) o = l[tool];
    return o && typeof o === "object" && !Array.isArray(o) ? o : {};
  };
  /* לכלי ששומר גם הגדרות משלו בדפדפן: מחזיר את ההגדרות רק אם הן השתנו באזור האישי מאז הפעם הקודמת שהכלי
     החיל אותן, אחרת null. כך שינוי באזור האישי גובר פעם אחת, ושינוי שנעשה אחר כך בתוך הכלי נשאר. */
  window.KBToolPrefsNew = function (tool) {
    var p = window.KBToolPrefs(tool), k = "kb.tp.seen." + tool, seen = 0;
    try { seen = +localStorage.getItem(k) || 0; } catch (e) { }
    if (!p.at || p.at <= seen) return null;
    try { localStorage.setItem(k, String(p.at)); } catch (e) { }
    return p;
  };
  /* לכלי ששומר הגדרות משלו: רק המפתחות שהשתנו באזור האישי מאז הפעם הקודמת שהכלי קרא, { מפתח: ערך חדש }.
     מפתח שנמחק (חזר לברירת המחדל) מגיע עם null — הכלי מחזיר אותו לברירת המחדל שלו. שאר ההגדרות, גם אלה שהמשתמש
     שינה בתוך הכלי, לא נוגעים בהן. אין שינוי → null. */
  window.KBToolPrefsChanged = function (tool) {
    var p = window.KBToolPrefs(tool), k = "kb.tp.applied." + tool, prev = null;
    try { prev = JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { }
    if (!p.at || (prev && prev.at >= p.at)) return null;
    var cur = {}, old = (prev && prev.v) || {}, ch = {}, n = 0;
    Object.keys(p).forEach(function (x) { if (x !== "at") cur[x] = p[x]; });
    Object.keys(cur).concat(Object.keys(old)).forEach(function (x) {
      if (x in ch) return;
      if (JSON.stringify(cur[x]) !== JSON.stringify(old[x])) { ch[x] = x in cur ? cur[x] : null; n++; }
    });
    try { localStorage.setItem(k, JSON.stringify({ at: p.at, v: cur })); } catch (e) { }
    return n ? ch : null;
  };
  window.KBMyCity = function (tool) {
    var o = window.KBMyCityPref(), v = tool && o.t[tool];
    if (v === "-") return "";
    return v || o.c || o.lc || "";
  };
})();
