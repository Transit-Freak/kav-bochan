/* רציף כפול באנגלית (i18n/i18n.js, ratzif/index.html). המפתח: הטקסט בעברית בדיוק כמו שמוצג בדף (רווחים מכווצים).
   טקסט עם מספרים, שעות וימים — תבנית ב-UIP. שמות תחנות, ערים ויעדים — רק מ-GTFS (I.part); שם בלי תרגום נשאר בעברית (K).
   טקסט חדש או שהשתנה ב-ratzif/index.html — להוסיף כאן את האנגלית. */
(function (I) {
  if (!I) return;
  var P = function (s) { return I.part(s); };
  var O = function (s) { return I.op ? I.op(s) : I.part(s); };
  var K = function (s) { var x = I.part(s); return x !== s ? x : '\u2068' + s + '\u2069'; };
  var KO = function (a) { var o = O(a); return o && o !== a ? o : K(a); };
  // ימי הפעילות (fmtDays): "א׳–ה׳, ש׳"
  var DAY = { 'א': 'Sun', 'ב': 'Mon', 'ג': 'Tue', 'ד': 'Wed', 'ה': 'Thu', 'ו': 'Fri', 'ש': 'Sat' };
  var DAYS = /^[אבגדהוש][׳'](?:(?:–|, )[אבגדהוש][׳'])*$/;
  var days = function (s) { return s.replace(/([אבגדהוש])[׳']/g, function (m, d) { return DAY[d]; }); };
  var N = '([\\d,]+)';
  var R = function (s) { return new RegExp('^' + s + '$'); };

  var UI = {
    // בדף הזה "אשכול" הוא רק המועצה האזורית (עיר ב-GTFS: Eshkol), לא "Cluster" של common-en.js
    'אשכול': 'Eshkol',
    'רציף כפול — הקו הבוחן': 'Double Platform · HaKav HaBochen',
    'התנגשויות רציף מוצא — לוח הרישוי הארצי': 'Origin platform clashes in the national timetable',
    'שני אוטובוסים או יותר שאמורים לצאת מאותו רציף מוצא באותה דקה, לפי לוח הזמנים הרשמי.': 'Two or more buses scheduled to leave the same origin platform in the same minute, according to the official timetable.',
    // מסננים
    'מסופים ותחנות מרכזיות': 'Terminals and central stations', 'רק רציפים ממוספרים (הכי ודאי)': 'Numbered platforms only (most certain)',
    'כל תחנות המוצא': 'All origin stops', 'מרחב: כל הארץ — הקלידו עיר…': 'All areas: type a city…',
    'מפעיל: הכול': 'Operator: all', 'חלון: יום שלם': 'Window: whole day', 'שיא הבוקר 06:00–09:00': 'Morning peak 06:00–09:00',
    'שיא הערב 15:00–19:00': 'Evening peak 15:00–19:00', 'בלי יציאות ב-00:00 (לרוב לא שעה אמיתית)': 'No 00:00 departures (usually not a real time)',
    'יציאה ב-00:00 היא לרוב לא שעה אמיתית, אלא שעה שהוזנה כשאין שעה': 'A 00:00 departure is usually not a real time, but a time entered when there is none',
    'כמה אוטובוסים יוצאים מהרציף באותה דקה': 'How many buses leave the platform in the same minute',
    'יוצאים יחד': 'Leaving together', 'לפחות': 'At least', 'בדיוק': 'Exactly', 'פחות מ-': 'Fewer than', 'הכול': 'All', 'מספר אוטובוסים': 'Number of buses',
    'תצוגה: תחנה לפי שעות': 'View: stop by hours', 'תצוגה: צמד קווים בשורה אחת': 'View: line pair in one row', 'תצוגה: כל מופע בנפרד': 'View: each case separately',
    'חיפוש תחנה או מספר קו…': 'Search for a stop or line number…', 'ייצוא CSV ↓': 'Export CSV ↓',
    'דן נתיבים בעמ': 'Dan Netivim', 'אודליה מוניות בעמ': 'Odelia Taxis',
    'סינון לעיר שלי': 'Filter to my city', 'התחנות שלי': 'My stops', 'הערים שלי': 'My cities', 'הצגת כל הארץ': 'Show all of Israel',
    // הסברים
    'כשיש מספר רציף — האוטובוסים בטוח יוצאים מאותו רציף. בלי מספר — אולי מרציפים צמודים.': 'With a platform number, the buses definitely leave from the same platform. Without a number, maybe from adjacent platforms.',
    '"יוצאים יחד" — כמה אוטובוסים יוצאים מאותו רציף באותה דקה.': '"Leaving together": how many buses leave the same platform in the same minute.',
    'אפשר לראות כל תחנה עם השעות שלה, כל זוג קווים בשורה אחת, או כל מקרה בנפרד.': 'You can see each stop with its hours, each pair of lines in one row, or each case separately.',
    'לפי לוח הזמנים המתוכנן, לא מדידה בשטח.': 'Based on the planned timetable, not field measurements.',
    '2 אוטובוסים בדקה': '2 buses in a minute', '3 ומעלה': '3 or more', 'איך זה מחושב': 'How it is calculated',
    'חלופות של אותו קו באותו כיוון אוחדו (כפילות רישומית), רכבות ורכבלים סוננו, והתנגשות נספרת רק כשימי הפעילות של הקווים חופפים. הכמות נספרת באוטובוסים, לא בקווים: כל נסיעה ברישוי היא אוטובוס, וקו מתוגבר בכמה אוטובוסים באותה דקה (מסומן "N אוטובוסים יחד") תופס את כולם — גם קו בודד עם תגבור כפול הוא התנגשות. יציאות 00:00 חשודות כזמן ממלא-מקום ברישוי — מסנן החלון מאפשר להסתירן. נסיעות שמתחילות אחרי חצות רשומות ברישוי כ-00:xx (בראש הלוח); זמני "24:xx" שקיימים ברישוי הם תחנות-אמצע של נסיעות ערב, לא יציאות מרציף — אומת מול הקובץ הגולמי.':
      'Variants of the same line in the same direction were merged (a duplicate in the records), trains and cable cars were filtered out, and a clash counts only when the lines\' operating days overlap. The count is in buses, not lines: every trip in the timetable is a bus, and a line reinforced with several buses in the same minute (marked "N buses together") takes all of them, so even a single line with a double reinforcement is a clash. 00:00 departures are suspected placeholder times in the records; the window filter can hide them. Trips that start after midnight are listed as 00:xx (at the top of the board); "24:xx" times in the timetable are mid-route stops of evening trips, not platform departures. Verified against the raw file.',
    'חשוב:': 'Important:',
    'כשלמסוף אין מספרי רציפים ברישוי ("אין מספור"), ייתכן שהקווים יוצאים מרציפים פיזיים שונים שחולקים תחנה אחת — התוצאה הוודאית ביותר היא בשורות עם מספר רציף מפורש.': 'when a terminal has no platform numbers in the timetable ("No numbering"), the lines may leave from different physical platforms that share one stop. The most certain results are in rows with an explicit platform number.',
    'טוען את הלוח…': 'Loading the board…',
    'מקורות: לוח הזמנים הארצי GTFS של משרד התחבורה, נמשך מארכיון הסדנא לידע ציבורית · המערכת רצה מחדש בכל לילה · חלק מ"הקו הבוחן"': 'Sources: the Ministry of Transport national GTFS timetable, taken from the Public Knowledge Workshop archive · The system runs again every night · Part of HaKav HaBochen',
    // הסיכום למעלה
    'לוח נבדק:': 'Board checked:', 'התנגשויות בלוח:': 'Clashes on the board:', 'מוצגות בסינון:': 'Shown by the filter:', 'תחנות מוצא:': 'Origin stops:',
    // תצוגת תחנה
    'שתף': 'Share', '▲ סגירת הלוח': '▲ Close the board', '🕐 מתי הרציף תפוס': '🕐 When the platform is busy', '▲ צמצום': '▲ Show less',
    'אין התנגשויות מתאימות לסינון': 'No clashes match the filter', 'הקישור הועתק': 'Link copied',
    'ימי חול (א׳–ה׳):': 'Weekdays (Sun–Thu):', 'שישי:': 'Friday:', 'שבת:': 'Saturday:',
    'אין ברציף הזה דקות עמוסות — כל היציאות בודדות ומרווחות': 'This platform has no busy minutes. All departures are single and spaced out',
    'מתי הרציף תפוס: דקה עם 2 אוטובוסים ומעלה, או יציאות בדקות צמודות. מספר אחרי השעה (·3) הוא כמה אוטובוסים יוצאים באותה דקה. לחיצה על שעה מציגה את הקווים.': 'When the platform is busy: a minute with 2 or more buses, or departures in back-to-back minutes. A number after the time (·3) is how many buses leave in that minute. Click a time to see the lines.',
    // טבלה
    'לחיצה על כותרת ממיינת': 'Click a header to sort', 'מופעים ביום': 'Cases per day', 'שעה': 'Time', 'מסוף / תחנת מוצא': 'Terminal / origin stop',
    'רציף': 'Platform', 'ימים': 'Days', 'קווים מתנגשים': 'Clashing lines', 'חומרה': 'Severity',
    'אין מספור': 'No numbering', '· הצגה מקוצרת': '· Show less', '▲ סגירת לוח הרציף': '▲ Close the platform board', '▼ מתי הרציף תפוס': '▼ When the platform is busy',
    'למסוף אין מספרי רציפים ברישוי — ייתכן שהקווים יוצאים מרציפים פיזיים שונים החולקים תחנה אחת': 'The terminal has no platform numbers in the timetable. The lines may leave from different physical platforms that share one stop',
    'בשעות:': 'At:',
    // שגיאות
    'עוד אין נתונים — המערכת תרוץ הלילה לראשונה.': 'No data yet. The system will run for the first time tonight.',
    '📡 הנתונים לא ירדו — כנראה תקלת אינטרנט רגעית.': '📡 The data did not download. Probably a brief internet problem.', '↻ נסו שוב': '↻ Try again',
    // a11y.js — שורת זכויות היוצרים מסתיימת ב-" ·" ולכן הפיצול לפי מפרידים של המנוע לא מתרגם אותה
    '© 2026 שלמה הרטמן · נבנה בעזרת בינה מלאכותית לפי הנחיותיו · מותר לצטט ולקשר בציון המקור ·': '© 2026 Shlomo Hartman · Built with AI, following his directions · You may quote and link with credit ·'
  };

  var UIP = [
    [/^בטא (\S+)$/, 'Beta $1'],
    [DAYS, function (m) { return days(m); }],
    [/^ימים (.+)$/, function (m, d) { return DAYS.test(d) ? 'Days ' + days(d) : m; }],
    [R(N + ' צמדים'), '$1 pairs'], [R(N + ' התנגשויות'), '$1 clashes'], [R(N + ' פעמים'), '$1 times'],
    // כותרת התחנה: "· עיר · מק"ט 12345 · רציף 3"
    [/^· (?:(.+?) · )?מק"ט (\d+)(?: · רציף (.+))?$/, function (m, c, n, p) { return '· ' + (c ? K(c) + ' · ' : '') + 'Makat ' + n + (p ? ' · Platform ' + K(p) : ''); }],
    [/^(?:(.+?) · )?מק"ט (\d+)$/, function (m, c, n) { return (c ? K(c) + ' · ' : '') + 'Makat ' + n; }],
    [R(N + ' שעות עם התנגשות'), '$1 hours with a clash'],
    [/^בשעה (\d\d:\d\d)$/, 'At $1'],
    [R(N + ' אוטובוסים יוצאים יחד'), '$1 buses leave together'],
    [R(N + ' אוטובוסים יחד'), '$1 buses together'],
    [/^([\d,]+) אוטובוסים בדקה(?: · ([\d,]+) מופעים)?$/, function (m, a, b) { return a + ' buses in a minute' + (b ? ' · ' + b + ' cases' : ''); }],
    [/^אל (.+)$/, function (m, d) { return 'to ' + K(d); }],
    [/^· (.+)$/, function (m, a) { return '· ' + KO(a); }],
    [/^▼ עוד ([\d,]+) שעות בתחנה הזו$/, '▼ $1 more hours at this stop'],
    [/^עוד תחנות · ([\d,]+) נותרו$/, 'More stops · $1 left'],
    [/^עוד ([\d,]+) שורות · ([\d,]+) נותרו$/, '$1 more rows · $2 left'],
    [/^· ועוד ([\d,]+) — הצגת כולן$/, '· $1 more. Show all'],
    // מתי הרציף תפוס
    [/^(\d\d:\d\d) ·(\d+)$/, '$1 ·$2'],
    [/^— קו (.+)$/, function (m, l) { return '— line ' + l; }],
    [/^קווים: (.+)$/, function (m, l) { return 'Lines: ' + l; }],
    // האזור האישי
    [/^📌 (התחנות שלי|הערים שלי): (.+)$/, function (m, a, v) { return '📌 ' + (a === 'התחנות שלי' ? 'My stops' : 'My cities') + ': ' + v.split(' · ').map(K).join(' · '); }],
    [/^📌 (התחנות שלי|הערים שלי)$/, function (m, a) { return '📌 ' + (a === 'התחנות שלי' ? 'My stops' : 'My cities'); }],
    [/^⭐ הקווים שלי \((\d+)\)$/, '⭐ My lines ($1)'],
    [/^📍 (.+)$/, function (m, c) { return '📍 ' + K(c); }],
    [/^(.+) — רציף כפול$/, function (m, a) { return K(a) + ' · Double Platform'; }]
  ];
  I.add({ UI: UI, UIP: UIP });
  var keys = Object.keys(I.UI);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i]; if (!/["']/.test(k)) continue;
    var a = k.replace(/"/g, '״').replace(/'/g, '׳');
    if (!Object.prototype.hasOwnProperty.call(I.UI, a)) I.UI[a] = I.UI[k];
  }
  // משמאל לימין: כותרות הטבלה, החץ של הבחירה, הסימונים שבצד, כפתור החזרה (בצד השני של השם), והכיתוב שב-CSS בטלפון
  I.css('html[data-kb-lang="en"] th{text-align:left}' +
    'html[data-kb-lang="en"] select{padding:0 32px 0 12px;background-position:right 10px center}' +
    'html[data-kb-lang="en"] .sevbox{padding:0 6px 0 4px}html[data-kb-lang="en"] .sevbox>span{padding-right:0;padding-left:6px}' +
    'html[data-kb-lang="en"] .sevbox select{padding:0 26px 0 6px;background-position:right 4px center}' +
    'html[data-kb-lang="en"] .sev{margin-left:0;margin-right:6px}html[data-kb-lang="en"] .legend .sev{margin-left:0;margin-right:4px}' +
    'html[data-kb-lang="en"] td.occrow{border-right:0;border-left:3px solid var(--brand)}html[data-kb-lang="en"] .occbox{border-right:0;border-left:3px solid var(--brand)}' +
    'html[data-kb-lang="en"] .oc-r>b{margin-left:0;margin-right:4px}' +
    'html[data-kb-lang="en"] a.kb-home.kb-home{left:auto;right:max(16px,calc((100vw - 1180px)/2 + 24px))}' +
    '@media(max-width:560px){html[data-kb-lang="en"] .c-t{float:right}html[data-kb-lang="en"] .c-plat::before{content:"Platform: "}' +
    'html[data-kb-lang="en"] .c-days{margin-right:0;margin-left:10px}html[data-kb-lang="en"] .c-days::before{content:"Days "}' +
    'html[data-kb-lang="en"] td.occrow{border-left:0}}');
})(window.KBI18N);
