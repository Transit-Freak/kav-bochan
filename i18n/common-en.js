/* מילון משותף לכל האתר באנגלית (i18n/i18n.js): שמות הכלים, מונחים קבועים, והחלקים שמופיעים בכל דף
   (חזרה לקו הבוחן, נגישות, בוחני, הדרגות, הכותרת התחתונה). מילון של כלי (i18n/<כלי>-en.js) משתמש באותם מונחים:
     קו = line · חלופה = variant · מק"ט = makat · נסיעה = trip · אשכול = cluster · מפעיל/חברה = operator
     תחנה = stop · מסוף = terminal · לו"ז = timetable · תדירות = frequency · ימי חול = weekdays · שישי = Friday · שבת = Saturday
     עירוני = urban · בינעירוני = intercity · אזורי = regional · מרחב = area · מחוז = district · סדרן = dispatcher · דק׳ = min
   שמות של תחנות, ערים ויעדים — לא כאן: רק מ-GTFS (i18n/names-en.json).
   שמות החברות (OPS) — אין להם תרגום ב-GTFS (agency.txt בעברית בלבד); השם האנגלי שהחברה עצמה משתמשת בו. */
(function (I) {
  if (!I) return;
  var TOOLS = {
    'הקו הבוחן': 'HaKav HaBochen', 'קו פח': 'Kav Pach', 'הקו המוזהב': 'The Golden Line', 'קו באג': 'Kav Bug',
    'התחנה הבאה': 'Next Stop', 'הקו המדלג': 'The Skipping Line', 'הקו בזמן': 'Line History', 'מצגת לשינוי בקו': 'Line change slides',
    'כל ידע': 'Kol Yeda',
    'מדד דיוק האוטובוסים': 'Bus Punctuality Index', 'איפה האוטובוס נתקע': 'Where the Bus Gets Stuck', 'הקו המודיע': 'Service Alerts',
    'האוטובוס הבא': 'Next Bus', 'צי הרכבים': 'Bus Fleet', 'מדד אמינות הרכבת': 'Rail Reliability Index',
    'מדד אמינות הרכבת הקלה': 'Light Rail Reliability Index', 'קליטה ברכבת': 'Train Reception', 'הקו המזין': 'Feeder Lines',
    'המחירון': 'Fares', 'רציף כפול': 'Double Platform', 'משחק הקווים': 'The Lines Game', 'נגישות אזורי תעשייה': 'Industrial Zone Access',
    'בוחני': 'Bochani', 'האזור האישי': 'My area'
  };
  var OPS = {
    'אגד': 'Egged', 'דן': 'Dan', 'מטרופולין': 'Metropoline', 'סופרבוס': 'Superbus', 'אפיקים': 'Afikim',
    'אלקטרה אפיקים': 'Electra Afikim', 'אלקטרה אפיקים תחבורה': 'Electra Afikim Transport', 'נתיב אקספרס': 'Nateev Express',
    'אקסטרה': 'Extra', 'אקסטרה ירושלים': 'Extra Jerusalem', 'גלים': 'Galim', 'בית שמש אקספרס': 'Beit Shemesh Express',
    'תנופה': 'Tnufa', 'כפיר': 'Cfir', 'דן בדרום': 'Dan BaDarom', 'דן באר שבע': 'Dan Beersheba', 'דן נתיבים': 'Dan Netivim',
    'ש.א.מ': 'S.A.M', 'נסיעות ותיירות': 'Nesiot VeTayarut', 'גי.בי.טורס': 'GB Tours', 'יונייטד טורס': 'United Tours',
    'מועצה אזורית גולן': 'Golan Regional Council', 'מועצה אזורית אילות': 'Eilot Regional Council', 'כבל אקספרס': 'Cable Express',
    'כרמלית': 'Carmelit', 'רכבת ישראל': 'Israel Railways', 'תבל': 'Tevel', 'מוניות מטרו קו': 'Metro Kav Taxis',
    'דרך אגד עוטף ירושלים': 'Derech Egged Jerusalem', 'אגד תעבורה': 'Egged Taavura', 'אודליה מוניות': 'Odelia Taxis'
  };
  var UI = {
    // חזרה לקו הבוחן (home-link.js)
    '→ חזרה לקו הבוחן': '← Back to HaKav HaBochen', '← חזרה לקו הבוחן': '← Back to HaKav HaBochen', 'חזרה לעמוד הראשי של הקו הבוחן': 'Back to the HaKav HaBochen home page',
    // ימים וזמנים
    'ימי חול': 'Weekdays', 'שישי': 'Friday', 'שבת': 'Saturday', 'יום חול': 'Weekday', 'היום': 'Today', 'אתמול': 'Yesterday',
    'ראשון': 'Sunday', 'שני': 'Monday', 'שלישי': 'Tuesday', 'רביעי': 'Wednesday', 'חמישי': 'Thursday',
    'א׳': 'Sun', 'ב׳': 'Mon', 'ג׳': 'Tue', 'ד׳': 'Wed', 'ה׳': 'Thu', 'ו׳': 'Fri', 'ש׳': 'Sat',
    'בוקר': 'Morning', 'צהריים': 'Midday', 'ערב': 'Evening', 'לילה': 'Night', 'שעות שיא': 'Peak hours',
    // מונחים
    'קו': 'Line', 'קווים': 'Lines', 'חלופה': 'Variant', 'מק״ט': 'Makat', 'מק"ט': 'Makat', 'נסיעה': 'Trip', 'נסיעות': 'Trips',
    'אשכול': 'Cluster', 'אשכולות': 'Clusters', 'מפעיל': 'Operator', 'מפעילים': 'Operators', 'חברה': 'Operator', 'חברות': 'Operators',
    'תחנה': 'Stop', 'תחנות': 'Stops', 'מסוף': 'Terminal', 'לו״ז': 'Timetable', 'לו"ז': 'Timetable', 'לוח זמנים': 'Timetable',
    'תדירות': 'Frequency', 'עירוני': 'Urban', 'בינעירוני': 'Intercity', 'אזורי': 'Regional', 'מרחב': 'Area', 'מחוז': 'District',
    'עיר': 'City', 'ערים': 'Cities', 'אזור': 'Area', 'סדרן': 'Dispatcher', 'סדרנים': 'Dispatchers', 'כיוון': 'Direction',
    'הלוך': 'Outbound', 'חזור': 'Return', 'מוצא': 'Origin', 'יעד': 'Destination', 'רכב': 'Vehicle', 'רכבים': 'Vehicles',
    'אוטובוס': 'Bus', 'אוטובוסים': 'Buses', 'רכבת': 'Train', 'רכבות': 'Trains', 'נוסעים': 'Passengers',
    'הכול': 'All', 'הכל': 'All', 'כל הארץ': 'All of Israel', 'הכי טוב': 'Best', 'הכי גרוע': 'Worst',
    // כפתורים כלליים
    'סגירה': 'Close', 'סגור': 'Close', 'חיפוש': 'Search', 'איפוס': 'Reset', 'ביטול': 'Cancel', 'אישור': 'OK', 'שמירה': 'Save',
    'הורדה': 'Download', 'שיתוף': 'Share', 'עוד': 'More', 'פחות': 'Less', 'הצג עוד': 'Show more', 'טוען…': 'Loading…',
    'טוען את הכלי…': 'Loading the tool…', 'בבנייה': 'Under construction', 'בטא': 'Beta', 'חדש': 'New',
    // נגישות (a11y.js)
    'נגישות': 'Accessibility', 'טקסט גדול': 'Large text', 'טקסט גדול מאוד': 'Extra large text', 'ניגודיות גבוהה': 'High contrast',
    'גווני אפור': 'Grayscale', 'הדגשת קישורים': 'Highlight links', 'גופן קריא': 'Readable font', 'סמן עכבר גדול': 'Large cursor',
    'עצירת אנימציות': 'Stop animations', 'איפוס כל ההגדרות': 'Reset all settings', 'הצהרת נגישות': 'Accessibility statement',
    'הצהרת נגישות ←': 'Accessibility statement →', 'תנאי שימוש ופרטיות ←': 'Terms of use and privacy →', 'זכויות יוצרים ←': 'Copyright →',
    'קישורים ←': 'Links →', 'תפריט נגישות': 'Accessibility menu',
    // תאורה (theme-boot / כפתור התאורה)
    'תאורה: לפי הטלפון (לחיצה: בהיר)': 'Theme: like the phone (click: light)', 'תאורה: בהיר (לחיצה: כהה)': 'Theme: light (click: dark)',
    'תאורה: כהה (לחיצה: לפי הטלפון)': 'Theme: dark (click: like the phone)',
    // בוחני (bochani/bot.js)
    'העוזר של הקו הבוחן': 'The HaKav HaBochen assistant', 'בוחני, העוזר של הקו הבוחן': 'Bochani, the HaKav HaBochen assistant',
    'שיחה חדשה': 'New chat', '↻ שיחה חדשה': '↻ New chat', 'צירוף קובץ CSV או Excel': 'Attach a CSV or Excel file',
    'מה חדש בבוחני': "What's new in Bochani", 'מה לחפש': 'What to look for', 'שלח': 'Send', 'שאלו את בוחני': 'Ask Bochani',
    'למשל: באילו אוטובוסים נוסע קו 794 ברכסים': 'For example: which buses run line 794 in Rekhasim',
    // הדרגות (ranks.js)
    'הדרגות והמשימות שלי': 'My ranks and missions', 'נוסע מזדמן': 'Occasional rider', 'נוסע קבוע': 'Regular rider',
    // כותרת תחתונה וגרסה (version.js)
    'מה השתנה בגרסה הזו': 'What changed in this version', 'גרסאות קודמות': 'Previous versions', 'מה חדש': "What's new",
    'קוד מקור': 'Source code', 'קישורים': 'Links', 'זכויות יוצרים ותנאי שימוש': 'Copyright and terms of use',
    'קוד המקור של האתר ב-GitHub': 'The site source code on GitHub', 'קוד המקור ב-GitHub': 'Source code on GitHub',
    '© 2026 שלמה הרטמן': '© 2026 Shlomo Hartman', 'נבנה בעזרת בינה מלאכותית לפי הנחיותיו': 'Built with AI, following his directions',
    'מותר לצטט ולקשר בציון המקור': 'You may quote and link with credit',
    'הלוחות השמורים בחשבון': 'Boards saved in your account', 'כניסה עם Google או שם משתמש': 'Sign in with Google or a username',
    'כניסה': 'Sign in'
  };
  var add = function (o) { for (var k in o) UI[k] = o[k]; };
  add(TOOLS); add(OPS);
  var UIP = [
    [/^גרסה (\S+)$/, 'Version $1'],
    [/^(.+) · גרסה (\S+)$/, function (m, a, v) { return I.part(a) + ' · Version ' + v; }],
    [/^נתונים: (\d+\.\d+\.\d+)$/, 'Data: $1'],
    [/^עודכן (\d+\.\d+(?:\.\d+)?)(?: (\d+:\d+))?$/, function (m, d, t) { return 'Updated ' + d + (t ? ' ' + t : ''); }],
    [/^(\d[\d,]*) נקודות$/, '$1 points'],
    [/^(.+) · (\d[\d,]*)$/, function (m, a, n) { var x = I.part(a); return x === a ? m : x + ' · ' + n; }],
    [/^(\d[\d,.]*) דק׳$/, '$1 min'], [/^(\d[\d,.]*) דקות$/, '$1 minutes'], [/^דקה$/, '1 minute'],
    [/^(\d[\d,]*) נסיעות$/, '$1 trips'], [/^(\d[\d,]*) קווים$/, '$1 lines'], [/^(\d[\d,]*) תחנות$/, '$1 stops'],
    [/^קו (\S+)$/, 'Line $1'], [/^מתוך (\d[\d,]*)$/, 'of $1'],
    [/^בטא (\S+)$/, 'Beta $1'],
    // מספר קו עם אות ("7א") נשאר כמו שהוא, משמאל לימין בתוך משפט באנגלית
    [/^(\d+)([א-ת])$/, '\u2068\u2066$1$2\u2069\u2069']
  ];
  I.add({ UI: UI, UIP: UIP });
  // "קווים" היא גם חברה (Kavim) וגם המילה Lines — במילון היא Lines; בתבנית של שם חברה: I.op('קווים') → Kavim
  OPS['קווים'] = 'Kavim';
  I.TOOLS = TOOLS; I.OPS = OPS; I.op = function (s) { var k = String(s).trim(); return OPS[k] || I.part(k); };
})(window.KBI18N);
