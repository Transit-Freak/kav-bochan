/* "חזרה לקו הבוחן" — אותו כפתור, באותו מקום (למעלה משמאל), בכל כלי באתר.
   נטען בכל הכלים במקום קישורי-בית שונים בכל אחד (בקשת שלמה 18.09).
   data-home על התג (אופציונלי) קובע לאן חוזרים; ברירת המחדל: התיקייה שמעל. */
(function () {
  try {
    var me = document.currentScript;
    var home = (me && me.getAttribute('data-home')) || '../';
    var st = document.createElement('style');
    st.textContent = '.kb-home{position:absolute;top:10px;left:10px;z-index:9999;display:inline-flex;align-items:center;gap:6px;' +
      'background:#0f172a;color:#fff;text-decoration:none;font:800 12.5px/1 "Rubik","Heebo",system-ui,sans-serif;' +
      'padding:9px 13px;border-radius:999px;box-shadow:0 2px 10px rgba(15,23,42,.25);direction:rtl}' +
      '.kb-home:hover{background:#1e293b}.kb-home:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
      // בטלפון — בשורה משלו בראש הדף, לא מעל הסרגל של הכלי (שם הוא כיסה כפתורים: רציף כפול, התחנה הבאה)
      // (data-place="keep" על התג — הכלי ממקם אותו בעצמו, כמו במפה של איפה האוטובוס נתקע)
      // (body > — רק הכפתור הזה, לא כפתור חזרה שכלי שם בתוך הסרגל שלו, כמו בקו פח; .kb-home×3 — גובר על העיצוב של כל כלי)
      '@media (max-width:760px){body>a.kb-home.kb-home.kb-home:not(.kb-home-keep){position:relative!important;top:auto!important;left:auto!important;right:auto!important;' +
      'display:flex;width:max-content;margin:8px auto 6px 10px!important;z-index:5!important}}' +
      '@media print{.kb-home{display:none}}';
    document.head.appendChild(st);
    var mk = function () {
      if (document.querySelector('.kb-home')) return;
      var a = document.createElement('a');
      a.className = 'kb-home' + (me && me.getAttribute('data-place') === 'keep' ? ' kb-home-keep' : '');
      a.href = home;
      a.textContent = '→ חזרה לקו הבוחן';   // בעברית "חזרה" פונה ימינה (באנגלית — שמאלה, i18n/common-en.js)
      a.setAttribute('aria-label', 'חזרה לעמוד הראשי של הקו הבוחן');
      // החץ בתחילת הטקסט, בצד ימין (גם כשהכלי משנה את כיוון הכפתור); באנגלית המנוע הופך לשמאל-לימין
      if (!(window.KBI18N && window.KBI18N.en)) a.style.direction = 'rtl';
      document.body.insertBefore(a, document.body.firstChild);
    };
    if (document.body) mk(); else document.addEventListener('DOMContentLoaded', mk);
  } catch (e) {}
})();
