/* הקו בזמן באנגלית (i18n/i18n.js, line-history/index.html). המפתח: הטקסט בעברית בדיוק כמו שמוצג ב-line-history/src
   (רווחים מכווצים, בלי רווחים בקצוות). טקסט שמחולק בין כמה צמתים (<b>, קישור) — כל חלק בנפרד, כך שהרצף נקרא נכון.
   טקסט עם מספרים, תאריכים ושמות — תבנית ב-UIP. שמות תחנות, ערים ויעדים — רק מ-GTFS (I.part); בלי תרגום — נשארים
   בעברית בבידוד כיווני (K). גם ההערות שבנתונים (note של כל גרסה, מ-tools/linehistory.py ועוד) מתורגמות בתבניות.
   טקסט חדש או שהשתנה ב-line-history/src — להוסיף כאן את האנגלית. */
(function (I) {
  if (!I) return;
  var HE = /[\u0590-\u05FF]/;
  var P = function (s) { return I.part(s); };
  // שם בלי תרגום (אשכול, רחוב, שכונה, תחנה בלי תרגום ב-GTFS) — נשאר בעברית, בבידוד כיווני (FSI…PDI)
  var K = function (s) { s = String(s == null ? '' : s).trim(); if (!s || !HE.test(s)) return s; var x = I.part(s); return x !== s ? x : '\u2068' + s + '\u2069'; };
  var O = function (s) { var o = I.op ? I.op(s) : I.part(s); return o && o !== s ? o : K(s); };
  // רשימה "א, ב, ג" — כל פריט לבד
  // זוג שמות ("א – ב", "א ← ב"): רק כשלפחות אחד מהם מתורגם — אחרת נשאר כמו שהוא (ונספר כחסר)
  var any = function () { for (var i = 0; i < arguments.length; i++) { var a = String(arguments[i]).trim(); if (!HE.test(a) || P(a) !== a) return true; } return false; };
  var KL = function (s, sep) { sep = sep || ', '; return String(s).split(sep).map(K).join(sep); };
  // תחנה עם מק"ט: "רנה קאסן/שרגאי (6024)"
  var KS = function (s) { var m = /^(.+?) \(([\w:.\-]+)\)$/.exec(String(s).trim()); return m ? K(m[1]) + ' (' + m[2] + ')' : K(s); };
  var KSL = function (s) { return String(s).split(', ').map(KS).join(', '); };
  // ימים: "ימי ראשון" / "ראשון" / "שבת"
  var DAY = { 'ראשון': 'Sunday', 'שני': 'Monday', 'שלישי': 'Tuesday', 'רביעי': 'Wednesday', 'חמישי': 'Thursday', 'שישי': 'Friday', 'שבת': 'Saturday' };
  var DAYS = { 'ימי ראשון': 'Sundays', 'ימי שני': 'Mondays', 'ימי שלישי': 'Tuesdays', 'ימי רביעי': 'Wednesdays', 'ימי חמישי': 'Thursdays',
    'ימי שישי': 'Fridays', 'שבת': 'Saturdays', 'ימי שבת': 'Saturdays', 'ימי חול': 'Weekdays', 'ראשון–חמישי': 'Sunday–Thursday' };
  function dayLbl(s) {
    s = String(s).trim(); if (DAYS[s]) return DAYS[s]; if (DAY[s]) return DAY[s];
    // "ראשון–שלישי וחמישי", "שלישי ורביעי", "ראשון, שלישי וחמישי"
    var ok = true, out = s.split(/( ו|, )/).map(function (x) {
      if (x === ' ו') return ' and '; if (x === ', ') return ', ';
      return x.split('–').map(function (y) { if (DAY[y]) return DAY[y]; if (y.indexOf('ימי ') === 0 && DAYS[y]) return DAYS[y]; ok = false; return y; }).join('–');
    }).join('');
    return ok ? out : null;
  }
  // סוג הרכב והקו (רישוי): "אוטובוס בינעירוני", "מיניבוס עירוני", "אוטובוס מפרקי אזורי"
  var VSZ = { 'אוטובוס': 'bus', 'מיניבוס': 'minibus', 'מידיבוס': 'midibus', 'אוטובוס מפרקי': 'articulated bus', 'מפרקי': 'articulated bus' };
  var VKD = { 'עירוני': 'urban', 'בינעירוני': 'intercity', 'אזורי': 'regional' };
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function veh(s) {
    s = String(s).trim();
    if (s === 'לא מוגדר') return 'not set';
    var m = /^(אוטובוס מפרקי|אוטובוס|מיניבוס|מידיבוס|מפרקי)(?: (עירוני|בינעירוני|אזורי))?$/.exec(s);
    if (!m) { if (VKD[s]) return VKD[s]; return null; }
    return (m[2] ? VKD[m[2]] + ' ' : '') + VSZ[m[1]];
  }
  var LT = { 'עירוני': 'urban', 'בינעירוני': 'intercity', 'אזורי': 'regional', 'סדיר': 'regular', 'תלמידים': 'students', 'לילה': 'night',
    'מזין': 'feeder', 'קווים מזינים': 'feeder lines', 'לא מוגדר': 'not set' };
  var lt = function (s) { s = String(s).trim(); return LT[s] || K(s); };
  // תאריך: "23.09.2026" נשאר; "ב-23.09.2026" → "on 23.09.2026"
  var D = '(\\d{1,2}\\.\\d{1,2}\\.\\d{4}|\\d{1,2}\\.\\d{4}|\\d{4})';
  var R = function (s, f) { return [new RegExp('^' + s + '$'), f]; };
  // יעד בנתונים: "תחנה-עיר<->תחנה-עיר-10"
  function destTxt(s) {
    var m = /^(.*?)(-\d+[#א-ת]?)?$/.exec(String(s).trim()), body = m[1], suf = m[2] || '';
    return body.split('<->').map(K).join(' ↔ ') + (HE.test(suf) ? '\u2068' + suf + '\u2069' : suf);
  }
  // תיאור מסלול של חלופה (describeVariant ב-04-variants.jsx, tools/build_alt_desc.mjs)
  function road(s) {
    s = String(s).trim();
    var m = /^כביש ([\d/]+)$/.exec(s); if (m) return 'Road ' + m[1];
    var x = P(s); if (x !== s) return x;
    m = /^רחוב (.+)$/.exec(s); if (m) { var y = P(m[1]); return (y !== m[1] ? y : K(m[1])) + ' St.'; }
    return K(s);
  }
  function place(s) {
    s = String(s).trim(); var m;
    if ((m = /^שכונת (.+)$/.exec(s))) return 'the ' + K(m[1]) + ' neighborhood';
    if ((m = /^תחנת (.+)$/.exec(s))) return 'the ' + K(m[1]) + ' stop';
    return road(s);
  }
  function altPart(t, multi) {
    t = String(t).trim(); var m;
    if (t === 'מסלול אחר') return 'Different route';
    if (t === 'חלופה ראשית') return 'Main variant';
    if (t === 'בסיס ההשוואה') return 'Comparison base';
    if (t === 'אותו רצף תחנות כמו הראשית') return 'Same stops as the main variant';
    if (t === 'המסלול הרגיל') return 'Regular route';
    if ((m = /^(.+) \((\d+) תחנות\)$/.exec(t))) { var a = altPart(m[1], 1); return a == null ? null : a + ' (' + m[2] + ' stops)'; }
    if ((m = /^מסלול שונה מהראשית$/.exec(t))) return 'Route differs from the main variant';
    if ((m = /^מתחיל ב(.+?) \(לא מ(.+)\)$/.exec(t))) return 'Starts in ' + K(m[1]) + ' (not ' + K(m[2]) + ')';
    if ((m = /^מסתיים ב(.+?) \(לא ב(.+)\)$/.exec(t))) return 'Ends in ' + K(m[1]) + ' (not ' + K(m[2]) + ')';
    if ((m = /^ממשיך ל(.+)$/.exec(t))) return 'Continues to ' + K(m[1]);
    if ((m = /^מתחיל ב(.+)$/.exec(t))) return 'Starts at ' + place(m[1]);
    if ((m = /^מסתיים ב(.+)$/.exec(t))) return 'Ends at ' + place(m[1]);
    if ((m = /^עוצר גם ב(.+)$/.exec(t))) return 'Also stops at ' + m[1].split(' וב').map(place).join(' and ');
    if ((m = /^דרך רחובות (.+)$/.exec(t))) return 'Via ' + m[1].split(', ').map(K).join(', ') + ' streets';
    if ((m = /^דרך שכונות (.+)$/.exec(t))) return 'Via the ' + m[1].split(', ').map(K).join(', ') + ' neighborhoods';
    // "דרך X" לבד יכול להיות גם שם של תחנה ("דרך בן גוריון") — רק כשיש סימן שזה תיאור
    if ((m = /^דרך (.+)$/.exec(t)) && (multi || /^(שכונת|רחוב|תחנת|שדרות|שד'?|כביש|כיכר|סמטת|מחלף|צומת) /.test(m[1]) || P(m[1]) !== m[1])) return 'Via ' + place(m[1]);
    if ((m = /^לא נוסע ב(.+)$/.exec(t))) return 'Does not use ' + road(m[1]);
    if ((m = /^לא עובר בשכונת (.+)$/.exec(t))) return 'Does not pass through the ' + K(m[1]) + ' neighborhood';
    if ((m = /^לא עובר ב(.+)$/.exec(t))) return 'Does not pass through ' + place(m[1]);
    if ((m = /^לא עוצר ב(.+)$/.exec(t))) return 'Does not stop at ' + m[1].split(' ו').map(place).join(' and ');
    if ((m = /^מדלג על (\d+) תחנות$/.exec(t))) return 'Skips ' + m[1] + ' stops';
    if ((m = /^מדלג על (.+)$/.exec(t))) return 'Skips ' + m[1].split(' ו').map(place).join(' and ');
    if ((m = /^ישיר מ(.+?) ל(.+)$/.exec(t))) return 'Direct from ' + K(m[1]) + ' to ' + K(m[2]);
    if ((m = /^ישיר: (.+) ← (.+)$/.exec(t))) return 'Direct: ' + K(m[1]) + ' → ' + K(m[2]);
    // רכבת (railVariantText)
    if ((m = /^מסלול אחר: מ(.+?) ל(.+)$/.exec(t))) return 'Different route: from ' + K(m[1]) + ' to ' + K(m[2]);
    if ((m = /^מתחילה ב(.+)$/.exec(t))) return 'Starts at ' + K(m[1]);
    if ((m = /^מסתיימת ב(.+)$/.exec(t))) return 'Ends at ' + K(m[1]);
    if ((m = /^עוצרת גם (.+)$/.exec(t))) return 'Also stops at ' + railL(m[1]);
    if ((m = /^לא עוצרת (.+)$/.exec(t))) return 'Does not stop at ' + railL(m[1]);
    if ((m = /^מ(.+?) ל(.+)$/.exec(t))) { var a1 = P(m[1]), a2 = P(m[2]); if (a1 !== m[1] && a2 !== m[2]) return 'From ' + a1 + ' to ' + a2; }
    return null;
  }
  // "בתל אביב השלום, בחיפה ובנהריה" (railList)
  function railL(s) {
    return String(s).replace(/ ו(?=ב)/, ', ').split(', ').map(function (x) { return K(x.replace(/^ב/, '')); }).join(', ').replace(/, ([^,]+)$/, ' and $1');
  }
  function altDesc(s) {
    var parts = String(s).split(' · '), out = [];
    for (var i = 0; i < parts.length; i++) {
      var m = /^(\d+) תחנות$/.exec(parts[i]);
      var x = m ? m[1] + ' stops' : altPart(parts[i], parts.length > 1);
      if (x == null) return null; out.push(x);
    }
    return out.join(' · ');
  }

  var UI = {};
  var A = function (o) { for (var k in o) UI[k] = o[k]; };

  /* ---------- 01-core: סוגי האירועים, קטגוריות, תוכניות שלא יצאו לפועל ---------- */
  A({
    'הקו בזמן — היסטוריית מסלולים ותחנות': 'Line History: route and stop history',
    'שינוי תחנות': 'Stop change', 'שינוי קצה המסלול': 'Route end change', 'תיעוד וצילומים': 'Records and snapshots',
    'תיעוד ראשון': 'First record', 'הפעם הראשונה שהקו מופיע בתיעוד, לא בהכרח היום שבו נפתח': 'The first time the line appears in the records, not necessarily the day it opened',
    'צילום מתועד': 'Archived snapshot', 'צילום של הקו מהארכיון; תאריך הצילום אינו מועד שינוי': 'A snapshot of the line from the archive. The snapshot date is not a change date',
    'וריאנט חדש': 'New variant', 'שינוי מסלול': 'Route change', 'תיקון שרטוט': 'Shape fix',
    'הקו על המפה תוקן; התחנות לא השתנו': 'The line on the map was fixed. The stops did not change',
    'הקו הוארך, קוצר או החליף תחנת קצה': 'The line was extended, shortened or changed an end stop',
    'הארכת קו': 'Line extended', 'קיצור קו': 'Line shortened', 'תחנות נוספו': 'Stops added', 'תחנות ירדו': 'Stops removed',
    'אין נסיעות בקובץ': 'No trips in the file', 'הקו רשום בקובץ, אבל בלי אף נסיעה באותו יום': 'The line is listed in the file, but with no trips that day',
    'החלפת מפעיל': 'Operator change', 'שינוי יעד': 'Destination change', 'שינוי מספר': 'Number change',
    'שינוי שם תחנת קצה': 'End stop renamed', 'שינוי סוג הקו': 'Line type change', 'שינוי נגישות': 'Accessibility change',
    'שינוי סוג הרכב': 'Vehicle type change',
    'הקו עבר בין עירוני, אזורי ובינעירוני, או בין סוגים כמו תלמידים, לילה ומזין': 'The line moved between urban, regional and intercity, or between types such as students, night and feeder',
    'בוטל וחזר': 'Cancelled and returned', 'הקו בוטל ואחר כך חזר לפעול': 'The line was cancelled and later ran again',
    'שינוי עלייה/ירידה': 'Boarding/alighting change', 'שינוי רציף': 'Platform change', 'הקו עבר לרציף אחר במסוף': 'The line moved to another platform at the terminal',
    'תוכנן ולא נכנס לפעול': 'Planned, never started', 'פורסם בנתוני משרד התחבורה, וירד לפני שנכנס לפעול': 'Published in Ministry of Transport data, and removed before it started',
    'קו שפורסם ולא נכנס לפעול': 'Line published, never started', 'שינוי תחנות שפורסם ולא נכנס לפעול': 'Stop change published, never started',
    'שינוי שנדחה': 'Postponed change',
    'פורסם, ירד מהרישום ואחר כך פורסם שוב עם אותו מסלול — נדחה ולא בוטל': 'Published, removed from the registry and later published again with the same route: postponed, not cancelled',
    'בוטל': 'Cancelled', 'בוטל — מעל שנה לא חזר': 'Cancelled, not back for over a year', 'בוטל ולא חזר יותר משנה': 'Cancelled and not back for more than a year',
    'שינוי מספר הרכבים באותה נסיעה': 'Change in buses per trip', 'כמה אוטובוסים יוצאים יחד באותה שעה (תגבור)': 'How many buses leave together at the same time (reinforcement)',
    'שינוי לו״ז': 'Timetable change', 'הלו״ז האחרון': 'Last timetable', 'השעות מהיום האחרון שבו הקו פעל': 'The times from the last day the line ran',
    'שינוי זמני': 'Temporary change', 'עבודות, עקיפות ותחנות שבוטלו זמנית, מהודעות משרד התחבורה': 'Works, detours and temporarily cancelled stops, from Ministry of Transport notices',
    // PlanStatus
    'השינוי היה אמור להיכנס ב-': 'The change was due to start on ', 'אבל': 'but', 'ירד מהרישום ופורסם שוב לאותו תאריך': 'was removed from the registry and published again for the same date',
    'נדחה ל-': 'was postponed to ', '(עדיין מתוכנן)': '(still planned)',
    'הווריאנט התחיל בסוף ב-': 'The variant finally started on ', 'באותו מסלול': 'on the same route', 'במסלול שונה': 'on a different route',
    'הווריאנט': 'The variant', 'נסע עד': 'ran until', 'תועד נוסע לאחרונה ב-': 'was last recorded running on ',
    ', תוכנן לחזור ולא חזר עד היום': ', was planned to return and has not returned to date', 'הווריאנט לא נסע מעולם': 'The variant never ran',
    'השינוי נכנס בסוף ב-': 'The change finally started on ', 'השינוי לא נכנס לפעול; מה שנכנס ב-': 'The change never started. What started on ',
    'היה שונה': 'was different', 'השינוי לא נכנס לפעול; הקו עצמו ירד מהרישום ב-': 'The change never started. The line itself was removed from the registry on ',
    'השינוי לא נכנס לפעול עד היום': 'The change has not started to date', ', המסלול נשאר כפי שהיה': ', the route stayed as it was',
    // PlanLines
    'המסלול שתוכנן זהה למסלול שבו נסע קודם': 'The planned route is the same as the route it ran before',
    'רצף התחנות שתוכנן זהה למסלול שנסע — השינוי היה בשרטוט בלבד': 'The planned stop sequence is the same as the route it ran. The change was only in the shape',
    '➕ בתוכנית נוספו:': '➕ Added in the plan:', '➖ בתוכנית ירדו:': '➖ Removed in the plan:', '🗺️ המסלול שתוכנן: מ': '🗺️ Planned route: from ', 'עד': 'to',
    // קטגוריות (CAT_GROUPS, CAT_LABELS)
    'ביטולים': 'Cancellations', 'שינויי מסלול': 'Route changes', 'שינויי תחנות': 'Stop changes', 'תדירות ולוח זמנים': 'Frequency and timetable',
    'רישום ופרטים': 'Registry and details', 'שינויים שלא נכנסו לפעול או נדחו': 'Changes that never started or were postponed', 'שינויים טכניים': 'Technical changes',
    'שינויים זמניים': 'Temporary changes', 'השערות — לפי התחנות, לא מידע רשמי': 'Guesses: by the stops, not official information',
    '🔮 קו ממשיך — השערה: איזה קו החליף אותו': '🔮 Successor line, a guess: which line replaced it',
    'מבוטל — מעל שנה לא חזר': 'Cancelled, not back for over a year', 'מבוטל כרגע — פחות משנה': 'Cancelled now, less than a year', 'בוטל בעבר וחזר לפעול': 'Cancelled in the past and running again',
    'שינוי מסלול (ציור וגם תחנות)': 'Route change (shape and stops)', 'שינוי קצה הקו (הארכה, קיצור או החלפת קצה)': 'Line end change (extended, shortened or new end)',
    'תיקון שרטוט — התחנות לא השתנו': 'Shape fix: the stops did not change', 'הוחלפו תחנות (נוספו וגם ירדו)': 'Stops replaced (added and removed)',
    'רק נוספו תחנות': 'Stops added only', 'רק ירדו תחנות': 'Stops removed only', 'וריאנט חדש ברישום': 'New variant in the registry',
    'שינוי מספר קו': 'Line number change', 'שינוי סוג הקו (למשל רגיל ↔ לפי דרישה)': 'Line type change (for example regular ↔ on demand)',
    'שינוי רציף — הקו עבר לרציף אחר במסוף': 'Platform change: the line moved to another platform at the terminal',
    'שינוי סוג הקו — עירוני / אזורי / בינעירוני, או ייחודיות: תלמידים / לילה / מזין': 'Line type change: urban / regional / intercity, or special: students / night / feeder',
    'תוכנן ולא נכנס לפעול — ירד מהרישום לפני תאריך ההתחלה': 'Planned, never started: removed from the registry before the start date',
    'קו שפורסם ולא נכנס לפעול — ירד מהרישום לפני שהתחיל': 'Line published, never started: removed from the registry before it began',
    'שינוי תחנות שפורסם ולא נכנס לפעול — ירד מהרישום לפני שנכנס': 'Stop change published, never started: removed from the registry before it took effect',
    'שינוי שנדחה — ירד מהרישום ופורסם שוב עם אותו מסלול': 'Postponed change: removed from the registry and published again with the same route',
    'שינוי מספר הרכבים באותה נסיעה (תגבור)': 'Change in buses per trip (reinforcement)', 'שינוי שעות היציאה (לו״ז)': 'Departure time change (timetable)',
    'שינוי זמני — עבודות, עקיפות ותחנות שבוטלו זמנית': 'Temporary change: works, detours and temporarily cancelled stops',
    // סוגי שינוי של תחנה (SKINDS)
    'חדשה': 'New', 'בוטלה': 'Cancelled', 'שינוי שם': 'Renamed', 'הזזת מיקום': 'Moved', 'שינוי עיר': 'City change', 'תחנת יעד לפרסום': 'Published destination stop',
    'שינוי סוג תחנה': 'Stop type change', 'רציף נוסף/בוטל': 'Platform added/removed', 'ברישום 2012': 'In the 2012 registry',
    'לא מוגדר': 'Not set', 'מפרקי': 'Articulated', 'אוטובוס מפרקי': 'Articulated bus', 'קווים מזינים': 'Feeder lines', 'מזין': 'Feeder',
    'שינוי שנמצא בהשוואת שני צילומים זמינים של אותו מק״ט, כיוון וחלופה.': 'A change found by comparing two available snapshots of the same makat, direction and variant.',
    'צילום היסטורי של פרסום משרד התחבורה. מועד התיעוד אינו מועד פתיחת הקו או שינוי המסלול.': 'A historical snapshot of a Ministry of Transport publication. The record date is not when the line opened or the route changed.',
    'לא ניתן לטעון את ערי התחנות': 'Could not load the stop cities', 'חיפוש לפי תחנות בדרך לא נטען.': 'Search by stops along the way did not load.', 'נסו שוב': 'Try again',
    'טוען ערים שבהן הקווים עוצרים בדרך…': 'Loading the cities where lines stop along the way…'
  });

  /* ---------- 02-diff: טבלת לפני/אחרי, מפת ההשוואה ---------- */
  A({
    'כל היציאות שורה-שורה: השעה לפני מול השעה אחרי; שעה שלא השתנתה מוצגת פעם אחת': 'All departures row by row: the time before against the time after. A time that did not change is shown once',
    'לפני': 'Before', 'אחרי': 'After', 'ללא שינוי': 'No change', 'זזה / תגבור השתנה': 'Moved / reinforcement changed', 'ירדה': 'Removed', 'נוספה': 'Added',
    '2× — שני אוטובוסים יחד': '2× = two buses together',
    'מסלול 2012': '2012 route', 'איסוף נוסעים בלבד (בלי הורדה)': 'Pick-up only (no drop-off)', 'הורדת נוסעים בלבד (בלי איסוף)': 'Drop-off only (no pick-up)',
    'לא עוצר לנוסעים': 'Does not stop for passengers',
    'שם עדכני — שם התחנה כפי שהוא רשום היום; השם בתקופה הזו לא ידוע': 'Current name: the stop name as listed today. The name in this period is unknown',
    '🟢 תחנה שנוספה בגרסה זו': '🟢 Stop added in this version', '🔴 תחנה שירדה מהקו בגרסה זו': '🔴 Stop removed from the line in this version',
    'החלפה בין תצוגת כל המסלול לבין התקרבות רק לקטע שבו היה השינוי': 'Switch between the whole route and a zoom on the changed section only',
    '🗺️ כל המסלול': '🗺️ Whole route', '🔍 רק הקטע ששונה': '🔍 Changed section only',
    'ℹ️ באדום התוואי הישן, ובירוק התיקון.': 'ℹ️ Red: the old path. Green: the fix.',
    'ℹ️ נוסף תוואי (ירוק). הישן עבר צמוד לחדש, ולכן אין קטע אדום.': 'ℹ️ A path was added (green). The old one ran right next to the new one, so there is no red section.',
    'ℹ️ בירוק התיקון, ובאדום מה שירד.': 'ℹ️ Green: the fix. Red: what was removed.',
    'ℹ️ ירד תוואי (אדום). החדש עובר צמוד לישן, ולכן אין קטע ירוק.': 'ℹ️ A path was removed (red). The new one runs right next to the old one, so there is no green section.',
    'ℹ️ השרטוטים כמעט זהים; ההבדל קטן מעשרות מטרים.': 'ℹ️ The shapes are almost the same. The difference is less than a few dozen meters.'
  });

  /* ---------- 03-common: שינוי זמני, רשימות מקופלות, הערות לו"ז ---------- */
  A({
    'המפה נטענת…': 'Loading the map…', 'מפה: השינוי הזמני במסלול': 'Map: the temporary route change', 'המסלול הרגיל': 'Regular route', 'הקטע שנסגר': 'Closed section',
    'מסלול חלופי משוער, לפי ההודעה': 'Estimated detour, from the notice', 'תחנה מבוטלת': 'Cancelled stop', 'תחנה חלופית': 'Alternative stop',
    'פחות ▴': 'Less ▴', '· פעיל עכשיו': '· Active now',
    'הודעת משרד התחבורה על שינוי זמני, דרך bus-alerts.com': 'Ministry of Transport notice of a temporary change, via bus-alerts.com',
    'תחנה שבוטלה זמנית': 'Stop cancelled temporarily', '➖ בתוואי של הקו לא בוטלו תחנות (התחנות שבהודעה הן של קווים אחרים)': '➖ No stops on this line\'s path were cancelled (the stops in the notice belong to other lines)',
    'תחנות חלופיות': 'alternative stops', '🗺 מפת השינוי ⌄': '🗺 Change map ⌄', 'נוסח ההודעה ⌄': 'Notice text ⌄',
    'נוספו': 'Added', 'יציאות': 'departures', 'הסתרת השעות': 'Hide the times', 'השעות שנוספו וירדו': 'Times added and removed',
    '➕ נוספו:': '➕ Added:', '➖ ירדו:': '➖ Removed:', '📡 הנתונים לא ירדו — כנראה תקלת רשת רגעית.': '📡 The data did not download. Probably a brief network problem.',
    '↻ נסו שוב': '↻ Try again', 'למה הרכבת הזו פעלה רק זמן קצר?': 'Why did this train run only for a short time?'
  });

  /* ---------- 04-variants: חלופות, השוואת חלופות ---------- */
  A({
    'אין רצף תחנות להשוואה במועד הזה': 'No stop sequence to compare at this date', 'לא נמצאה חלופה ראשית להשוואה במועד הזה': 'No main variant found to compare at this date',
    'בסיס ההשוואה': 'Comparison base', 'חלופה ראשית': 'Main variant', 'אין רצף תחנות לחלופה הראשית במועד הזה': 'The main variant has no stop sequence at this date',
    'אותו רצף תחנות כמו הראשית': 'Same stops as the main variant', 'מסלול אחר': 'Different route',
    'נדרש דפדפן מעודכן': 'An up-to-date browser is needed', 'רשימת החלופות לא נטענה. רעננו את הדף או בחרו גרסה אחרת.': 'The variant list did not load. Refresh the page or pick another version.',
    'גבולות השכונות לא נטענו; מוצגים שמות הרחובות.': 'Neighborhood boundaries did not load. Street names are shown.',
    'לחלק מהחלופות אין נתוני השוואה זמינים במועד הזה.': 'Some variants have no comparison data at this date.',
    'חלופה # · ראשית': 'Variant # · main', 'ללא סימון': 'unmarked',
    'חלופה היא מסלול אחר של אותו קו, באותו מספר': 'A variant is another route of the same line, with the same number',
    'מסלולים:': 'Routes:', 'חלופות וכיוונים:': 'Variants and directions:', 'החלפת חלופה': 'Switch variant', 'בלי פירוט תחנות': 'No stop details',
    'השוואה': 'Compare', 'השוואת התחנות והמסלול': 'Compare the stops and the route', 'טוען חלופות': 'Loading variants', 'ומשווה את תדירות הנסיעות': 'and comparing trip frequency',
    'טוען תיאור מסלול…': 'Loading route description…', 'מאחדת': 'Merges', 'חלופות עם אותן תחנות באותה תקופה': 'variants with the same stops in the same period',
    'הראשית לפי התדירות ·': 'Main by frequency ·', 'נתוני התדירות לא זמינים': 'Frequency data not available', '· אין נתונים למועד הזה': '· No data for this date',
    '⇄ משווה לחלופה הפתוחה · ✖ מסמן חלופה מבוטלת': '⇄ compares with the open variant · ✖ marks a cancelled variant',
    'התיאורים לפי': 'Descriptions are based on', 'המסלול האחרון של כל חלופה ו': "each variant's last route and", 'שמות השכונות של היום.': "today's neighborhood names.",
    'מקורות': 'Sources',
    'גבולות שכונות: מפ״י / GovMap, באמצעות גרסאות לעם, ספטמבר 2026. שמות השכונות אינם שחזור היסטורי. תחנות עד 50 מטר מהגבול מתוארות לפי הרחוב.': 'Neighborhood boundaries: Survey of Israel / GovMap, via Versions for the People, September 2026. The neighborhood names are not a historical reconstruction. Stops within 50 meters of a boundary are described by the street.',
    'טוען…': 'Loading…', 'אחת החלופות לא נטענה.': 'One of the variants did not load.', 'לאחת החלופות אין רצף תחנות מתועד.': 'One of the variants has no recorded stop sequence.',
    'השוואת חלופות': 'Variant comparison', 'מול': 'vs.', '✕ סיום': '✕ Done', 'תחנות משותפות': 'shared stops', 'רק כאן': 'only here', 'רק בחלופה השנייה': 'only in the other variant',
    'רצף התחנות זהה בשתיהן — ההבדל הוא בכיוון הנסיעה בלבד.': 'The stop sequence is the same in both. The only difference is the direction of travel.',
    'החלופה הפתוחה': 'The open variant', 'החלופה להשוואה': 'The compared variant', 'רק כאן:': 'Only here:', 'רק בחלופה השנייה:': 'Only in the other variant:'
  });

  /* ---------- 05-schedule: קו ממשיך, לו"ז ---------- */
  A({
    'פוצל כנראה': 'Probably split', 'לקווים': 'into lines', 'המשיך כנראה': 'Probably continued', 'הוחלף כנראה': 'Probably replaced', 'השתנה כנראה': 'Probably changed',
    ', עם מסלול שונה (': ', with a different route (', 'הקו ממשיך': 'The line continues', 'רק החלופה הזו בוטלה,': 'Only this variant was cancelled,',
    '. הקו עצמו ממשיך לנסוע ב': '. The line itself still runs on ', '🔮 השערה לפי התחנות': '🔮 A guess based on the stops', ', ואחר כך': ', and then',
    'כנראה מחליף את': 'Probably replaces', 'שבוטל ב-': 'which was cancelled on ',
    'לא מידע רשמי: משרד התחבורה לא רושם איזה קו החליף איזה. ההשערה מבוססת על התחנות המשותפות ועל תאריכי הביטול והפתיחה.': 'Not official information: the Ministry of Transport does not record which line replaced which. The guess is based on the shared stops and the cancellation and opening dates.',
    'כיוון:': 'Direction:', 'טוען את הלו״ז…': 'Loading the timetable…', 'אין לו״ז לחלופה הזו בארכיון.': 'There is no timetable for this variant in the archive.',
    '🕐 לו״ז הרכבת · לחיצה על שעה פותחת את המסלול שלה': '🕐 Train timetable · click a time to open its route', '(שבוע של': '(week of',
    'כל הרכבות בכיוון': 'All trains in the direction',
    'לפי הלו״ז שפורסם, שבוע אחד בכל חודש. כשהעמודה ״דרך / שינוי״ ריקה — זה המסלול הרגיל.': 'By the published timetable, one week each month. When the "Via / change" column is empty, it is the regular route.',
    'לפי ארכיון משרד התחבורה. מספרי הרכבות לא נשמרו בקבצים של אותן שנים': 'From the Ministry of Transport archive. Train numbers were not kept in the files from those years',
    'כל הרכבות': 'All trains',
    'בשבוע האחרון של החלופה. השורות שלה מודגשות. כשהעמודה ״דרך / שינוי״ ריקה — זה המסלול הרגיל.': 'in the last week of the variant. Its rows are in bold. When the "Via / change" column is empty, it is the regular route.',
    'חודש:': 'Month:', 'רכבות': 'trains', 'שעה': 'Time', 'רכבת': 'Train', 'דרך / שינוי': 'Via / change',
    'פתיחת הנסיעה הזו — המסלול והתחנות': 'Open this trip: route and stops', 'פתיחת החלופה של הרכבת הזו — המסלול והתחנות': "Open this train's variant: route and stops",
    '✖ מבוטל כרגע: אין לחלופה הזו לו״ז לשבוע הקרוב (לפי פרסום הרישוי ל-10 הימים הקרובים).': '✖ Cancelled now: this variant has no timetable for the coming week (by the licensing publication for the next 10 days).',
    'הלו״ז המלא של החלופה — כל שעות היציאה': "The variant's full timetable: all departure times", '· יש תגבורים': '· Has reinforcements',
    '✱ מסמן שעות מלפני שינוי מאוחר יותר.': '✱ marks times from before a later change.', 'לשאר הימים אין מידע.': 'There is no information for the other days.',
    'מפרסום הרישוי ל-10 הימים הקרובים (נכון ל-': 'From the licensing publication for the next 10 days (as of ', ') — זה הלו״ז הנוכחי.': '). This is the current timetable.',
    'שעה מודגשת עם ×N פירושה ש-N אוטובוסים יוצאים באותה שעה (תגבור).': 'A bold time with ×N means N buses leave at that time (reinforcement).'
  });

  /* ---------- 06-follow: התראות ---------- */
  A({
    'באייפון ובאייפד התראות עובדות רק אחרי שמוסיפים את האתר למסך הבית (כפתור השיתוף ← ״הוסף למסך הבית״), פותחים אותו משם ונרשמים שוב': 'On iPhone and iPad, notifications work only after you add the site to the Home Screen (Share button → "Add to Home Screen"), open it from there and sign up again',
    'הדפדפן הזה לא תומך בהתראות. בכרום, סמסונג אינטרנט או פיירפוקס זה עובד': 'This browser does not support notifications. It works in Chrome, Samsung Internet or Firefox',
    'הדפדפן חוסם התראות מהאתר. לאפשר: לחיצה על סמל המנעול ליד הכתובת ← התראות ← אפשר, ואז להירשם שוב': 'The browser blocks notifications from the site. To allow: click the lock icon next to the address → Notifications → Allow, then sign up again',
    'ההרשאה להתראות לא אושרה. כשהדפדפן שואל — ״אפשר״, לא לסגור את השאלה': 'Notification permission was not granted. When the browser asks, choose "Allow". Do not close the prompt',
    'הדפדפן לא יצר מנוי להתראות (בברייב: להדליק ״Use Google services for push messaging״ בהגדרות)': 'The browser did not create a notification subscription (in Brave: turn on "Use Google services for push messaging" in settings)',
    'אין מנוי בדפדפן הזה': 'No subscription in this browser', 'המנוי עדיין לא מוכר בשרת — נסו שוב בעוד רגע': 'The server does not know the subscription yet. Try again in a moment',
    'עוד לא אושרה הרשאה להתראות בדפדפן הזה — לחצו ״הפעלת התראות״ ואשרו': 'Notification permission was not granted in this browser yet. Click "Turn on notifications" and allow',
    'המנוי כבוי — לחצו ״הפעלת התראות״': 'The subscription is off. Click "Turn on notifications"',
    'שירות ההתראות לא נטען (חוסם פרסומות?)': 'The notification service did not load (ad blocker?)',
    'שירות ההתראות לא נטען (חוסם פרסומות או חוסם תוכן בדפדפן)': 'The notification service did not load (an ad blocker or content blocker in the browser)',
    'שגיאה בהרשמה:': 'Sign-up error:', 'ביטולי קווים': 'Line cancellations', 'קווים חדשים': 'New lines', 'מסלול ותחנות': 'Route and stops', 'יעד, מספר ומפעיל': 'Destination, number and operator',
    'שינויים זמניים (עבודות ועקיפות)': 'Temporary changes (works and detours)', 'מעקב ישן': 'Old follow',
    'ההרשמות הפעילות בדפדפן הזה:': 'Active sign-ups in this browser:', 'הסרת ההרשמה הזו': 'Remove this sign-up',
    '✗ סמנו לפחות סוג שינוי אחד': '✗ Pick at least one change type', 'שומר…': 'Saving…', '✓ נרשמתם בהצלחה': '✓ You are signed up',
    '✗ ההרשמה לא נקלטה בשרת ההתראות — נסו שוב': '✗ The notification server did not receive the sign-up. Try again',
    '✓ נרשמתם — ההתראות פעילות בדפדפן הזה': '✓ Signed up. Notifications are on in this browser',
    'התראות על שינויים בכל קווי העיר, לא רק בקו הזה': 'Notifications about changes on all lines in the city, not only this line',
    'אילו שינויים:': 'Which changes:', 'באיזו תדירות:': 'How often:', 'כל יום שיש שינוי': 'Every day with a change', 'סיכום כל 3 ימים': 'Summary every 3 days', 'סיכום שבועי': 'Weekly summary',
    'סוגי השינוי והתדירות משותפים לכל הערים שנרשמתם אליהן — אפשר לשנות במרכז ההתראות בעמוד הראשי.': 'The change types and frequency are shared by all the cities you signed up for. You can change them in the notification center on the main page.',
    'שמירה והרשמה': 'Save and sign up', 'ביטול': 'Cancel', 'הוסיפו לפחות עיר אחת': 'Add at least one city', 'סמנו לפחות סוג שינוי אחד': 'Pick at least one change type',
    '✓ נרשמתם בהצלחה. ההתראות פעילות בדפדפן הזה': '✓ You are signed up. Notifications are on in this browser', '✓ ההתראות פעילות בדפדפן הזה': '✓ Notifications are on in this browser',
    'לא הצלחתי לבדוק מול שרת ההתראות:': 'Could not check with the notification server:', 'אין עדיין הרשמה בדפדפן הזה': 'No sign-up in this browser yet',
    '✗ ההרשמה לא נקלטה בשרת ההתראות — נסו לשמור שוב': '✗ The notification server did not receive the sign-up. Try saving again',
    '✓ ההרשמה סונכרנה עכשיו עם שרת ההתראות': '✓ The sign-up was just synced with the notification server', '✓ ההרשמה רשומה בשרת ההתראות': '✓ The sign-up is registered on the notification server',
    'ההרשמה בוטלה': 'Sign-up cancelled', '🔔 הרשמה להתראות על שינויים': '🔔 Sign up for change notifications', '— עיר, סוגי שינויים ותדירות': '· city, change types and frequency',
    'בודק את מצב ההתראות בדפדפן הזה…': 'Checking notification status in this browser…', '✗ ההתראות לא פעילות בדפדפן הזה:': '✗ Notifications are off in this browser:',
    'הפעלת התראות': 'Turn on notifications', 'בודק מול השרת מה רשום שם…': 'Checking what the server has registered…', 'ערים (אפשר כמה):': 'Cities (you can pick several):',
    'הקלידו שם עיר…': 'Type a city name…', '+ הוסף': '+ Add', 'אילו שינויים מעניינים אתכם:': 'Which changes interest you:',
    'שינויי לו״ז ותדירות אינם נשלחים — רק שינויים מהותיים.': 'Timetable and frequency changes are not sent, only major changes.',
    'בסיכום, ההתראה נפתחת לעמוד עם כל השינויים בתקופה — מקובצים לפי סוג.': 'With a summary, the notification opens a page with all the changes in the period, grouped by type.',
    'ביטול ההרשמה': 'Cancel the sign-up', '→ לחיפוש': '← To search', '🔔 סיכום השינויים בקווי': '🔔 Summary of changes on the lines of', 'השבוע האחרון': 'the last week',
    'אין שינויים מהותיים בתקופה הזו.': 'No major changes in this period.', 'קווים:': 'lines:', 'שינויי לו״ז ותדירות אינם נכללים בסיכום.': 'Timetable and frequency changes are not included in the summary.'
  });

  /* ---------- 07-line-page: עמוד הקו ---------- */
  A({
    '→ חזרה': '← Back', 'לא נמצאו נתונים לוריאנט הזה.': 'No data was found for this variant.', '· שם עדכני': '· current name',
    'גודל הרכב וסוג הקו שנקבעו לקו ברישוי משרד התחבורה': 'The vehicle size and line type set for the line in the Ministry of Transport licensing',
    'הנגישות שוּנתה': 'Accessibility changed', 'לפי הפיד הארצי, הקו מונגש לכיסא גלגלים': 'By the national feed, the line is wheelchair accessible',
    'לפי הפיד הארצי, הקו אינו מונגש לכיסא גלגלים': 'By the national feed, the line is not wheelchair accessible',
    'נגיש': 'accessible', 'אינו נגיש': 'not accessible',
    'הקו': 'The line', 'השינוי': 'The change', 'היה אמור להיכנס ב-': 'was due to start on ', 'קו שפורסם להתחלה ב-': 'A line published to start on ',
    'ולא נכנס לפעול': 'that never started', 'שינוי תחנות שפורסם ל-': 'A stop change published for ', 'השוואה שביקשת:': 'Your comparison:',
    'גרסת': 'Version of', 'מול הגרסה שלפניה (': 'vs. the previous version (', '— הגרסה המתועדת הראשונה': '· the first recorded version',
    'ירד מהרישום ב-': 'Removed from the registry on ', 'בוטל ב-': 'Cancelled on ', ', לפני המועד': ', before the date', '· פורסם לראשונה ב-': '· first published on ',
    'המסלול שתוכנן במקווקו': 'The planned route is dashed', '; המסלול שהקו נסע בו לפני התוכנית (': '; the route the line ran before the plan (', 'מ-': 'from ', ') באפור': ') in gray',
    '; המסלול שנכנס בפועל, מ-': '; the route that actually started, from ', ', באפור': ', in gray', '; הווריאנט לא נסע מעולם': '; the variant never ran',
    'מה לא יצא לפועל: מועד ההתחלה בלבד. הווריאנט התחיל ב-': 'What did not happen: only the start date. The variant started on ',
    'באותו מסלול, ולכן שתי השכבות במפה חופפות.': 'on the same route, so the two map layers overlap.',
    'מה לא יצא לפועל: הווריאנט במסלול הזה. בפועל התחיל ב-': 'What did not happen: the variant on this route. It actually started on ', 'במסלול שונה.': 'on a different route.',
    'מה לא יצא לפועל: חזרת הווריאנט.': 'What did not happen: the return of the variant.', ', פורסם לחזור ב-': ', was published to return on ', 'ולא חזר.': 'and did not return.',
    'מה לא יצא לפועל: הווריאנט כולו. פורסם עם תאריך התחלה, ירד לפני שהתחיל ולא נסע מעולם.': 'What did not happen: the whole variant. It was published with a start date, removed before it began, and never ran.',
    'מה לא יצא לפועל: המועד בלבד. השינוי נכנס בסוף ב-': 'What did not happen: only the date. The change finally started on ',
    'מה לא יצא לפועל: השינוי שמפורט כאן. מה שנכנס ב-': 'What did not happen: the change described here. What started on ', 'היה שונה ממנו.': 'was different from it.',
    'מה לא יצא לפועל: השינוי שמפורט כאן. הקו עצמו ירד מהרישום ב-': 'What did not happen: the change described here. The line itself was removed from the registry on ',
    'מה לא יצא לפועל: השינוי שמפורט כאן.': 'What did not happen: the change described here.', 'המסלול נשאר כפי שהיה.': 'The route stayed as it was.', 'עד היום לא נכנס.': 'It has not started to date.',
    'תאריך משוער': 'Estimated date', 'צילום מאתר מידע לנוסעים שנשמר ב־': 'A snapshot of a passenger information website saved on ',
    '. זהו מועד התיעוד בארכיון, ולא מועד פתיחת הקו או שינוי בתחנות.': '. This is the archive record date, not when the line opened or the stops changed.',
    'נקודות מתועדות': 'recorded points', 'תחנות הוצלבו למיקום': 'stops matched to a location', 'צפייה בצילום המקור ↗': 'View the original snapshot ↗',
    'זהו תיעוד חלקי של הנקודות שנשמרו במפת המקור. הוא אינו רשימת התחנות המלאה של הקו.': "This is a partial record of the points saved on the source map. It is not the line's full stop list.",
    'ראשונה': 'First', 'אחרונה': 'Last', 'מיקומי תחנות שנשמרו במקור': 'Stop locations saved in the source', 'מיקום מתועד במקור': 'location recorded in the source',
    'לא הוצלבה': 'not matched',
    'ℹ️ הנקודות הן המיקומים שנשמרו במפת המקור. הדרך ביניהן משוערת: היא חושבה על כבישי היום לפי סדר הנקודות במקור, ואינה מתועדת במקור.': "ℹ️ The points are the locations saved on the source map. The path between them is estimated: it was calculated on today's roads by the order of the points in the source, and is not recorded in the source.",
    'ℹ️ המפה משוערת: מיקומי התחנות הוצלבו לרישום מאוחר, ותחנה שלא הוצלבה לא מוצגת.': 'ℹ️ The map is estimated: stop locations were matched to a later registry, and an unmatched stop is not shown.',
    'ℹ️ הנקודות הן המיקומים שנשמרו במקור. לא שורטט ביניהן מסלול נסיעה משוער.': 'ℹ️ The points are the locations saved in the source. No estimated route was drawn between them.',
    'ℹ️ במקור נשמרו שמות תחנות ללא מיקומים. הצלבה למיקום נדרשת לפני הצגת מפה משוערת.': 'ℹ️ The source kept stop names without locations. They must be matched to locations before an estimated map can be shown.',
    '— נכון ל-': '· as of ', ', היום האחרון שבו הקו מופיע בארכיון.': ', the last day the line appears in the archive.', 'אין פירוט לגרסה זו': 'No details for this version',
    'רשומת-עבר מארכיון אופן באס (הסדנא לידע ציבורי) — המסלול המדויק לא זמין לתקופה זו. רצף התחנות יושלם במילוי הלילי משלב ב׳.': 'A past record from the Open Bus archive (The Public Knowledge Workshop). The exact route is not available for this period. The stop sequence will be filled in by the stage 2 nightly backfill.',
    '⇄ מה השתנה': '⇄ What changed', '🚌 המסלול המלא אחרי השינוי': '🚌 Full route after the change', '🕰️ רק מסלול 2012': '🕰️ 2012 route only', '⇄ 2012 והיום יחד': '⇄ 2012 and today together',
    'ℹ️ האירוע עצמו אינו נושא מסלול — המפה מציגה את המסלול המתועד': 'ℹ️ The event itself has no route. The map shows the recorded route', 'האחרון לפני האירוע': 'last before the event',
    'הראשון אחרי האירוע': 'first after the event', ', מ-': ', from ',
    'ℹ️ לגרסה הקודמת הסמוכה אין רצף תחנות מתועד — ״המסלול הקודם״ והתחנות שירדו מוצגים מהתיעוד האחרון שלפני האירוע, מ-': 'ℹ️ The adjacent previous version has no recorded stop sequence. "Previous route" and the removed stops are shown from the last record before the event, from ',
    'ℹ️ תחנות שירדו שאין להן מיקום באף תיעוד, ולכן אינן מסומנות במפה:': 'ℹ️ Removed stops with no location in any record, so they are not marked on the map:',
    'המסלול שתוכנן ולא יצא לפועל': 'Planned route that did not happen', 'המסלול בפועל של הווריאנט': "The variant's actual route",
    'תחנה שתוכננה ואינה במסלול בפועל': 'Planned stop not on the actual route', 'תחנה במסלול בפועל שלא הייתה בתוכנית': 'Stop on the actual route that was not in the plan',
    'המסלול הקודם': 'Previous route', '(מקורב לפי תחנות)': '(approximated from stops)', 'המסלול לפי הקו שהמשיך (': 'Route of the successor line (',
    'המסלול החדש': 'New route', 'המסלול': 'Route', 'תחנה שנוספה': 'Stop added', 'תחנה שירדה': 'Stop removed',
    'מסלול 2012 (קו ישר דרך התחנות שהוצלבו)': '2012 route (straight line through the matched stops)',
    '🔍 הקטע ששונה שורטט במדויק מצילומי הארכיון — אדום מקווקו = הקטע הישן, ירוק = החדש. שאר המסלול עשוי להיות מקורב.': '🔍 The changed section was drawn exactly from the archive snapshots. Dashed red = the old section, green = the new one. The rest of the route may be approximate.',
    'ℹ️ רצף התחנות בצילום זהה לגרסה הסמוכה — מוצג המסלול המלא שלה במקום קו מקורב.': "ℹ️ The stop sequence in the snapshot is the same as the adjacent version. Its full route is shown instead of an approximate line.",
    'תחנות בגרסה זו.': 'stops in this version.', 'השרטוט המלא של המסלול שתוכנן, כפי שפורסם בפיד': 'The full shape of the planned route, as published in the feed',
    'המסלול שתוכנן מצויר כקו ישר בין התחנות — לתוכנית הזו לא נשמר שרטוט': 'The planned route is drawn as a straight line between the stops. No shape was saved for this plan',
    'ℹ️ בנתוני משרד התחבורה אין שרטוט מסלול. המפה מציגה את המסלול של': 'ℹ️ The Ministry of Transport data has no route shape. The map shows the route of',
    'כפי שנרשם ב-': 'as recorded on ', ', אחרי שהקו המשיך במק״ט אחר; ייתכן שהמסלול לפני כן היה שונה.': ', after the line continued under another makat. The route before that may have been different.',
    'ℹ️ מסלול מקורב: קו ישר בין התחנות, כי לתקופה הזו אין שרטוט.': 'ℹ️ Approximate route: a straight line between the stops, because this period has no shape.',
    'בגרסה המוצגת': 'in the shown version', 'בגרסה זו': 'in this version',
    'שם התחנה כפי שהוא רשום היום — השם בתקופה הזו לא ידוע': 'The stop name as listed today. The name in this period is unknown', 'שם עדכני': 'Current name',
    '— שם התחנה כפי שהוא רשום היום; השם בתקופה הזו לא ידוע': ': the stop name as listed today. The name in this period is unknown',
    'חזרה למסך החיפוש — הטקסט שחיפשתם נשמר': 'Back to the search screen. Your search text is kept', '→ חזרה לחיפוש': '← Back to search',
    'שיתוף הקישור לעמוד הקו הזה — כל ההיסטוריה שלו': 'Share the link to this line page, with its full history', '✓ הועתק': '✓ Copied', 'העתקה ידנית:': 'Copy manually:',
    '🔗 שיתוף': '🔗 Share', 'למה הרכבת הזו?': 'Why this train?', 'פעלה': 'Ran', 'המקור:': 'Source:',
    'סדיר': 'Regular', 'תלמידים': 'Students', 'קו תלמידים': 'Student line', 'לילה': 'Night', 'קו לילה': 'Night line', 'קו מזין': 'Feeder line',
    'אשכול הוא חבילת המכרז שבה הקו מופעל': 'A cluster is the tender package under which the line is operated',
    'מספר הנסיעות המתוכננות לחלופה הזו בפיד של היום, לפי לוחות הזמנים שבתוקף': "The number of planned trips for this variant in today's feed, by the timetables in force",
    'נסיעה אחת ביום': '1 trip a day', '➡️ הקו המשיך במק״ט אחר:': '➡️ The line continued under another makat:', '(מונית שירות), מ-': '(shared taxi), from ',
    'הרשומה אינה קובעת אם הקו פועל היום': 'The record does not say whether the line runs today', 'תיעוד היסטורי': 'Historical record',
    'קובצי GTFS מקוריים מ־2012 לקווים תואמים': 'Original 2012 GTFS files for matching lines',
    'התאמה לפי מספר קו וחפיפת תחנות לרשת מגיעים שכבר מקושרת לעמוד זה. אינה הוכחה לזהות רציפה לאורך השנים.': 'Matched by line number and stop overlap with the Magihim network already linked to this page. It does not prove the line stayed the same over the years.',
    'כך הקו מסווג בנתוני משרד התחבורה': 'This is how the line is classified in the Ministry of Transport data', 'שירות לפי דרישה': 'On-demand service',
    ': ייתכן שצריך להזמין נסיעה מראש. כדאי לבדוק מול המפעיל.': ': you may need to book a trip in advance. Check with the operator.',
    '2012 · משרד התחבורה': '2012 · Ministry of Transport',
    'מספר התחנות (לפי מק״ט) שמופיעות גם במסלול של 2012 לפי קובץ משרד התחבורה וגם במסלול הישן ביותר שידוע לנו לקו הזה': 'The number of stops (by makat) that appear both in the 2012 route in the Ministry of Transport file and in the oldest route we know for this line',
    'הקו כפי שהיה ביולי 2012 לפי קובץ משרד התחבורה — רצף התחנות והמסלול המקורי על המפה': 'The line as it was in July 2012 by the Ministry of Transport file: the stop sequence and the original route on the map',
    'המסלול ב-2012 ←': 'The 2012 route →', 'גם בצילום אתר מגיעים:': 'Also in the Magihim website snapshot:',
    'מספר התחנות שמופיעות גם במסלול של 2012 וגם במסלול הישן ביותר שידוע לנו — על סמך זה נקבע שמדובר באותו קו': 'The number of stops that appear both in the 2012 route and in the oldest route we know. This is how we decided it is the same line',
    'הצגת רשימת התחנות של הקו כפי שהייתה ב-2012 — כולל המסלול על המפה בקו מקווקו חום': "Show the line's stop list as it was in 2012, including the route on the map as a dashed brown line",
    'הסתר ▲': 'Hide ▲', 'רצף התחנות ▼': 'Stop sequence ▼', 'מסלול 2012 נוסף של אותו קו — לחיצה מציגה אותו': 'Another 2012 route of the same line. Click to show it',
    'מק״ט': 'Makat', 'הנתונים לא נטענו — נסו לרענן.': 'The data did not load. Try refreshing.',
    '❌ הקו בוטל — אין חלופות פעילות —': '❌ The line was cancelled. No active variants ·', '⚠️ החלופה הזו מבוטלת': '⚠️ This variant is cancelled', '(לקו יש חלופות פעילות)': '(the line has active variants)',
    '— מעל שנה ולא חזרה': '· over a year and not back', '· אותן תחנות בדיוק': '· exactly the same stops',
    'סיום ההשוואה — חזרה להפרש מול הגרסה הקודמת': 'End the comparison: back to the difference from the previous version',
    'לחיצה על אירוע אחר בציר משווה אותו מול הבסיס': 'Click another event in the timeline to compare it with the base',
    '🔎 שינויי לו״ז, תגבור ותיקוני רישום כבויים. לחיצה על קטגוריה מדליקה אותה, ו״הכול״ מציג את כל השינויים.': '🔎 Timetable changes, reinforcements and registry fixes are off. Click a category to turn it on, and "All" shows all changes.',
    '🔎 מוצגים רק השינויים מהקטגוריה שבחרת בחיפוש. ״הכול״ מציג את כל השינויים בקו.': '🔎 Only changes from the category you picked in the search are shown. "All" shows all changes on the line.',
    'הצגת כל סוגי השינויים בקו הזה': 'Show all change types on this line', 'הכול': 'All',
    'הדלקה — האירועים האלה יחזרו לרשימה': 'Turn on: these events return to the list', 'כיבוי — האירועים האלה ייעלמו מהרשימה': 'Turn off: these events leave the list',
    'סינון לפי חודש. המספר ליד כל חודש הוא כמה שינויים היו בו': 'Filter by month. The number next to each month is how many changes it had',
    'כל התקופה — בלי סינון לחודש': 'The whole period, no month filter', 'סינון לחודש הזה. המספר הוא כמה שינויים היו בו': 'Filter to this month. The number is how many changes it had',
    'זו גרסת הבסיס להשוואה — לחיצה מבטלת': 'This is the comparison base. Click to cancel',
    'קביעת הגרסה הזו כבסיס, ואז לחיצה על אירוע אחר תשווה מולה': 'Set this version as the base, then click another event to compare with it',
    '⇄ בסיס ההשוואה': '⇄ Comparison base', '⇄ השווה': '⇄ Compare',
    'הגאומטריה תוקנה — רצף התחנות לא השתנה': 'The geometry was fixed. The stop sequence did not change',
    'רצף התחנות חזר בדיוק למה שהיה לפני השינוי הזה. שינוי שמתבטל מיד הוא כמעט תמיד תנודה בפרסום ולא שינוי במסלול': 'The stop sequence went back exactly to what it was before this change. A change that is undone right away is almost always a publishing wobble, not a route change',
    '↩ חזר כעבור': '↩ Reverted after', 'יום': '1 day', 'השינוי הקודם התבטל כאן — רצף התחנות חזר למה שהיה לפניו': 'The previous change was undone here. The stop sequence went back to what it was before it',
    '↩ החזרת המצב הקודם': '↩ Back to the previous state', 'בחלופה': 'in variant', 'של הקו. עכשיו השינוי הגיע גם לחלופה הזאת': 'of the line. Now the change has reached this variant too',
    '↻ השינוי כבר נכנס ב-': '↻ The change already started on ', '; עכשיו גם בחלופה הזאת': '; now in this variant too',
    'אותן תחנות נוספו ואותן תחנות ירדו כבר ב-': 'The same stops were added and the same stops removed already on ',
    'לפי נתוני משרד התחבורה (חופש מידע) השינוי נכנס בערך ב-': 'By Ministry of Transport data (freedom of information), the change started around ',
    '· 📅 היה אמור להיכנס ב-': '· 📅 was due to start on ', '· ירד מהרישום ב-': '· removed from the registry on ', '· בוטל ב-': '· cancelled on ', '(נראה לאחרונה ב-': '(last seen on ',
    'התחנות לא השתנו לנוסע; שרטוט המסלול עודכן.': 'The stops did not change for passengers. The route shape was updated.',
    '🔀 מעבר רציף:': '🔀 Platform move:', '— מרציף': ': from platform', 'לרציף': 'to platform',
    'המיקום הישן': 'Old location', 'המיקום החדש': 'New location', 'המיקום ברישום 2012': 'Location in the 2012 registry',
    'מפה: מיקום התחנה ברישום 2012': 'Map: the stop location in the 2012 registry', 'מפה: מיקום התחנה': 'Map: the stop location',
    'מפת מסלול': 'Route map', 'תחנות שהוצלבו למיקום': 'Stops matched to a location', 'הקו לא נמצא בצילום 2012.': 'The line was not found in the 2012 snapshot.',
    'צילום 2012': '2012 snapshot', 'שיתוף הקישור לקו הזה כפי שהיה ב-2012': 'Share the link to this line as it was in 2012',
    'מהן מרישום 2012 עצמו': 'of them from the 2012 registry itself', 'הקו של היום ←': "Today's line →",
    'מסלולי הקו ב-2012 · לחיצה מציגה את המסלול הזה': "The line's routes in 2012 · click to show this route",
    'ℹ️ מיקומי התחנות מרישום 2012 או מרישום היום.': "ℹ️ Stop locations from the 2012 registry or today's registry.", 'המסלול ביניהן משוער, על כבישי היום.': "The route between them is estimated, on today's roads.",
    'תחנה שלא הוצלבה לא מוצגת, והקו ביניהן מקווקו.': 'An unmatched stop is not shown, and the line between them is dashed.', 'איך זה מחושב': 'How it is calculated',
    'המק״ט והמיקום נלקחים קודם מרישום התחנות של משרד התחבורה מיוני 2012 (קובץ GTFS), כפי שיובא ל-': 'The makat and location are first taken from the Ministry of Transport stop registry of June 2012 (GTFS file), as imported into ',
    'OpenStreetMap ב-26.06.2012': 'OpenStreetMap on 26.06.2012',
    ': 33,055 תחנות, רישיון ODbL. תחנה שלא נמצאה בו הוצלבה לרישום התחנות של היום, ותחנה שלא הוצלבה כלל לא מופיעה על המפה.': ": 33,055 stops, ODbL license. A stop not found there was matched to today's stop registry, and a stop that was not matched at all does not appear on the map.",
    'המסלול: נסיעת אוטובוס בכבישים של היום דרך התחנות הידועות, לפי הסדר. כביש שנפתח מאז 2012 או תחנה שלא הוצלבה יכולים לעקם אותו.': "The route: a bus drive on today's roads through the known stops, in order. A road opened since 2012 or an unmatched stop can bend it."
  });

  /* ---------- 08-search, 09-changes: חיפוש, שינויים לפי יום, מה השתנה לאחרונה ---------- */
  A({
    'בצילום 2012 נמצאו גם': 'The 2012 snapshot also has', 'קווים תואמים': 'matching lines', '— רשת מגיעים, חמש שנים לפני תחילת הארכיון': '· the Magihim network, five years before the archive begins',
    'אתר מידע': 'Info website', 'ארכיון 2012': '2012 archive', 'מקוצר': 'Shortened', 'ראשית': 'Main', 'הקו בוטל': 'Line cancelled',
    'כל הרכבות לפי שעה בעמוד הקו': 'All trains by time on the line page',
    'חזרה למסך החיפוש הראשי — הטקסט שחיפשתם נשמר': 'Back to the main search screen. Your search text is kept', '→ חזרה לחיפוש הקווים': '← Back to line search',
    'לפני 2017: צילומים חלקיים מהארכיון, לא תיעוד יומי': 'Before 2017: partial snapshots from the archive, not daily records',
    'משרד התחבורה': 'Ministry of Transport', 'צילום רשת האוטובוסים מאתר מגיעים, 2012': 'Snapshot of the bus network from the Magihim website, 2012',
    'צילום ממקור נוסף · אתר מגיעים': 'Snapshot from another source · Magihim website', 'צילום ממקור נוסף · אתרי מידע לנוסעים': 'Snapshot from another source · passenger info websites',
    'הודעות': 'notices', 'הצגת השינויים של החודש הזה בלבד': 'Show only the changes of this month',
    'סינון: מספר קו או מילה מההודעה…': 'Filter: line number or a word from the notice…', 'סינון: מספר קו, עיר בדרך, יעד, מפעיל או מק״ט…': 'Filter: line number, city on the way, destination, operator or makat…',
    'אין קווי 2012 תואמים.': 'No matching 2012 lines.', 'מקושרים לקווים של היום': "linked to today's lines", 'לא קיים היום': 'Not today',
    'ℹ️ ״לא קיים היום״ — אין לו קו תואם ברשת של היום. לחיצה על השורה פותחת את רצף התחנות שלו מ-2012.': '"Not today": it has no matching line in today\'s network. Click the row to open its stop sequence from 2012.',
    'אין שינויים תואמים בחודש הזה.': 'No matching changes this month.',
    'לחיצה על תאריך מציגה רק את אותו יום · שינויים קטנים מקובצים בסוף כל יום, ולחיצה פותחת אותם': 'Click a date to show only that day · small changes are grouped at the end of each day, click to open them',
    'כל ימי החודש ברצף': 'All days of the month in a row', 'כל החודש': 'Whole month', 'שינויים': 'changes',
    'לחיצה חוזרת מציגה שוב את כל החודש': 'Click again to show the whole month', 'לחיצה מציגה רק את היום הזה': 'Click to show only this day',
    'מקור: משרד התחבורה (חופש מידע) — התאריך משוער': 'Source: Ministry of Transport (freedom of information). The date is estimated',
    'חופש מידע · ≈ תאריך': 'Freedom of information · ≈ date', '≈ תאריך מקורב': '≈ approximate date',
    'שינויים קטנים מקובצים; לחיצה פותחת את רשימת הקווים': 'Small changes are grouped. Click to open the list of lines', 'קווים': 'lines', 'קו': 'line',
    'לחיצה מעתיקה את הקישור לתחנה הזו — כל השינויים שלה, מכל השנים': 'Click to copy the link to this stop, with all its changes from all years',
    'טוען את השינויים האחרונים…': 'Loading the latest changes…', 'אין עדיין שינויים בחודש הזה.': 'No changes this month yet.',
    'החשובים של היום': "Today's main changes", 'השינויים של היום': "Today's changes", 'מה השתנה לאחרונה': 'What changed recently',
    'בערך — לפי נתוני משרד התחבורה (חופש מידע)': 'Approximately, by Ministry of Transport data (freedom of information)',
    'ℹ️ התיעוד הרציף מתחיל ב-16.03.2017; לפניו יש צילומים חלקיים מ-2003.': 'ℹ️ Continuous records start on 16.03.2017. Before that there are partial snapshots from 2003.',
    '⭐ הקווים שלי': '⭐ My lines', 'בלי שינויים מתועדים': 'No recorded changes', 'מונית שירות': 'Shared taxi'
  });

  /* ---------- 10-stops: תחנות ---------- */
  A({
    '⏳ טוען את קווי התחנה…': "⏳ Loading the stop's lines…", '🚌 הקווים בתחנה הזו לאורך זמן': '🚌 The lines at this stop over time', 'סגירת ציר הקווים': 'Close the lines timeline',
    'השדה StationTypeName במאגר התחנות של משרד התחבורה (data.gov.il)': 'The StationTypeName field in the Ministry of Transport stop database (data.gov.il)',
    '🏷️ סוג התחנה במאגר של משרד התחבורה:': '🏷️ Stop type in the Ministry of Transport database:',
    'לפי שורות הרציפים בקובץ התחנות של משרד התחבורה: רציף נחשב פעיל כשיש בו נסיעות בלוח הזמנים שבתוקף — מתעדכן מדי יום': 'By the platform rows in the Ministry of Transport stop file: a platform counts as active when it has trips in the current timetable. Updated daily',
    'בתחנה זו רציף פעיל אחד:': 'This stop has 1 active platform:', 'רציף': 'Platform', 'בתחנה זו יש': 'This stop has', 'רציפים פעילים': 'active platforms',
    '(רציפים שיש בהם קווים היום)': '(platforms with lines today)',
    'קווים שעוצרים בתחנה לפי התיעוד ויש להם לו״ז לשבוע הקרוב (פרסום הרישוי ל-10 הימים)': 'Lines that stop here by the records and have a timetable for the coming week (licensing publication for 10 days)',
    'עוצרים בה היום (יש להם לו״ז לשבוע הקרוב):': 'Stopping here today (with a timetable for the coming week):',
    'לפי מסלולי הקווים במאגר מגיעים 2012, שהוצלבו לרישום התחנות של 2012 (GTFS משרד התחבורה דרך OpenStreetMap). לחיצה פותחת את הקו כפי שהיה ב-2012': 'By the line routes in the Magihim 2012 database, matched to the 2012 stop registry (Ministry of Transport GTFS via OpenStreetMap). Click to open the line as it was in 2012',
    '🕰️ ב-2012 עצרו כאן (מגיעים 2012):': '🕰️ Stopping here in 2012 (Magihim 2012):', '— רצף התחנות והמסלול כפי שהיו ב-2012': '· the stop sequence and route as they were in 2012',
    'התחנה קיבלה מספר חדש:': 'The stop got a new number:', 'התחנה קיבלה את המספר הזה (קודם': 'The stop got this number (before:', '— באותו שם ובאותו מקום': '· same name and same place',
    '🚏 קו': '🚏 Line', 'תועד בתחנה לראשונה': 'first recorded at the stop', '🚏 בתיעוד הראשון עצרו כאן': '🚏 In the first record, stopping here:',
    '🆕 קו': '🆕 Line', 'התחיל לעצור בתחנה': 'started stopping here',
    'אחרי התאריך הזה אין לנו תיעוד של הקו בתחנה, והיום אין לו לו״ז. התאריך המדויק שבו הפסיק לא ידוע': 'After this date we have no record of the line at the stop, and today it has no timetable. The exact date it stopped is unknown',
    '📄 קו': '📄 Line', 'תועד בתחנה לאחרונה (מתי הפסיק — לא ידוע)': 'last recorded at the stop (when it stopped is unknown)', '➖ קו': '➖ Line',
    'הפסיק לעצור בתחנה': 'stopped stopping here', 'התחילו לעצור בתחנה': 'started stopping here',
    'תועדו בתחנה לאחרונה (מתי הפסיקו — לא ידוע)': 'last recorded at the stop (when they stopped is unknown)', 'הפסיקו לעצור בתחנה': 'stopped stopping here',
    '⌄ כל': '⌄ All', 'האירועים': 'events',
    'מחושב מהשוואת רצפי התחנות של כל הקווים לאורך התקופה. מעבר רציף נראה כאן כקו שירד — ועלה באותו תאריך ברציף השכן.': 'Calculated by comparing the stop sequences of all lines over the period. A platform move shows here as a line that left, and joined the next platform on the same date.',
    'עדיין אין נתוני שינויי תחנות — הם יצטברו מהריצות היומיות הקרובות.': 'No stop change data yet. It will build up from the coming daily runs.',
    '📅 שינויים לפי יום — מה השתנה בכל תאריך, בכל התחנות': '📅 Changes by day: what changed on each date, at all stops',
    'כל האירועים מכל השנים ברצף אחד': 'All events from all years in one list', '🗓️ כל התקופה': '🗓️ Whole period', 'פתיחת חודשי': 'Open the months of',
    'רישום התחנות של משרד התחבורה מ-2012 (דרך OpenStreetMap) — כל תחנה שהייתה אז, ומה השתנה בה עד תחילת התיעוד ב-2017': 'The Ministry of Transport stop registry from 2012 (via OpenStreetMap): every stop there was then, and what changed at it until records began in 2017',
    '🕰️ כל תחנה ברישום משרד התחבורה מ-2012, ומה השתנה בה עד 2017: שם, מיקום או ביטול.': '🕰️ Every stop in the 2012 Ministry of Transport registry, and what changed at it by 2017: name, location or cancellation.',
    'טוען את הרשימה…': 'Loading the list…', '32,987 תחנות מקובץ ה-GTFS של משרד התחבורה מ-2012, כפי שיובאו ל-': '32,987 stops from the 2012 Ministry of Transport GTFS file, as imported into',
    '(רישיון ODbL). לכל תחנה: השם, הכתובת והמיקום של אז, ומה השתנה באותו מק״ט עד תחילת התיעוד שלנו במרץ 2017. הזזה נספרת מ-30 מ׳. מק״ט שנמצא ב-2017 במרחק קילומטר ומעלה נחשב תחנה אחרת, לא הזזה.': '(ODbL license). For each stop: the name, address and location at the time, and what changed under that makat until our records began in March 2017. A move counts from 30 m. A makat found in 2017 a kilometer or more away counts as a different stop, not a move.',
    'מק״ט של 7 ספרות שמתחיל ב-99 הוא מספר זמני שמשרד התחבורה נתן בקובץ 2012 לתחנה בלי מספר שלט. 2,516 כאלה שאף קו לא עצר בהן לא מוצגות; 49 שהן כפילות של תחנה אמיתית באותו שם עד 100 מ׳ מוצגות כתחנה האמיתית; 35 (בעיקר בסיסים, בתי כלא ומחסומים) מוצגות עם הסימון ״מק״ט זמני״.': 'A 7-digit makat that starts with 99 is a temporary number the Ministry of Transport gave in the 2012 file to a stop without a sign number. 2,516 such stops where no line stopped are not shown; 49 that duplicate a real stop with the same name within 100 m are shown as the real stop; 35 (mostly bases, prisons and checkpoints) are shown marked "temporary makat".',
    'מחושב מראש ומתעדכן כל לילה · עדכון אחרון:': 'Calculated in advance and updated every night · last update:', 'כל שינויי התחנות של שנת': 'All stop changes of', 'ברצף אחד': 'in one list', '🗓️ כל': '🗓️ All of',
    'חיפוש תחנה / עיר / מק״ט…': 'Search stop / city / makat…', '🗂️ קטגוריות לבחירה': '🗂️ Categories', 'מסומנות': 'selected',
    'רישום מול שירות': 'Registry vs. service', 'רק תחנות שלא נמצאו במסלול של אף קו': 'Only stops not found on any line route', '✖ נקה את הבחירה': '✖ Clear selection',
    'לחיצה על המק״ט 🔗 מעתיקה קישור לתחנה': 'Click the makat 🔗 to copy a link to the stop', 'רציף נוסף': 'Platform added', 'רציף בוטל': 'Platform removed',
    'אילו קווים עצרו בתחנה ומה השתנה': 'Which lines stopped at the stop and what changed', '🚌 קווים': '🚌 Lines',
    'התחנה לא נמצאה במסלול של אף קו מהקווים שמתועדים אצלנו. ייתכן שהיא אושרה ברישוי ולא נפתחה לציבור, וייתכן שעצר בה קו שרצף התחנות שלו חסר לנו': 'The stop was not found on the route of any line we record. It may have been licensed and never opened to the public, or a line whose stop sequence we lack may have stopped there',
    'ברישום בלבד': 'Registry only',
    'התחנה כבר הופיעה במסלול של קו במאגר מגיעים מ-2012, ולכן אין מדובר בתחנה שנבנתה עכשיו אלא בחזרה לרישום הארצי': 'The stop already appeared on a line route in the 2012 Magihim database, so it is not a newly built stop but a return to the national registry',
    'הייתה כבר ב-2012': 'Already in 2012', 'השוואה בין רישום התחנות של 2012 לרישום הראשון שיש לנו, ממרץ 2017 — המועד המדויק לא ידוע': 'A comparison between the 2012 stop registry and our first registry, from March 2017. The exact date is unknown',
    'בין 2012 ל-2017': 'Between 2012 and 2017', 'השתנה בין': 'Changed between', '· סוג התחנה במאגר של משרד התחבורה:': '· stop type in the Ministry of Transport database:',
    '· המק״ט עבר לתחנה אחרת:': '· the makat moved to another stop:', 'ק״מ': 'km', 'מ׳': 'm',
    'מק״ט שמתחיל ב-99: בקובץ 2012 לתחנה לא היה מספר שלט, ומשרד התחבורה נתן לה מספר זמני. היום היא רשומה כנראה תחת מק״ט אחר, ולכן אין כאן המשך': 'A makat starting with 99: in the 2012 file the stop had no sign number, and the Ministry of Transport gave it a temporary number. Today it is probably listed under another makat, so there is no continuation here',
    'מק״ט זמני': 'Temporary makat', 'רישום התחנות של משרד התחבורה מיוני 2012 (GTFS), כפי שיובא ל-OpenStreetMap ב-26.06.2012': 'The Ministry of Transport stop registry of June 2012 (GTFS), as imported into OpenStreetMap on 26.06.2012',
    'מקור: GTFS 06.2012 דרך OSM': 'Source: GTFS 06.2012 via OSM', 'נוסף': 'Added', '— עוצרים בו:': '· stopping there:', '(לפי קובץ התחנות בארכיון)': '(by the stop file in the archive)',
    '(נשאר בלי קווים) — עצרו בו:': '(left without lines) · stopped there:', '(נעלם מקובץ התחנות בארכיון)': '(disappeared from the stop file in the archive)',
    '· תחנת היעד לפרסום שוּנתה · השם הישן היה:': '· the published destination stop changed · the old name was:', '· השם החדש הוא:': '· the new name is:',
    '· הוזזה': '· moved', '· אל': '· to', 'קווים שעצרו בה מהפתיחה': 'Lines that stopped here from the opening', 'קווים שעצרו בה אז': 'Lines that stopped here then',
    'מפת התחנה': 'Stop map', 'אין שינויים תואמים בתקופה הזו.': 'No matching changes in this period.'
  });

  /* ---------- 11-map: מפה ---------- */
  A({
    'כל הארץ': 'All of Israel', 'בכל הארץ': 'in all of Israel', 'שינוי שם:': 'Renamed:', 'הוזזה': 'Moved', 'שינוי עיר:': 'City change:',
    'תחנת היעד לפרסום שוּנתה': 'The published destination stop changed', 'סוג התחנה:': 'Stop type:', 'תחנה חדשה': 'New stop', '· קווים:': '· lines:',
    '· המק״ט הוקצה מחדש לתחנה אחרת': '· the makat was reassigned to another stop', '· עצרו בה:': '· stopped there:',
    'רישום 2012 · GTFS 2012 דרך OSM': '2012 registry · GTFS 2012 via OSM', 'כל ההיסטוריה של התחנה ←': 'Full stop history →', 'לעמוד הקו ←': 'To the line page →',
    'בחרו עיר וחודש. המפה מראה את התחנות שהשתנו אז, או את קווי העיר כפי שהיו; לחיצה על סימן מסבירה מה קרה.': "Pick a city and a month. The map shows the stops that changed then, or the city's lines as they were. Click a marker to see what happened.",
    'עיר… (למשל חולון)': 'City… (for example Holon)', 'כל התחנות/הקווים שהשתנו בכל הארץ, בלי לבחור עיר': 'All stops/lines that changed in all of Israel, without picking a city',
    '🗺️ כל הארץ': '🗺️ All of Israel', 'נתוני הקווים של 2012, על המסלול של אז': 'The 2012 line data, on the route of the time', '2012 · קווים': '2012 · lines',
    'צילום תחנות ממקור נוסף:': 'Stop snapshot from another source:', 'כל התחנות שהיו בעיר (או בכל הארץ) ברישום התחנות של משרד התחבורה מ-2012': 'All the stops in the city (or all of Israel) in the 2012 Ministry of Transport stop registry',
    '2012 · תחנות OpenStreetMap': '2012 · OpenStreetMap stops', 'כל השינויים של שנת': 'All the changes of', 'יחד': 'together',
    'החודש היחיד לפני 2015 עם קובץ מלא מארכיון משרד התחבורה — מסלולים ותחנות מפורטים, לא מצילומי האתר': 'The only month before 2015 with a full file from the Ministry of Transport archive: detailed routes and stops, not website snapshots',
    '· מסלול מפורט': '· detailed route', 'מה להציג על המפה': 'What to show on the map', '🚏 תחנות שהשתנו': '🚏 Stops that changed', '🚌 קווים שהשתנו': '🚌 Lines that changed',
    '✖ נקה': '✖ Clear', 'בחרו עיר כדי להתחיל': 'Pick a city to start',
    'ברישום 2012 · לחיצה על תחנה מראה את השם, המק״ט והכתובת של אז · מקור:': 'in the 2012 registry · click a stop to see the name, makat and address of the time · source:',
    'רישום התחנות של משרד התחבורה מיוני 2012 (GTFS), כפי שיובא ל-OpenStreetMap: 32,987 תחנות בארץ, רישיון ODbL': 'The Ministry of Transport stop registry of June 2012 (GTFS), as imported into OpenStreetMap: 32,987 stops in Israel, ODbL license',
    'בחרו חודש': 'Pick a month', '— סמנו סוגי שינוי כדי להבליט אותם': '· mark change types to highlight them', 'בסוף': 'at the end of',
    '— סמנו סוגי שינוי כדי לצבוע אותם': '· mark change types to color them', 'מפת השינויים לפי מקום ותקופה': 'Map of changes by place and period',
    'המפה תוצג כשכל התחנות יהיו מוכנות': 'The map will show when all the stops are ready', 'המפה תוצג כשכל הקווים יהיו מוכנים': 'The map will show when all the lines are ready'
  });

  /* ---------- 12-sources-history: רכבת, מוניות, מקורות, ארכיון ---------- */
  A({
    'רכבת ישראל, הרכבת הקלה בירושלים, הכרמלית וכבל אקספרס — היסטוריית מסלולים ותחנות': 'Israel Railways, the Jerusalem Light Rail, the Carmelit and Cable Express: route and stop history',
    'רכבת קלה וכרמלית': 'Light rail and Carmelit', 'מוניות שירות': 'Shared taxis',
    'קווי מוניות השירות שבפיד הארצי — מסלולים, תחנות והשינויים בהם': 'Shared taxi lines in the national feed: routes, stops and their changes',
    'גרסה אחת מתועדת': '1 recorded version',
    'מקור: לוחות הזמנים של רכבת ישראל שפורסמו — ארכיון TransitFeeds (עד 2022) והארכיון של דאטאבוס, צילום אחד בכל חודש': 'Source: published Israel Railways timetables: the TransitFeeds archive (until 2022) and the DataBus archive, one snapshot each month',
    'מקור: אתר מידע לנוסעים שנשמר ב־Internet Archive. כיסוי חלקי.': 'Source: a passenger information website saved on the Internet Archive. Partial coverage.',
    'מקור: ארכיון מרחב ו־Internet Archive.': 'Source: the Merhav archive and the Internet Archive.',
    'מקור: ארכיון אוטובוס פתוח / הסדנא לידע ציבורי.': 'Source: the Open Bus archive / The Public Knowledge Workshop.',
    'מקור: הארכיון היומי של אוטובוס פתוח / הסדנא לידע ציבורי (2017–2022).': 'Source: the Open Bus daily archive / The Public Knowledge Workshop (2017–2022).',
    'מקור: משרד התחבורה (חופש מידע) — קובץ ״מסלול לפי שנים״ 2013–2017. התאריכים משוערים.': 'Source: Ministry of Transport (freedom of information): the "route by years" file 2013–2017. The dates are estimated.',
    'מקור: ארכיון TransitFeeds / OpenMobilityData.': 'Source: the TransitFeeds / OpenMobilityData archive.',
    'מקור: ארכיון הסדנא לידע ציבורי (Open Bus) — צילומים יומיים, 01.2022–07.2026': 'Source: The Public Knowledge Workshop archive (Open Bus): daily snapshots, 01.2022–07.2026',
    'מקור: קובץ הרישוי היומי Gtfs_10_days של משרד התחבורה — הפורמט שמייצג כמה רכבים באותה יציאה': 'Source: the Ministry of Transport daily licensing file Gtfs_10_days, the format that shows several vehicles on the same departure',
    'מקור: הסריקה היומית שלנו — השוואת הפיד הארצי, יום מול יום': 'Source: our daily scan, comparing the national feed day by day',
    'מקור: מאגר ״רישוי מערך האוטובוסים״ של משרד התחבורה (data.gov.il) — סוג וגודל הרכב שנקבעו לקו, שורה לכל מק״ט לכל יום מ-2022': 'Source: the Ministry of Transport "bus network licensing" database (data.gov.il): the vehicle type and size set for the line, a row per makat per day from 2022',
    'מקור: רשימת האשכולות (ClusterToLine) שמשרד התחבורה מפרסם לצד לוח הזמנים — סוג הקו ואשכול המכרז, צילום יומי מ-03.2022 בארכיון הסדנא לידע ציבורי; הייחודיות (תלמידים/לילה/מזינים) — קובץ הנוסעים של המשרד': "Source: the cluster list (ClusterToLine) the Ministry of Transport publishes with the timetable: line type and tender cluster, a daily snapshot from 03.2022 in The Public Knowledge Workshop archive. Special type (students/night/feeder): the ministry's passenger file",
    'צילומי אתרי מידע לנוסעים': 'Passenger information website snapshots',
    'צילומים של אתרי המידע לנוסעים מ-2003, שנשמרו ב-Internet Archive.': 'Snapshots of passenger information websites from 2003, saved on the Internet Archive.',
    'האתרים: otobusim.com (מ-2003), otobusim.co.il (מ-2007) ו-bus.co.il (מ-2010). אלה המקורות לכל מה שלפני 2012. לכל צילום יש קישור למקור ותאריך שמירה. מזהי התחנות פנימיים לכל אתר, ואין התאמה מוכחת למספרי משרד התחבורה.': 'The websites: otobusim.com (from 2003), otobusim.co.il (from 2007) and bus.co.il (from 2010). These are the sources for everything before 2012. Each snapshot has a link to the source and a save date. Stop IDs are internal to each website, with no proven match to Ministry of Transport numbers.',
    'מצב האיסוף': 'Collection status', 'מאגר הצילומים עם המקורות': 'Snapshot database with sources', 'קובצי GTFS ששוחזרו מעמותת מרחב': 'GTFS files recovered from the Merhav association',
    'קובצי GTFS אזוריים מ-2012 של נחמן שלף ועמותת מרחב, ששוחזרו מ-Internet Archive.': 'Regional GTFS files from 2012 by Nachman Shelef and the Merhav association, recovered from the Internet Archive.',
    'קובצי המקור ותאריכיהם': 'Source files and their dates', 'רשת 2012 מאתר מגיעים': 'The 2012 network from the Magihim website', 'צילום יחיד מ-2012': 'A single snapshot from 2012',
    'רצפי תחנות של 3,214 קווים מאתר מגיעים, 2012.': 'Stop sequences of 3,214 lines from the Magihim website, 2012.', 'הנתונים ששוחזרו באתר': 'The recovered data on the site',
    'תהליך בניית רשת מגיעים': 'How the Magihim network was built', 'OpenStreetMap: רישום תחנות 2012': 'OpenStreetMap: 2012 stop registry',
    'מיקומי התחנות ומספריהן ברישום משרד התחבורה מ-2012, כפי שיובא ל-OpenStreetMap.': 'Stop locations and numbers in the 2012 Ministry of Transport registry, as imported into OpenStreetMap.',
    'תהליך הצלבת התחנות': 'How the stops were matched', 'רכבת פתוחה': 'Open Train',
    'רישומי רכבת ישראל: מספר רכבת, תחנה, וזמני הגעה ויציאה מתוכננים ובפועל.': 'Israel Railways records: train number, station, and planned and actual arrival and departure times.',
    'ארכיון רכבת פתוחה': 'Open Train archive', 'משרד התחבורה (חופש מידע)': 'Ministry of Transport (freedom of information)',
    'רצפי תחנות של כל קו מ-2013 עד 2017, מבקשת חופש מידע. התאריכים משוערים ואין שרטוט מסלול.': 'Stop sequences of every line from 2013 to 2017, from a freedom of information request. The dates are estimated and there is no route shape.',
    'קובץ ״מסלול לפי שנים״: רצף התחנות של כל גרסת מסלול בכל מק״ט, מספר הנסיעות שלה בכל שנה ויום הנסיעה האחרון שלה. ממנו ההיסטוריה שלפני התיעוד הרשמי של כל קו (בעיקר 2014–2015), וקווים שהסתיימו לפני 2015. שינוי מסומן ביום שאחרי הנסיעה האחרונה במסלול הקודם. אין בקובץ מספר קו או מפעיל, ושמות התחנות בו הם השמות המאוחרים, ולכן השם נלקח מהתיעוד של התקופה כשיש.': 'The "route by years" file: the stop sequence of every route version under every makat, its number of trips each year and its last trip day. It gives the history before the official records of each line (mostly 2014–2015), and lines that ended before 2015. A change is marked on the day after the last trip on the previous route. The file has no line number or operator, and its stop names are the later names, so the name is taken from the records of the period when there are any.',
    'הקבצים המקוריים': 'The original files', 'סיכום הייבוא': 'Import summary', 'הארכיון הישן של אוטובוס פתוח': 'The old Open Bus archive',
    'קובצי GTFS מ-2015 עד 2018, מארכיון הסדנא לידע ציבורי.': 'GTFS files from 2015 to 2018, from The Public Knowledge Workshop archive.', 'פרויקט אוטובוס פתוח': 'The Open Bus project',
    'התקדמות קליטת הקבצים': 'File import progress', 'רשימת קובצי הארכיון': 'List of archive files', 'ארכיון TransitFeeds / OpenMobilityData': 'TransitFeeds / OpenMobilityData archive',
    'צילומי GTFS מארכיון OpenMobilityData (לשעבר TransitFeeds), 2017 עד 2022.': 'GTFS snapshots from the OpenMobilityData archive (formerly TransitFeeds), 2017 to 2022.',
    'תהליך ההורדה ומיקום הארכיון': 'Download process and archive location', 'רישוי מערך האוטובוסים — משרד התחבורה': 'Bus network licensing: Ministry of Transport',
    'מ-01.2022 והלאה': 'From 01.2022 on', 'סוג וגודל הרכב שנקבע לכל קו בכל יום, ממאגר ב-data.gov.il.': 'The vehicle type and size set for every line on every day, from a database on data.gov.il.',
    'מאגרי המידע הממשלתיים': 'Government databases', 'תהליך קליטת הרישוי': 'Licensing import process', 'ארכיון אופן באס — הסדנא לידע ציבורי': 'Open Bus archive: The Public Knowledge Workshop',
    'צילומים יומיים של הפיד הארצי, כולל שינויים שתוכננו ולא נכנסו לתוקף.': 'Daily snapshots of the national feed, including changes that were planned and never took effect.',
    'תהליך בדיקת הארכיון': 'Archive check process', 'הסריקה היומית שלנו': 'Our daily scan', 'מ-25.07.2026 והלאה': 'From 25.07.2026 on',
    'הורדה יומית של הפיד הארצי והשוואה ליום הקודם. זה המקור החי.': 'A daily download of the national feed, compared with the day before. This is the live source.',
    'תיעוד משרד התחבורה': 'Ministry of Transport documentation', 'קובץ הרישוי היומי Gtfs_10_days': 'The daily licensing file Gtfs_10_days', 'מ-08.2026 והלאה': 'From 08.2026 on',
    'קובץ הרישוי היומי, היחיד שמראה כמה אוטובוסים יוצאים יחד באותה נסיעה. הארכיונים לא שמרו אותו.': 'The daily licensing file, the only one that shows how many buses leave together on the same trip. The archives did not keep it.',
    'תהליך קליטת הנתונים': 'Data import process', 'רכבת קלה': 'Light rail', 'רכבל/כרמלית': 'Cable car/Carmelit',
    '📅 שינויים לפי יום — מה השתנה בכל תאריך, בכל הקווים': '📅 Changes by day: what changed on each date, on all lines', 'הכל': 'All',
    'חיפוש: מספר קו, מק״ט, עיר בדרך, יעד או מפעיל…': 'Search: line number, makat, city on the way, destination or operator…', 'בוטל — מעל שנה': 'Cancelled, over a year',
    'ללא שינויים עדיין': 'No changes yet', 'לא נמצא קו תואם.': 'No matching line found.',
    '🛠️ הודעה: התגלתה תקלה בחלק מהמידע ההיסטורי, והארכיון נבדק ומתעדכן מחדש מול שני המקורות.': '🛠️ Notice: a fault was found in part of the historical data, and the archive is being checked and updated again against both sources.',
    'טווח הנתונים המעודכן והמאומת:': 'Updated and verified data range:', '← היום': '→ today', '(מעבר אימות שני)': '(second verification pass)', '🔄 נתונים מלפני': '🔄 Data from before',
    '(עד מרץ 2017) עדיין בבדיקה מחדש ועשויים להתעדכן בימים הקרובים.': '(until March 2017) are still being rechecked and may be updated in the coming days.',
    'הקובץ לא נטען (': 'The file did not load (', 'לצפייה בקובץ הדחוס נדרש דפדפן מעודכן.': 'An up-to-date browser is needed to view the compressed file.', 'מפת התחנות ההיסטוריות': 'Map of historical stops',
    'קובץ ה־GTFS היומי. התאריך מדויק ליום.': 'The daily GTFS file. The date is exact to the day.',
    'קובצי GTFS מיולי 2012, שנשמרו דרך עמותת מרחב ו־Internet Archive.': 'GTFS files from July 2012, kept via the Merhav association and the Internet Archive.',
    'קובץ ״מסלול לפי שנים״ שהתקבל בבקשת חופש מידע. התאריכים משוערים, ואין בו שרטוט של המסלול.': 'The "route by years" file received in a freedom of information request. The dates are estimated, and it has no route shape.',
    'צילומים שנשמרו ב־Internet Archive. כיסוי חלקי; צילום אינו הודעה על שינוי.': 'Snapshots saved on the Internet Archive. Partial coverage. A snapshot is not a notice of a change.',
    'צילום של רשת האוטובוסים מ־2012, כפי שהופיעה באתר.': 'A snapshot of the bus network from 2012, as it appeared on the website.',
    'הודעות החברות · דן ואגד': 'Operator notices · Dan and Egged',
    'הודעות דן ואגד שנשמרו ב-Internet Archive. התאריך הוא יום הפרסום; הודעות על שינויים זמניים לא מוצגות.': 'Dan and Egged notices saved on the Internet Archive. The date is the publication day. Notices of temporary changes are not shown.',
    'מקור:': 'Source:', 'כל החברות': 'All operators', 'אין הודעות תואמות בשנה הזו.': 'No matching notices this year.', 'הודעה': 'notice',
    '· פורסם': '· published', 'ההודעה בארכיון ↗': 'The notice in the archive ↗',
    'לא הצלחנו לטעון את הנתונים.': 'We could not load the data.', 'ניסיון נוסף': 'Try again', 'טוען את הנתונים…': 'Loading the data…', 'קווי אוטובוס': 'bus lines',
    'הנתונים שנשמרו, מסודרים לפי ימים. פער בתיעוד אינו מעיד שהשירות לא פעל.': 'The saved data, sorted by day. A gap in the records does not mean the service did not run.',
    'רישומי מעבר של רכבת ישראל, מארכיון רכבת פתוחה.': 'Israel Railways passage records, from the Open Train archive.', 'אין נתונים זמינים לחודש הזה.': 'No data available for this month.',
    'מקורות וכיסוי הנתונים': 'Sources and data coverage', 'הקובץ לתאריך הזה טרם נקלט. הנתונים יוצגו כאן לאחר עיבודו.': 'The file for this date has not been imported yet. The data will show here after it is processed.',
    'טוען תחנות…': 'Loading stops…', 'טוען קווים…': 'Loading lines…', 'הצגת עוד תוצאות': 'Show more results', 'טוען רישומי רכבות…': 'Loading train records…',
    'נסיעה': 'Trip', 'שיתוף הקישור לנסיעה הזו': 'Share the link to this trip', '(נקודה בלי מיקום במפה)': '(point with no location on the map)',
    'מקור הנתונים ליום הזה': 'Data source for this day', 'קו אחד': '1 line', 'חודש אחד': 'one month', 'חברות:': 'Operators:', 'אזורים עיקריים:': 'Main areas:'
  });

  /* ---------- 13-app: הדף הראשי ---------- */
  A({
    'הנתונים עוד לא נוצרו — הריצה הראשונה של הצינור תיצור אותם. נסו לרענן מאוחר יותר.': 'The data has not been created yet. The first pipeline run will create it. Try refreshing later.',
    'עוד אפשרויות': 'More options',
    'היסטוריית מסלולים ותחנות: צילומי אתרי מידע לנוסעים מ־2003 בכיסוי חלקי, נתוני GTFS מ־2012 ותיעוד רציף ממרץ 2017. צילום בארכיון אינו הודעה על שינוי.': 'Route and stop history: passenger information website snapshots from 2003 with partial coverage, GTFS data from 2012, and continuous records from March 2017. An archive snapshot is not a notice of a change.',
    'וריאנטים מתועדים': 'recorded variants', 'עם שינויים': 'with changes', 'עודכן:': 'Updated:', 'טוען את רשימת הקווים ברקע…': 'Loading the line list in the background…',
    'אזורי האתר': 'Site sections', 'חיפוש בכל קווי האוטובוס בארץ והיסטוריית השינויים של כל קו': 'Search all bus lines in Israel and the change history of each line',
    'חיפוש תחנות והיסטוריית השינויים שלהן — שינוי שם, הזזה, ביטול': 'Search stops and their change history: renaming, moves, cancellation', '🚏 תחנות': '🚏 Stops',
    'מפה לפי עיר וחודש: תחנות שהשתנו וקווים שהשתנו, כפי שהיו אז': 'A map by city and month: stops and lines that changed, as they were then', '🗺️ מפה': '🗺️ Map',
    'טוען את רשימת הקווים…': 'Loading the line list…', 'חיפוש קו: מספר קו, מק״ט, יעד או מפעיל…': 'Search a line: line number, makat, destination or operator…',
    'חזרה לחיפוש הקווים': 'Back to line search', 'פיד כרונולוגי: בחירת שנה וחודש ורואים כל שינוי שקרה, בכל קו בארץ, לפי תאריך': 'A chronological feed: pick a year and month and see every change that happened, on every line in Israel, by date',
    '🔎 חזרה לחיפוש הקווים': '🔎 Back to line search', '🗓️ שינויים לפי יום': '🗓️ Changes by day', '🗓️ שינויים לפי יום — מה השתנה בכל תאריך, בכל הקווים': '🗓️ Changes by day: what changed on each date, on all lines',
    '🗂️ סינון לפי סוג שינוי': '🗂️ Filter by change type', 'ℹ️ שינוי מספר הרכבים (תגבור) נרשם רק מ-08.2026.': 'ℹ️ Changes in buses per trip (reinforcement) are recorded only from 08.2026.',
    'טוען את רשימת הקווים — החיפוש יעבוד בעוד רגע…': 'Loading the line list. Search will work in a moment…', 'הקו בוטל — מעל שנה': 'Line cancelled, over a year',
    'חלופה בוטלה — מעל שנה': 'Variant cancelled, over a year', 'חלופה בוטלה': 'Variant cancelled', '· תיעוד היסטורי בלבד; מצב נוכחי לא נקבע': '· historical record only. Current status not set',
    'קווים דומים': 'Similar lines', 'אין קו': 'No line', '— קווים דומים': '· similar lines',
    'אין עדיין קווים בקטגוריות שסימנתם — קטגוריות של מסלול ותחנות מצטברות מההשוואות היומיות מכאן והלאה.': 'No lines yet in the categories you marked. Route and stop categories build up from the daily comparisons from now on.',
    'עוד': 'More', 'סגירה': 'Close', '🔔 התראות על שינויים': '🔔 Change notifications', 'עיר, סוגי שינויים ותדירות': 'City, change types and frequency',
    'מה השתנה בכל תאריך, בכל הקווים': 'What changed on each date, on all lines', 'מסלול, תחנות, ביטולים, מפעיל': 'Route, stops, cancellations, operator',
    '📚 על המקורות': '📚 About the sources', 'מאיפה הנתונים ומתי הם מתעדכנים': 'Where the data comes from and when it updates', 'קישור למסך הזה': 'Link to this screen',
    '↩ לתצוגה הקודמת': '↩ Previous view', '✨ לתצוגה החדשה': '✨ New view', 'כל הפרטים על המסך, כמו קודם': 'All the details on screen, as before',
    'פחות מידע על המסך, הפרטים בלחיצה': 'Less on screen, details on click', '📚 המקורות — מאיפה מגיע כל פרט, ועד לאן הוא מגיע': '📚 Sources: where each detail comes from, and how far it goes',
    'צילום אינו הודעה על שינוי, והתאמה לקו של היום היא הצעה, לא הוכחה. הכיסוי של כל מקור חלקי, והקליטה נמשכת.': "A snapshot is not a notice of a change, and a match to today's line is a suggestion, not proof. Each source's coverage is partial, and importing continues.",
    'פרטים': 'Details', 'התאריך הוא יום הפרסום שתועד, לא בהכרח היום שבו השתנה בשטח. הכיסוי חלקי.': 'The date is the recorded publication day, not necessarily the day it changed on the ground. Coverage is partial.',
    'עוד על המקורות': 'More about the sources',
    'רוב היסטוריית הקווים והתחנות מבוססת על צילומי GTFS של משרד התחבורה, שנשמרו אצל גופים שונים. לפני 2012 המקור הוא צילומי אתרי המידע לנוסעים. כשיש פער בין צילומים, היום המדויק לא ידוע.': 'Most of the line and stop history is based on Ministry of Transport GTFS snapshots kept by various bodies. Before 2012 the source is passenger information website snapshots. When there is a gap between snapshots, the exact day is unknown.',
    'השנים מציינות את טווחי המקורות, לא כיסוי מלא לכל יום או לכל קו.': 'The years show the source ranges, not full coverage of every day or every line.', 'מתעד את פורמט הנתונים.': 'documents the data format.',
    'במסגרת': 'Part of', '· נתוני משרד התחבורה וארכיונים ציבוריים, 2003 עד היום · פירוט בסעיף': '· Ministry of Transport data and public archives, 2003 to today · details in the section', 'המקורות': 'Sources',
    'משהו השתבש בדף': 'Something went wrong on the page', 'רענון של הדף בדרך כלל פותר את זה.': 'Refreshing the page usually fixes it.', 'רענון': 'Refresh',
    'לא הצלחנו לטעון את הגרסה העדכנית.': 'We could not load the latest version.'
  });

  /* ---------- מילים קצרות בתוך משפטים שמחולקים בין כמה צמתים ---------- */
  A({
    'כ': 'as', 'ב': 'on', 'ו': 'and', 'ועוד': 'plus', 'שינויים ב-': 'more changes on ', 'לכל': 'All', 'השינויים של': 'changes of', '· יום': '·',
    'יום ראשון': 'Sunday', 'יום שני': 'Monday', 'יום שלישי': 'Tuesday', 'יום רביעי': 'Wednesday', 'יום חמישי': 'Thursday', 'יום שישי': 'Friday', 'יום שבת': 'Saturday',
    'הצג את': 'Show the', 'הסתר את': 'Hide the', 'טבלת הלפני/אחרי המלאה (': 'full before/after table (', 'יציאות ·': 'departures ·', 'השתנו)': 'changed)',
    'מפת המסלול': 'Route map', 'נקודות שנשמרו במפת המקור': 'Points saved on the source map', 'בהשוואה לגרסה הקודמת': 'compared with the previous version',
    'מפת המסלול בהשוואה לגרסה הקודמת': 'Route map compared with the previous version', 'נקודות שנשמרו במפת המקור בהשוואה לגרסה הקודמת': 'Points saved on the source map compared with the previous version',
    'מזהה פנימי במקור': 'Internal ID in the source', 'מק״ט תחנה': 'Stop makat', 'פעמיים': 'twice', 'מבוטלת': 'cancelled',
    'הקו בזמן —': 'Line History ·', 'הקו בזמן — קו': 'Line History · line', 'הקו בזמן — רכבת': 'Line History · train',
    'מסלולים ·': 'routes ·', 'תחנות ·': 'stops ·', 'תחנות הוצלבו למק״ט ·': 'stops matched to a makat ·', '· חפיפה': '· overlap', '% חפיפת תחנות)': '% stop overlap)',
    'התאמה מוצעת לקו ברשת מגיעים מ־2012 (': 'Suggested match to a line in the 2012 Magihim network (', '(לא נצפה מאז': '(not seen since', 'מאז': 'since',
    'מקורות של': 'Sources for', 'נתוני משרד התחבורה,': 'Ministry of Transport data,', 'צילומים מאתרי מידע לנוסעים שנשמרו ב־Internet Archive,': 'Snapshots from passenger information websites saved on the Internet Archive,',
    'הודעות על שינויים בקווים מאתר החברה, שנשמרו ב־Internet Archive,': "Notices of line changes from the operator's website, saved on the Internet Archive,", 'הודעות החברות ·': 'Operator notices ·',
    'דן': 'Dan', 'אגד': 'Egged', 'הצגת השינויים של שנת': 'Show the changes of', 'צילום מצב 2012 ·': '2012 snapshot ·', 'קווים ·': 'lines ·',
    'תחנות · מפה ורצף ←': 'stops · map and sequence →', 'תחנות · רצף התחנות ←': 'stops · stop sequence →', '⌄ הצג עוד — מוצגים': '⌄ Show more · showing', '⌄ הצג עוד — מוצגות': '⌄ Show more · showing', 'מתוך': 'of',
    'לחפש את “': 'Search for “', '” בצילומי אתרי המידע לנוסעים,': '” in the passenger information website snapshots,', 'לצילומי אתרי המידע לנוסעים,': 'To the passenger information website snapshots,',
    'אותר בין': 'Found between', '— היום המדויק אינו ידוע': '· the exact day is unknown', 'תוכנן ל-': 'Planned for ', 'השינוי האחרון:': 'Last change:', 'לא נמצא': 'not found',
    'בשנת': 'in', 'ב-': 'on ', 'ל-': 'to ', 'בין': 'Between', 'בערך ב-': 'Around ', 'יחד': 'together', 'נוסף': 'Added',
    'תחנות': 'stops', 'תחנה': 'Stop', 'חלופה': 'Variant', 'חלופות': 'variants', 'כיוון': 'Direction', 'מסלול': 'Route', '· חלופה': '· variant', 'כיוונים ·': 'directions ·',
    'מונית שירות ·': 'Shared taxi ·', 'מונית שירות מוניות': 'shared taxi', 'רכבת ישראל ·': 'Israel Railways ·', 'נקודות': 'points', 'נסיעות ←': 'trips →', 'נסיעות': 'trips',
    'קובץ רכבת': 'Rail file', 'נקלטו': 'Imported', 'קבוצות קבצים.': 'file groups.', 'הצגת ימים נוספים (': 'Show more days (', 'תוקף לוח השירות:': 'Service timetable valid:',
    'לא נמצאו': 'No', 'תואמים בצילום הזה.': 'matching in this snapshot.', 'קובץ המקור': 'Source file', 'בתוקף מ־': 'valid from ',
    'אתרי המידע לנוסעים בשנת': 'Passenger information websites in', ': צילומים של': ': snapshots of', 'מאתרי החברות, מ': "from the operators' websites, from",
    'ימים': 'days', 'חודשים': 'months', 'עוצר גם': 'Also stops at', 'רחובות': 'streets', 'שכונות': 'neighborhoods', 'מתחיל ב': 'Starts at', 'מסתיים ב': 'Ends at',
    'רכבת קלה': 'Light rail', 'הקו הבוחן': 'HaKav HaBochen', 'ימי חול': 'Weekdays',
    'השינויים של היום': "Today's changes", 'ההרשמה ל': 'The sign-up for', 'הוסרה': 'was removed', 'רשומים להתראות על קווי': 'Signed up for notifications on the lines of',
    '— לחיצה מסירה את העיר מההרשמה': '· click to remove the city from the sign-up', '🔔 רשומים:': '🔔 Signed up:', 'הרשמה להתראות על כל שינוי מהותי בקווים של': 'Sign up for notifications on every major change on the lines of',
    '🔔 הרשמה:': '🔔 Get updates:', 'הרשמה להתראות על קווי': 'Sign up for notifications on the lines of', 'קו (מקט': 'Line (makat'
  });

  var T = '(\\d{1,2}:\\d{2}(?: \\(תגבור\\))?(?:, \\d{1,2}:\\d{2}(?: \\(תגבור\\))?)*)(?: ועוד (\\d+))?';
  var tl = function (t, more) { return t.replace(/ \(תגבור\)/g, ' (reinforcement)') + (more ? ' and ' + more + ' more' : ''); };
  function tgb(s) {
    var m, t = String(s).trim();
    if ((m = new RegExp('^ביציאה היחידה ביום מתוכננים עכשיו (\\d+) אוטובוסים במקום (\\d+) \\(תגבור\\)$').exec(t))) return 'On the only departure of the day, ' + m[1] + ' buses are now planned instead of ' + m[2] + ' (reinforcement)';
    if ((m = new RegExp('^ב-' + T + ' מתוכננים עכשיו (\\d+) אוטובוסים \\(תגבור חדש\\)$').exec(t))) return 'At ' + tl(m[1], m[2]) + ', ' + m[3] + ' buses are now planned (new reinforcement)';
    if ((m = /^התגבור ביציאה היחידה ביום בוטל — אוטובוס אחד במקום (\d+)$/.exec(t))) return 'The reinforcement on the only departure of the day was cancelled: 1 bus instead of ' + m[1];
    if ((m = /^התגבור בוטל בכל היציאות — אוטובוס אחד במקום (\d+)$/.exec(t))) return 'The reinforcement was cancelled on all departures: 1 bus instead of ' + m[1];
    if ((m = new RegExp('^התגבור (?:של|ביציאות) ' + T + ' בוטל \\((\\d+) ← (\\d+) אוטובוסים\\)$').exec(t))) return 'The reinforcement at ' + tl(m[1], m[2]) + ' was cancelled (' + m[3] + ' → ' + m[4] + ' buses)';
    if ((m = new RegExp('^(?:ב-|ביציאות )' + T + ' — (\\d+) ← (\\d+) אוטובוסים \\(תגבור\\)$').exec(t))) return 'At ' + tl(m[1], m[2]) + ': ' + m[3] + ' → ' + m[4] + ' buses (reinforcement)';
    if ((m = new RegExp('^תגבור חדש ביציאות ' + T + ' — (\\d+) אוטובוסים בכל אחת$').exec(t))) return 'New reinforcement at ' + tl(m[1], m[2]) + ': ' + m[3] + ' buses on each';
    return null;
  }
  // רשימת תחנות עם מק"ט: "א (1), ב (2) ועוד 3"
  function stopList(s) {
    var m = /^(.+?)(?: ועוד (\d+))?$/.exec(String(s).trim()), items = m[1].split(', ');
    if (!items.every(function (x) { return /^.+ \([\w:.\-]+\)(?: ×\d+)?$/.test(x); })) return null;
    return items.map(function (x) { var y = /^(.+) \(([\w:.\-]+)\)( ×\d+)?$/.exec(x); return K(y[1]) + ' (' + y[2] + ')' + (y[3] || ''); }).join(', ') + (m[2] ? ' and ' + m[2] + ' more' : '');
  }
  var N = '([\\d,]+)';
var PB = { 'איסוף והורדה': 'pick-up and drop-off', 'איסוף בלבד': 'pick-up only', 'הורדה בלבד': 'drop-off only', 'ללא עצירה': 'no stop' };
  var UIP = [
    // הערות הלו"ז בנתונים (tools/schedule_diff.py, scan_vcnt_daily.py)
    R('מספר היציאות \\(([^()]+)\\) השתנה מ-(\\d+) ל-(\\d+)', function (m, d, a, b) { var x = dayLbl(d); return x ? 'Departures (' + x + ') changed from ' + a + ' to ' + b : m; }),
    R('(נוספו|ירדו|שעות חדשות|במקום): ' + T, function (m, k, t, more) { return { 'נוספו': 'Added', 'ירדו': 'Removed', 'שעות חדשות': 'New times', 'במקום': 'Instead of' }[k] + ': ' + tl(t, more); }),
    R('לוח הזמנים \\(([^(),]+), (\\d+) יציאות\\) השתנה', function (m, d, n) { var x = dayLbl(d); return x ? 'Timetable (' + x + ', ' + n + ' departures) changed' : m; }),
    R('שינוי תגבור \\(([^()]+)\\): ([^·]+)', function (m, d, r) { var x = dayLbl(d), y = tgb(r); return x && y ? 'Reinforcement change (' + x + '): ' + y : m; }),
    [/^(?:ב|ה|תגבור).+(?:\(תגבור(?: חדש)?\)|במקום \d+|אוטובוסים\)|בכל אחת)$/, function (m) { return tgb(m) || m; }],
    R('נתוני משרד התחבורה \\(חופש מידע, ״מסלול לפי שנים״\\): המסלול הקודם נסע לאחרונה ב-' + D + '\\.', 'Ministry of Transport data (freedom of information, "route by years"): the previous route last ran on $1.'),
    R('נתוני משרד התחבורה \\(חופש מידע, "מסלול לפי שנים"\\): המסלול הקודם נסע לאחרונה ב-' + D + '\\.', 'Ministry of Transport data (freedom of information, "route by years"): the previous route last ran on $1.'),
    R('נתוני משרד התחבורה \\(חופש מידע, ["״]מסלול לפי שנים["״]\\): הקובץ מתחיל בסוף (\\d{4}), והקו כבר נסע אז\\. מועד הפתיחה אינו ידוע\\.', 'Ministry of Transport data (freedom of information, "route by years"): the file starts at the end of $1, and the line was already running then. The opening date is unknown.'),
    R('נתוני משרד התחבורה \\(חופש מידע, ["״]מסלול לפי שנים["״]\\): מופיע בקובץ לראשונה ב-(\\d{4}) \\(עד ' + D + '\\)\\. ייתכן שנסע גם קודם\\.', 'Ministry of Transport data (freedom of information, "route by years"): first appears in the file in $1 (until $2). It may have run earlier too.'),
    R('מצב הקו ב-' + D + ' — מארכיון TransitFeeds של הפיד הארצי של משרד התחבורה\\. השינויים שבין ' + D + ' לתיעוד הבא אירעו בתאריכים שטרם נמדדו\\.', "The line's state on $1, from the TransitFeeds archive of the Ministry of Transport national feed. The changes between $2 and the next record happened on dates not yet measured."),
    R('צילום מהארכיון מלפני שינוי היעד של (\\d{4}-\\d{2}-\\d{2}) — המסלול והתחנות לא השתנו בפועל, רק שם היעד ברישום', function (m, d) { return 'An archive snapshot from before the destination change of ' + d.split('-').reverse().join('.') + '. The route and stops did not actually change, only the destination name in the registry'; }),
    R('המסלול והתחנות כפי שהיו לפני השינוי של (\\d{4}-\\d{2}-\\d{2}) \\(צילום מהארכיון\\) — המסלול אכן שונה מהנוכחי', function (m, d) { return 'The route and stops as they were before the change of ' + d.split('-').reverse().join('.') + ' (archive snapshot). The route really is different from the current one'; }),
    R('היעד שוּנה: ([^·]+) ← ([^·]+)', function (m, a, b) { return 'Destination changed: ' + destTxt(a) + ' → ' + destTxt(b); }),
    R('היעד שונה: ([^·]+) ← ([^·]+)', function (m, a, b) { return 'Destination changed: ' + destTxt(a) + ' → ' + destTxt(b); }),
    R('המפעיל הוחלף: ([^·]+) ← ([^·]+)', function (m, a, b) { return 'Operator changed: ' + O(a) + ' → ' + O(b); }),
    R('הנגישות שוּנתה: ([^·]+) ← ([^·]+)', function (m, a, b) { var W = { 'אינו נגיש לכיסא גלגלים': 'not wheelchair accessible', 'נגיש לכיסא גלגלים': 'wheelchair accessible' }; return W[a] && W[b] ? 'Accessibility changed: ' + W[a] + ' → ' + W[b] : m; }),
    R('שינוי שתוכנן ל-' + D + ' לא נכנס לתוקף: הווריאנט בוטל ב-' + D + ', ירד מהרישום לפני שהתחיל', 'A change planned for $1 did not take effect: the variant was cancelled on $2, removed from the registry before it started'),
    R('שינוי שתוכנן ל-' + D + ' לא נכנס לתוקף: ([^·]+)', function (m, d, r) { return 'A change planned for ' + d + ' did not take effect: ' + P(r); }),
    R('פורסם לראשונה ב-' + D + ' \\(מארכיון אופן באס\\)', 'First published on $1 (from the Open Bus archive)'),
    R('שינוי בהגדרות האיסוף וההורדה: ([^·]+) — השתנ(תה|ו) מ(איסוף והורדה|איסוף בלבד|הורדה בלבד|ללא עצירה) ל(איסוף והורדה|איסוף בלבד|הורדה בלבד|ללא עצירה)', function (m, s, w, a, b) { return 'Pick-up and drop-off settings changed: ' + KL(s) + ' changed from ' + PB[a] + ' to ' + PB[b]; }),
    R('([^·:]+) — השתנ(תה|ו) מ(איסוף והורדה|איסוף בלבד|הורדה בלבד|ללא עצירה) ל(איסוף והורדה|איסוף בלבד|הורדה בלבד|ללא עצירה)', function (m, s, w, a, b) { return KL(s) + ' changed from ' + PB[a] + ' to ' + PB[b]; }),
    R('סוג הרכב ברישוי שונה: ([^·]+) ← לא מוגדר \\(המשרד כבר לא קובע לקו סוג רכב\\)', function (m, a) { var x = veh(a); return x ? 'Licensed vehicle type changed: ' + x + ' → not set (the ministry no longer sets a vehicle type for the line)' : m; }),
    R('סוג הרכב ברישוי שונה: לא מוגדר ← ([^·]+) \\(עד עכשיו המשרד לא קבע לקו סוג רכב\\)', function (m, a) { var x = veh(a); return x ? 'Licensed vehicle type changed: not set → ' + x + ' (until now the ministry did not set a vehicle type for the line)' : m; }),
    R('סוג הרכב ברישוי שונה: ([^·]+) ← ([^·]+)', function (m, a, b) { var x = veh(a), y = veh(b); return x && y ? 'Licensed vehicle type changed: ' + x + ' → ' + y : m; }),
    R('סוג הקו ברישוי שונה: ([^·]+) ← ([^·]+) \\(הרכב: ([^·]+)\\)', function (m, a, b, c) { var z = veh(c); return 'Licensed line type changed: ' + lt(a) + ' → ' + lt(b) + ' (vehicle: ' + (z || K(c)) + ')'; }),
    R('סוג הקו ברשימת האשכולות של משרד התחבורה שונה: ([^·]+) ← ([^·]+)', function (m, a, b) { return 'Line type in the Ministry of Transport cluster list changed: ' + lt(a) + ' → ' + lt(b); }),
    R('ייחודיות הקו בקובץ הנוסעים של המשרד שונתה: ([^·]+) ← ([^·]+)', function (m, a, b) { return "Special line type in the ministry's passenger file changed: " + lt(a) + ' → ' + lt(b); }),
    R('הקו לא היה ברישום מ-' + D + ' עד ' + D + ' \\((\\d+) (ימים|חודשים)\\) — ואז חזר לפעול', function (m, a, b, n, u) { return 'The line was not in the registry from ' + a + ' to ' + b + ' (' + n + (u === 'ימים' ? ' days' : ' months') + '), then ran again'; }),
    R('מסלול חדש: ([^·]+) – ([^·]+) \\(קודם: ([^·]+) – ([^·]+)\\)', function (m, a, b, c, d) { return 'New route: ' + K(a) + ' – ' + K(b) + ' (before: ' + K(c) + ' – ' + K(d) + ')'; }),
    R('תוכנן ל-' + D + ' · בוטל ב-' + D, 'Planned for $1 · cancelled on $2'),
    R('📅 תוכנן ל-' + D + ' · בוטל ב-' + D, '📅 Planned for $1 · cancelled on $2'),
    R('📅 היה אמור להיכנס ב-' + D + ' אבל (ירד מהרישום ופורסם שוב לאותו תאריך|נדחה ל-' + D + ')', function (m, a, r, b) { return '📅 Was due to start on ' + a + ' but ' + (b ? 'was postponed to ' + b : 'was removed from the registry and published again for the same date'); }),
    // תאריכים ודיוק (evDate)
    R('בין ' + D + ' ל-' + D + ' — לפי נתוני משרד התחבורה \\(חופש מידע\\)', 'Between $1 and $2, by Ministry of Transport data (freedom of information)'),
    R('בערך ב-' + D + ', יום אחרי הנסיעה האחרונה במסלול הקודם \\(' + D + '\\) — לפי נתוני משרד התחבורה \\(חופש מידע\\)', 'Around $1, the day after the last trip on the previous route ($2), by Ministry of Transport data (freedom of information)'),
    R('בערך ב-' + D + ' — לפי נתוני משרד התחבורה \\(חופש מידע\\)', 'Around $1, by Ministry of Transport data (freedom of information)'),
    R('אותר בין ' + D + ' ל-' + D, 'Found between $1 and $2'),
    R('אותר בין ' + D + ' ל-' + D + ' — (\\d+) ימים בין צילומי הארכיון, ולכן היום המדויק אינו ידוע', 'Found between $1 and $2: $3 days between archive snapshots, so the exact day is unknown'),
    R('אותר בין ' + D + ' ל-' + D + ' — היום המדויק אינו ידוע', 'Found between $1 and $2. The exact day is unknown'),
    R('בחירת האירוע מ-([^·]+?): ([^·]+)', function (m, d, k) { var x = P(k); return x !== k ? 'Pick the event from ' + d + ': ' + x : m; }),
    // מספרים ויחידות
    R(N + ' גרסאות מתועדות', '$1 recorded versions'), R(N + ' נסיעות ביום', '$1 trips a day'), R(N + ' תחנות', '$1 stops'), R(N + ' קווים', '$1 lines'),
    R(N + ' שינויים', '$1 changes'), R(N + ' חלופות', '$1 variants'), R(N + ' כיוונים', '$1 directions'), R(N + ' מסלולים', '$1 routes'), R(N + ' נסיעות', '$1 trips'),
    R(N + ' רכבות', '$1 trains'), R(N + ' הודעות', '$1 notices'), R(N + ' ימים', '$1 days'), R(N + ' חודשים', '$1 months'), R(N + ' ערים', '$1 cities'),
    R(N + ' תחנות נוספו', '$1 stops added'), R(N + ' תחנות ירדו', '$1 stops removed'), R(N + ' תחנות שבוטלו זמנית', '$1 stops cancelled temporarily'), R(N + ' תחנות חלופיות', '$1 alternative stops'),
    R(N + ' תחנות משותפות', '$1 shared stops'), R('· ' + N + ' תחנות משותפות', '· $1 shared stops'), R(N + ' מק״טים אפשריים', '$1 possible makats'),
    R(N + ' רק כאן', '$1 only here'), R(N + ' רק בחלופה השנייה', '$1 only in the other variant'), R(N + ' תחנות\\.', '$1 stops.'),
    R(N + ' תחנות בגרסה זו\\.', '$1 stops in this version.'), R(N + ' תחנות בגרסה המוצגת\\.', '$1 stops in the shown version.'),
    R('\\((\\d+) תחנות בגרסה הזו\\)', '($1 stops in this version)'), R(N + ' נסיעות בשבעה ימים מ־' + D, '$1 trips in seven days from $2'),
    R(N + ' רכבות שונות — בלו״ז שבעמוד הקו', '$1 different trains, in the timetable on the line page'),
    R(N + ' אוטובוסים יוצאים בשעה זו \\(תגבור\\)', '$1 buses leave at this time (reinforcement)'),
    R('(\\d+) הימים האחרונים', 'the last $1 days'), R('ועוד (\\d+) ▾', '$1 more ▾'), R('ועוד ' + N + ' נסיעות ←', '$1 more trips →'),
    R('· ➕ (\\d+) תחנות', '· ➕ $1 stops'), R('· ➖ (\\d+) תחנות', '· ➖ $1 stops'), R('· ' + N + ' מסלולים תואמים', '· $1 matching routes'),
    R('(\\d+) מסומנות', '$1 selected'), R('מאז ' + D, 'since $1'), R('\\(לא נצפה מאז ' + D + '\\)', '(not seen since $1)'), R('ב-' + D, 'on $1'), R('בשנת (\\d{4})', 'in $1'),
    R('מ-' + D, 'from $1'), R('עד ' + D, 'until $1'), R('פעלה ' + D + ' – ' + D + '\\.', 'Ran $1 – $2.'),
    R('קו (\\S+)', 'line $1'), R('קו (\\S+) · ([^·]+)', function (m, n, d) { return 'line ' + n + ' · ' + destTxt(d); }),
    R('חלופה (\\S+)', function (m, a) { return HE.test(a) ? m : 'Variant ' + a; }), R('חלופות ([^·]+)', function (m, a) { return HE.test(a.replace(/ ועוד | ו-/g, '')) ? m : 'Variants ' + a.replace(' ועוד ', ' and ').replace(' ו-', ' and ') + (/ ועוד /.test(a) ? ' more' : ''); }),
    R('כיוון (\\S+) · חלופה ([^·]+)', function (m, d, a) { var x = { 'ללא סימון': 'unmarked', '# · ראשית': '# · main' }[a] || (HE.test(a) ? null : a); return x ? 'Direction ' + d + ' · variant ' + x : m; }),
    R('כיוון (\\S+)', function (m, a) { return HE.test(a) ? m : 'Direction ' + a; }),
    R('מק״ט (\\S+)', 'Makat $1'), R('מק"ט (\\S+)', 'Makat $1'), R('מק״ט תחנה (\\S+)', 'Stop makat $1'), R('מזהה פנימי במקור (\\S+)', 'Internal ID in the source $1'),
    R('מק״ט (\\S+) לא נמצא', 'Makat $1 not found'), R('קו \\(מקט (\\S+)\\)', 'Line (makat $1)'),
    R('התאמה משוערת למק״ט (\\S+)', 'Estimated match to makat $1'), R('מק״ט חדש לתחנה \\(קודם (\\S+)\\)', 'New makat for the stop (before: $1)'),
    R('🛤️ רציף ([^·]+)', '🛤️ Platform $1'), R('רציף (\\S+)', 'Platform $1'), R('([^·]+) · רציף (\\S+)', function (m, s, p) { return K(s) + ' · platform ' + p; }),
    R('⛔ ([^·]+)', function (m, a) { var x = P(a); return x !== a ? '⛔ ' + x : m; }),
    R('עוצר כאן (פעמיים|(\\d+) פעמים) — עצירה ([^·]+) ו-(\\d+)', function (m, w, n, a, b) { return 'Stops here ' + (n ? n + ' times' : 'twice') + ': stop ' + a + ' and ' + b; }),
    R('עצירה (\\d+)', 'Stop $1'), R('תחנה (\\d+) במסלול (\\S+)', 'Stop $1 on route $2'),
    R('מפה: הזזת התחנה מהמיקום הישן לחדש, ' + N + ' מטרים', 'Map: the stop moved from the old location to the new one, $1 meters'),
    R('הלו״ז כפי שהיה בגרסת ' + D, 'The timetable as it was in the version of $1'), R('הלו"ז כפי שהיה בגרסת ' + D, 'The timetable as it was in the version of $1'),
    R('אותן (\\d+) תחנות', 'the same $1 stops'), R('(\\d+) מתוך (\\d+) התחנות משותפות', '$1 of $2 stops shared'),
    R('כל (\\d+) התחנות של החלופה שבוטלה נמצאות גם בה', 'all $1 stops of the cancelled variant are also on it'),
    R('(\\d+) מתוך (\\d+) התחנות של החלופה שבוטלה נמצאות גם בה', '$1 of the $2 stops of the cancelled variant are also on it'),
    R('מסלול משוער — חישוב על כבישי היום דרך (\\d+) מ-(\\d+) (הנקודות שנשמרו במקור|התחנות), כ-([\\d.]+) ק"מ', function (m, n, t, w, km) { return "Estimated route: calculated on today's roads through " + n + ' of ' + t + (w === 'התחנות' ? ' stops' : ' points saved in the source') + ', about ' + km + ' km'; }),
    R('מסלול משוער — קו ישר דרך (\\d+) מ-(\\d+) התחנות שהוצלבו', 'Estimated route: a straight line through $1 of $2 matched stops'),
    R('מסלול משוער 2012 — חישוב על כבישי היום דרך (\\d+) מ-(\\d+) התחנות שמיקומן ידוע', "Estimated 2012 route: calculated on today's roads through $1 of $2 stops with a known location"),
    R('מסלול משוער — חישוב על כבישי היום דרך (\\d+) מ-(\\d+) התחנות, כ-([\\d.]+) ק"מ', "Estimated route: calculated on today's roads through $1 of $2 stops, about $3 km"),
    // תחנות ושמות
    R('([^·]+) · (\\d+) · (מבוטלת|תחנה חלופית)', function (m, s, c, w) { return K(s) + ' · ' + c + ' · ' + (w === 'מבוטלת' ? 'cancelled' : 'alternative stop'); }),
    R('([^·]+) · (מבוטלת|תחנה חלופית)', function (m, s, w) { return K(s) + ' · ' + (w === 'מבוטלת' ? 'cancelled' : 'alternative stop'); }),
    [/^.+ \([\w:.\-]+\)(?: ×\d+)?(?:, .+ \([\w:.\-]+\)(?: ×\d+)?)*(?: ועוד \d+)?$/, function (m) { return stopList(m) || m; }],
    [/^[➕➖] .+ \([\w:.\-]+\)/, function (m) { var x = stopList(m.slice(2)); return x ? m.slice(0, 2) + x : m; }],
    R('([^·]+) \\(מעגלי\\)', function (m, a) { return K(a.replace(/^([^·]+?), /, function (q, c) { return P(c) + ', '; })) + ' (circular)'; }),
    R('([^:]+): ([^·]+) – ([^·]+)', function (m, c, a, b) { return any(c, a, b) ? K(c) + ': ' + K(a) + ' – ' + K(b) : m; }),
    R('([^:·]+) – ([^:·]+)', function (m, a, b) { return any(a, b) ? K(a) + ' – ' + K(b) : m; }),
    R('מונית שירות · ([^:·]+): ([^·]+)', function (m, c, a) { return 'Shared taxi · ' + K(c) + ': ' + a.split(' ↔ ').map(K).join(' ↔ '); }),
    R('מונית שירות · ([^·]+) ↔ ([^·]+)', function (m, a, b) { return 'Shared taxi · ' + K(a) + ' ↔ ' + K(b); }),
    R('([^·]+)<->([^·]+)', function (m, a, b) { return any(a, b.replace(/-\d+[#א-ת]?$/, '')) ? destTxt(m) : m; }),
    R('([^·←]+) ← ([^·←]+)', function (m, a, b) { return any(a, b) ? K(a) + ' → ' + K(b) : m; }),
    R('([^·←]+) ← ([^·←]+) \\((\\d+)\\)', function (m, a, b, n) { return any(a, b) ? K(a) + ' → ' + K(b) + ' (' + n + ')' : m; }),
    R('מסלול (\\d+) · (.*) ← (.*)', function (m, n, a, b) { return 'Route ' + n + ' · ' + K(a) + ' → ' + K(b); }),
    R('([^·]+) · ' + N + ' תחנות · רצף התחנות ←', function (m, a, n) { return K(a) + ' · ' + n + ' stops · stop sequence →'; }),
    R('([^·]+) · ' + N + ' מסלולים · ' + N + ' תחנות · מפה ורצף ←', function (m, a, r, n) { return K(a) + ' · ' + r + ' routes · ' + n + ' stops · map and sequence →'; }),
    R('2012 · ([^·]+) ← ([^·]+) · ' + N + ' תחנות', function (m, a, b, n) { return '2012 · ' + K(a) + ' → ' + K(b) + ' · ' + n + ' stops'; }),
    R('([^·]+) ← ([^·]+) · ' + N + ' תחנות', function (m, a, b, n) { return K(a) + ' → ' + K(b) + ' · ' + n + ' stops'; }),
    R('כל הרכבות בכיוון ([^·]+) ← ([^·]+)', function (m, a, b) { return 'All trains in the direction ' + K(a) + ' → ' + K(b); }),
    // התראות
    R('ההרשמה ל(.+) הוסרה', function (m, c) { return 'The sign-up for ' + K(c) + ' was removed'; }),
    R('רשומים להתראות על קווי ([^·]+) — לחיצה מסירה את העיר מההרשמה', function (m, c) { return 'Signed up for notifications on the lines of ' + K(c) + ' · click to remove the city from the sign-up'; }),
    R('🔔 רשומים: ([^·]+) ✓', function (m, c) { return '🔔 Signed up: ' + K(c) + ' ✓'; }),
    R('הרשמה להתראות על כל שינוי מהותי בקווים של ([^·]+)', function (m, c) { return 'Sign up for notifications on every major change on the lines of ' + K(c); }),
    R('🔔 הרשמה: ([^·]+)', function (m, c) { return '🔔 Get updates: ' + K(c); }),
    R('— רשומים ל-(\\d+) ערים', '· signed up for $1 cities'), R('— רשומים ל([^·]+)', function (m, c) { return '· signed up for ' + c.split(' ו').map(K).join(' and '); }),
    R('״(.+)״ לא נמצאה בין ערי הקצה של הקווים — בחרו שם מהרשימה שנפתחת בהקלדה', function (m, c) { return '"' + c + '" was not found among the end cities of the lines. Pick a name from the list that opens as you type'; }),
    R('"(.+)" לא נמצאה בין ערי הקצה של הקווים — בחרו שם מהרשימה שנפתחת בהקלדה', function (m, c) { return '"' + c + '" was not found among the end cities of the lines. Pick a name from the list that opens as you type'; }),
    R('✗ נשמר, אבל ההתראות לא יגיעו: ([^·]+)', function (m, w) { return '✗ Saved, but notifications will not arrive: ' + P(w); }),
    R('✗ ההתראות לא פעילות בדפדפן הזה: ([^·]+)', function (m, w) { return '✗ Notifications are off in this browser: ' + P(w); }),
    // חיפוש וארכיון
    R('\\(מוצגים (\\d+)\\)', '(showing $1)'), R('חיפוש ([^·]+) בשנת (\\d{4})', function (m, l, y) { return 'Search ' + P(l) + ' in ' + y; }), R('חיפוש (.+): מספר, שם או עיר…', function (m, l) { return 'Search ' + P(l) + ': number, name or city…'; }),
    R('אתרי המידע לנוסעים בשנת (\\d{4})', 'Passenger information websites in $1'), R(N + ' קווים \\(([^()]+)\\)', function (m, n) { return m; }),
    R('מ־(\\d+) חודשים', 'from $1 months'), R('קבצי[םן] .*', function (m) { return m; }),
    R('נתוני משרד התחבורה, (\\d{4})', 'Ministry of Transport data, $1'),
    R('צילומים מאתרי מידע לנוסעים שנשמרו ב־Internet Archive, (\\d{4})', 'Snapshots from passenger information websites saved on the Internet Archive, $1'),
    R('הודעות על שינויים בקווים מאתר החברה, שנשמרו ב־Internet Archive, (\\d{4})', "Notices of line changes from the operator's website, saved on the Internet Archive, $1"),
    R('הצגת השינויים של שנת (\\d{4})', 'Show the changes of $1'), R('מקורות של (\\d{4}):', 'Sources for $1:'),
    R('לחפש את “(.+)” בצילומי אתרי המידע לנוסעים, (\\d{4})', 'Search for “$1” in the passenger information website snapshots, $2'),
    R('לצילומי אתרי המידע לנוסעים, (\\d{4})', 'To the passenger information website snapshots, $1'),
    R('הודעות החברות · ([^·]+)', function (m, a) { return 'Operator notices · ' + a.split(' ו').map(O).join(' and '); }),
    R('([^·]+) · פורסם ' + D, function (m, o, d) { return O(o) + ' · published ' + d; }),
    R('קובץ רכבת (\\d{4}) ↗', 'Rail file $1 ↗'), R('קובץ המקור (\\d+) ↗', 'Source file $1 ↗'),
    R('נקלטו ' + N + ' מתוך ' + N + ' קבוצות קבצים\\.', 'Imported $1 of $2 file groups.'), R('תוקף לוח השירות: ' + D + '–' + D + '\\.', 'Service timetable valid: $1–$2.'),
    R('הצגת ימים נוספים \\((\\d+)\\)', 'Show more days ($1)'), R('לא נמצאו ([^·]+) תואמים בצילום הזה\\.', function (m, l) { return 'No matching ' + P(l) + ' in this snapshot.'; }),
    R('רכבת ישראל · (\\d+) נקודות ([▴▾])', 'Israel Railways · $1 points $2'), R('הקו בזמן — רכבת (\\S+) \\(([^·]+)\\)', 'Line History · train $1 ($2)'),
    R('הקו בזמן — ([^·]+)', function (m, a) { var x = P(a); return 'Line History · ' + (x !== a ? x : K(a)); }),
    R('([^·]+): ' + N, function (m, a, n) { var x = P(a); return x === a ? m : x + ': ' + n; }),
    R('([^·]+) · (\\d{1,2}\\.\\d{1,2}\\.\\d{4})', function (m, a, d) { var x = P(a); return x === a ? m : x + ' · ' + d; }),
    R('השינוי האחרון: ' + D, 'Last change: $1'),
    // מפה
    R('(\\d[\\d,]*) תחנות ([^·]+) השתנו ([^·]+)', function (m, n, c, p) { return n + ' stops ' + cityIn(c) + ' changed ' + per(p); }),
    R('אין תחנות ([^·]+) שהשתנו ([^·]+)', function (m, c, p) { return 'No stops ' + cityIn(c) + ' changed ' + per(p); }),
    R('כל הארץ: (\\d[\\d,]*) קווים השתנו ([^·]+) — על המפה רק הם, לא כל קווי הארץ', function (m, n, p) { return 'All of Israel: ' + n + ' lines changed ' + per(p) + '. Only they are on the map, not all lines in Israel'; }),
    R('· (\\d[\\d,]*) מובלטים', '· $1 highlighted'), R('· ל-(\\d[\\d,]*) מהמסומנים אין שרטוט מאותו זמן', '· $1 of the marked have no shape from that time'),
    R('(\\d[\\d,]*) קווים של ([^·]+) היו בתוקף ([^·]+)', function (m, n, c, p) { return n + ' lines of ' + K(c) + ' were in force ' + per(p); }),
    R('· (\\d[\\d,]*) קווים השתנו באותה שנה', '· $1 lines changed that year'), R('· (\\d[\\d,]*) מהם השתנו באותו חודש', '· $1 of them changed that month'),
    R('מצייר (\\d[\\d,]*) תחנות…', 'Drawing $1 stops…'), R('טוען את קווי ([^·]+) כפי שהיו (.+)…', function (m, c, p) { return 'Loading the lines of ' + K(c) + ' as they were ' + per(p) + '…'; }),
    // תיאור החלופות (04-variants, alt-desc)
    [/^.+$/, function (m) { return HE.test(m) ? (altDesc(m) || m) : m; }]
  ];
  // "בחולון" / "בכל הארץ"; "ב-09.2026" / "בשנת 2025" / "בסוף 2025"
  function cityIn(c) { c = String(c).trim(); if (c === 'בכל הארץ') return 'in all of Israel'; return 'in ' + K(c.replace(/^ב/, '')); }
  function per(p) { p = String(p).trim(); var m;
    if ((m = /^ב-(\d{2}\.\d{4})$/.exec(p))) return 'in ' + m[1]; if ((m = /^בשנת (\d{4})$/.exec(p))) return 'in ' + m[1];
    if ((m = /^בסוף (\d{4})$/.exec(p))) return 'at the end of ' + m[1]; if ((m = /^בסוף (\d{2})\.(\d{4})$/.exec(p))) return 'at the end of ' + m[1] + '.' + m[2]; return P(p); }

  // ימים בלו"ז ("ראשון–חמישי", "שלישי ורביעי") ובהערות ("ימי ראשון")
  UIP.unshift([/^[א-ת ,–]+$/, function (m) { return dayLbl(m) || m; }]);


  /* ---------- הערות נוספות מהנתונים ---------- */
  A({
    'בטא 0.8': 'Beta 0.8', '© 2026 שלמה הרטמן · נבנה בעזרת בינה מלאכותית לפי הנחיותיו · מותר לצטט ולקשר בציון המקור ·': '© 2026 Shlomo Hartman · Built with AI, following his directions · You may quote and link with credit ·',
    '· מק״ט': '· makat', 'הווריאנט נעלם מהרישום': 'The variant disappeared from the registry',
    'הווריאנט נעלם מהרישום (ארכיון אופן באס)': 'The variant disappeared from the registry (Open Bus archive)',
    'הווריאנט נעלם מהרישום (ארכיון אופן באס, תאריך מדויק)': 'The variant disappeared from the registry (Open Bus archive, exact date)',
    'הווריאנט הופיע ברישום': 'The variant appeared in the registry', 'הווריאנט הופיע ברישום (ארכיון אופן באס)': 'The variant appeared in the registry (Open Bus archive)',
    'הווריאנט הופיע ברישום (ארכיון אופן באס, תאריך מדויק)': 'The variant appeared in the registry (Open Bus archive, exact date)',
    'הווריאנט חזר לרישום': 'The variant returned to the registry',
    'הווריאנט חזר לרישום — המסלול תועד בסריקה; ארכיון אופן באס דייק את התאריך': 'The variant returned to the registry. The route was recorded in the scan, and the Open Bus archive gave the exact date',
    'המסלול והתחנות הושלמו מצילום הארכיון של אותו יום': 'The route and stops were filled in from the archive snapshot of the same day',
    'השרטוט הושלם מצילום הארכיון של אותו יום': 'The shape was filled in from the archive snapshot of the same day',
    'צילום עוגן מהארכיון — נקודת ההשוואה המוקדמת ביותר הזמינה': 'Anchor snapshot from the archive: the earliest comparison point available',
    'התאריך אותר בחיפוש בארכיון — דיוק של עד שבוע': 'The date was found by searching the archive: accurate to within a week',
    'התאריך אותר בארכיון ה-GTFS — דיוק של עד שבוע': 'The date was found in the GTFS archive: accurate to within a week',
    'תאריך מדויק מהסריקה היומית': 'Exact date from the daily scan', 'שינוי שאותר בהשוואת צילומי הארכיון של הפיד הארצי': 'A change found by comparing archive snapshots of the national feed',
    'תיקון שרטוט — רצף התחנות לא השתנה': 'Shape fix: the stop sequence did not change',
    'בקובץ של היום הזה הקו רשום בלי אף נסיעה. זה לא אומר שהתחנות ירדו.': "In this day's file the line is listed with no trips. That does not mean the stops were removed.",
    'אחרי היום הזה אין לחלופה נסיעות בארכיון היומי של אופן באס (2017–2022), ולא באף מקור מאוחר יותר. היום המדויק בין שני התאריכים.': 'After this day the variant has no trips in the Open Bus daily archive (2017–2022), or in any later source. The exact day is between the two dates.',
    'לפי הפיד הארצי, הקו אינו מונגש לכיסא גלגלים': 'By the national feed, the line is not wheelchair accessible', 'לפי הפיד הארצי, הקו מונגש לכיסא גלגלים': 'By the national feed, the line is wheelchair accessible',
    'עבודות —': 'Works:', 'תאונה —': 'Accident:', 'אירועים —': 'Events:', 'הפגנה —': 'Protest:', 'אחר —': 'Other:', 'סגירת כביש —': 'Road closure:',
    'ללא שיוך עירוני': 'No municipality', 'כל השינויים של שנת 2026 יחד': 'All changes of 2026 together', 'דן ואגד': 'Dan and Egged', 'רכבת קלה ירושלים': 'Jerusalem Light Rail',
    'למה הרכבת הזו?': 'Why this train?', 'למה הרכבת הזו פעלה רק זמן קצר?': 'Why did this train run only for a short time?'
  });
  var VAR = { 'הווריאנט': 'the variant', 'המסלול החדש': 'the new route', 'השינוי': 'the change' };
  UIP.unshift(
    R('שינוי שתוכנן ל-' + D + ' לא נכנס לתוקף: (הווריאנט|המסלול החדש|השינוי) בוטל ב-' + D + ', ירד מהרישום לפני שהתחיל', function (m, a, w, b) { return 'A change planned for ' + a + ' did not take effect: ' + VAR[w] + ' was cancelled on ' + b + ', removed from the registry before it started'; }),
    R('פורסם לראשונה ב-' + D, 'First published on $1'),
    R('השינוי נקלט בפיד ב-' + D, 'the change reached the feed on $1'),
    R('לפי הפיד הארצי, הקו (מונגש|אינו מונגש) לכיסא גלגלים — השינוי נקלט בפיד ב-' + D, function (m, w, d) { return 'By the national feed, the line is ' + (w === 'מונגש' ? '' : 'not ') + 'wheelchair accessible. The change reached the feed on ' + d; }),
    R('גודל הרכב וסוג הקו לפי רישוי משרד התחבורה: ([^·]+)', function (m, v) { var x = veh(v); return x ? 'Vehicle size and line type by Ministry of Transport licensing: ' + x : m; }),
    R('(🚌 )?([^·]+?)( ·)?', function (m, e, v, d) { var x = veh(v); return x ? (e || '') + cap(x) + (d || '') : m; }),
    R('· ([^·]+)', function (m, v) { var x = LT[v.trim()] || (v.indexOf('קו ') === 0 && LT[v.slice(2).trim()] ? LT[v.slice(2).trim()] + ' line' : null) || veh(v); if (!x) { var y = P(v); x = y !== v ? y : null; } return x ? '· ' + x : m; }),
    R('אותן תחנות נוספו ואותן תחנות ירדו כבר ב-' + D + ' בחלופה (\\S+) של הקו\\. עכשיו השינוי הגיע גם לחלופה הזאת', 'The same stops were added and removed already on $1 in variant $2 of the line. Now the change reached this variant too'),
    R('אותן תחנות (נוספו|ירדו) כבר ב-' + D + ' בחלופה (\\S+) של הקו\\. עכשיו השינוי הגיע גם לחלופה הזאת', function (m, w, d, v) { return 'The same stops were ' + (w === 'נוספו' ? 'added' : 'removed') + ' already on ' + d + ' in variant ' + v + ' of the line. Now the change reached this variant too'; }),
    R('השתנה בין ' + D + ' ל-' + D + ' — היום המדויק אינו ידוע', 'Changed between $1 and $2. The exact day is unknown'),
    R('קו (\\S+) · מ([^·]*?) ל([^·]+) · ([^·]+) — רצף התחנות והמסלול כפי שהיו ב-(\\d{4})', function (m, n, a, b, o, y) {
      var c = function (x) { x = x.trim(); if (!x) return '?'; var z = P(x.replace(' - ', ' ')); return z !== x.replace(' - ', ' ') ? z : K(x); };
      var op = /^חברה (\d+)$/.exec(o.trim()); return 'Line ' + n + ' · from ' + c(a) + ' to ' + c(b) + ' · ' + (op ? 'operator ' + op[1] : O(o)) + ': the stop sequence and route as they were in ' + y; }),
    R('פתיחת חודשי (\\d{4})', 'Open the months of $1'), R('כל שינויי התחנות של שנת (\\d{4}) ברצף אחד', 'All stop changes of $1 in one sequence'),
    R('כל השינויים של שנת (\\d{4}) יחד', 'All changes of $1 together'),
    R('מפת התחנה ([^·]+)', function (m, a) { return 'Map of stop ' + K(a); }),
    R('([^·]+) ·', function (m, a) { return any(a) && HE.test(a) ? K(a) + ' ·' : m; })
  );

  I.add({ UI: UI, UIP: UIP });

  if (!I.en) return;
  // חץ "קדימה" בטקסט בלי עברית (" ← " בין מספרים, תאריכים ושעות) — פונה ימינה בדף משמאל לימין
  var ARW = /^[\s\d:.,()+\-−×/#\u2068\u2069]*←[\s\d:.,()+\-−×/#←\u2068\u2069]*$/;
  function flip(n) { if (n.nodeType === 3) { if (ARW.test(n.nodeValue) && !HE.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/←/g, '→'); return; }
    if (n.nodeType !== 1) return; var w = document.createTreeWalker(n, 4, null), x; while ((x = w.nextNode())) if (x.nodeValue.indexOf('←') >= 0 && ARW.test(x.nodeValue) && !HE.test(x.nodeValue)) x.nodeValue = x.nodeValue.replace(/←/g, '→'); }
  new MutationObserver(function (ms) { ms.forEach(function (m) { if (m.type === 'characterData') flip(m.target); else for (var i = 0; i < m.addedNodes.length; i++) flip(m.addedNodes[i]); }); })
    .observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  I.css(
    // חצים של "פתיחה" ו"המשך" שפונים שמאלה בעברית
    'html[data-kb-lang="en"] .katarrow{display:inline-block;transform:scaleX(-1)}' +
    // טקסט שמיושר לימין בעברית — לשמאל באנגלית
    'html[data-kb-lang="en"] .lrow,html[data-kb-lang="en"] .katclear,html[data-kb-lang="en"] .lh-pop .leaflet-popup-content,html[data-kb-lang="en"] .tsnap th,' +
    'html[data-kb-lang="en"] .schedtbl th,html[data-kb-lang="en"] .early-result,html[data-kb-lang="en"] .early-scroll td,html[data-kb-lang="en"] .early-scroll th,' +
    'html[data-kb-lang="en"] .rtbl th,html[data-kb-lang="en"] .tdiff-tbl .val{text-align:left}' +
    'html[data-kb-lang="en"] .schedtbl th{padding:4px 10px 4px 0}' +
    // ציר הזמן: הקו והנקודות בצד שמאל
    'html[data-kb-lang="en"] .tl{padding-right:0;padding-left:17px}html[data-kb-lang="en"] .tl::before{right:auto;left:5px}' +
    'html[data-kb-lang="en"] .ev::before{right:auto;left:-17px}' +
    // רווח אחרי תגית/סמל שבא לפני הטקסט
    'html[data-kb-lang="en"] .k{margin-left:0;margin-right:5px}html[data-kb-lang="en"] .legend i,html[data-kb-lang="en"] .legend .dot{margin-left:0;margin-right:5px}' +
    'html[data-kb-lang="en"] .lat .latd{margin-left:0;margin-right:6px}html[data-kb-lang="en"] .whybox .whymark{margin-left:0;margin-right:4px}' +
    'html[data-kb-lang="en"] .srow.sub{padding-right:2px;padding-left:22px}' +
    // הכפתור "חזרה לקו הבוחן" בפינה השמאלית העליונה — בלי לכסות את שם הכלי, שעובר לשמאל באנגלית
    '@media (min-width:761px){html[data-kb-lang="en"] body{padding-top:34px}}'
  );
})(window.KBI18N);
