/* העיר שלי (שלמה 08.12). נבחרת באזור האישי (account/account-page.js): עיר אחת לכל הכלים, ולכל כלי
   אפשר עיר אחרת או "בלי". נשמרת בחשבון (user_metadata.myc) ובדפדפן (kb.myc), כמו כיבוי החגים:
   kb.myc.pin = הבחירה בדפדפן עוד לא נשמרה בחשבון, ולכן היא קובעת. בלי בחירה — "המקום שלי" של המצגת
   לשינוי בקו (user_metadata.lc.place). נקרא מ-kb.auth בלי לטעון את ספריית החשבון.
   myc = { c: "קרית מלאכי", t: { rail: "אשדוד", bus: "-" } } — "-" = בלי עיר בכלי הזה.
   KBMyCity("fleet") מחזיר את שם העיר כמו ב-GTFS, או "" כשאין. כלי מציג אותה ראשונה, ולא במקום שאר הערים. */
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
    return { c: o.c || "", t: o.t || {}, lc: (p && (p.k === "c" ? p.n : p.c)) || (lc && lc.city) || "" };
  };
  window.KBMyCity = function (tool) {
    var o = window.KBMyCityPref(), v = tool && o.t[tool];
    if (v === "-") return "";
    return v || o.c || o.lc || "";
  };
})();
