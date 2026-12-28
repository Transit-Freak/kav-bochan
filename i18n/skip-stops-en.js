/* הקו המדלג באנגלית (i18n/i18n.js, skip-stops/index.html). React מפצל טקסט עם ערכים לכמה צמתים ("עוצר ", "120 מ'", " לפני ו-"),
   ולכן רוב המפתחות כאן הם חלקי משפט, כמו שהם מופיעים ב-skip-stops/app.jsx. טקסט עם מספרים — תבנית ב-UIP.
   שמות תחנות, ערים ויעדים — רק מ-GTFS (I.part); שם בלי תרגום נשאר בעברית (K).
   טקסט חדש או שהשתנה ב-skip-stops/app.jsx — להוסיף כאן את האנגלית. */
(function (I) {
  if (!I) return;
  var P = function (s) { return I.part(s); };
  var O = function (s) { return I.op ? I.op(s) : I.part(s); };
  var K = function (s) { var x = I.part(s); return x !== s ? x : '\u2068' + s + '\u2069'; };
  var KO = function (a) { var o = O(a); return o && o !== a ? o : K(a); };
  // יעד הקו: "תחנה-עיר<->תחנה-עיר-10" (כיוון וחלופה בסוף)
  function dest(s) {
    var m = /^(.+?)<->(.+?)(-\d+[#\d\u05d0-\u05ea]*)?$/.exec(String(s).trim());
    if (!m) return K(s);
    var suf = m[3] || '';
    return K(m[1]) + ' ↔ ' + K(m[2]) + (/[\u0590-\u05FF]/.test(suf) ? '\u2068' + suf + '\u2069' : suf);
  }
  var N = '([\\d,]+)';
  var R = function (s) { return new RegExp('^' + s + '$'); };
  var DIST = function (s) { return String(s).replace(/^([\d.,]+) מ'$/, '$1 m').replace(/^([\d.,]+) ק"מ$/, '$1 km'); };
  // מסננים פעילים (activeF)
  var FIL = {
    'אזור שסומן על המפה': 'Area marked on the map', 'רק הקווים שלי': 'Only my lines'
  };
  function fil(x) {
    if (FIL[x]) return FIL[x];
    var m;
    if ((m = /^עיר: (.+)$/.exec(x))) return 'City: ' + K(m[1]);
    if ((m = /^מפעיל: (.+)$/.exec(x))) return 'Operator: ' + KO(m[1]);
    if ((m = /^מחוז: (.+)$/.exec(x))) return 'District: ' + (UI[m[1]] || K(m[1]));
    if ((m = /^רישוי: (.+)$/.exec(x))) return 'Service: ' + (UI[m[1]] || K(m[1]));
    if ((m = /^מרחק מהעצירות לפחות (\d+) מ'$/.exec(x))) return 'At least ' + m[1] + ' m from the stops';
    if ((m = /^בלי קווים שמדלגים על (\d+) תחנות או יותר$/.exec(x))) return 'No lines that skip ' + m[1] + ' stops or more';
    return null;
  }

  var UI = {
    'הקו המדלג — קווים שחולפים ליד תחנה בלי לעצור': 'The Skipping Line: lines that pass a stop without stopping',
    // בדף הזה "אשכול" הוא רק המועצה האזורית (עיר ב-GTFS: Eshkol), לא "Cluster" של common-en.js
    'אשכול': 'Eshkol',
    'טוען נתונים…': 'Loading data…',
    'שגיאה בטעינת הנתונים — ייתכן שההרצה הראשונה עוד לא הסתיימה. נסו לרענן מאוחר יותר.': 'Error loading the data. The first run may not have finished yet. Try refreshing later.',
    'שגיאת טעינה. נסו לרענן.': 'Loading error. Try refreshing.',
    // כותרת
    'קווים שעוברים צמוד לתחנה, עוצרים לפניה ואחריה, ומדלגים עליה.': 'Lines that pass right by a stop, stop before and after it, and skip it.',
    'ממצאים': 'findings', 'עודכן:': 'Updated:',
    '✨ מאז הביקור הקודם שלך (': '✨ Since your last visit (', ') נוספו': ') there are', 'ממצאים חדשים': 'new findings',
    '✓ מציג רק חדשים — לביטול': '✓ Showing only new ones. Click to cancel', 'הצג רק את החדשים': 'Show only the new ones',
    // המפה הגדולה
    'מפת כל הדילוגים': 'Map of all skips', 'לחיצה על נקודה פותחת את הדילוג': 'Click a dot to open the skip',
    'עיגול סביב צומת': 'Circle around a junction', 'סימון שטח': 'Mark an area', 'ביטול האזור': 'Clear the area',
    'לחצו על המפה במרכז העיגול, למשל על צומת.': 'Click the map at the center of the circle, for example on a junction.',
    'כל לחיצה מוסיפה נקודה בגבול השטח (לפחות 3).': 'Each click adds a point on the area border (at least 3).',
    'רדיוס': 'Radius', 'סמנו אזור': 'Mark an area', 'ביטול נקודה': 'Remove point',
    'להזזת המפה גללו בשתי אצבעות': 'Use two fingers to move the map', 'לזום: Ctrl + גלילה': 'To zoom: Ctrl + scroll', 'לזום: ⌘ + גלילה': 'To zoom: ⌘ + scroll',
    // הבולטים
    'הבולטים ביותר': 'Most notable', 'מדלג על': 'skips', 'קווים אחרים עוצרים בה': 'other lines stop here',
    // שורה
    'מדלג על:': 'Skips:', 'חולף בלי לעצור ב:': 'Passes without stopping at:', '· עוצר': '· stops', 'לפני ו-': 'before and ', 'אחרי ·': 'after ·',
    'קווים כן עוצרים': 'lines do stop', 'לא היה בביקור הקודם שלך': 'Was not there on your last visit', 'סוג הקו': 'Line type',
    '3 קווים או יותר מדלגים על התחנה הזו': '3 or more lines skip this stop', '3+ קווים מדלגים': '3+ lines skip',
    'חולף בלי לעצור בצומת': 'Passes a junction without stopping', 'קו מהיר': 'Express line', 'קו מהיר שחולף בצומת בלי לעצור': 'An express line that passes a junction without stopping',
    // לפי תחנה
    'מדלגים על:': 'Skipped stop:', 'לחיצה על קו מסתירה/מציגה אותו במפה': 'Click a line to hide or show it on the map',
    'התחנה המדולגת': 'The skipped stop', 'הקטע סביב התחנה (עבה) ושאר המסלול (דק) — בצבע הקו': 'The section around the stop (thick) and the rest of the route (thin), in the line color',
    'בדרך כלל זה תכנון מכוון של הציר, אבל כדאי לבדוק שהתחנה מסומנת נכון.': 'This is usually intentional corridor planning, but it is worth checking that the stop is marked correctly.',
    'לחיצה על קו פותחת את הפרטים שלו:': 'Click a line to open its details:', 'כל המסלולים': 'All routes', 'התמקדות בתחנה': 'Focus on the stop', 'כל המסלול': 'Whole route',
    // פירוט
    'העצירות שלפני ואחרי': 'The stops before and after', 'שאר תחנות הקו': 'Other stops of the line', 'הקטע סביב התחנה': 'The section around the stop',
    'שאר מסלול קו': 'Rest of the route of line', 'עובר': 'Passes', 'מהתחנה. עוצר לפניה ב-': 'from the stop. Stops before it at ', 'ואחריה ב-': 'and after it at ',
    'בתחנה עוצרים': 'At this stop,', 'קווים אחרים:': 'other lines stop:', 'פחות ▲': 'Less ▲', '(חלק מהקווים)': '(some of the lines)',
    'מדלגים על התחנה הזו גם:': 'Also skipping this stop:', 'לחיצה על קו מציגה את הדילוגים שלו.': 'Click a line to see its skips.',
    'מדלגים כאן. כנראה תכנון מכוון, לא טעות.': 'skip here. Probably intentional planning, not a mistake.',
    '⚠️ קו': '⚠️ Line', 'ב': 'in ', '. אולי מקטע מהיר מכוון.': '. Maybe an intentional express section.',
    'המיקום של התחנה המדולגת ברשימה לא ידוע (פער בנתונים).': 'The position of the skipped stop in the list is unknown (a gap in the data).',
    'רשימת התחנות של קו': 'List of stops of line', 'במסלול הזה (': 'on this route (', '— מדולגת': '— skipped',
    '🔗 שיתוף הממצאים של קו': '🔗 Share the findings for line', '✓ הקישור הועתק': '✓ Link copied',
    // סרגל
    'בחירת עיר': 'Choose a city', 'כל הארץ (': 'All of Israel (', '· 📍 העיר שלי': '· 📍 My city',
    'קו, תחנה, עיר או מק״ט': 'Line, stop, city or makat', 'קו, תחנה, עיר או מק"ט': 'Line, stop, city or makat',
    '⭐ הקווים שלי': '⭐ My lines', 'רק הקווים שבחרת באזור האישי': 'Only the lines you chose in My area',
    'לפי תחנה (': 'By stop (', 'כרטיס אחד לכל תחנה שכמה קווים מדלגים עליה': 'One card for each stop that several lines skip', 'סינון': 'Filter',
    // סינון
    'סינון לפי סוג הקו': 'Filter by line type', 'קווים עירוניים': 'Urban lines', 'קווים בין-עירוניים': 'Intercity lines', 'קווים אזוריים': 'Regional lines',
    'כל סוגי הקווים': 'All line types', 'קווים מהירים (רשימה נפרדת)': 'Express lines (separate list)',
    'סינון לפי מפעיל': 'Filter by operator', 'מפעיל: הכול': 'Operator: all',
    'סינון לפי מחוז': 'Filter by district', 'מחוז הקו במשרד התחבורה, לא מיקום התחנה': "The line's Ministry of Transport district, not the stop location", 'מחוז הקו: הכול': 'Line district: all',
    'סינון לפי סוג שירות': 'Filter by service type', 'סדיר, לילה או קו מזין': 'Regular, night or feeder line', 'סוג שירות: הכול': 'Service type: all',
    'העצירות לפני ואחרי רחוקות לפחות': 'The stops before and after are at least', "מ'": 'm away',
    'רק כשגם העצירה שלפני וגם העצירה שאחרי רחוקות מהתחנה לפחות כך': 'Only when both the stop before and the stop after are at least this far from the stop',
    'הסתרת קווים שמדלגים על': 'Hide lines that skip', 'תחנות או יותר בעיר': 'stops or more in the city',
    'מסתיר קווים שמדלגים על הרבה תחנות בעיר (כנראה מהירים)': 'Hides lines that skip many stops in the city (probably express)',
    'גם תחנות ש-3 קווים או יותר מדלגים עליהן (': 'Also stops that 3 or more lines skip (', ') — בדרך כלל זה מכוון': '). Usually intentional',
    'איפוס הסינון': 'Reset the filter',
    // מחוזות משרד התחבורה וסוגי שירות (מהנתונים)
    'גוש דן': 'Gush Dan', 'מרכז': 'Center', 'הדרום': 'South', 'י-ם': 'Jerusalem', 'מזרח ירושלים': 'East Jerusalem', 'מטרופולין חיפה': 'Haifa metro',
    'גולן גליל ועמקים': 'Golan, Galilee and the valleys', 'בין מחוזי': 'Inter-district', 'סדיר': 'Regular', 'לילה': 'Night', 'קווים מזינים': 'Feeder lines',
    // ספירה ורשימה
    'טעינת הקווים הלא-עירוניים נכשלה (הקובץ גדול — ברשת איטית זה קורה).': 'Loading the non-urban lines failed (the file is large; this happens on slow networks).',
    'נסו שוב': 'Try again', 'טוען קווים לא-עירוניים…': 'Loading non-urban lines…',
    'לא נמצאו תוצאות': 'No results found', 'בסינון:': 'with the filter:', 'הצגה בלי הסינון': 'Show without the filter',
    'אין ממצאים חדשים בסינון הנוכחי — לחצו שוב על "מציג רק חדשים" כדי לראות את כל הממצאים.': 'No new findings in the current filter. Click "Showing only new ones" again to see all findings.',
    'הצגת עוד (': 'Show more (', 'קווים נוספים)': 'more lines)',
    // קווים מהירים
    'קווים מהירים שחולפים בצומת בלי לעצור': 'Express lines that pass a junction without stopping',
    'קווים מהירים שעוברים בצומת שקווים אחרים עוצרים בו. בדרך כלל זה מכוון.': 'Express lines that pass a junction where other lines stop. This is usually intentional.',
    'איך זה מחושב': 'How it is calculated',
    "קו שאין לו עצירה 800 מ' לפני ואחרי, עובר צמוד לתחנה בצומת, מסעף או מחלף שעוצרים בה לפחות 3 קווים בין-עירוניים אחרים, ונוסע ישר באותו כיוון כמו קו שעוצר בה. הרשימה הזו לא נספרת בממצאים הרגילים, ושדות המרחק ומספר התחנות לא חלים עליה.":
      'A line with no stop 800 m before and after passes right by a stop at a junction, fork or interchange where at least 3 other intercity lines stop, and drives straight in the same direction as a line that stops there. This list is not counted in the regular findings, and the distance and stop-count fields do not apply to it.',
    'הטעינה נכשלה.': 'Loading failed.', 'אין קווים מהירים': 'No express lines',
    // איך זה מחושב
    'משווים את מסלול הנסיעה של כל קו (GTFS של משרד התחבורה) לתחנות שהוא עוצר בהן. תחנה נחשבת "מדולגת" רק אם הקו עובר עד 10 מ\' ממנה, בצד הנכון של הכביש, נוסע לאורך הרחוב (לא רק חוצה אותו), ועוצר בתחנות משני צדדיה במרחק סביר.':
      'We compare the route of every line (Ministry of Transport GTFS) with the stops it serves. A stop counts as "skipped" only if the line passes within 10 m of it, on the correct side of the road, drives along the street (not just across it), and stops at stops on both sides of it at a reasonable distance.',
    'לא נבדקים: קווי תלמידים, שאטלים (חנה וסע), רציפי מסופים ותחנות מרכזיות.': 'Not checked: school lines, shuttles (park and ride), terminal platforms and central stations.',
    'כש-3 קווים או יותר מדלגים על אותה תחנה, זה כנראה מכוון, ולכן זה מוסתר כברירת מחדל (אפשר להציג ב"סינון"). קו שמדלג על 8 תחנות או יותר באותה עיר מסומן בהערה בכרטיס.':
      'When 3 or more lines skip the same stop, it is probably intentional, so it is hidden by default (you can show it in "Filter"). A line that skips 8 or more stops in the same city gets a note on its card.',
    'הרשימה ממוינת מהחשוד ביותר: תחנה שקו בודד מדלג עליה בזמן שהרבה קווים אחרים עוצרים.': 'The list is sorted from the most suspicious: a stop that a single line skips while many other lines stop there.',
    'ייתכן שיש סיבה טובה לדילוג: נתיב, מפרץ עמוס או תכנון.': 'There may be a good reason for the skip: a lane, a crowded bus bay, or planning.',
    'במסגרת': 'Part of', '· נתונים: משרד התחבורה (GTFS)': '· Data: Ministry of Transport (GTFS)',
    // a11y.js — שורת זכויות היוצרים מסתיימת ב-" ·" ולכן הפיצול לפי מפרידים של המנוע לא מתרגם אותה
    '© 2026 שלמה הרטמן · נבנה בעזרת בינה מלאכותית לפי הנחיותיו · מותר לצטט ולקשר בציון המקור ·': '© 2026 Shlomo Hartman · Built with AI, following his directions · You may quote and link with credit ·',
    // "קווים" לבד בדף הזה הוא רק שם החברה (ברשימת המפעילים); הספירה "3 קווים" היא צומת אחד ומתורגמת בתבנית
    'קווים': 'Kavim'
  };

  var UIP = [
    [/^בטא (\S+)$/, 'Beta $1'],
    // מספר קו עם אות ("66א") — נשאר כמו בשלט, בבידוד כיווני
    [/^(\d+)([\u05d0-\u05ea])$/, '\u2068\u2066$1$2\u2069\u2069'],
    [/^([\d.,]+) מ'$/, '$1 m'], [/^([\d.,]+) ק"מ$/, '$1 km'],
    [R(N + ' קווים'), '$1 lines'], [R(N + ' תחנות'), '$1 stops'],
    [/^\((\d+)\)$/, '($1)'],
    [/^ \((\d+)\)$/, ' ($1)'],
    // מפות
    [/^מדולגת: (.+)$/, function (m, s) { return 'Skipped: ' + K(s); }],
    [/^עוצר: (.+)$/, function (m, s) { return 'Stops: ' + K(s); }],
    [/^קו (\S+) מדלג על (.+)$/, function (m, l, s) { return 'Line ' + l + ' skips ' + K(s); }],
    [/^קו (\S+) חולף ב(.+)$/, function (m, l, s) { return 'Line ' + l + ' passes ' + K(s); }],
    [/^(הסתרת|הצגת) קו (\S+) במפה — (.+)$/, function (m, a, l, d) { return (a === 'הסתרת' ? 'Hide' : 'Show') + ' line ' + l + ' on the map: ' + dest(d); }],
    [/^הצגת הדילוגים באזור \((\d+)\)$/, 'Show the skips in the area ($1)'],
    // כותרות הכרטיסים
    [/^חולף בלי לעצור ב-(\d+) צמתים$/, 'Passes $1 junctions without stopping'],
    [/^מדלג על (\d+) תחנות$/, 'Skips $1 stops'],
    [/^עוד (\d+) ▼$/, '$1 more ▼'],
    [/^הצגת הממצאים של קו (.+)$/, 'Show the findings for line $1'],
    // ספירה
    [/^([\d,]+) מוצגים \(([\d,]+) קווים\)(?: · עוד ([\d,]+) מוסתרים \(3 קווים או יותר באותה תחנה\))?$/, function (m, a, b, c) { return a + ' shown (' + b + ' lines)' + (c ? ' · ' + c + ' more hidden (3 or more lines at the same stop)' : ''); }],
    [/^(לא נמצאו תוצאות|אין קווים מהירים)\.$/, function (m, a) { return UI[a] + '.'; }],
    // המסננים הפעילים: "עיר: X · מפעיל: Y"
    [/^(.+)$/, function (m) { var ps = m.split(' · '), out = ps.map(fil); return out.every(function (x) { return x; }) ? out.join(' · ') : m; }]
  ];
  I.add({ UI: UI, UIP: UIP });
  var keys = Object.keys(I.UI);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i]; if (!/["']/.test(k)) continue;
    var a = k.replace(/"/g, '״').replace(/'/g, '׳');
    if (!Object.prototype.hasOwnProperty.call(I.UI, a)) I.UI[a] = I.UI[k];
  }
})(window.KBI18N);
