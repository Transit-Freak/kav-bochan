/* האוטובוס הבא באנגלית (i18n/i18n.js, live-bus/index.html; היצרן והדגם — i18n/fleet-models-en.js).
   המפתח: הטקסט בעברית בדיוק כמו שמוצג ב-live-bus/app.js ו-index.html (רווחים מכווצים). טקסט עם מספרים, שעות, שמות — תבנית ב-UIP.
   שמות של תחנות, ערים ויעדים — רק מ-GTFS (I.name). שם בלי תרגום נשאר בעברית, בבידוד כיווני (FSI…PDI).
   טקסט חדש או שהשתנה ב-live-bus/ — להוסיף כאן את האנגלית. */
(function (I) {
  if (!I) return;
  var HE = /[\u0590-\u05FF]/;
  var K = function (s) { if (!HE.test(s)) return s; var x = I.part(s); return x !== s ? x : '\u2068' + s + '\u2069'; };
  var T = function (s) { var x = I.tr(String(s), 1); return x == null ? null : x.trim(); };
  var TT = function (s) { var x = T(s); return x == null ? K(s) : x; };
  var OP = function (s) { s = String(s).trim(); return (I.OPS && I.OPS[s]) || null; };
  /* שם מקום (תחנה, עיר, יעד) מ-GTFS: גם "עיר, תחנה" ו"תחנה/רחוב". null — כשאין תרגום לאף חלק */
  function NN(s) {
    s = String(s).trim();
    if (!HE.test(s)) return s;
    var x = I.name(s); if (x) return x;
    var ps = s.split(', ');
    if (ps.length > 1) {
      var got = 0, out = ps.map(function (p) { var y = I.name(p.trim()); if (y) { got++; return y; } return K(p.trim()); });
      return got ? out.join(', ') : null;
    }
    return null;
  }
  var ISO = function (s) { return HE.test(s) ? '\u2068' + s + '\u2069' : s; };   // שם שהמשתמש נתן (רשימה)
  var NK = function (s) { var x = NN(s); return x == null ? K(s) : x; };
  // "לבאר שבע", "ל-ת. רכבת" — מה שכתוב על השלט
  var TO = function (s) { var m = /^ל-?(.+)$/.exec(String(s).trim()); if (!m) return null; var x = NN(m[1]); return x == null ? null : 'To ' + x; };
  var FROM = function (s) { var m = /^מ-?(.+)$/.exec(String(s).trim()); if (!m) return null; var x = NN(m[1]); return x == null ? null : 'From ' + x; };
  // "קו 5 לחולון" (ברשימות)
  var LINE = function (s) {
    var m = /^קו (\S+)(?: (.+))?$/.exec(String(s).trim()); if (!m) return null;
    if (!m[2]) return 'Line ' + m[1];
    if (m[2] === 'קו מעגלי') return 'Line ' + m[1] + ' (circular)'; var t = TO(m[2]); return t ? 'Line ' + m[1] + ' ' + t.replace(/^To /, 'to ') : null;
  };
  var SPAN = { 'בשעתיים הקרובות': 'in the next two hours', 'ב-4 השעות הקרובות': 'in the next 4 hours', 'עד סוף היום': 'until the end of the day' };
  var N = '([\\d.,]+)', HM = '(\\d{1,2}:\\d{2})';
  var R = function (s) { return new RegExp('^' + s + '$'); };
  var low = function (s) { return s ? s.charAt(0).toLowerCase() + s.slice(1) : s; };

  var UI = {
    // הכותרת ומסך הפתיחה (index.html)
    'איזה רכב משובץ לכל נסיעה, ואם הוא יספיק להגיע': 'Which vehicle is assigned to each trip, and whether it will make it in time',
    'סוג החיפוש': 'Search type', 'לפי מספר רכב': 'By vehicle number', 'מה הוא עושה עכשיו': 'What it is doing now',
    'לפי קו או תחנה': 'By line or stop', 'מי ייסע בנסיעה הבאה': 'Who will drive the next trip', 'כל החברות · עד שעתיים מראש': 'All operators · up to two hours ahead',
    'מתעדכן…': 'Updating…', 'השעה של תמונת המצב האחרונה מ-Open Bus': 'Time of the latest Open Bus snapshot',
    'מספר רכב, למשל 62261203': 'Vehicle number, for example 62261203',
    'מספר קו, קו ועיר (4 קרית גת), תחנה או שם תחנה': 'Line number, line and city in Hebrew (4 \u2068קרית גת\u2069), stop code or stop name',
    'Open Bus — השרת המהיר': 'Open Bus — fast server', 'Open Bus — השרת הראשי (איטי יותר)': 'Open Bus — main server (slower)',
    'הרשימות שלי': 'My lists', 'התחנות שלי': 'My stops', 'הרכבים שלי': 'My vehicles',
    // הכותרת התחתונה ו"איך זה עובד"
    'נתונים חיים:': 'Live data:', 'הסדנא לידע ציבורי': 'The Public Knowledge Workshop',
    '· שיבוץ הרכבים מראש: משרד התחבורה (SIRI), דרך': '· Vehicle assignments in advance: Ministry of Transport (SIRI), via',
    '· פרטי הרכבים: צי הרכבים של הקו הבוחן': '· Vehicle details: Bus Fleet of HaKav HaBochen',
    'איך זה עובד': 'How it works', 'איזה רכב משובץ:': 'Which vehicle is assigned:',
    'משרד התחבורה מפרסם (ב-SIRI) איזה רכב החברה שיבצה לכל נסיעה, עד כשעתיים מראש. כשמחפשים קו או תחנה, השרת של הקו הבוחן שואל על תחנת המוצא של הקו, ושומר את התשובה חמש דקות. ככה כל החברות מופיעות, לא רק מי שמשדרת את זה ל-Open Bus.':
      'The Ministry of Transport publishes (in SIRI) which vehicle the operator assigned to each trip, up to about two hours ahead. When you search for a line or a stop, the HaKav HaBochen server asks about the first stop of the line and keeps the answer for five minutes. This way all operators appear, not only those that broadcast it to Open Bus.',
    'איפה האוטובוס עכשיו:': 'Where the bus is now:',
    'המיקומים והנסיעות שכבר יצאו מגיעים מ-Open Bus של הסדנא לידע ציבורי, באיחור של כמה דקות. בכרטיס של כל נסיעה יש ציר זמן: הנסיעה הקודמת של הרכב, מה הוא עושה עכשיו, נסיעות שהוא משובץ אליהן לפני כן, נסיעה ריקה אם צריך, והנסיעה עצמה. כשהרכב משדר מיקום מופיעה גם מפה קטנה עם הרכב ותחנת המוצא.':
      'Locations and trips that already left come from Open Bus by the Public Knowledge Workshop, a few minutes late. The card of each trip has a timeline: the vehicle\u2019s previous trip, what it is doing now, trips it is assigned to before that, an empty run if needed, and the trip itself. When the vehicle broadcasts its location, a small map with the vehicle and the first stop appears too.',
    '"יספיק / על הגבול / לא יספיק"': '"Will make it / Borderline / Won\u2019t make it"',
    'היא הערכה בלבד: כמה זמן לוקח בדרך כלל מהמקום שבו האוטובוס נמצא עד סוף הנסיעה, לפי נסיעות שהסתיימו ביומיים האחרונים באותו קו, מול שעת היציאה של הנסיעה הבאה שלו. נסיעה ריקה בין מסופים: זמן משוער לפי המרחק.':
      'is only an estimate: how long it usually takes from where the bus is to the end of the trip, by trips that ended in the last two days on the same line, against the departure time of its next trip. An empty run between terminals: estimated time by distance.',
    'מה מסומן:': 'What is marked:',
    '"שיבוץ כפול" — לנסיעה שובצו כמה רכבים, ובדרך כלל רק אחד נוסע. הערה כתומה — הרכב משובץ לשתי נסיעות שחופפות בזמן, או שאותה נסיעה מוגדרת פעמיים בלוח הזמנים. השיבוץ משתנה במהלך היום: רכב שמסומן "לא יספיק" כנראה יוחלף.':
      '"Double assignment": several vehicles were assigned to the trip, and usually only one drives. Orange note: the vehicle is assigned to two trips that overlap in time, or the same trip is defined twice in the timetable. Assignments change during the day: a vehicle marked "Won\u2019t make it" will probably be replaced.',
    'פרטי הרכב:': 'Vehicle details:',
    'מאגר הרישוי ומאגר "ציי רכב אוטובוסים" (data.gov.il). רכב קבלן = רכב שלא רשום בצי של החברות במאגר.':
      'The licensing registry and the "Bus fleets" registry (data.gov.il). Contractor vehicle = a vehicle not registered in the operators\u2019 fleet in the registry.',
    'מותר לצטט ולקשר בציון המקור ·': 'You may quote and link with credit ·',
    // טעינה ושגיאות
    'טוען נתונים חיים מ-Open Bus…': 'Loading live data from Open Bus…', 'מספר קו לא תקין.': 'Invalid line number.',
    'טוען את רשימת הקווים והיעדים (פעם אחת)…': 'Loading the list of lines and destinations (once)…',
    'טוען את הנסיעות ומיקומי האוטובוסים…': 'Loading trips and bus locations…', 'לחפש תחנה בשם הזה': 'Search for a stop with this name',
    'טוען את הנסיעות בתחנה…': 'Loading trips at the stop…', 'לא נמצאה תחנה בשם הזה': 'No stop found with this name',
    'מספר רכב לא תקין.': 'Invalid vehicle number.', 'טוען את נתוני צי הרכבים…': 'Loading fleet data…', 'טוען את מסלול הנסיעה…': 'Loading the trip route…',
    'פרטי הרכב לא נטענו.': 'Vehicle details did not load.',
    // בחירת קו
    'בחרו לאן': 'Choose a destination', 'סינון לפי עיר, תחנה או חברה (למשל קרית גת)': 'Filter by city, stop or operator in Hebrew (e.g. \u2068קרית גת\u2069)',
    'סינון הקווים': 'Filter lines', 'אין קו כזה ברשימה.': 'No such line in the list.', 'קו מעגלי': 'Circular line',
    // הנסיעות של הקו
    'החלף כיוון': 'Switch direction', '✓ ברשימה שלי': '✓ In my list', '+ לרשימה שלי': '+ Add to my list',
    'הנסיעות של הקו': 'Trips on the line', 'לכמה יציאות כבר ידוע איזה רכב ייסע': 'For how many departures the vehicle is already known',
    'מחשב אם האוטובוסים יספיקו…': 'Checking whether the buses will make it…', 'יוצאים בשעתיים הקרובות': 'Leaving in the next two hours',
    'אין יציאות בשעתיים הקרובות.': 'No departures in the next two hours.', 'יצא': 'Left', 'בדרך': 'On the way',
    'יציאה באיחור': 'Leaving late', 'היה אמור לצאת': 'Was due to leave',
    'החברה משבצת רכבים מראש, והשיבוץ משתנה במהלך היום. רכב שמסומן \'לא יספיק\' כנראה יוחלף.':
      'The operator assigns vehicles in advance, and assignments change during the day. A vehicle marked \u2018Won\u2019t make it\u2019 will probably be replaced.',
    'לא בלוח הזמנים הרשמי': 'Not in the official timetable', 'שיבוץ כפול': 'Double assignment', 'תגבור': 'Extra trip',
    // מצב הרכב וההערכה
    'יספיק': 'Will make it', 'על הגבול': 'Borderline', 'לא יספיק': 'Won\u2019t make it', 'מוכן': 'Ready', 'מוכן ליציאה': 'Ready to leave',
    'פנוי · יספיק': 'Free · will make it', 'בנסיעה אחרת': 'On another trip', 'מחשב…': 'Calculating…', 'אין הערכה': 'No estimate',
    'מחשב הערכה…': 'Calculating an estimate…', 'אין מספיק נתונים להערכה': 'Not enough data for an estimate', 'לא ידוע': 'Unknown',
    'לא נראה רכב בנסיעה הזאת': 'No vehicle seen on this trip',
    'בנתונים לא נראה רכב שיצא לנסיעה הזאת (הנתונים מגיעים באיחור של כמה דקות).': 'The data shows no vehicle that left on this trip (the data arrives a few minutes late).',
    'לא הצלחנו לבדוק עכשיו איזה רכב משובץ. הדף ינסה שוב ברענון הבא (כל דקה).': 'We couldn\u2019t check which vehicle is assigned right now. The page will try again on the next refresh (every minute).',
    'עוד אין שיבוץ רכב לנסיעה הזאת. בדרך כלל השיבוץ מופיע עד שעתיים לפני היציאה.': 'No vehicle is assigned to this trip yet. The assignment usually appears up to two hours before departure.',
    'בודק מה האוטובוס עושה עכשיו…': 'Checking what the bus is doing now…', 'ממתין בתחנת המוצא': 'Waiting at the first stop',
    'האוטובוס כבר משדר את הנסיעה הזאת ועומד בתחנת המוצא.': 'The bus is already broadcasting this trip and is waiting at the first stop.',
    'הרכב ששובץ לנסיעה הזאת כבר יצא לנסיעה מאוחרת יותר.': 'The vehicle assigned to this trip has already left on a later trip.',
    'סיים נסיעה · פנוי': 'Trip finished · free', 'סיים נסיעה': 'Trip finished', 'פנוי': 'free', 'לא בנסיעה כרגע': 'Not on a trip right now', 'לא בנסיעה': 'Not on a trip',
    'עכשיו בנסיעה בקו': 'Now on a trip on line', '(לפי משרד התחבורה)': '(per the Ministry of Transport)', '(הערכה בלבד)': '(estimate only)',
    'צפוי לסיים בסביבות': 'expected to finish around', 'מחשב מתי יסיים…': 'calculating when it will finish…',
    'אין מספיק נתונים כדי להעריך מתי יסיים': 'not enough data to estimate when it will finish', 'מגיע לתחנה האחרונה ב-': 'reaches the last stop at ',
    'לא בנסיעה כרגע (הרכב לא משדר מיקום עכשיו).': 'Not on a trip right now (the vehicle is not broadcasting its location).',
    'נסיעה קודמת': 'Previous trip', 'עוד לא ידוע מתי יסיים': 'not known yet when it will finish', 'עכשיו': 'Now',
    'הרכב לא משדר מיקום עכשיו': 'The vehicle is not broadcasting its location now', 'נסיעה נוספת לפני': 'Another trip before',
    'נסיעה ריקה': 'Empty run', 'הנסיעה הזאת': 'This trip', 'בדרך עכשיו': 'On the way now', 'הערכה בלבד': 'estimate only', '· הערכה בלבד': '· estimate only',
    'כל הנסיעות של הרכב ←': 'All trips of the vehicle →', 'הרכב': 'The vehicle', 'תחנת המוצא': 'First stop', 'מיקום הרכב': 'Vehicle location',
    'המיקום האחרון שנראה': 'Last location seen', 'לפני כן משובץ גם ל:': 'Before that it is also assigned to:', 'אחריה, לפי שידור החברה:': 'After it, per the operator\u2019s broadcast:',
    // פרטי הרכב
    'רכב קבלן': 'Contractor vehicle', 'רכב של החברה': 'Operator vehicle', 'רכב': 'Vehicle', 'קבלן': 'Contractor',
    'רכב קבלן = רשום במאגר הרישוי כרכב הסעות, תיור או פרטי.': 'Contractor vehicle = registered in the licensing registry as a shuttle, tour or private vehicle.',
    'אוטובוס רגיל': 'Standard bus', 'מפרקי (אקורדיון)': 'Articulated', 'דו-קומתי': 'Double-decker', 'מיניבוס': 'Minibus', 'מידיבוס': 'Midibus',
    'בין-עירוני': 'Intercity', 'דיזל': 'Diesel', 'חשמל': 'Electric', 'גז': 'Gas', 'גז טבעי דחוס': 'Compressed natural gas', 'בנזין': 'Petrol', 'היברידי': 'Hybrid',
    'מספר רכב שלא קיים במאגר': 'A vehicle number that is not in the registry', 'לא במאגר': 'Not in registry',
    'המספר לא נמצא בצי הרכבים של משרד התחבורה': 'The number is not in the Ministry of Transport fleet registry',
    'הבדיקה לא הצליחה; ננסה שוב ברענון': 'The check failed; we\u2019ll try again on refresh', 'לא נטען': 'Not loaded', 'אין מידע': 'No info',
    // לפי רכב
    'הנסיעות הבאות': 'Next trips', 'הנסיעה הבאה': 'Next trip', 'הסבר ומיקום': 'Explanation and location', 'פרטי הרכב': 'Vehicle details',
    'עוד לא ידוע': 'Not known yet', 'הסתיימה': 'Finished', 'לא נראתה': 'Not seen', 'מתוכננת': 'Planned',
    'לא נמצאו נסיעות ב-5 השעות האחרונות': 'No trips found in the last 5 hours',
    'לא נמצאו נסיעות של הרכב הזה ב-5 השעות האחרונות.': 'No trips found for this vehicle in the last 5 hours.',
    'החברה עוד לא שידרה את הנסיעה הבאה של הרכב.': 'The operator has not broadcast the vehicle\u2019s next trip yet.',
    // לפי תחנה
    'מגיעים בשעה הקרובה': 'Arriving in the next hour', 'אין נסיעות בתחנה בשעה הקרובה.': 'No trips at this stop in the next hour.',
    'מגיע עכשיו': 'Arriving now', 'צפוי באיחור': 'Expected late', 'זמן משוער': 'Estimated time', 'לפי הלו״ז': 'Per the timetable',
    'יצא מתחנת המוצא': 'Left the first stop', 'יציאה מתחנת המוצא': 'Departure from the first stop', 'משוער, באיחור': 'estimated, late',
    'בדרך לתחנה': 'On the way to the stop', 'זמן ההגעה לפי מיקום האוטובוס': 'arrival time by the bus location',
    // הרשימה שלי
    'הרשימה ריקה. חפשו קו ולחצו "+ לרשימה שלי" — אפשר להוסיף כמה קווים, ולקבל את כל היציאות שלהם בטבלה אחת להדפסה.':
      'The list is empty. Search for a line and click "+ Add to my list". You can add several lines and get all their departures in one table to print.',
    'טוען את הקווים ברשימה…': 'Loading the lines in the list…', 'טוען את הנסיעות והרכבים המשובצים…': 'Loading trips and assigned vehicles…',
    'לא פועל היום': 'Not running today', 'מספר רישוי': 'Vehicle number', 'הגדרות ההדפסה': 'Print settings', 'הדפסה:': 'Print:',
    'רגילה': 'Normal', 'צפופה': 'Compact', 'כותרת להדפסה (לא חובה)': 'Print title (optional)', 'כותרת להדפסה': 'Print title',
    'הרשימה שלי': 'My list', 'הדפסה': 'Print', 'לשמור כרשימה שלי': 'Save as my list', 'שמירה בשם אחר': 'Save under another name',
    'שמירה כרשימה בשם…': 'Save as a named list…', '+ להוסיף קו (חיפוש)': '+ Add a line (search)', 'הרשימות שלי:': 'My lists:',
    'מספר הרישוי מגיע עד שעתיים לפני היציאה, רק אחרי שהחברה שיבצה רכב. "לא במאגר" — מספר שלא נמצא בצי הרכבים של משרד התחבורה.':
      'The vehicle number arrives up to two hours before departure, only after the operator assigned a vehicle. "Not in registry": a number not found in the Ministry of Transport fleet registry.',
    // מקרא המפה
    'בירוק: התחנה': 'in green: the stop', 'בירוק: תחנת המוצא של הנסיעה': 'in green: the trip\u2019s first stop'
  };
  for (var sp in SPAN) UI[sp] = SPAN[sp].charAt(0).toUpperCase() + SPAN[sp].slice(1);

  var UIP = [
    // הזמן של תמונת המצב
    [R('(חי|מעודכן) · ' + HM + '( · לפני (\\d+) דק׳)?( · שרת גיבוי)?'), function (m, a, t, x, n, b) { return (a === 'חי' ? 'Live' : 'Updated') + ' · ' + t + (x ? ' · ' + n + ' min ago' : '') + (b ? ' · backup server' : ''); }],
    [R('שרת הנתונים כרגע: (.+?) · (\\S+)( · תמונת מצב אחרונה ' + HM + ')?'), function (m, a, u, x, t) { return 'Data server now: ' + (UI[a] || a) + ' · ' + u + (x ? ' · latest snapshot ' + t : ''); }],
    [R('בטא (\\S+)'), 'Beta $1'],
    // שמות: יעד ומוצא כמו על השלט, ותיאור הקו
    [R('ל-?([^·]+)'), function (m) { return /\(יצא ב-/.test(m) ? m : TO(m) || m; }],
    [R('מ-?([^·]+)'), function (m) { return FROM(m) || m; }],
    [R('(.+) \\(מעגלי\\)'), function (m, x) { var y = NN(x); return y == null ? m : y + ' (circular)'; }],
    [R('([^:]+): (.+) – (.+)'), function (m, c, a, b) { var x = NN(c), y = NN(a), z = NN(b); return x == null && y == null && z == null ? m : NK(c) + ': ' + NK(a) + ' – ' + NK(b); }],
    [R('(.+) · תחנה (\\d+)'), function (m, c, n) { return NK(c) + ' · Stop ' + n; }],
    [R('תחנה (\\d+)'), 'Stop $1'], [R('רכב (\\S+)'), 'Vehicle $1'],
    // חברה לפני העיר ("אגד · ")
    [R('(.+) ·'), function (m, x) { var o = OP(x); if (o) return o + ' ·'; var y = T(x); return y == null ? m : y + ' ·'; }],
    [R('קווים · (.+)'), function (m, x) { var y = T(x); return y == null ? m : 'Kavim · ' + y; }],
    [R('(.+) · קווים'), function (m, x) { var y = T(x); return y == null ? m : y + ' · Kavim'; }],
    // בחירת קו
    [R('קו (\\S+) ב(.+)'), function (m, n, c) { var x = NN(c); return x == null ? m : 'Line ' + n + ' in ' + x; }],
    [R(N + ' קווים בשם הזה'), '$1 lines with this number'],
    [R('עוד (\\d+) ▾'), '$1 more ▾'], [R('קו (\\S+) אחר'), 'Another line $1'],
    [R('מחפש את קו (\\S+)…'), 'Looking for line $1…'],
    [R('לא נמצא קו (\\S+) שפועל היום\\.'), 'No line $1 is running today.'],
    [R('לחפש תחנה שהקוד שלה (\\d+)\\?'), 'Search for a stop with code $1?'],
    [R('לא נמצא היום קו (\\S+) ב(.+)\\.'), function (m, n, c) { return 'No line ' + n + ' in ' + NK(c) + ' today.'; }],
    [R('קו (\\S+) נוסע ב: (.+?)( ועוד)?'), function (m, n, l, more) { return 'Line ' + n + ' runs in: ' + l.split(', ').map(NK).join(', ') + (more ? ' and more' : ''); }],
    [R('לכל הקווים (\\S+)'), 'All lines numbered $1'],
    // הנסיעות של הקו
    [R('רכב ידוע ל-' + N + ' מתוך ' + N), 'Vehicle known: $1 of $2'],
    [R('בדרך עכשיו · ' + N), 'On the way now · $1'],
    [R('בעוד ' + N + ' דק׳'), 'In $1 min'],
    [R(N + ' קמ״ש'), '$1 km/h'], [R(N + ' מושבים'), '$1 seats'],
    [R('מיקום מ-' + HM), 'Location at $1'],
    [R('יצא ב-' + HM), 'left at $1'],
    [R('מסיים בסביבות ' + HM + ' \\(הערכה\\)'), 'finishes around $1 (estimate)'],
    [R('מגיע לתחנה האחרונה ב-' + HM), 'reaches the last stop at $1'],
    [R('בדרך · ' + N + ' מתוך ' + N + ' ק״מ'), 'On the way · $1 of $2 km'],
    [R(N + ' מתוך ' + N + ' ק״מ'), '$1 of $2 km'],
    [R('יספיק · יגיע כ-' + N + ' דק׳ לפני'), 'Will make it · arrives ~$1 min early'],
    [R('על הגבול · מרווח של ' + N + ' דק׳'), 'Borderline · $1 min to spare'],
    [R('על הגבול · איחור של כ-' + N + ' דק׳'), 'Borderline · ~$1 min late'],
    [R('לא יספיק · איחור של כ-' + N + ' דק׳'), 'Won\u2019t make it · ~$1 min late'],
    [R('כבר יצא לקו (\\S+) של ' + HM), 'Already left on line $1 at $2'],
    [R('עכשיו בנסיעה של ' + HM + ', קו (\\S+)'), 'Now on the $1 trip, line $2'],
    [R('עוד נסיעה לפני'), '1 more trip before'], [R('עוד (\\d+) נסיעות לפני'), '$1 more trips before'],
    [R('נסיעה ריקה כ-' + N + ' דק׳'), 'empty run ~$1 min'],
    [R('נסיעה ריקה ל-?(.+) \\(כ-' + N + ' ק״מ, כ-' + N + ' דק׳\\)'), function (m, x, k, n) { return 'empty run to ' + NK(x) + ' (~' + k + ' km, ~' + n + ' min)'; }],
    [R('כ-' + N + ' ק״מ, כ-' + N + ' דק׳ ל-?(.+)'), function (m, k, n, x) { return '~' + k + ' km, ~' + n + ' min to ' + NK(x); }],
    [R('יוצאת מ-?(.+)'), function (m, x) { return 'Leaves from ' + NK(x); }],
    [R('בקו (\\S+), ב-' + HM), 'On line $1, at $2'],
    [R('לא משדר מיקום · נראה לאחרונה ב-' + HM), 'Not broadcasting location · last seen at $1'],
    [R('נראה לאחרונה ' + HM), 'Last seen $1'],
    [R('(מיקום הרכב|המיקום האחרון שנראה) מ-' + HM + '((?: · .+)?)'), function (m, a, t, r) { return UI[a] + ' at ' + t + (r ? ' · ' + (T(r.slice(3)) || K(r.slice(3))) : ''); }],
    [R('⚠ יוצאת מ-?(.+), כ-' + N + ' ק״מ מסוף הנסיעה הנוכחית'), function (m, x, k) { return '⚠ Leaves from ' + NK(x) + ', ~' + k + ' km from the end of the current trip'; }],
    // טקסט ארוך עם כמה חלקים — לפי הסדר שבקוד
    [R('(.+?) \\(יצא ב-' + HM + '\\)((?: · .+)?)'), function (m, to, t, r) {
      var a = TO(to); if (a == null) return m;
      var rest = r ? r.slice(3).split(' · ').map(function (p) { var y = T(p); return y == null ? K(p) : y; }).join(' · ') : '';
      return low(a) + ' (left at ' + t + ')' + (rest ? ' · ' + low(rest) : '') + (/ב-$/.test(m) ? ' ' : ''); }],
    // לפני שעה מודגשת: "… · מגיע לתחנה האחרונה ב-<b>18:57</b>" — עם רווח בסוף
    [R('(.+) · מגיע לתחנה האחרונה ב-'), function (m, x) { var y = T(x); return y == null ? m : y + ' · reaches the last stop at '; }],
    [R('סיים נסיעה בקו (\\S+) ב-' + HM + ' — פנוי\\.'), 'Finished a trip on line $1 at $2, now free.'],
    [R('סיים נסיעה בקו (\\S+) · פנוי'), 'Finished a trip on line $1 · free'],
    [R('לא בנסיעה כרגע \\(נסיעה אחרונה שנראתה: קו (\\S+), ' + HM + '\\)\\.'), 'Not on a trip right now (last trip seen: line $1, $2).'],
    [R('לפני כן ייסע גם ב-(נסיעה נוספת|(\\d+) נסיעות נוספות): (.+?)( \\(וביניהן נסיעות ריקות של כ-(\\d+) דק׳\\))?\\.'), function (m, a, n, l, x, d) {
      var list = l.split(', ').map(function (p) { var q = /^קו (\S+) ב-(\d{1,2}:\d{2})$/.exec(p); return q ? 'line ' + q[1] + ' at ' + q[2] : p; }).join(', ');
      return 'Before that it will also make ' + (n ? n + ' more trips' : 'one more trip') + ': ' + list + (x ? ' (with empty runs of ~' + d + ' min between them)' : '') + '.'; }],
    [R('ואז (.+) — לתחנת המוצא של הנסיעה הזאת\\.'), function (m, x) { var y = T(x); return y == null ? m : 'Then ' + y.replace(/^empty run/, 'an empty run') + ' to the first stop of this trip.'; }],
    [R('ההערכה: הנסיעה הנוכחית תסתיים בסביבות ' + HM + '( \\(לפי משך הנסיעה הממוצע בלבד\\))?(, ואז (.+))?, מול יציאה ב-' + HM + '\\.'), function (m, t, avg, x, dh, dep) {
      var d = dh ? T(dh) : ''; if (d == null) return m;
      return 'The estimate: the current trip will end around ' + t + (avg ? ' (by the average trip duration only)' : '') + (dh ? ', then ' + d.replace(/^empty run/, 'an empty run') : '') + ', against a departure at ' + dep + '.'; }],
    [R('לפני הנסיעה הבאה: (.+)\\.'), function (m, x) { var y = T(x); return y == null ? m : 'Before the next trip: ' + y.replace(/^empty run/, 'an empty run') + '.'; }],
    [R('הרכב (\\S+) לא קיים במאגר צי הרכבים של משרד התחבורה\\. ייתכן שהמספר שגוי, או שזה רכב חדש שעוד לא נרשם\\.'), 'Vehicle $1 is not in the Ministry of Transport fleet registry. The number may be wrong, or it is a new vehicle that is not registered yet.'],
    [R('בצי הרכבים רשום אצל (.+)\\.'), function (m, x) { return 'In the fleet registry it belongs to ' + (OP(x) || K(x)) + '.'; }],
    [R('בלוח הזמנים מופיעות (\\d+) נסיעות של קו (\\S+) באותה שעה \\(' + HM + '\\)\\. כנראה זו אותה נסיעה שמוגדרת פעמיים\\.'), 'The timetable has $1 trips of line $2 at the same time ($3). It is probably the same trip defined twice.'],
    [R('הרכב משובץ גם ל(.+) באותה שעה\\. הוא לא יכול לנסוע בשתיהן\\.'), function (m, l) { var p = l.split(', ').map(function (x) { return LINE(x) || K(x); }); return 'The vehicle is also assigned to ' + p.join(', ').replace(/Line /g, 'line ') + ' at the same time. It can\u2019t drive both.'; }],
    [R('הרכב משובץ גם לנסיעה שחופפת לזאת: (.+)\\. הוא לא יספיק את שתיהן\\.'), function (m, l) {
      return 'The vehicle is also assigned to a trip that overlaps this one: ' + l.split(', ').map(function (p) { var q = /^קו (\S+) ב-(\d{1,2}:\d{2})$/.exec(p); return q ? 'line ' + q[1] + ' at ' + q[2] : K(p); }).join(', ') + '. It won\u2019t make both.'; }],
    [R('החברה דיווחה לנסיעה הזאת את מספר הרכב (\\S+), אבל רכב כזה לא קיים במאגר הרכבים\\. כנראה זה מספר זמני, ולכן עוד לא ידוע איזה רכב ייסע\\.'), 'The operator reported vehicle number $1 for this trip, but no such vehicle is in the registry. It is probably a temporary number, so it is not known yet which vehicle will drive.'],
    [R('החברה שיבצה לנסיעה הזאת (\\d+) רכבים: (.+?)\\. כנראה רק אחד מהם ייסע\\. ההערכה כאן היא ל-(\\S+?)(, כי (\\S+) לא יספיק להגיע בזמן|, כי הוא יכול לצאת בזמן)?\\.'), function (m, n, l, v, why, w) {
      return 'The operator assigned ' + n + ' vehicles to this trip: ' + l + '. Probably only one of them will drive. The estimate here is for ' + v + (why ? (w ? ', because ' + w + ' won\u2019t make it in time' : ', because it can leave on time') : '') + '.'; }],
    // קו + יעד בטקסט ("קו 5 לחולון", " · קו 5 לחולון (מתחנה)")
    [R('קו (\\S+) (.+?)( ·)?'), function (m, n, x, dot) { if (x === 'קו מעגלי') return 'Line ' + n + ' (circular)' + (dot || ''); var y = /^\(/.test(x) ? null : TO(x); return y == null ? m : 'Line ' + n + ' ' + low(y) + (dot || ''); }],
    [R('· קו (\\S+) (.+?)(?: \\((.+)\\))?'), function (m, n, x, o) { var y = TO(x), z = o ? FROM(o) : ''; return y == null || z == null ? m : '· line ' + n + ' ' + low(y) + (o ? ' (' + low(z) + ')' : ''); }],
    [R('· קו (\\S+)'), '· line $1'],
    // לפי תחנה
    [R('(.+) · זמן ההגעה לפי מיקום האוטובוס'), function (m, x) { return (OP(x) || K(x)) + ' · arrival time by the bus location'; }],
    [R('לא נמצאה תחנה שהקוד שלה (\\d+)\\.'), 'No stop found with code $1.'],
    // לפי רכב
    [R('לא נמצאו נסיעות של הרכב (\\S+) בשעות האחרונות ובשעות הקרובות\\.'), 'No trips found for vehicle $1 in the last few hours or the coming hours.'],
    [R('ועוד (\\d+) ברשימת הנסיעות למטה'), 'And $1 more in the trip list below'],
    [R('הנסיעות שלו היום · (\\d+)'), 'Its trips today · $1'],
    // הרשימה שלי
    [R('להוריד את קו (\\S+) מהרשימה'), 'Remove line $1 from the list'],
    [R('\\+ (\\d+) בלי רכב ידוע'), '+ $1 without a known vehicle'],
    [R('למחוק את הרשימה (.+)'), function (m, x) { return 'Delete the list ' + ISO(x); }],
    [R('(.+) · (\\d+) קווים'), function (m, x, n) { return (x === 'הרשימה שלי' ? 'My list' : ISO(x)) + ' · ' + n + (n === '1' ? ' line' : ' lines'); }],
    [R('הרשימה שלי \\((\\d+)\\)'), 'My list ($1)'],
    [R('יציאות מתחנת המוצא (.+)'), function (m, s) { return SPAN[s] ? 'Departures from the first stop ' + SPAN[s] : m; }],
    [R('אין יציאות (.+)\\.'), function (m, s) { return SPAN[s] ? 'No departures ' + SPAN[s] + '.' : m; }],
    [R('עודכן ב-' + HM), 'Updated at $1'],
    // נוסעים בקו
    [R('כ-' + N + ' נוסעים בשבוע( · כ-' + N + ' בממוצע בנסיעה)?( \\(רבעון ([א-ד])[׳\'] (\\d{4})\\))?'), function (m, a, x, b, y, q, yr) {
      return '~' + a + ' passengers a week' + (x ? ' · ~' + b + ' per trip on average' : '') + (y ? ' (Q' + ({ 'א': 1, 'ב': 2, 'ג': 3, 'ד': 4 })[q] + ' ' + yr + ')' : ''); }],
    [R('מקור: "נסועה בקווי אוטובוס", משרד התחבורה · כל הכיוונים יחד'), 'Source: "Ridership on bus lines", Ministry of Transport · all directions together'],
    [R('לא הצלחנו לקבל נתונים מ-Open Bus \\((.+)\\)\\. נסו שוב בעוד דקה\\.'), 'We couldn\u2019t get data from Open Bus ($1). Try again in a minute.']
  ];
  I.add({ UI: UI, UIP: UIP });
  // ״/׳ במפתח: כמו במילונים האחרים — גם בגרשיים רגילים
  if (I.UI) for (var k in UI) { var k2 = k.replace(/״/g, '"').replace(/׳/g, "'"); if (k2 !== k && !(k2 in I.UI)) I.UI[k2] = UI[k]; }

  if (!I.en) return;
  var E = 'html[data-kb-lang="en"] ';
  I.css(
    // היישור והסמל בשדה החיפוש — לצד השני
    E + '.qi{right:auto;left:14px}' + E + '#q{padding:0 14px 0 44px}' +
    E + '.sugg button,' + E + '.chip,' + E + '.how p,' + E + '.pick,' + E + '.ltab th{text-align:left}' +
    E + '.frac i{right:auto;left:0}'
  );
  /* "קווים" היא גם החברה Kavim — בשם החברה בלבד; "יציאה" בכותרת הטבלה היא Departure (ב-common: Sign out) */
  function fix(root) {
    root.querySelectorAll('.vop, td.ag, .vc > *').forEach(function (e) { if (e.textContent === 'Lines') e.textContent = 'Kavim'; });
    // באמצע משפט (אחרי מספר הקו או השעה): "461 to Holon", לא "461 To Holon"
    var w = document.createTreeWalker(root, 4), x;
    while ((x = w.nextNode())) if (/^\s+(To|Line) /.test(x.nodeValue) && x.previousSibling) x.nodeValue = x.nodeValue.replace(/^(\s+)(T|L)/, function (q, sp, c) { return sp + c.toLowerCase(); });
    root.querySelectorAll('th').forEach(function (e) { if (e.textContent === 'Sign out') e.textContent = 'Departure'; });
  }
  document.addEventListener('DOMContentLoaded', function () {
    var out = document.getElementById('out'); if (!out) return;
    var busy = false;
    new MutationObserver(function () { if (busy) return; busy = true; try { fix(out); } finally { busy = false; } }).observe(out, { childList: true, subtree: true, characterData: true });
    fix(out);
  });
})(window.KBI18N);
