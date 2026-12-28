/* קליטה ברכבת באנגלית (i18n/i18n.js; rail/reception/index.html). המפתח: הטקסט בעברית בדיוק כמו שמוצג (רווחים מכווצים).
   טקסט עם מספרים או שמות — תבנית ב-UIP. שמות תחנות — רק מ-GTFS (I.part). שמות החברות — השם באנגלית של כל חברה.
   טקסט חדש או שהשתנה ב-rail/reception/app.js או ב-index.html — להוסיף כאן. */
(function (I) {
  if (!I) return;
  var HE = /[\u0590-\u05FF]/;
  var P = function (s) { return I.part(s); };
  var NM = function () { return I.name('ירושלים') != null; };
  // תחנה: שם מ-GTFS, או null (אז התבנית לא חלה, והטקסט מתורגם שוב כשהשמות נטענים)
  var S = function (s) { s = String(s).trim(); var x = I.part(s); return x !== s ? x : null; };
  // "A ↔ B" / "A - B": מחפשים את המפריד שבין שני שמות תחנה (גם שם תחנה יכול להכיל " - ")
  var pair = function (s, sep, join) {
    var i = -1;
    while ((i = s.indexOf(sep, i + 1)) > 0) { var a = S(s.slice(0, i)), b = S(s.slice(i + sep.length)); if (a && b) return a + join + b; }
    return null;
  };
  var G = { 'אין קליטה': 'No reception', 'חלשה': 'Weak', 'סבירה': 'Fair', 'טובה': 'Good' };
  var OPS = { 'פלאפון': 'Pelephone', 'סלקום': 'Cellcom', 'פרטנר / הוט (PHI)': 'Partner / HOT (PHI)', 'פרטנר': 'Partner', 'כל החברות': 'All networks' };
  var OP = function (s) { return OPS[s] || null; };
  var TRAIN = { 'קרון עם חלונות מחורצים': 'Car with laser-etched windows', 'דו-קומתי (בומברדייה טווינדקס)': 'Double-deck (Bombardier Twindexx)',
    'חשמלית (סימנס דזירו HC)': 'Electric (Siemens Desiro HC)', 'חד-קומתי (סימנס ויאג׳ו)': 'Single-deck (Siemens Viaggio)' };
  var NOTE = {
    'כ-30 קרונות עד כה, וכל קרון חדש; התוכנית: כל 800 הקרונות תוך שנתיים וחצי': 'About 30 cars so far, plus every new car. The plan: all 800 cars within two and a half years',
    'רוב הצי (~580 קרונות, 2001–2013, שופצו); זיגוג כפול עם ציפוי': 'Most of the fleet (~580 cars, 2001–2013, refurbished). Coated double glazing',
    'קווים מחושמלים בלבד; חלונות מצופים — החסימה הגבוהה ביותר': 'Electrified lines only. Coated windows block the most',
    'צי מצטמצם; זיגוג ישן יותר, חוסם פחות': 'A shrinking fleet. Older glazing that blocks less'
  };
  var INTER = function (s) { var m; if (s === 'בלי עצירות ביניים') return 'no intermediate stops'; if (s === 'תחנת ביניים אחת') return '1 intermediate station';
    return (m = /^(\d+) תחנות ביניים$/.exec(s)) ? m[1] + ' intermediate stations' : null; };
  var TUN = function (s) { var m = /^מנהרה (\S+)$/.exec(s); if (m) return 'Tunnel ' + m[1];
    var t = { 'הקו האדום': 'the Red Line', 'מסילת העמק': 'the Valley Railway', 'מסילת כרמיאל': 'the ' + P('כרמיאל') + ' Railway' }[s]; if (t) return t;
    if (s === 'קו אשקלון–באר־שבע') return P('אשקלון') + '–' + P('באר שבע') + ' line';
    return '\u2068' + s + '\u2069'; };

  var UI = {
    // הדף (index.html)
    'טוען נתונים…': 'Loading data…',
    'איזו חברה קולטת הכי טוב בנסיעה שלך?': 'Which network has the best reception on your trip?',
    'בחר תחנה': 'Choose a station', 'נקה': 'Clear',
    'כל הדורות': 'All generations', 'דור 4 ומעלה': '4G and up', 'דור 5': '5G',
    'אילו אנטנות נספרות. משפיע על הגלישה, לא על הקליטה': 'Which antennas are counted. This affects data speed, not reception',
    'סוג רכבת': 'Train type', 'הצג אנטנות': 'Show antennas', 'צבע לפי מהירות': 'Color by speed',
    'צביעה לפי מהירות. מעל 120 קמ"ש הקליטה יורדת דרגה': 'Color by speed. Above 120 km/h reception drops one level',
    'המסילה נצבעת לפי החברה שבחרתם. ב"כל החברות" — הציון האמצעי מבין החברות. הדור קובע אילו אנטנות נספרות, וזה משפיע על הגלישה, לא על הקליטה.':
      'The track is colored by the network you chose. Under "All networks": the middle score of the networks. The generation sets which antennas are counted, and it affects data speed, not reception.',
    'כל המסילה, לפי רמת קליטה': 'The whole network, by reception level',
    // רמות קליטה, מבנה המסילה, מקרא
    'חברה': 'Network', 'אין קליטה': 'No reception', 'חלשה': 'Weak', 'סבירה': 'Fair', 'טובה': 'Good', 'אין': 'None', 'הכי טובה': 'Best',
    'קליטה משוערת:': 'Estimated reception:',
    '🕳️ מנהרה': '🕳️ Tunnel', '🕳️ חתך (מסילה שקועה)': '🕳️ Cutting (sunken track)', '🕳️ קטע מקורה': '🕳️ Covered section',
    '🕳️ תעלה עמוקה — המסילה 6–7 מ\' מתחת לרחוב (תת"ל 33)': '🕳️ Deep trench: the track is 6–7 m below the street (National Infrastructure Plan 33)',
    'מהירות הנסיעה · מעל 120 קמ"ש הקליטה יורדת דרגה:': 'Train speed · above 120 km/h reception drops one level:',
    'עד 60 קמ"ש': 'Up to 60 km/h', 'מעל 130': 'Over 130', 'אין נתון': 'No data',
    // מוצא ← יעד
    'בחר שתי תחנות שונות': 'Choose two different stations',
    'לא נמצא קו ישיר בין שתי התחנות ב-7 הימים האחרונים (אולי נדרשת החלפה)': 'No direct line between the two stations in the last 7 days (you may need to change trains)',
    'אחוז מאורך הנסיעה בכל רמת קליטה:': 'Share of the trip at each reception level:',
    'אין הבדל בין החברות בקטע הזה': 'No difference between the networks on this section',
    'ישיר': 'direct',
    // על המפה
    'על המפה': 'About the map',
    'הערכה מנתונים פתוחים, לא מדידה. אינה מטעם חברות הסלולר.': 'An estimate from open data, not a measurement. Not on behalf of the mobile networks.',
    'איך זה מחושב': 'How it is calculated',
    'מפה עצמאית מנתונים פתוחים. אינה מטעם פלאפון, סלקום, פרטנר או הוט, והשמות מופיעים רק כדי לציין למי שייכות האנטנות.':
      'An independent map from open data. Not on behalf of Pelephone, Cellcom, Partner or HOT. Their names appear only to show who owns the antennas.',
    'השידור של הרכבת עצמה (דאטאבוס) עובר ברשת נפרדת ולכן לא משמש כאן כעדות לקליטה, רק כמקור למהירות.':
      "The train's own broadcast (DataBus) goes over a separate network, so it is not used here as evidence of reception, only as a source of speed.",
    'הציון': 'The score', 'אנטנות': 'Antennas', 'מנהרות וחתכים': 'Tunnels and cuttings', 'תעלת האיילון': 'The Ayalon trench',
    '— לפי תוכנית': '— according to plan', 'תת"ל 33': 'National Infrastructure Plan 33',
    'מהירות': 'Speed', 'דור 4 / דור 5': '4G / 5G', 'סוג הרכבת': 'Train type',
    '— לפי "טכנולוגיית שידור" במאגר. "דור 4 ומעלה" כולל גם אתרים שהטכנולוגיה שלהם רשומה בקוד לא מפוענח (כשליש מהמאגר). הדור משפיע על מהירות הגלישה, לא על הקליטה.':
      '— by the "transmission technology" field in the database. "4G and up" also includes sites whose technology is listed under an undecoded code (about a third of the database). The generation affects data speed, not reception.',
    '— חלונות מצופים חוסמים את האות; חלונות מחורצים — כמעט כמו בחוץ. המקדם של הקרון מכווץ את טווחי המרחק (מחורצים 1.0, ויאג\'ו 0.7, טווינדקס 0.55, דזירו HC 0.4). ציפוי מתכתי מחליש את האות ב-10 עד 40 dB (':
      '— coated windows block the signal; with etched windows it is almost like outside. The car factor shrinks the distance ranges (etched 1.0, Viaggio 0.7, Twindexx 0.55, Desiro HC 0.4). A metal coating weakens the signal by 10 to 40 dB (',
    'משרד התחבורה הבריטי, 2021': 'UK Department for Transport, 2021', 'סקירה, 2021': 'Review, 2021',
    '), וחריצת לייזר מורידה את ההפסד לפחות מ-3 dB (': '), and laser etching cuts the loss to under 3 dB (',
    'המאמר המדעי': 'the research paper', 'סימנס': 'Siemens',
    '). איזה ציפוי יש בכל דגם של רכבת ישראל לא ידוע, ולכן המקדמים הם הערכה, במכוון מתונה. משרד התחבורה הקצה 68 מיליון ₪ (יולי 2025) לחריצת כל 800 הקרונות תוך שנתיים וחצי; עד כה כ-30 קרונות, ואין רשימה פומבית איזה (':
      "). Which coating each Israel Railways model has is not known, so the factors are an estimate, kept moderate on purpose. The Ministry of Transport allocated ₪68 million (July 2025) to etch all 800 cars within two and a half years. About 30 cars so far, and there is no public list of which (",
    'ישראל היום': 'Israel Hayom', 'גיקטיים': 'Geektime', 'למה עדיין אין קליטה': 'Why there is still no reception',
    '). רכבת ישראל לא מפרסמת איזה ציוד רץ על איזו רכבת, ולכן הבחירה כאן ידנית.': "). Israel Railways does not publish which rolling stock runs on which train, so you choose it here yourself.",
    // ערך שצריך שמות מ-GTFS — פונקציה (השמות נטענים אחרי המילון)
    ', המסילה 6–7 מ\' מתחת לרחוב בין סבידור להגנה, ולכן הציון שם יורד שתי דרגות.': function () {
      return ', the track is 6–7 m below the street between ' + P('תל אביב מרכז') + ' and ' + P('תל אביב ההגנה') + ', so the score there drops two levels.'; }
  };
  for (var o in OPS) UI[o] = OPS[o];
  for (var t in TRAIN) UI[t] = TRAIN[t];

  var N = '([\\d,]+(?:\\.\\d+)?)';
  var R = function (s) { return new RegExp('^' + s + '$'); };
  var UIP = [
    // כותרת המשנה, הערת הקרון
    [/^הערכה של הקליטה לאורך המסילה, לפי מרחק מאנטנות, מנהרות ומהירות\.(?: עודכן (\S+)\.)?$/, function (m, d) {
      return 'An estimate of reception along the tracks, by distance from antennas, tunnels and speed.' + (d ? ' Updated ' + d + '.' : ''); }],
    [/^הקרון מחליש את האות\. בקרונות עם חלונות מחורצים הקליטה כמעט כמו בחוץ, ובדזירו היא הכי חלשה\.(?: (.+))?$/, function (m, n) {
      var x = 'The car weakens the signal. With etched windows reception is almost like outside, and in the Desiro it is the weakest.';
      return n ? (NOTE[n] ? x + ' ' + NOTE[n] + '.' : m) : x; }],
    // המספרים מתחת למפה ובמקרא
    [/^(אין קליטה|חלשה|סבירה|טובה) · ([\d,]+) ק[״"]מ$/, function (m, g, n) { return G[g] + ' · ' + n + ' km'; }],
    [/^· סה[״"]כ ([\d,]+) ק[״"]מ מסילה בין תחנות$/, '· $1 km of track between stations in total'],
    [/^אנטנות (.+)$/, function (m, o) { var x = OP(o); return x ? x + ' antennas' : m; }],
    [/^· המסילה ב[״"](.+)[״"]: הציון האמצעי מבין השלוש$/, function (m, o) { var x = OP(o) || VS(o); return x ? '· The track under "' + x + '": the middle score of the three' : m; }],
    [/^· המסילה ב[״"](.+)[״"]: הציון הנמוך מבין השתיים\. לחיצה על המסילה מציגה כל חברה$/, function (m, o) { var x = OP(o) || VS(o); return x ? '· The track under "' + x + '": the lower score of the two. Click the track to see each network' : m; }],
    // החלון של קטע מסילה
    [/^([^·]+) ↔ ([^·]+)$/, function (m) { return pair(m, ' ↔ ', ' ↔ ') || m; }],
    [/^אנטנה קרובה של (.+): (?:([\d.,]+) (מ['׳]|ק[״"]מ)|מעל 8 ק[״"]מ)$/, function (m, o, n, u) { var x = OP(o) || VS(o); if (!x) return m;
      return 'Nearest ' + x + ' antenna: ' + (n ? n + (/^מ/.test(u) ? ' m' : ' km') : 'over 8 km'); }],
    [/^מהירות ממוצעת במקטע: (?:([\d.]+) קמ[״"]ש|—) \(([\d,]+) נסיעות\)$/, function (m, v, n) { return 'Average speed on the section: ' + (v ? v + ' km/h' : '—') + ' (' + n + ' trips)'; }],
    [/^(?:· )?(.+):$/, function (m, o) { var x = OP(o); return x ? m.replace(o, x) : m; }],
    // מוצא ← יעד
    [/^יש (\d+) מסלולים שונים בין התחנות — בחר:$/, 'There are $1 different routes between the stations. Choose one:'],
    [/^קו (.+)$/, function (m, l) { var x = pair(l, ' - ', ' – '); return x ? x + ' line' : m; }],
    [/^(בלי עצירות ביניים|תחנת ביניים אחת|\d+ תחנות ביניים)$/, function (m) { return INTER(m) || m; }],
    [R(N + ' ק["״]מ'), '$1 km'],
    [/^דרך (.+)$/, function (m, s) { var x = S(s); return x ? 'via ' + x : m; }],
    [/^\(חלק מהקו (.+)\) · ([\d,]+) ק[״"]מ · (.+?) · ([\d,]+) נסיעות בשבוע האחרון · לפי (.+?)( · דור 5| · דור 4 ומעלה)?$/, function (m, l, km, ni, n, tr, g) {
      var a = pair(l, ' - ', ' – '), b = INTER(ni), c = TRAIN[tr.replace(/'/g, '׳')] || TRAIN[tr];
      if (!a || !b || !c) return m;
      return '(part of the ' + a + ' line) · ' + km + ' km · ' + b + ' · ' + n + ' trips in the last week · for a ' + c.charAt(0).toLowerCase() + c.slice(1) + (g ? (/5/.test(g) ? ' · 5G' : ' · 4G and up') : ''); }],
    // על המפה — טקסט עם מספרים מהנתונים
    [/^— לכל (\d+) מטר מסילה, לפי האנטנה הקרובה של החברה: עד 1\.5 ק[״"]מ טובה; עד 3\.5 סבירה; עד 6 חלשה; מעבר לזה אין\. חתך מוריד דרגה, תעלה עמוקה מורידה שתיים\. אין כאן קו ראייה וטופוגרפיה עדיין\.$/,
      "— for every $1 meters of track, by the network's nearest antenna: up to 1.5 km good; up to 3.5 fair; up to 6 weak; beyond that none. A cutting lowers it one level, a deep trench two. Line of sight and terrain are not included yet."],
    [/^— מאגר [״"]אנטנות סלולריות פעילות[״"] של המשרד להגנת הסביבה \(data\.gov\.il\), ([\d,]+) אתרים בטווח 8 ק[״"]מ מהמסילה\. PHI היא התשתית המשותפת של פרטנר והוט\.$/,
      '— the "active cellular antennas" database of the Ministry of Environmental Protection (data.gov.il), $1 sites within 8 km of the track. PHI is the shared infrastructure of Partner and HOT.'],
    [/^— לפי OpenStreetMap \((\d+) מנהרות בשם: (.*)\)\. במנהרה מסומן שאין קליטה, כי אין מידע פתוח על אנטנות בפנים\.$/, function (m, n, l) {
      return '— from OpenStreetMap (' + n + ' named tunnels: ' + l.split(', ').map(TUN).join(', ') + '). Inside a tunnel it is marked as no reception, since there is no open data on antennas inside.'; }],
    [/^— הזמן בפועל בין תחנות עוקבות מול אורך המסילה, חציון על (\d+) הימים האחרונים\. מעל 120 קמ[״"]ש הקליטה יורדת דרגה, כי מסירה בין תאים נכשלת יותר במהירות\.$/,
      '— the actual time between consecutive stations against the track length, the median over the last $1 days. Above 120 km/h reception drops one level, because handover between cells fails more often at speed.'],
    // שגיאה, גרסה, כותרת תחתונה
    [/^הנתונים לא נטענו \((.*)\)$/, 'The data did not load ($1)'],
    [/^בטא (\S+)$/, 'Beta $1'],
    [/^(.+) ·$/, function (m, a) { var x = P(a); return x === a ? m : x + ' ·'; }]
  ];
  // "פלאפון מול סלקום" (החברות שנבחרו באזור האישי)
  function VS(s) { var p = String(s).split(' מול '); if (p.length < 2) return null; var q = p.map(OP); return q.indexOf(null) < 0 ? q.join(' vs ') : null; }
  UIP.push([/^(.+ מול .+)$/, function (m) { return VS(m) || m; }]);

  var RX = function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
  Object.keys(UI).forEach(function (k) {
    if (typeof UI[k] === 'function') { var re = RX(k.replace(/\s+/g, ' ').trim()).replace(/'/g, "['׳]"); UIP.unshift([new RegExp('^' + re + '$'), UI[k]]); delete UI[k]; }
  });
  I.add({ UI: UI, UIP: UIP });

  // כיוון שמאל-לימין: בחירת תחנה (חץ), טבלת החברות, כפתורי המסלולים, החלונות במפה, "חזרה לקו הבוחן"
  I.css(
    'html[data-kb-lang="en"] select{padding:0 34px 0 12px;background-position:right 10px center}' +
    'html[data-kb-lang="en"] .rcand,html[data-kb-lang="en"] .rres th,html[data-kb-lang="en"] .rres td{text-align:left}' +
    // מסך צר: "Back to HaKav HaBochen" ארוך יותר מהעברית — קצת יותר צפוף, כדי שלא יכסה את כפתור הנגישות
    '@media (max-width:400px){html[data-kb-lang="en"] a.kb-home.kb-home{padding:9px 10px;font-size:12px}html[data-kb-lang="en"] .hdr-in{gap:8px}}' +
    'html[data-kb-lang="en"] .leaflet-popup-content{direction:ltr;text-align:left}' +
    'html[data-kb-lang="en"] a.kb-home.kb-home{left:auto;right:max(14px,calc((100vw - 1180px)/2 + 24px))}'
  );
})(window.KBI18N);
