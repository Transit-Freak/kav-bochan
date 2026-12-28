/* התחנה הבאה באנגלית (i18n/i18n.js, next-station/index.html). React מפצל טקסט עם ערכים לכמה צמתים, ולכן רוב המפתחות
   כאן הם חלקי משפט כמו ב-next-station/app.jsx; טקסט עם מספרים — תבנית ב-UIP.
   שמות התחנות והרחובות שנבדקים (שם↔כתובת, הצעות, השמות ברשימת טעויות התרגום) נשארים כמו במאגר — translate="no" ב-app.jsx,
   ובתבניות כאן הם רק מבודדים (Q). עיר — מ-GTFS (I.part); בלי תרגום נשארת בעברית (K).
   טקסט חדש או שהשתנה ב-next-station/app.jsx — להוסיף כאן את האנגלית. */
(function (I) {
  if (!I) return;
  var K = function (s) { var x = I.part(s); return x !== s ? x : '\u2068' + s + '\u2069'; };
  var Q = function (s) { return '\u2068' + s + '\u2069'; };   // שם שנבדק — בלי תרגום
  // עיר או שכונה: מ-GTFS, ובלי תרגום — שם קצר בעברית (לא משפט שלא תורגם)
  var C = function (s) { var x = I.part(s); return x !== s ? x : (s.split(' ').length <= 4 && !/[.:;!?]/.test(s) ? Q(s) : null); };

  var CATS = {
    'אי-התאמה מלאה': 'Full mismatch', 'הרחוב לא מופיע בשם כלל': 'The street does not appear in the name at all',
    'היפוך / ציון-דרך': 'Reversed / landmark', 'הרחוב האמיתי מופיע שני בשם': 'The real street appears second in the name',
    'טעות כתיב': 'Spelling error', 'אותו רחוב, אות שונה — כנראה שגיאה': 'Same street, a different letter, probably a mistake',
    'אי-התאמה ברחוב': 'Street mismatch', 'הרחוב נכתב כאן אחרת מרוב התחנות באותו רחוב': 'The street is written differently here than at most stops on the same street',
    'ספק / כתיב חלופי': 'Doubtful / alternative spelling', 'כנראה לא טעות: כתיב אחר או שם של מוסד': 'Probably not a mistake: a different spelling or the name of an institution',
    'הצעות כלליות': 'General suggestions', 'יש רחוב מצטלב קרוב יותר': 'There is a closer cross street',
    'טעויות תרגום לאנגלית': 'English translation errors',
    'שם התחנה שהתרגום הרשמי שלו לאנגלית (GTFS משרד התחבורה) שגוי': 'Stop names whose official English translation (Ministry of Transport GTFS) is wrong',
    'תרגום שגוי': 'Wrong translation', 'התרגום לא נכון': 'The translation is incorrect',
    'תרגום של שם ישן': 'Translation of an old name', 'השם בעברית השתנה, והתרגום לאנגלית נשאר של השם הקודם': 'The Hebrew name changed, and the English translation is still of the previous name',
    'חלק חסר': 'Missing part', 'חלק מהשם לא תורגם': 'Part of the name was not translated',
    'תרגום מילולי': 'Literal translation', 'תורגם במקום תעתיק': 'Translated instead of transliterated',
    'פורמט / כתיב': 'Format / spelling', 'שגיאת כתיב, רווח כפול או סימן מיותר': 'A spelling error, a double space or an extra character',
    'חסרה תחנת יעד לפרסום': 'No published destination',
    'קווים מסתיימים בתחנה, ואף אחד מהם לא מקבל ממשרד התחבורה תחנת יעד לפרסום (מה שכתוב על השלט של האוטובוס)':
      'Lines end at this stop, and none of them gets a published destination from the Ministry of Transport (what the bus sign shows)',
    'קווים מסתיימים כאן בלי יעד לשלט האוטובוס': 'Lines end here with no destination for the bus sign',
    'סוג תחנה לא מתאים': 'Wrong stop type',
    'הסוג שרשום לתחנה במאגר התחנות של משרד התחבורה לא מתאים למה שעוצר בה לפי לוח הזמנים':
      'The type recorded for the stop in the Ministry of Transport stop database does not match what stops there according to the timetable',
    'הסוג הרשום לתחנה לא מתאים לקווים שעוצרים בה': 'The recorded stop type does not match the lines that stop here',
    // סוגי התחנות במאגר של משרד התחבורה (stop-checks.json)
    'תחנה רגילה': 'Regular stop', 'רכבת קלה': 'Light rail', 'גבול מחנה צבאי': 'Military base boundary', 'תחנת התרעננות': 'Rest stop', 'לא רשום': 'Not recorded'
  };

  var UI = {
    'התחנה הבאה — תחנות ששמן לא תואם לכתובת': 'Next Stop: stops whose name does not match the address',
    'טוען נתונים…': 'Loading data…',
    'תחנות אוטובוס ששמן אינו תואם לרחוב שבכתובת הרשמית': 'Bus stops whose name does not match the street in the official address',
    // בדף הזה "אשכול" הוא רק המועצה האזורית (עיר ב-GTFS: Eshkol), לא "Cluster" של common-en.js
    'אשכול': 'Eshkol',
    'משרד התחבורה': 'Ministry of Transport', '· נבנה ע"י שלמה הרטמן': '· Built by Shlomo Hartman',
    // מגמה ותיקונים
    '📈 מאז': '📈 Since', 'תחנות תוקנו במשרד התחבורה': 'stops fixed by the Ministry of Transport', 'תוקנו במאגר של משרד התחבורה': 'Fixed in the Ministry of Transport database',
    '· השוואת הקטגוריות תתחדש בריצה הבאה (כללי הזיהוי עודכנו)': '· The category comparison will resume in the next run (the detection rules were updated)',
    '· ללא שינוי בקטגוריות': '· No change in the categories',
    '▲ נוספו ▼ ירדו מאז הבדיקה הקודמת. לחיצה פותחת את הרשימה': '▲ added ▼ removed since the previous check. Click to open the list',
    'לא ברשימה': 'Not on the list', '— תחנות ששונו בריצה של': '— stops changed in the run of', 'אין פירוט לריצה הזו.': 'No details for this run.',
    'תחנות שונו מאז': 'stops changed since', 'תיקונים)': 'fixes)',
    '🔧 תחנה חשודה שתוקנה · ✏️ שם שהשתנה · ⚠️ השם בעברית השתנה והאנגלית נשארה כמו קודם': '🔧 A suspect stop that was fixed · ✏️ A name that changed · ⚠️ The Hebrew name changed and the English stayed the same',
    'תיקוני חשודות ·': 'suspect fixes ·', 'שינויי שם': 'name changes', '(הכתובת שונתה:': '(address changed:',
    'השם בעברית השתנה, והתרגום לאנגלית נשאר כמו שהיה': 'The Hebrew name changed, and the English translation stayed as it was', '⚠️ האנגלית נשארה כמו קודם': '⚠️ The English stayed the same',
    // ספירות
    'כל החשודות, בלי הצעות כלליות ובדיקות נפרדות': 'All suspect stops, without general suggestions and separate checks',
    'סה"כ חשודות': 'Total suspect stops',
    // חיפוש ורשימה
    'חיפוש: עיר / שם תחנה / מספר…': 'Search in Hebrew: city / stop name / number…',
    'הסתר תחנות לא פעילות (שאינן בקו פעיל)': 'Hide inactive stops (not on an active line)',
    'מציג': 'Showing', 'מתוך': 'of', 'תחנות': 'stops', 'טעויות תרגום': 'translation errors',
    '⬇ אקסל (': '⬇ Excel (', 'הורדת התצוגה הנוכחית כקובץ אקסל': 'Download the current view as an Excel file',
    '📨 מכתב לרשות': '📨 Letter to the authority', 'יצירת מכתב פנייה לעירייה/משרד התחבורה עם רשימת הליקויים בעיר': 'Create a letter to the municipality or the Ministry of Transport listing the problems in the city',
    'לא נספר ב"סה"כ חשודות"': 'Not counted in "Total suspect stops"',
    'הצגת עוד': 'Show another', 'נוספות בסינון הנוכחי)': 'more in the current filter)', 'תחנות (': 'stops (',
    'לא נמצאו תחנות בסינון הנוכחי.': 'No stops found in the current filter.', 'לא נמצאו טעויות תרגום בסינון הנוכחי.': 'No translation errors found in the current filter.',
    '🌐 שמות תחנה שהתרגום הרשמי שלהם לאנגלית שגוי.': '🌐 Stop names whose official English translation is wrong.',
    'כל החשודות,': 'All suspect stops,', 'בלי הצעות כלליות ובדיקות נפרדות': 'without general suggestions and separate checks',
    'ההצעה מחליפה רק את הרחוב שאחרי הלוכסן.': 'The suggestion replaces only the street after the slash.',
    // שורה ופרטים
    'מס׳': 'No.', "מס'": 'No.', 'מ׳': 'm', 'דק׳': 'min', 'דק׳)': 'min)', 'מ׳ ·': 'm ·', 'מ׳)': 'm)',
    'רחוב בכתובת:': 'Street in the address:', 'עיר:': 'City:', 'מס׳ תחנה:': 'Stop no.:', 'מס׳ תחנות:': 'Stop nos.:',
    '🔊 נשמע באנגלית:': '🔊 Read in English as:',
    'הסוג הרשום במאגר של משרד התחבורה': 'The type recorded in the Ministry of Transport database', 'סוג רשום:': 'Recorded type:',
    'מסתיימים כאן בלי תחנת יעד לפרסום:': 'Lines ending here with no published destination:', '· קווים:': '· Lines:',
    'סוג התחנה במאגר של משרד התחבורה:': 'Stop type in the Ministry of Transport database:',
    '🏁 קווים שמסתיימים כאן בלי תחנת יעד לפרסום:': '🏁 Lines that end here with no published destination:',
    '💡 שם אפשרי לשלט:': '💡 A possible name for the sign:', '(לפי השכונה במפת המרכז למיפוי ישראל)': '(by the neighborhood on the Survey of Israel map)',
    'קווים שעוצרים בתחנה:': 'Lines that stop here:',
    'הרחוב המצטלב הקרוב לפי המפה': 'The nearest cross street on the map', 'רחוב לפי המפה': 'Street on the map',
    '💬 בשם התחנה: «': '💬 In the stop name: «', '» · בכתובת: «': '» · in the address: «',
    '🛣️ ברחוב זה': '🛣️ On this street,', 'תחנות כותבות «': 'stops write «', '» — וכאן כתוב «': '», and here it says «',
    '» לא נמצא במפה ליד התחנה. אולי השם שגוי.': '» was not found on the map near the stop. Maybe the name is wrong.',
    '📍 הרחוב המצטלב שבשם («': '📍 The cross street in the name («', '— אינו ליד התחנה': '— not near the stop',
    ') רחוק יותר מהרחוב': ') is farther than the street', 'מ׳), שעובר ממש לידה.': 'm), which passes right next to it.',
    '📍 הרחוב': '📍 The street', 'עובר ממש ליד התחנה (': 'passes right next to the stop (', 'מ׳) ואינו מופיע בשם.': 'm) and does not appear in the name.',
    '💡 שם מוצע:': '💡 Suggested name:', '🚶 הליכה אמיתית מהתחנה:': '🚶 Actual walk from the stop:',
    '✓ הרחוב המוצע אכן קרוב יותר גם בהליכה': '✓ The suggested street is indeed closer on foot too', '↺ דווקא הרחוב שבשם קרוב יותר בהליכה': '↺ The street in the name is actually closer on foot',
    'על המפה:': 'On the map:', '● הרחוב של התחנה': "● The stop's street", '● הרחוב שבשם היום': '● The street in the name today', '● הרחוב המוצע': '● The suggested street',
    '💡 שם מוצע (לפי הרחובות במפה):': '💡 Suggested name (by the streets on the map):',
    '🏛️ מוקד מרכזי סמוך (עד 100 מ׳):': '🏛️ A main landmark nearby (up to 100 m):',
    '📍 ליד התחנה, עד כ-5 דקות הליכה': '📍 Near the stop, up to about a 5-minute walk', '(~ מסמן הערכה בקו אווירי)': '(~ marks a straight-line estimate)',
    'פחות מדקה': 'Under a minute', 'הצג מסלול הליכה על המפה': 'Show the walking route on the map', 'מסלול ›': 'Route ›',
    'פתח במפות Google ↗': 'Open in Google Maps ↗', '🔗 העתקת קישור לתחנה': '🔗 Copy link to the stop', '✓ הועתק!': '✓ Copied!',
    '📋 העתקת פרטי התחנה': '📋 Copy stop details', '🚩 דווח על תחנה זו': '🚩 Report this stop',
    // מסלול הליכה על המפה
    '🚶 מחשב מסלול הליכה ל«': '🚶 Calculating a walking route to «', '🚶 מסלול הליכה ל«': '🚶 Walking route to «', '(לאורך הרחובות)': '(along the streets)',
    'לא נמצא מסלול הליכה ל«': 'No walking route found to «', '» (שירות הניתוב לא זמין כרגע)': '» (the routing service is not available right now)',
    'להזזת המפה — שתי אצבעות (אצבע אחת גוללת את הדף)': 'To move the map, use two fingers (one finger scrolls the page)', 'להגדלה — Ctrl + גלגלת': 'To zoom: Ctrl + scroll', 'להגדלה — ⌘ + גלגלת': 'To zoom: ⌘ + scroll',
    // מכתב לרשות
    'בחרו עיר:': 'Choose a city:', 'המכתב כולל רק טעויות ודאיות, בלי מקרים מסופקים ובלי הצעות.': 'The letter includes only certain errors, without doubtful cases or suggestions. The letter itself is in Hebrew.',
    '— בחרו עיר —': '— Choose a city —', 'המכתב (': 'The letter (', 'תחנות):': 'stops):', '📋 העתקה': '📋 Copy', '⬇ הורדה': '⬇ Download',
    // דיווח
    'תודה! הדיווח נשלח 🙏': 'Thank you! The report was sent 🙏', 'הדיווח הגיע למנהל האתר וייבדק בהקדם.': 'The report reached the site manager and will be checked soon.',
    'אם נפתחה תוכנת המייל — יש לשלוח את ההודעה כדי להשלים את הדיווח.': 'If your email app opened, send the message to complete the report.',
    'סגירה': 'Close', 'דיווח על התחנה': 'Report the stop', '· מס׳': '· No.', 'מה הבעיה?': 'What is the problem?',
    'זו לא תקלה — השם/הרחוב תקין': 'This is not a problem: the name/street is correct', 'ההצעה שגויה / השם המוצע לא מתאים': 'The suggestion is wrong / the suggested name does not fit',
    'טעות אחרת בפרטי התחנה': 'Another mistake in the stop details', 'אחר': 'Other',
    'פרטים (לא חובה):': 'Details (optional):', 'כל מה שיעזור לי לבדוק…': 'Anything that will help me check…', 'שליחת הדיווח': 'Send the report',
    'הדיווח נשלח לבדיקה ידנית של מנהל האתר.': 'The report is sent for a manual check by the site manager.',
    'בהליכה אמיתית דווקא הרחוב שבשם קרוב יותר — ייתכן שאין כאן צורך בשינוי.': 'On an actual walk, the street in the name is actually closer, so a change may not be needed.',
    'ההצעה מבוססת על מרחק אווירי (אין נתוני הליכה לרחוב זה).': 'The suggestion is based on straight-line distance (no walking data for this street).',
    'ההבדל בין השם לכתובת הוא ברמת אות/כתיב — ייתכן שזו אותה מילה.': 'The difference between the name and the address is a letter or spelling, so it may be the same word.',
    // סיבות בבדיקת סוג התחנה (stop-checks.json)
    'רשומה כגבול מחנה צבאי, אבל אין מחנה בשם או במפה': 'Recorded as a military base boundary, but there is no base in the name or on the map',
    'אף קו לא עוצר בה היום': 'No line stops here today',
    'רשומה כתחנה שאין בה עלייה של נוסעים, אבל לפי לוח הזמנים נוסעים עולים בה': 'Recorded as a stop with no passenger boarding, but according to the timetable passengers board here',
    'בשם התחנה כתוב שהיא במסוף, אבל היא רשומה כתחנה רגילה': 'The stop name says it is at a terminal, but it is recorded as a regular stop',
    // סוגי טעויות התרגום הנפוצים (translation-errors.json; ההסברים המיוחדים לתחנה אחת נשארים בעברית)
    'מקף/לוכסן תלוי או כפול': 'Dangling or double hyphen/slash', 'חלק מהשם (מופרד ב-/) חסר באנגלית': 'Part of the name (separated by /) is missing in English',
    'רווח כפול בתרגום': 'Double space in the translation', 'מספר נדבק למילה': 'A number is stuck to a word',
    'נחל תורגם ל-River/Creek במקום תעתיק "Nahal"': '"נחל" was translated as River/Creek instead of the transliteration "Nahal"',
    // a11y.js — שורת זכויות היוצרים מסתיימת ב-" ·" ולכן הפיצול לפי מפרידים של המנוע לא מתרגם אותה
    '© 2026 שלמה הרטמן · נבנה בעזרת בינה מלאכותית לפי הנחיותיו · מותר לצטט ולקשר בציון המקור ·': '© 2026 Shlomo Hartman · Built with AI, following his directions · You may quote and link with credit ·'
  };
  for (var c in CATS) UI[c] = CATS[c];

  var LM = { 'ציון-דרך': 'a landmark', 'מוסד': 'an institution', 'מוסד או מקום': 'an institution or place' };
  var WHY = function (s) {
    return s.split(' · ').map(function (p) {
      var m = /^במפה \(OpenStreetMap\) יש כאן מסוף \(«(.+)»\), אבל התחנה רשומה כתחנה רגילה$/.exec(p);
      if (m) return 'The map (OpenStreetMap) has a terminal here («' + Q(m[1]) + '»), but the stop is recorded as a regular stop';
      return UI[p] || null;
    });
  };

  var UIP = [
    [/^בטא (\S+)$/, 'Beta $1'],
    // מספר קו עם אות ("66א") — כמו בשלט, משמאל לימין
    [/^(\d+)([\u05d0-\u05ea])$/, '\u2068\u2066$1$2\u2069\u2069'],
    [/^· עודכן ([\d.]+)$/, '· Updated $1'], [/^· מפה: OSM ([\d.]+)$/, '· Map: OSM $1'],
    [/^· ([\d,]+) מ[׳']$/, '· $1 m'], [/^([\d,]+) מ[׳']$/, '$1 m'], [/^~(\d+) דק[׳']$/, '~$1 min'],
    [/^ועוד (\d+)$/, 'and $1 more'], [/^ועוד ([\d,]+)…$/, '$1 more…'], [/^ועוד ([\d,]+) שינויי שם…$/, '$1 more name changes…'],
    [/^— כ-(\d+) מ[׳'] מהתחנה$/, '— about $1 m from the stop'],
    [/^מס[׳'] תחנה (\S+)$/, 'Stop no. $1'],
    [/^([\d,]+) מ[׳'] \(קו אווירי\)$/, '$1 m (straight line)'],
    [/^· שכונת (.+)$/, function (m, h) { return C(h) ? '· ' + C(h) + ' neighborhood' : m; }],
    [/^(.+),$/, function (m, t) { return C(t) ? C(t) + ',' : m; }],
    // עיר אחרי מפריד ("· חיפה"), גם עיר בלי תרגום
    [/^· (.+)$/, function (m, t) { return C(t) ? '· ' + C(t) : m; }],
    // מכתב לרשות: "עיר (12) · 📍 העיר שלי"
    [/^(.+?) \((\d+)\)( · 📍 העיר שלי)?$/, function (m, t, n, my) { return (C(t) || m) + ' (' + n + ')' + (my ? ' · 📍 My city' : ''); }],
    // "התחנה קרויה על-שם…" (בפרטים ובבדיקה האוטומטית)
    [/^(🏛️ )?התחנה קרויה על-שם (ציון-דרך|מוסד|מוסד או מקום)(?: \(«(.+)»\))? ולא על-שם רחוב — ככל הנראה שם תקין\.$/, function (m, e, k, w) {
      return (e || '') + 'The stop is named after ' + LM[k] + (w ? ' («' + Q(w) + '»)' : '') + ', not a street, so the name is probably correct.';
    }],
    // הבדיקה האוטומטית בחלון הדיווח
    [/^«(.+)» לא נמצא במפה ליד התחנה\.$/, function (m, s) { return '«' + Q(s) + '» was not found on the map near the stop.'; }],
    [/^גם בדרך ההליכה «(.+)» קרוב יותר, אז ההצעה כנראה נכונה\.$/, function (m, s) { return 'On the walking route too, «' + Q(s) + '» is closer, so the suggestion is probably right.'; }],
    [/^לפי המפה הרחוב הקרוב לתחנה הוא «(.+)» \((\d+) מ[׳']\); בכתובת רשום «(.+)»\.$/, function (m, a, d, b) { return 'According to the map, the street closest to the stop is «' + Q(a) + '» (' + d + ' m); the address says «' + Q(b) + '».'; }],
    [/^הרחוב בכתובת \(«(.+)»\) אינו מופיע בשם התחנה\.$/, function (m, s) { return 'The street in the address («' + Q(s) + '») does not appear in the stop name.'; }],
    // טעויות תרגום: סוגים נפוצים
    [/^שגיאת כתיב: "(.+)" \(צ[״"]ל (.+)\)$/, 'Spelling error: "$1" (should be $2)'],
    [/^התרגום שייך לשם הקודם "(.+)" \(השם בעברית שונה ב-([\d.]+)\)$/, function (m, s, d) { return 'The translation belongs to the previous name "' + Q(s) + '" (the Hebrew name changed on ' + d + ')'; }],
    // סיבה בבדיקת סוג התחנה
    [/^(.+)$/, function (m) { var w = WHY(m); return w.every(function (x) { return x; }) ? w.join(' · ') : m; }]
  ];
  I.add({ UI: UI, UIP: UIP });
  var keys = Object.keys(I.UI);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i]; if (!/["']/.test(k)) continue;
    var a = k.replace(/"/g, '״').replace(/'/g, '׳');
    if (!Object.prototype.hasOwnProperty.call(I.UI, a)) I.UI[a] = I.UI[k];
  }
})(window.KBI18N);
