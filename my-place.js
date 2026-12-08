/* העיר שלי (שלמה 08.12): המקום שנבחר באזור האישי / במצגת לשינוי בקו ("☆ המקום שלי", user_metadata.lc.place).
   נקרא מ-kb.auth בלי לטעון את ספריית החשבון. כלי שמציג רשימת ערים או תחנות שם אותה ראשונה.
   מחזיר את שם העיר כמו ב-GTFS ("קרית מלאכי"), או "" כשלא נבחר מקום. */
(function () {
  window.KBMyCity = function () {
    try {
      var s = JSON.parse(localStorage.getItem("kb.auth") || "null"), u = s && (s.user || (s.currentSession && s.currentSession.user));
      var l = u && u.user_metadata && u.user_metadata.lc, p = l && l.place;
      return (p && (p.k === "c" ? p.n : p.c)) || (l && l.city) || "";
    } catch (e) { return ""; }
  };
})();
