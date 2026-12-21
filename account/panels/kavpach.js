/* האזור האישי — האפשרויות של קו פח (ראו genPanel ב-account-page.js).
   הכלי קורא אותן ב-kavpach/src (kbTp / kbTpNew ב-04-helpers-settings.jsx). מפתחות score.* = הניקוד של קו פח (PACH_DEFAULTS),
   dh.* = הניקוד של הנסיעות התפעוליות (DEADHEAD_DEFAULTS) — השינוי כאן גובר פעם אחת על מה שנשמר בכלי. */
window.KBPanels = window.KBPanels || {};
(function () {
  var DISTRICTS = ['י-ם', 'מרכז', 'גולן גליל ועמקים', 'מטרופולין חיפה', 'הדרום', 'גוש דן', 'בין מחוזי', 'מזרח ירושלים'];
  var CATS = ['אזורי', 'בינעירוני ארוך', 'בינעירוני קצר', 'עירוני תדירות גבוהה', 'עירוני תדירות נמוכה', 'לילה', 'קווים מזינים', 'תלמידים'];
  var OPS = ['אגד', 'אגד תעבורה', 'אודליה מוניות בעמ', 'אלקטרה אפיקים', 'אלקטרה אפיקים תחבורה', 'אפיקים', 'אקסטרה', 'אקסטרה ירושלים', 'בית שמש אקספרס',
    'גי.בי.טורס', 'גלים', 'דן', 'דן באר שבע', 'דן בדרום', 'דן נתיבים בעמ', 'דרך אגד עוטף ירושלים', 'יונייטד טורס', 'כבל אקספרס', 'כפיר', 'כרמלית',
    'מוניות מטרו קו', 'מועצה אזורית אילות', 'מועצה אזורית גולן', 'מטרופולין', 'נסיעות ותיירות', 'נתיב אקספרס', 'סופרבוס', 'קווים', 'ש.א.מ', 'תבל', 'תנופה'];
  var all = function (l, list) { return [['all', l]].concat(list.map(function (x) { return [x, x]; })); };
  var ON = [[true, 'פעיל'], [false, 'כבוי']];
  // רכיב ניקוד: שורת פעיל/כבוי ושורת "עד כמה נקודות"
  function comp(pre, key, label, max, hint) {
    return [
      { k: pre + 'c.' + key + '.on', l: label, type: 'seg', o: ON, def: true, hint: hint },
      { k: pre + 'c.' + key + '.max', l: label + ' · עד', type: 'num', min: 0, max: 100, unit: 'נקודות', def: max }
    ];
  }
  function prot(key, label, def) { return { k: 'score.p.' + key, l: label, type: 'num', min: 0, max: 100, unit: 'נקודות', def: def }; }

  KBPanels.kavpach = {
    intro: 'קו פח נפתח לפי מה שבוחרים כאן. מה שמשנים בתוך הכלי נשאר עד הפעם הבאה שמשנים כאן.',
    sections: [
      { t: 'מה מסומן אוטומטית', rows: [
        { k: 'myCity', l: '📍 העיר שלי', type: 'seg', o: [['filter', 'לסנן לפי העיר שלי'], ['none', 'בלי']], def: 'none',
          hint: 'בכל הלשוניות: קווים מיותרים, לפי אזור, כל הנסיעות, נסיעות תפעוליות והסימולטור' },
        { k: 'myLines', l: '⭐ הקווים שלי', type: 'seg', o: [['mark', 'להדגיש'], ['only', 'רק הקווים שלי'], ['none', 'בלי']], def: 'none',
          hint: '"רק הקווים שלי" — ברשימת הקווים המיותרים, גם אם הקו יעיל' },
        { k: 'tab', l: 'לשונית פתיחה', type: 'select', o: [['redundant', 'קווים מיותרים'], ['areas', 'לפי אזור'], ['allTrips', 'כל הנסיעות'], ['deadhead', 'נסיעות תפעוליות'], ['simulator', 'הסימולטור']], def: 'redundant' }
      ] },
      { t: 'קווים מיותרים', rows: [
        { k: 'sort', l: 'מיון', type: 'select', o: [['score', 'אי-יעילות'], ['wastedKm', 'ק"מ מבוזבז'], ['cost', 'עלות לנוסע'], ['count', 'כמות נסיעות']], def: 'score' },
        { k: 'operator', l: 'חברה מפעילה', type: 'select', o: all('כל החברות', OPS), def: 'all' },
        { k: 'district', l: 'מחוז', type: 'select', o: all('כל המחוזות', DISTRICTS), def: 'all' },
        { k: 'category', l: 'קטגוריה', type: 'select', o: all('כל הקטגוריות', CATS), def: 'all' },
        { k: 'band', l: 'רמת ציון', type: 'select', o: [['all', 'הכל'], [80, 'חמור · 80+'], [65, 'לא יעיל · 65–79'], [45, 'טעון בדיקה · 45–64'], [25, 'סטייה קלה · 25–44']], def: 'all' },
        { k: 'minScore', l: 'ציון מ-', type: 'num', min: 0, max: 100, ph: 'הכל' },
        { k: 'minWasted', l: 'ק"מ מבוזבז בשבוע מ-', type: 'num', min: 0, max: 99999, ph: 'הכל' },
        { k: 'maxRiders', l: 'ממוצע נוסעים עד', type: 'num', min: 0, max: 500, ph: 'הכל' },
        { k: 'minTrips', l: 'נסיעות בשבוע מ-', type: 'num', min: 0, max: 5000, ph: 'הכל' },
        { k: 'allOfOp', l: 'כשבוחרים חברה או קו — גם קווים יעילים', type: 'bool', def: true }
      ] },
      { t: 'ניקוד קו פח · רכיבים', note: 'הציון מנורמל ל-100 לפי הרכיבים הפעילים.', rows: [].concat(
        comp('score.', 'lowTrips', 'נסיעות שפל', 30),
        comp('score.', 'wastedKm', 'קילומטר מבוזבז', 20),
        comp('score.', 'cost', 'עלות תפעולית לנוסע', 20),
        comp('score.', 'riders', 'ממוצע נוסעים ועומס שיא', 30),
        [{ k: 'score.c.riders.low', l: 'קו ריק = ממוצע מתחת ל-', type: 'num', min: 1, max: 300, unit: 'נוסעים', ph: 'אוטו', hint: 'ריק = 60% מסף הקטגוריה, לפי קיבולת הרכב' },
         { k: 'score.c.riders.peak', l: 'שיא נמוך = מתחת ל-', type: 'num', min: 1, max: 300, unit: 'נוסעים', ph: 'אוטו', hint: 'ריק = 15 (לפי קיבולת הרכב)' }],
        comp('score.', 'deadhead', 'נסיעה תפעולית במסווה', 10),
        [{ k: 'score.minScore', l: 'קו פח = ציון של לפחות', type: 'num', min: 0, max: 100, unit: 'מתוך 100', def: 25 }]
      ) },
      { t: 'ניקוד קו פח · הגנות', note: 'נקודות שיורדות מהציון. 0 = בלי ההגנה.', rows: [
        prot('exclusive', 'תחנות ייחודיות', 15), prot('train', 'מותאם רכבת', 10), prot('school', 'תלמידים בשעות בי"ס', 10),
        { k: 'score.p.prebook', l: 'קווים לאילת (הזמנה מראש)', type: 'seg', o: [[20, 'פעיל'], [0, 'כבוי']], def: 20, hint: 'בלי הרכיבים שנשענים על ספירת הנוסעים' },
        prot('weekend', 'קו סופ"ש', 10), prot('newLine', 'קו חדש בהרצה', 10), prot('reduced', 'כבר צומצם', 10), prot('noAlt', 'אין חפיפת תחנות משמעותית', 10)
      ] },
      { t: 'לפי אזור', rows: [
        { k: 'areaBy', l: 'לפי', type: 'seg', o: [['city', 'עיר'], ['district', 'מחוז']], def: 'city' },
        { k: 'areaSort', l: 'מיון', type: 'select', o: [['wastedKm', 'ק"מ מבוזבז'], ['score', 'מדד חומרה'], ['lineCount', 'קווים מיותרים'], ['avgRiders', 'ממוצע נוסעים']], def: 'wastedKm' }
      ] },
      { t: 'כל הנסיעות', rows: [
        { k: 'crowded', l: 'רק נסיעות עמוסות (80%+)', type: 'bool', def: false },
        { k: 'lineType', l: 'סוג', type: 'select', o: [['all', 'הכל'], ['עירוני', 'עירוני'], ['בינעירוני', 'בינעירוני'], ['אזורי', 'אזורי']], def: 'all' }
      ] },
      { t: 'נסיעות תפעוליות', rows: [].concat(
        [{ k: 'dhNear', l: 'רק כשיש קו עמוס באזור', type: 'bool', def: false }],
        comp('dh.', 'obs', 'תצפיות', 40),
        comp('dh.', 'tight', 'צמידות', 20),
        comp('dh.', 'hot', 'קו עמוס באזור', 30),
        comp('dh.', 'crush', 'קו שצריך תגבור', 15),
        comp('dh.', 'empty', 'ריק גם בספירות', 10),
        [{ k: 'dh.p.night', l: 'הגנה: קו לילה', type: 'num', min: 0, max: 100, unit: 'נקודות', def: 10 },
         { k: 'dh.p.weekend', l: 'הגנה: סופ"ש', type: 'num', min: 0, max: 100, unit: 'נקודות', def: 10 },
         { k: 'dh.p.rare', l: 'הגנה: תצפית בודדת', type: 'num', min: 0, max: 100, unit: 'נקודות', def: 10 },
         { k: 'dh.minScore', l: 'ציון מינימלי', type: 'num', min: 0, max: 100, unit: 'מתוך 100', def: 25 }]
      ) },
      { t: 'הסימולטור', rows: [
        { k: 'simMetric', l: 'מדד לניתוח', type: 'seg', o: [['ridership', 'נוסעים בפועל'], ['peakLoad', 'עומס שיא']], def: 'ridership' },
        { k: 'simDays', l: 'ימי פעילות', type: 'chk', o: [['1', 'א'], ['2', 'ב'], ['3', 'ג'], ['4', 'ד'], ['5', 'ה'], ['6', 'ו'], ['7', 'ש']], hint: 'בלי סימון = כל הימים' },
        { k: 'simGap', l: 'מרווח איחוד', type: 'num', min: 1, max: 180, unit: 'דק\'', ph: 'אוטו', hint: 'ריק = לפי סוג הקו' },
        { k: 'simMinTrips', l: 'מינימום נסיעות ביום', type: 'num', min: 0, max: 100, ph: 'אוטו', hint: 'ריק = 3 בקו אזורי' },
        { k: 'simCancel', l: 'סף ביטול: פחות מ-', type: 'num', min: 0, max: 100, unit: 'נוסעים', ph: '5' }
      ] }
    ]
  };
})();
