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
  window.KBMyCity = function (tool) {
    var o = window.KBMyCityPref(), v = tool && o.t[tool];
    if (v === "-") return "";
    return v || o.c || o.lc || "";
  };
})();
