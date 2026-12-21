/* האזור האישי — האפשרויות של הקו המוזהב (ראו genPanel ב-account-page.js).
   הכלי קורא אותן ב-kavpach/src/07-golden.jsx (kbTp / kbTpNew). מפתחות score.* = הניקוד (GOLD_DEFAULTS) — השינוי כאן גובר פעם אחת על מה שנשמר בכלי. */
window.KBPanels = window.KBPanels || {};
(function () {
  var DISTRICTS = ['י-ם', 'מרכז', 'גולן גליל ועמקים', 'מטרופולין חיפה', 'הדרום', 'גוש דן', 'בין מחוזי', 'מזרח ירושלים'];
  var CATS = ['אזורי', 'בינעירוני ארוך', 'בינעירוני קצר', 'עירוני תדירות גבוהה', 'עירוני תדירות נמוכה', 'לילה', 'קווים מזינים'];
  var all = function (l, list) { return [['all', l]].concat(list.map(function (x) { return [x, x]; })); };
  var ON = [[true, 'פעיל'], [false, 'כבוי']];
  function comp(key, label, max, hint) {
    return [
      { k: 'score.c.' + key + '.on', l: label, type: 'seg', o: ON, def: true, hint: hint },
      { k: 'score.c.' + key + '.max', l: label + ' · עד', type: 'num', min: 0, max: 100, unit: 'נקודות', def: max }
    ];
  }
  function th(key, which, label, unit, auto, max) {
    return { k: 'score.c.' + key + '.' + which, l: label, type: 'num', min: which === 'zero' ? 0 : 1, max: max, unit: unit, ph: 'אוטו', hint: 'ריק = ' + auto + ' (אוטומטי)' };
  }

  KBPanels.golden = {
    intro: 'הקו המוזהב נפתח לפי מה שבוחרים כאן. מה שמשנים בתוך הכלי נשאר עד הפעם הבאה שמשנים כאן.',
    sections: [
      { t: 'מה מסומן אוטומטית', rows: [
        { k: 'myCity', l: '📍 העיר שלי', type: 'seg', o: [['filter', 'לסנן לפי העיר שלי'], ['none', 'בלי']], def: 'none',
          hint: 'המובילים, הרחבה וכל הנסיעות מסוננים לעיר. בלפי אזור — המחוז שלה ראשון' },
        { k: 'myLines', l: '⭐ הקווים שלי', type: 'seg', o: [['mark', 'להדגיש'], ['none', 'בלי']], def: 'none' },
        { k: 'tab', l: 'לשונית פתיחה', type: 'select', o: [['top', 'המובילים'], ['areas', 'לפי אזור'], ['expand', 'הרחבה'], ['allTrips', 'כל הנסיעות']], def: 'top' }
      ] },
      { t: 'המובילים', rows: [
        { k: 'list', l: 'רשימה', type: 'seg', o: [['main', 'הרשימה הראשית'], ['school', 'קווי תלמידים']], def: 'main' },
        { k: 'sort', l: 'מיון', type: 'select', o: [['score', 'ניקוד מוזהב'], ['riders', 'ממוצע נוסעים'], ['cost', 'עלות לנוסע'], ['km', 'ק"מ שבועי']], def: 'score' },
        { k: 'district', l: 'מחוז', type: 'select', o: all('כל המחוזות', DISTRICTS), def: 'all' },
        { k: 'category', l: 'קטגוריה', type: 'select', o: all('כל הקטגוריות', CATS), def: 'all', hint: 'ברשימה הראשית בלבד' },
        { k: 'minRiders', l: 'ממוצע נוסעים מ-', type: 'num', min: 0, max: 500, ph: 'הכל' },
        { k: 'minPeak', l: 'עומס שיא מ-', type: 'num', min: 0, max: 300, ph: 'הכל' },
        { k: 'minTrips', l: 'נסיעות בשבוע מ-', type: 'num', min: 0, max: 5000, ph: 'הכל' },
        { k: 'maxCost', l: 'עלות לנוסע עד', type: 'num', min: 1, max: 500, unit: '% מהממוצע', ph: 'הכל' }
      ] },
      { t: 'כל הנסיעות', rows: [
        { k: 'crowded', l: 'רק נסיעות עמוסות', type: 'bool', def: false }
      ] },
      { t: 'ניקוד הקו המוזהב · רכיבים', note: 'הציון מנורמל ל-100 לפי הרכיבים הפעילים. ספי הנוסעים האוטומטיים לפי קיבולת הרכב.', rows: [].concat(
        comp('highTrips', 'נסיעות בביקוש גבוה', 20),
        comp('efficientKm', 'יעילות ק"מ', 15),
        comp('cost', 'עלות לנוסע', 20),
        [th('cost', 'full', 'עלות · מלוא הנקודות עד', '% מהממוצע', '50', 99)],
        comp('avgRiders', 'ממוצע נוסעים', 15),
        [th('avgRiders', 'full', 'ממוצע · מלוא הנקודות מ-', 'נוסעים', '100', 500), th('avgRiders', 'zero', 'ממוצע · אפס עד', 'נוסעים', '25', 500)],
        comp('peak', 'עומס שיא', 10),
        [th('peak', 'full', 'שיא · מלוא הנקודות מ-', 'נוסעים', '55', 300), th('peak', 'zero', 'שיא · אפס עד', 'נוסעים', '25', 300)],
        comp('volume', 'נפח שבועי', 20),
        [th('volume', 'full', 'נפח · מלוא הנקודות מ-', 'נוסעים בשבוע', '60,000', 9999999), th('volume', 'zero', 'נפח · אפס עד', 'נוסעים בשבוע', '2,000', 999999)]
      ) },
      { t: 'ניקוד הקו המוזהב · סף כניסה', note: 'קו שלא עובר את הספים לא נכנס לרשימה בכלל.', rows: [
        { k: 'score.minTrips', l: 'לפחות נסיעות בשבוע', type: 'num', min: 0, max: 5000, def: 30 },
        { k: 'score.entryRiders', l: 'ממוצע נוסעים וגם עומס שיא של לפחות', type: 'num', min: 0, max: 300, unit: 'נוסעים (לפי קיבולת)', def: 25 },
        { k: 'score.minScore', l: 'קו מוזהב = ציון של לפחות', type: 'num', min: 0, max: 100, unit: 'מתוך 100', def: 60 }
      ] }
    ]
  };
})();
