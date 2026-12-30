/* הקו המודיע באנגלית (i18n/i18n.js, alerts/index.html). המפתח: הטקסט בעברית בדיוק כמו שמוצג ב-alerts/app.js
   (רווחים מכווצים). הכותרת והנוסח של כל התראה הם הנתונים של משרד התחבורה — נשארים בעברית; מתורגם רק
   מה שסביבם. שמות תחנות, יעדים וערים — רק מ-GTFS (I.part), ובלי תרגום נשארים בעברית (K).
   טקסט חדש או שהשתנה ב-alerts/app.js או ב-alerts/index.html — להוסיף כאן. */
(function (I) {
  if (!I) return;
  var P = function (s) { return I.part(s); };
  var O = function (s) { return I.op ? I.op(s) : I.part(s); };
  var K = function (s) { var x = I.part(s); return x !== s ? x : '\u2068' + s + '\u2069'; };
  // "דן נתיבים בעמ" — אותה חברה כמו "דן נתיבים" ב-common-en.js
  var KO = function (a) { var b = a.replace(/ בעמ$/, ''), o = O(b); return o && o !== b ? o : K(a); };
  // מספר קו עם אות (19א) — בבידוד כיווני, כמו שם בלי תרגום
  var LN = function (n) { return /[\u0590-\u05FF]/.test(n) ? '\u2068' + n + '\u2069' : n; };
  var ops = function (s) { return s.split(', ').map(KO).join(', '); };
  var CAUSES = { 'עבודות': 'Works', 'משטרה וביטחון': 'Police and security', 'הפגנות': 'Protests', 'אירועים': 'Events', 'תאונה': 'Accident',
    'רכב תקוע או חסימה': 'Stuck vehicle or blockage', 'מזג אוויר': 'Weather', 'שביתה או השבתה': 'Strike or shutdown', 'עומסי תנועה': 'Traffic',
    'תקלה': 'Breakdown', 'העתקת תחנה': 'Stop relocation', 'לא צוינה סיבה': 'No reason given' };
  var EVERY = { 'כל לילה': 'every night', 'כל יום': 'every day' };
  // " · כיוון 2 · חלופה 1 · 3 חלופות" אחרי שם הקו בכפתורי המפה
  var alt = function (s) { return s === 'ראשית' ? 'main' : s.replace(/^חלופה (\S+)$/, 'variant $1'); };
  function tail(s) {
    return (s || '').split(' · ').filter(Boolean).map(function (x) {
      var m;
      if ((m = /^כיוון (\S+)$/.exec(x))) return 'direction ' + m[1];
      if ((m = /^(\d+) חלופות$/.exec(x))) return m[1] + ' variants';
      return alt(x);
    }).map(function (x) { return ' · ' + x; }).join('');
  }

  var UI = {
    // index.html
    'שינויי שירות זמניים': 'Temporary service changes', 'חיפוש: מספר קו, עיר, רחוב או תחנה': 'Search: line number, city, street or stop',
    'מתי': 'When', 'פעיל עכשיו': 'Active now', 'גם מה שמתחיל או נגמר בהמשך היום': 'Also what starts or ends later today',
    'הכול, כולל עתידי': 'All, including future', 'חשודות': 'Suspicious', 'התראות עם תאריכים לא הגיוניים': 'Alerts with dates that make no sense',
    'התראות עם תאריכים חשודים: בלי סיום כבר חודשיים, יותר משנה, סיום לפני התחלה, או תאריך לא הגיוני. כנראה התראה שנשכחה או טעות במקור': 'Alerts with suspicious dates: no end for two months or more, longer than a year, ending before they start, or an impossible date. Probably a forgotten alert or an error in the source',
    '⚠ תאריך לא הגיוני, כנראה טעות במקור': '⚠ Impossible date, probably an error in the source', '⚠ תאריך הסיום לפני תאריך ההתחלה': '⚠ Ends before it starts',
    '⚠ נמשכת יותר משנה': '⚠ Lasts more than a year', '⚠ התאריך בכותרת לא תואם את תאריכי ההתראה': '⚠ The date in the title does not match the alert dates', 'רק התראות עם מפה של הקווים שהשתנו': 'Only alerts with a map of the changed lines',
    'רק עם מפה': 'Only with a map', 'התראות שבתוקף ברגע זה': 'Alerts in effect right now', 'כולל התראות שעוד לא התחילו': 'Including alerts that have not started yet',
    'בחרו התראה מהרשימה': 'Pick an alert from the list', 'המקור: משרד התחבורה דרך': 'Source: the Ministry of Transport via',
    '. מתעדכן פעמיים ביום. המסלול החלופי משוער מנוסח ההודעה.': '. Updated twice a day. The detour route is estimated from the notice text.',
    // הרשימה
    'התראה': 'Alert', '🗺 מפה': '🗺 Map', 'שינוי בשעות': 'Schedule change', 'נוספו או בוטלו יציאות': 'Departures were added or canceled',
    'אין התראות שמתאימות לחיפוש': 'No alerts match the search', 'הנתונים לא נטענו. נסו לרענן.': 'The data did not load. Try refreshing.',
    '⭐ הערים והקווים שלי': '⭐ My cities and lines', '📍 הערים שלי': '📍 My cities', '⭐ הקווים שלי': '⭐ My lines',
    'רק ההתראות שלי (לחיצה מבטלת)': 'Only my alerts (click to cancel)', 'חיפוש לפי העיר שלי': 'Search by my city',
    // ההתראה שנבחרה
    '→ לכל ההתראות': '← All alerts', 'הקווים': 'Lines', 'ההיסטוריה של הקו בהקו בזמן': 'The line history in Line History',
    'נוסח ההודעה': 'Notice text', 'הודעה': 'Notice', 'אין פירוט בהודעה.': 'The notice has no details.',
    'הודעה נוספת על אותו שינוי, עם פחות פרטים, אוחדה לכאן.': 'Another notice about the same change, with fewer details, was merged here.',
    'תחנות שבוטלו זמנית': 'Temporarily canceled stops', 'תחנות חלופיות': 'Replacement stops',
    'שינויים בשעות היציאה': 'Departure time changes', 'שעות שנוספו / בוטלו': 'Times added / canceled',
    // המפה
    'המפה של ההתראה הזו לא נטענה.': 'The map for this alert did not load.', 'המפה לא נטענה.': 'The map did not load.',
    'בחרו קו כדי לראות אותו במפה.': 'Pick a line to see it on the map.',
    'המסלול הרגיל': 'Regular route', 'הקטע שנסגר': 'Closed section', 'מסלול חלופי משוער, לפי ההודעה': 'Estimated detour, from the notice',
    'תחנה מבוטלת': 'Canceled stop', 'תחנה חלופית': 'Replacement stop',
    'בהודעה אין תיאור של המסלול החלופי, ולכן אין מסלול על המפה — רק התחנות.': 'The notice does not describe the detour, so there is no route on the map, only the stops.',
    'בהודעה יש רק רשימה של תחנות שבוטלו, בלי תיאור של המסלול החלופי. לכן על המפה רק התחנות.': 'The notice only lists canceled stops, without describing the detour. So the map shows only the stops.',
    'לפי ההודעה הקו נשאר במסלול שלו ורק לא עוצר בתחנה שבוטלה.': 'According to the notice, the line stays on its route and only skips the canceled stop.',
    'הקו מקוצר: מסתיים או מתחיל בתחנה אחרת, בלי מסלול חלופי.': 'The line is shortened: it ends or starts at another stop, with no detour.',
    'לפי ההודעה הקו מבצע פניית פרסה וחוזר למסלול שלו, בלי מסלול חלופי.': 'According to the notice, the line makes a U-turn and returns to its route, with no detour.',
    'התחנה הועתקה למקום אחר, והקו נשאר במסלול שלו.': 'The stop was moved elsewhere, and the line stays on its route.',
    'המסלול החלופי עוד לא חושב — יושלם בעדכון הבא. מוצגות רק התחנות.': 'The detour has not been calculated yet. It will be added in the next update. Only the stops are shown.',
    'לא הצלחנו לשרטט את המסלול החלופי מהנוסח. מוצגות רק התחנות.': 'We could not draw the detour from the notice text. Only the stops are shown.',
    'המסלול במפה לקוח מהודעה של חברה אחרת על אותן עבודות.': 'The route on the map comes from another operator\'s notice about the same works.',
    'ההיסטוריה של הקו בהקו בזמן ←': 'The line history in Line History →', 'ראשית': 'Main'
  };
  for (var c in CAUSES) UI[c] = CAUSES[c];

  var D = '\\d{1,2}\\.\\d{1,2}(?:\\.\\d{4})?', T = '\\d\\d:\\d\\d';
  var UIP = [
    [/^⚠ בלי תאריך סיום, פתוחה כבר (\d+) ימים$/, '⚠ No end date, open for $1 days'],
    // התאריכים והשעות (span)
    [new RegExp('^(\\d+) ימים בין (' + D + ') ל-(' + D + '), (כל לילה|כל יום) (' + T + '–' + T + ')$'), function (m, n, a, b, e, t) { return n + ' days between ' + a + ' and ' + b + ', ' + EVERY[e] + ' ' + t; }],
    [new RegExp('^([\\d.,–\\s]+), (כל לילה|כל יום) (' + T + '–' + T + ')$'), function (m, d, e, t) { return d + ', ' + EVERY[e] + ' ' + t; }],
    [new RegExp('^([\\d.–]+), (\\d+) פעמים בשעות שונות$'), '$1, $2 times at different hours'],
    [new RegExp('^מ-(' + D + ') בשעה (' + T + '), עד הודעה חדשה(?: \\((\\d+) פעמים\\))?$'), function (m, d, t, n) { return 'From ' + d + ' at ' + t + ', until further notice' + (n ? ' (' + n + ' times)' : ''); }],
    [new RegExp('^(' + D + '), (' + T + '–' + T + ') \\((\\d+) פעמים\\)$'), '$1, $2 ($3 times)'],
    [new RegExp('^מ-(' + D + ') בשעה (' + T + ') עד (' + D + ') בשעה (' + T + ')(?: \\((\\d+) פעמים\\))?$'), function (m, a, t, b, u, n) { return 'From ' + a + ' at ' + t + ' to ' + b + ' at ' + u + (n ? ' (' + n + ' times)' : ''); }],
    // "עודכן 28.12, 15:30"
    [new RegExp('^עודכן (' + D + '),? (' + T + ')$'), 'Updated $1, $2'],
    // הרשימה
    [/^(\d+) הודעות על אותן עבודות · (.+)$/, function (m, n, a) { return n + ' notices about the same works · ' + ops(a); }],
    [/^(.+) בעמ$/, function (m) { return KO(m); }],
    // הכותרת התחתונה (a11y.js) מסתיימת ב-" ·" לפני הקישור, ולכן המנוע לא מפצל אותה — מתרגמים את מה שלפני
    [/^(.+) ·$/, function (m, a) { var x = P(a); return x !== a ? x + ' ·' : m; }],
    [/^(\d+) תחנות בוטלו זמנית$/, function (m, n) { return n + (n === '1' ? ' stop' : ' stops') + ' temporarily canceled'; }],
    [/^📍 (.+)$/, function (m, c) { return '📍 ' + K(c); }],
    [/^נוסח ההודעות \((\d+)\)$/, 'Notice texts ($1)'],
    [/^(\d+) הודעות נוספות על אותו שינוי, עם פחות פרטים, אוחדו לכאן\.$/, '$1 more notices about the same change, with fewer details, were merged here.'],
    // קו ויעד
    [/^← (.+)$/, function (m, d) { return '→ ' + K(d); }],
    [/^(.+) \(בחלק מהקווים\)$/, function (m, s) { return K(s) + ' (on some lines)'; }],
    [/^קו (\S+) ← (.+?)((?: · (?:כיוון \S+|ראשית|חלופה \S+|\d+ חלופות))*)$/, function (m, n, d, t) { return 'Line ' + LN(n) + ' → ' + K(d) + tail(t); }],
    [/^קו (\d+[\u0590-\u05FF]+)$/, function (m, n) { return 'Line ' + LN(n); }],
    [/^בחרו קו כדי לראות אותו במפה\. "חלופה" היא גרסה של הקו בלוח הזמנים, לא המסלול העוקף\.$/, 'Pick a line to see it on the map. A "variant" is a version of the line in the timetable, not the detour route.'],
    [/^קווים נוספים בהודעה, בלי מפה: (.+)$/, 'More lines in the notice, without a map: $1'],
    // תוויות התחנות במפה: "שם · 12345 · מבוטלת"
    [/^(.*?)(?: · (\d+))? · (מבוטלת|תחנה חלופית)$/, function (m, s, c, k) { return (s ? K(s) + ' · ' : '') + (c ? c + ' · ' : '') + (k === 'מבוטלת' ? 'canceled' : 'replacement stop'); }],
    [/^ההודעה חלה על (\d+) חלופות של הקו באותו שינוי זמני: (.+)\.$/, function (m, n, l) { return 'The notice applies to ' + n + ' variants of the line with the same temporary change: ' + l.split(', ').map(alt).join(', ') + '.'; }]
  ];
  I.add({ UI: UI, UIP: UIP });
  if (!I.en) return;
  I.css(
    // הפס העליון: הכפתור "Back to HaKav HaBochen" יושב משמאל, מעל השם — שומרים לו מקום. בטלפון בלי השם (index.html)
    'html[data-kb-lang="en"] .top-in{padding-left:224px}' +
    '@media (max-width:760px){html[data-kb-lang="en"] .top-in{padding-left:186px;padding-right:12px;justify-content:flex-end}}' +
    // החיפוש: הזכוכית משמאל · המתג "רק עם מפה" זז לצד השני
    'html[data-kb-lang="en"] .bar input[type=search]{padding:11px 14px 11px 42px;background-position:left 14px center}' +
    'html[data-kb-lang="en"] .sw input::after{right:auto;left:3px}html[data-kb-lang="en"] .sw input:checked::after{transform:translateX(16px)}' +
    // הכרטיסים, הטבלה וסימן הפתיחה של נוסח ההודעה
    'html[data-kb-lang="en"] .card{text-align:left}html[data-kb-lang="en"] .card.on::before{left:auto;right:-1px;border-radius:0 4px 4px 0}' +
    'html[data-kb-lang="en"] table.dep th,html[data-kb-lang="en"] table.dep td{text-align:left}' +
    'html[data-kb-lang="en"] details.msg summary{padding-left:14px;padding-right:36px}html[data-kb-lang="en"] details.msg summary::after{left:auto;right:15px}' +
    'html[data-kb-lang="en"] .list{padding:2px 6px 6px 2px}' +
    // הכותרת והנוסח של ההתראה בעברית (הנתונים של משרד התחבורה) — מימין לשמאל
    'html[data-kb-lang="en"] .card .h,html[data-kb-lang="en"] .det h2,html[data-kb-lang="en"] .txt{unicode-bidi:plaintext;text-align:start}'
  );
})(window.KBI18N);
