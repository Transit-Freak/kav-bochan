/* צי הרכבים באנגלית (i18n/i18n.js, fleet/index.html). המפתח: הטקסט בעברית בדיוק כמו שמוצג ב-fleet/index.html
   (רווחים מכווצים). טקסט עם מספרים, תאריכים, שמות — תבנית ב-UIP. שמות ערים ותחנות — רק מ-GTFS (I.part),
   אשכולות — נשארים בעברית (K). יצרנים וארצות ייצור מהרישוי — בכתיב האנגלי המקובל (MK), מספרי רכב כמו שהם.
   טקסט חדש או שהשתנה ב-fleet/index.html — להוסיף כאן את האנגלית. */
(function (I) {
  if (!I) return;
  var P = function (s) { return I.part(s); };
  var O = function (s) { return I.op ? I.op(s) : I.part(s); };
  // שם בלי תרגום (אשכול, חברה בלי שם באנגלית) — נשאר בעברית, בבידוד כיווני (FSI…PDI)
  var K = function (s) { if (!/[\u0590-\u05FF]/.test(s)) return s; var x = I.part(s); return x !== s ? x : '\u2068' + s + '\u2069'; };
  var C = function (s) { var x = I.name(s); return x || K(s); };
  var KO = function (a) { var o = O(a); return o && o !== a ? o : K(a); };
  // תרגום של חלק, או null
  var T = function (s) { var x = I.tr(String(s), 1); return x == null ? null : x.trim(); };
  var TT = function (s) { var x = T(s); return x == null ? K(s) : x; };

  // יצרן ודגם מהרישוי — i18n/fleet-models-en.js (משותף לצי הרכבים ולאוטובוס הבא)
  var MK = I.fleetMK || {}, HEW = /[\u0590-\u05FF]/;
  var mdl = I.fleetModel || function () { return null; };
  var M = function (s) { var x = mdl(s); return x == null ? K(s) : x; };

  // שם של חברה או עיר (מעברים, "לחברת…", "רק ב…")
  var NM = function (s) { s = String(s).trim(); var m = /^חברת (.+)$/.exec(s); if (m) return KO(m[1]); return (I.OPS && I.OPS[s]) || C(s); };
  var MONTHS = { 'ינואר': 'January', 'פברואר': 'February', 'מרץ': 'March', 'אפריל': 'April', 'מאי': 'May', 'יוני': 'June', 'יולי': 'July',
    'אוגוסט': 'August', 'ספטמבר': 'September', 'אוקטובר': 'October', 'נובמבר': 'November', 'דצמבר': 'December' };
  var WD = { 'ראשון': 'Sunday', 'שני': 'Monday', 'שלישי': 'Tuesday', 'רביעי': 'Wednesday', 'חמישי': 'Thursday', 'שישי': 'Friday', 'שבת': 'Saturday' };
  // סוג הרכב ברישוי ובמאגר ציי הרכב
  var VT = {
    'אוטובוס עירוני': 'Urban bus', 'אוטובוס בין-עירוני': 'Intercity bus', 'אוטובוס הסעות': 'Shuttle bus', 'מיניבוס הסעות': 'Shuttle minibus',
    'מיניבוס': 'Minibus', 'מיניבוס תיור': 'Tour minibus', 'אוטובוס מפרקי (אקורדיון)': 'Articulated bus', 'אוטובוס דו-קומתי': 'Double-decker bus',
    'אוטובוס דו-קומתי עירוני': 'Urban double-decker bus', 'אוטובוס תיור': 'Tour bus', 'אוטובוס פרטי': 'Private bus',
    'עירוני': 'Urban', 'בין-עירוני': 'Intercity', 'בינעירוני': 'Intercity', 'הסעות': 'Shuttle', 'מיניבוס עירוני': 'Urban minibus',
    'מידיבוס': 'Midibus', 'מידיבוס עירוני': 'Urban midibus', 'מפרקי': 'Articulated', 'דו-קומתי': 'Double-decker', 'דו-קומתי עירוני': 'Urban double-decker',
    'מפרקי (אקורדיון)': 'Articulated', 'תיור': 'Tour', 'פרטי': 'Private', 'אחר': 'Other', 'רכבי קבלן': 'Contractor vehicles',
    'בינעירוני הסעות': 'Intercity shuttle', 'עירוני הסעות': 'Urban shuttle', 'מיניבוס בינעירוני': 'Intercity minibus', 'מידיבוס בינעירוני': 'Intercity midibus',
    'בינעירוני פרטי': 'Private intercity', 'בין-עירוני פרטי': 'Private intercity', 'עירוני פרטי': 'Private urban', 'מיניבוס פרטי': 'Private minibus',
    'מפרקי עירוני': 'Urban articulated', 'מפרקי בינעירוני': 'Intercity articulated', 'אוטובוס עירוני מפרקי': 'Urban articulated bus',
    // מאגר הרישוי, בלי "התיקון" של fixT
    'אוטובוס ציבורי עירוני': 'Public urban bus', 'אוטובוס צבורי עירוני': 'Public urban bus', 'אוטובוס צבורי בין-עירוני': 'Public intercity bus',
    'אוטובוס צבורי להסע מיוחד': 'Special transport bus', 'אוטובוס צבורי לסיור': 'Tour bus', 'אוטובוס צבורי עיר מפרק': 'Urban articulated bus',
    'אוטובוס זעיר צבורי': 'Public minibus', 'אוטובוס זעצ הסעות מיוחדות': 'Special transport minibus', 'אוטובוס צבורי בע קומתים': 'Double-decker bus'
  };
  // צבעים, דלק, סטטוס במאגר הרישוי (ערכים מהמאגר — נפוצים)
  var GOV = {
    'שנהב לבן': 'Ivory white', 'לבן': 'White', 'כחול': 'Blue', 'אפור': 'Gray', 'רב גווני': 'Multicolor', 'כסף': 'Silver', 'חום בהיר': 'Light brown',
    'אפור בהיר': 'Light gray', 'ירוק': 'Green', 'שחור': 'Black', 'סגול': 'Purple', 'קרם': 'Cream', 'בז': 'Beige', 'צהוב': 'Yellow',
    'אפור כהה': 'Dark gray', 'אדום': 'Red', 'ורוד': 'Pink', 'זהב': 'Gold', 'כסף מטלי': 'Metallic silver', 'כחול כהה': 'Dark blue',
    'ירוק בהיר': 'Light green', 'תכלת': 'Light blue', 'טורקיז': 'Turquoise', 'כחול בהיר': 'Light blue', 'כסוף בהיר': 'Light silver', 'חום': 'Brown',
    'בורדו מטל': 'Metallic burgundy', 'אפור מטל': 'Metallic gray', 'חום כהה': 'Dark brown', 'כתום': 'Orange', 'כסוף כהה': 'Dark silver',
    'זהב מטאלי': 'Metallic gold', 'כסוף': 'Silver',
    'דיזל': 'Diesel', 'חשמל': 'Electric', 'גז': 'Gas', 'גז טבעי דחוס': 'Compressed natural gas', 'בנזין': 'Petrol', 'היברידי': 'Hybrid',
    'לא ידוע קוד 0': 'Unknown (code 0)', 'לא מוגדר': 'Not set',
    'לא מבוטל': 'Not deregistered', 'פרוק': 'Scrapped', 'הפקדה': 'License deposited', 'הפקדת סוחר': 'Dealer deposit', 'אובדן גמור': 'Total loss',
    'העברה לחול': 'Exported abroad', 'העברה לרשפ': 'Transferred to the PA', 'משטרה בקורת': 'Police inspection', 'משטרה תאונה': 'Police (accident)',
    'משטרה-תוספת שביעית לפקודה': 'Police (Seventh Schedule)', 'הורדה מהכביש-ניידת בטיחות': 'Taken off the road (safety patrol)',
    'משטרה-השמדת רכב-צו': 'Police (destruction order)',
    'כלי רכב ציבוריים פעילים (קובץ בריפו)': 'Active public vehicles (file in the repo)', 'ציבורי': 'Public', 'פרטי ': 'Private'
  };

  var UI = {
    // הכותרת, החיפוש והלשוניות
    'צי הרכבים — הקו הבוחן': 'Bus Fleet — HaKav HaBochen', 'עוד ▾': 'More ▾', 'שיתוף, הורדה לאקסל ומקורות': 'Share, Excel download and sources',
    'חיפוש: חברה, עיר, דגם או מספר רכב': 'Search: operator, city, model or vehicle number', 'תוצאות חיפוש': 'Search results', 'ניווט באתר': 'Site navigation',
    'חברות': 'Operators', 'ערים': 'Cities', 'דגמים': 'Models', 'לפי קו': 'By line', 'כל הרכבים': 'All vehicles', 'מעברים': 'Moves',
    'אשכול ביום': 'Clusters by day', 'נתונים חשודים': 'Suspicious data',
    'כל האוטובוסים שנצפו בשידורי האיכון של משרד התחבורה: לאיזו חברה כל רכב שייך, מאיזו שנה, ואילו לא נצפו מעל חודש.':
      "Every bus seen in the Ministry of Transport's location broadcasts: which operator each vehicle belongs to, its year, and which haven't been seen for over a month.",
    'עוד על המקורות': 'More about the sources', 'מקורות: דאטאבוס (הסדנא לידע ציבורי),': 'Sources: DataBus (The Public Knowledge Workshop),',
    'מאגר הרישוי': 'the licensing registry', ', מאגר': ', the', '"ציי רכב אוטובוסים"': '"Bus fleets" registry', 'ומאגרי הרכבים הלא פעילים (': 'and the inactive vehicles registries (',
    ') של משרד התחבורה.': ') of the Ministry of Transport.',
    'סינון לפי מספר רכב, חברה או דגם…': 'Filter by vehicle number, operator or model…', 'חיפוש מספר קו, עיר או חברה…': 'Search line number, city or operator…',
    'סינון לפי מספר רכב או דגם…': 'Filter by vehicle number or model…', 'חיפוש אשכול או עיר…': 'Search cluster or city…', 'חיפוש מספר רכב…': 'Search vehicle number…',
    'איפה אני': 'Where am I', 'צי הרכבים': 'Bus Fleet',
    // תפריט "עוד"
    'עוד': 'More', '🔗 שיתוף': '🔗 Share', 'קישור למסך הזה': 'A link to this screen', '⬇ הורדה לאקסל': '⬇ Download to Excel', 'הטבלה שעל המסך': 'The table on screen',
    'על המקורות': 'About the sources', 'מאיפה הנתונים ומתי מתעדכנים': 'Where the data comes from and when it updates',
    'הקישור הועתק — הדבקה בכל צ׳אט תפתח את המסך הזה': 'Link copied. Paste it in any chat to open this screen',
    'הקישור לכרטיס הרכב הועתק': 'Link to the vehicle card copied',
    // טעינה ושגיאות
    '⏳ טוען נתונים…': '⏳ Loading data…', '⏳ טוען…': '⏳ Loading…', 'טוען…': 'Loading…', '⏳ טוען את הספירה היומית…': '⏳ Loading the daily count…',
    '⏳ טוען נתוני ערים…': '⏳ Loading city data…', '⏳ טוען את רשימת הרכבים…': '⏳ Loading the vehicle list…', '⏳ טוען נתוני מעברים…': '⏳ Loading moves data…',
    '⏳ טוען את הקווים…': '⏳ Loading the lines…',
    'עוד אין נתונים — הריצו את ה-workflow ‏fleet-scan ב-GitHub Actions.': 'No data yet. Run the fleet-scan workflow in GitHub Actions.',
    '📡 הנתונים לא ירדו — כנראה תקלת אינטרנט רגעית.': "📡 The data didn't download, probably a brief internet problem.", '↻ נסו שוב': '↻ Try again',
    'הנתונים יופיעו אחרי העדכון הלילי': 'The data will appear after the nightly update',
    'הספירה היומית נאספת מעכשיו, עם עיבוד כל יום במדד הדיוק — חזרו מחר.': 'The daily count is collected from now on, as each day is processed in the punctuality index. Come back tomorrow.',
    'נתוני הערים ייבנו בריצת האיסוף הקרובה — הסריקה החלה לשמור את הקווים של כל רכב רק עכשיו. חזרו מחר.': 'City data will be built in the next collection run. The scan has only just started saving the lines of each vehicle. Come back tomorrow.',
    'רשימת הרכבים לעיר תיבנה בריצת האיסוף הקרובה': "The city's vehicle list will be built in the next collection run",
    'קובץ הלוגיקה של המעברים (moves.js) לא נטען — נסו לרענן': "The moves logic file (moves.js) didn't load. Try refreshing",
    'נתוני המעברים ייבנו בריצת האיסוף הקרובה': 'Moves data will be built in the next collection run',
    'דגמי הרכב יגיעו עם ההעשרה מהמאגר הממשלתי': 'Vehicle models will arrive with the enrichment from the government registry',
    'הנתונים של הקווים ייבנו בריצת האיסוף הקרובה': 'Line data will be built in the next collection run',
    'שנות הייצור יתווספו עם ההעשרה הממשלתית': 'Production years will be added with the government enrichment',
    'שנות הייצור יתווספו בהעשרה הקרובה מהמאגר הממשלתי': 'Production years will be added in the next enrichment from the government registry',
    'נתוני הנפילות עדיין נטענים או לא זמינים — נסו לרענן': 'Dropout data is still loading or unavailable. Try refreshing',
    // מספרים בראש המסך
    'רכבים במעקב': 'Vehicles tracked', 'פעילים': 'Active', 'פעיל': 'Active', 'לא נצפו מעל חודש (צי סדיר)': 'Not seen for over a month (regular fleet)',
    'לא נצפו מעל חודש': 'Not seen for over a month', 'לא נצפה מעל חודש': 'Not seen for over a month', 'לא נצפה מעל שנה': 'Not seen for over a year',
    '🔴 לא נצפה מעל שנה': '🔴 Not seen for over a year', 'מפעילים': 'Operators', 'רכבי קבלן פעילים': 'Active contractor vehicles',
    '"פעיל" = שידר נסיעות במהלך החודש האחרון, נכון לעדכון הנתונים. רכב שלא שידר חודש ומעלה נספר כמי שלא נצפה מעל חודש':
      '"Active" = broadcast trips during the last month, as of the data update. A vehicle that has not broadcast for a month or more counts as not seen for over a month',
    'רשומים במאגר הרישוי כרכבי הסעות, תיור או פרטי': 'Registered in the licensing registry as shuttle, tour or private vehicles',
    'הנתונים מתעדכנים כל לילה מעצמם': 'The data updates by itself every night', 'השידורים עד': 'Broadcasts up to',
    '"פעיל" — נסע בחודש האחרון': '"Active": drove in the last month', '"קבלן" — רשום כרכב הסעות, תיור או פרטי': '"Contractor": registered as a shuttle, tour or private vehicle',
    '"פעיל" — נסע בחודש האחרון · "קבלן" — רשום כרכב הסעות, תיור או פרטי': '"Active": drove in the last month · "Contractor": registered as a shuttle, tour or private vehicle',
    'נתוני נסיעה': 'Trip data', 'פרטי רכב': 'Vehicle details', 'מאגר ציי הרכב (מיגון, ק"מ)': 'Bus fleets registry (armor, km)',
    // החברות
    'מיון:': 'Sort:', 'גודל': 'Size', 'גיל ממוצע': 'Average age', 'אחוז חשמלי': 'Share electric', 'לפי הרכבים הפעילים': 'By active vehicles',
    '⭐ החברה שלי': '⭐ My operator', 'אוטובוסים פעילים': 'Active buses', 'לא נמצאה חברה': 'No operator found',
    'לחברה אין רכבים משלה בשידורים — כל הנסיעות ברכבי קבלן': 'The operator has no vehicles of its own in the broadcasts. All trips are by contractor vehicles',
    'רכבי החברה ששידרו נסיעות בחודש האחרון': "The operator's vehicles that broadcast trips in the last month",
    'רכבי החברה ששידרו נסיעות בחודש האחרון — בלי רכבי קבלן': "The operator's vehicles that broadcast trips in the last month, without contractor vehicles",
    // סינון
    'סינון ▾': 'Filter ▾', 'הכול': 'All', 'סינון הרכבים': 'Filter vehicles', 'ניקוי': 'Clear', '✕ ניקוי': '✕ Clear', 'מצב': 'Status',
    'רכבי קו או קבלן': 'Line or contractor vehicles', 'מיגון': 'Armor', 'הנעה': 'Power', 'רכבי קו': 'Line buses', 'רכבי קבלן': 'Contractor vehicles',
    'חשמליים': 'Electric', 'לא חשמליים': 'Not electric', 'ממוגן ירי': 'Bulletproof', 'ממוגן אבנים': 'Stone-proof', 'ממוגן ירי ואבנים': 'Bullet- and stone-proof',
    'ממוגנים': 'Armored', 'ממוגני ירי': 'Bulletproof', 'ממוגני אבנים': 'Stone-proof', 'מיגון נגד ירי או אבנים, לפי משרד התחבורה': 'Armor against gunfire or stones, per the Ministry of Transport',
    'נפלו וחזרו לאחרונה': 'Recently dropped and returned', 'רכבים פעילים שלא שידרו חודש ומעלה וחזרו לנסוע בחודשיים-שלושה האחרונים': 'Active vehicles that stopped broadcasting for a month or more and came back in the last two or three months',
    'לבדיקה': 'To check', 'לא יחזרו': "Won't return", 'עשויים לחזור': 'May return',
    'לפי המאגר הממשלתי הורד מהכביש או בוטל בתאריך מסוים, ובשידורים נצפה נוסע אחרי התאריך הזה — ייתכן איחור במאגר או טעות בזיהוי':
      'Per the government registry it was taken off the road or deregistered on a certain date, but the broadcasts show it driving after that date. The registry may be late, or the identification wrong',
    'לפי המאגר הממשלתי: בוטלו סופית — נשלחו לפירוק, אובדן גמור וכדומה': 'Per the government registry: permanently deregistered (scrapped, total loss and so on)',
    'לפי המאגרים הממשלתיים: הרישיון הופקד, או שאין רישיון בתוקף מעל שנה — אבל הרכב לא בוטל': 'Per the government registries: the license was deposited, or there has been no valid license for over a year, but the vehicle was not deregistered',
    'קבלן: רשום במאגר הרישוי כרכב הסעות, תיור או פרטי': 'Contractor: registered in the licensing registry as a shuttle, tour or private vehicle',
    '"לא יחזרו" — בוטלו סופית. "עשויים לחזור" — הרישיון רק הופקד זמנית': '"Won\'t return": permanently deregistered. "May return": the license was only deposited temporarily',
    'לבדיקה: לפי המאגר ירד מהכביש, אבל עדיין נוסע': 'To check: per the registry it was taken off the road, but it still drives',
    'נפלו וחזרו לאחרונה: נעלמו חודש ומעלה וחזרו לנסוע בחודשיים-שלושה האחרונים': 'Recently dropped and returned: gone for a month or more and back on the road in the last two or three months',
    'ממוגנים: מיגון נגד ירי או אבנים, לפי משרד התחבורה': 'Armored: armor against gunfire or stones, per the Ministry of Transport',
    'סוג רישוי': 'License type', 'שנתון': 'Year', 'כל השנתונים': 'All years', 'גודל — לפי מאגר ציי הרכב': 'Size (per the bus fleets registry)', 'יצרן': 'Manufacturer',
    // טבלת הרכבים
    'חברה': 'Operator', 'מספר רכב': 'Vehicle number', 'סוג הרכב': 'Vehicle type', 'יצרן ודגם': 'Make and model', 'נסיעות ביום': 'Trips per day',
    'ק"מ ביום (משוער)': 'Km per day (est.)', 'ק"מ סה"כ (משוער)': 'Total km (est.)', 'ק"מ במד (רשמי)': 'Odometer km (official)', 'נצפה לראשונה': 'First seen',
    'נצפה לאחרונה': 'Last seen', 'סיבת הבדיקה': 'Reason to check', 'ימי פעילות שנמדדו': 'Measured days in service', 'נסיעות סה"כ': 'Total trips',
    'הערכה: אורך הקו כפול מספר הנסיעות שנקלטו': 'Estimate: line length times the number of trips received',
    'מד הקילומטרים הרשמי של האוטובוס — ממאגר ״ציי רכב אוטובוסים״ של משרד התחבורה. נתון אמיתי מהמונה, לא הערכה; קיים רק לרכבי החברות (לא לרכבי קבלן).':
      'The official bus odometer, from the Ministry of Transport "Bus fleets" registry. A real meter reading, not an estimate; only for operator vehicles (not contractor vehicles).',
    'מד הקילומטרים הרשמי': 'The official odometer', 'נסיעות בודדות': 'A few trips', 'תאריכים לכל חברה': 'Dates for each operator',
    'לא נמצא רכב מתאים': 'No matching vehicle found', 'אין רכבים בסינון הזה': 'No vehicles in this filter', 'לא ידוע': 'Unknown', '—': '—',
    'מושבים שונים בשני המאגרים': 'Different seats in the two registries', 'גודל לא מתאים למספר המושבים': "Size doesn't match the seats",
    'גודל שונה משאר הדגם': 'Size differs from the rest of the model', 'מספר מושבים חריג': 'Unusual number of seats', 'מד ק"מ 0 במאגר': 'Odometer 0 in the registry',
    'מד ק"מ לא סביר': 'Implausible odometer', 'רישיון שפג במאגר': 'Expired license in the registry', 'נצפה לפני שנת הייצור': 'Seen before the production year',
    // מסך החיפוש של הרכבים
    'הדגמים הנפוצים': 'Common models',
    // דף החברה
    'דף החברה': 'Operator page', 'סקירה': 'Overview', 'רכבים': 'Vehicles', 'שנתונים': 'Years', 'לרשימת הרכבים ←': 'To the vehicle list →',
    'רכבי החברה ששידרו בחודש האחרון, בלי רכבי קבלן — כמו בכרטיס החברה במסך הראשי': "The operator's vehicles that broadcast in the last month, without contractor vehicles, as on the operator card on the main screen",
    'שידרו נסיעות בחודש האחרון': 'Broadcast trips in the last month', 'רכבים שנסעו בחברה ועכשיו פעילים בחברה אחרת': 'Vehicles that drove for the operator and are now active at another operator',
    'עברו לחברה אחרת': 'Moved to another operator', 'רכבים שנסעו בחברה ועכשיו נוסעים בחברה אחרת.': 'Vehicles that drove for the operator and now drive for another operator.',
    'לא רשומים בצי של החברה, בדרך כלל רכבי הסעות': "Not registered in the operator's fleet, usually shuttle vehicles",
    'רכבים שלא רשומים במאגר "ציי רכב אוטובוסים" של משרד התחבורה — בדרך כלל רכבי קבלני הסעות שמופעלים על קווי החברה.': 'Vehicles not registered in the Ministry of Transport "Bus fleets" registry, usually shuttle contractor vehicles operated on the operator\'s lines.',
    'פעילים בפועל': 'actually active', 'עד 6 שנים': 'Up to 6 years', 'מעל 10': 'Over 10', 'מצב הצי בשנה:': 'Fleet status in year:', 'היום': 'Today',
    '"פעיל" = שידר במהלך החודש האחרון. רכב שלא שידר חודש ומעלה נחשב כמי שלא נצפה מעל חודש.': '"Active" = broadcast during the last month. A vehicle that has not broadcast for a month or more counts as not seen for over a month.',
    'כמה רכבים מכל שנתון': 'How many vehicles of each year', 'הרכבים': 'Vehicles', 'לחיצה על כותרת ממיינת · לחיצה על רכב פותחת את כל פרטיו.': 'Click a header to sort · click a vehicle to open all its details.',
    'יצרנים ודגמים': 'Manufacturers and models', 'לחיצה על יצרן פותחת את הדגמים · לחיצה על דגם מסננת את רשימת הרכבים': 'Click a manufacturer to open its models · click a model to filter the vehicle list',
    // לוח השנה (אשכול ביום)
    'א': 'S', 'ב': 'M', 'ג': 'T', 'ד': 'W', 'ה': 'T', 'ו': 'F', 'ש': 'S', 'הסרה': 'Remove', 'החודש הקודם': 'Previous month', 'החודש הבא': 'Next month',
    'חול, שישי ושבת אחרונים': 'Last weekday, Friday and Saturday', '6 הימים האחרונים': 'Last 6 days', 'השבתות האחרונות': 'Recent Saturdays',
    'עד 6 ימים. בצהוב: שישי ושבת. ימים אפורים — אין להם ספירה.': 'Up to 6 days. Yellow: Friday and Saturday. Gray days have no count.',
    'סגירת לוח השנה': 'Close the calendar', 'בחירת ימים': 'Pick days',
    // אשכול ביום
    'עיר': 'City', 'אשכול': 'Cluster', 'כמה אוטובוסים עבדו ביום — לפי אשכול': 'How many buses worked each day, by cluster',
    'כמה אוטובוסים שונים נסעו באותו יום. רכב שעבד בשתי ערים נספר בשתיהן.': 'How many different buses drove that day. A vehicle that worked in two cities counts in both.',
    'איך זה מחושב': 'How it is calculated',
    'לפי מספר הרכב בשידור האיכון. רכב נספר בעיר אם נסע באותו יום בקו שעובר בה (בתוך אשכול: בקו שאחד מקצותיו בעיר). אשכול = אשכול המכרז של משרד התחבורה (ClusterToLine). המקור: דאטאבוס, דרך מדד הדיוק של האתר.':
      "By the vehicle number in the location broadcast. A vehicle counts in a city if it drove that day on a line through it (within a cluster: on a line with one of its ends in the city). Cluster = the Ministry of Transport tender cluster (ClusterToLine). Source: DataBus, via the site's punctuality index.",
    'אוטובוסים שעבדו בעיר — מכל האשכולות': 'Buses that worked in the city, from all clusters', 'לא נמצא': 'Not found', '→ כל האשכולות': '← All clusters',
    'אוטובוסים שעבדו באשכול, לפי עיר': 'Buses that worked in the cluster, by city', 'כל האשכול': 'Whole cluster',
    'פיצול האשכול: שתי ערים': 'Splitting the cluster: two cities', 'בוחרים שתי ערים ורואים כמה רכבים משותפים להן': 'Pick two cities and see how many vehicles they share',
    'עיר ראשונה': 'First city', 'עיר שנייה': 'Second city', 'החלפה': 'Swap', 'סיכום': 'Summary', 'לפי סוג הקו': 'By line type', 'לפי סוג הרכב': 'By vehicle type',
    'עבדו בשתיהן (רכב משותף)': 'Worked in both (shared vehicle)',
    '"עבדו בשתיהן" — רכבים שנסעו באותו יום בקווים של שתי הערים. אם האשכול יפוצל, אלה הרכבים המשותפים.': '"Worked in both": vehicles that drove the same day on lines of both cities. If the cluster is split, these are the shared vehicles.',
    'בימים שעוד לא חושבו מחדש "עבדו בשתיהן" גבוה מדי.': 'On days not yet recalculated, "Worked in both" is too high.', 'ימים עם "—" עוד יחושבו מחדש.': 'Days with "—" will be recalculated.',
    'סוג הקו לא ידוע': 'Line type unknown', 'רק קווים עירוניים': 'Urban lines only', 'רק קווים בינעירוניים': 'Intercity lines only', 'רק קווים אזוריים': 'Regional lines only',
    'לא נמצא ברישוי': 'Not found in the licensing registry', 'סוג אחר': 'Other type',
    // ערים
    'אוטובוסים פעילים עכשיו בעיר': 'Buses active in the city now', 'רכבים פועלים בעיר': 'Vehicles operating in the city', '"פעיל" = שידר נסיעות בחודש האחרון': '"Active" = broadcast trips in the last month',
    'לא נמצאה עיר': 'No city found', 'החברות שפועלות בעיר': 'Operators in the city',
    'החברות שפועלות בעיר · בירוק: בחודש שנבחר · באפור: כל מי שנצפה אי-פעם': 'Operators in the city · green: in the selected month · gray: everyone ever seen',
    'תקופה:': 'Period:', 'כל המידע': 'All data', 'בחירת חודש…': 'Pick a month…',
    'כמה אוטובוסים מכל שנתון · בירוק: בחודש שנבחר · באפור: סה"כ': 'How many buses of each year · green: in the selected month · gray: total',
    'כמה אוטובוסים מכל שנתון מבצעים נסיעות בעיר': 'How many buses of each year drive in the city', 'עד 4 שנים': 'Up to 4 years', 'מעל 8': 'Over 8',
    'הרכבים שפעלו בעיר': 'Vehicles that operated in the city', 'רכבים שנצפו בעיר': 'vehicles seen in the city', 'מהם פעילים היום': 'of them active today',
    'בכמה ימים שנסרקו הרכב שידר נסיעות — בכל מקום, לא רק בעיר הזו': 'On how many scanned days the vehicle broadcast trips, anywhere, not only in this city',
    'ימי פעילות שנמדדו לרכב, בממוצע': 'Measured days in service per vehicle, on average', 'ממוצע הנסיעות ביום פעילות של הרכב, לפי השידורים': 'Average trips per day in service, per the broadcasts',
    'נסיעות ביום לרכב, בממוצע': 'Trips per day per vehicle, on average', 'נסיעות שנמדדו בסך הכול': 'Total measured trips',
    'רכב שייך לעיר אם נסע בקו שמתחיל או מסתיים בה. הנסיעות והימים כוללים גם ערים אחרות.': 'A vehicle belongs to a city if it drove a line that starts or ends there. Trips and days include other cities too.',
    'רכב שייך לעיר אם נסע בקו שמתחיל או מסתיים בה. הנסיעות והימים כוללים גם ערים אחרות. בחירת חודש: רכבים ששידרו באותו חודש, בכל מקום.': 'A vehicle belongs to a city if it drove a line that starts or ends there. Trips and days include other cities too. Picking a month: vehicles that broadcast that month, anywhere.',
    // מעברים
    'מתי:': 'When:', 'כל הזמן': 'All time', '7 ימים אחרונים': 'Last 7 days', '30 ימים אחרונים': 'Last 30 days', 'בחירת יום': 'Pick a day', 'יום קודם': 'Previous day', 'יום הבא': 'Next day',
    'מעברים בין חברות בכל יום': 'Moves between operators each day', 'מעברים בין חברות בכל יום · לחיצה על עמודה בוחרת את היום': 'Moves between operators each day · click a bar to pick the day',
    '— בחירה —': '— Choose —', 'רכבים בבחירה הנוכחית': 'Vehicles in the current selection', 'עדכון נתוני המעברים': 'Moves data updated',
    'מאיפה ולאן — בוחרים חברה או עיר בכל צד': 'From where to where: pick an operator or a city on each side', 'מאיפה:': 'From:', 'לאן:': 'To:', 'החלפת כיוון': 'Swap direction',
    'סוג הרכב:': 'Vehicle type:', 'כל הסוגים': 'All types',
    'מעבר מעיר לעיר בתוך אותה חברה עוד לא נראה — הסריקה התחילה לרשום רק עכשיו באילו חודשים כל רכב שירת כל קו, וזה יתמלא בסריקות הבאות.': "A move from city to city within the same operator isn't visible yet. The scan has only just started recording in which months each vehicle served each line, and this will fill in with the next scans.",
    'אין מעברים כאלה': 'No such moves', 'אין מעברים בין חברות ביום הזה': 'No moves between operators on this day', 'מאיפה': 'From', 'לאן': 'To', 'נצפה לאחרונה במקור': 'Last seen at the origin',
    'היום = היום הראשון שהרכב שידר בחברה החדשה. מעבר בין ערים נרשם רק לפי חודש, ולכן בבחירת יום מוצגים רק מעברים בין חברות.': 'The day = the first day the vehicle broadcast at the new operator. A move between cities is recorded only by month, so picking a day shows only moves between operators.',
    'התאריכים הם של השידורים: היום האחרון שהרכב נצפה במקור והיום הראשון שנצפה ביעד. חפיפה של כמה שבועות רגילה — בהחלפת חברה הרכב משדר זמן-מה תחת שתי החברות. לחיצה על רכב פותחת את כל פרטיו.':
      'The dates are from the broadcasts: the last day the vehicle was seen at the origin and the first day it was seen at the destination. An overlap of a few weeks is normal: when changing operators the vehicle broadcasts for a while under both. Click a vehicle to open all its details.',
    'אין מעברים כאלה בסינון הנוכחי': 'No such moves in the current filter', 'אין': 'None', 'המעברים הגדולים בין חברות — לחיצה מציגה את הרכבים': 'The largest moves between operators: click to show the vehicles',
    'המעברים הגדולים בין ערים': 'The largest moves between cities', 'חברות ': 'Operators', 'אוטובוס': 'Bus',
    // דגמים
    'לפי השידורים שלנו': 'By our broadcasts', 'לפי משרד התחבורה': 'By the Ministry of Transport', 'משרד התחבורה: כמה בוטלו סופית או הורדו מהכביש': 'Ministry of Transport: how many were permanently deregistered or taken off the road',
    'השידורים שלנו: כמה לא נצפו מעל חודש, וכמה נפלו וחזרו (נעלמו חודש או יותר וחזרו)': 'Our broadcasts: how many were not seen for over a month, and how many dropped and returned (gone for a month or more and back)',
    'נפילות לעומת רכבים בני אותו גיל · רק רכבי קו': 'Dropouts compared with vehicles of the same age · line buses only',
    'הדגמים הגדולים': 'Largest models', 'מדד אמינות הדגמים': 'Model reliability index', 'לכל דגם: נפילות, ק"מ ונסיעות — רק רכבי קו': 'For each model: dropouts, km and trips, line buses only',
    'הכי מקולקלים': 'Most breakdowns', 'דגמים': 'Models', 'נפלו וחזרו — תקלה אפשרית': 'Dropped and returned: a possible fault', 'לא נמצא דגם': 'No model found',
    'דגם אחד': '1 model', 'חברה אחת': '1 operator', 'בוטלו סופית': 'Permanently deregistered', 'הורדו מהכביש': 'Taken off the road', 'גיל': 'Age',
    'לעומת בני גילו': 'Vs. same age', 'נפלו וחזרו': 'Dropped and returned', 'ק"מ ליום': 'Km per day', 'ק"מ בשנה': 'Km per year',
    'מה המספרים אומרים?': 'What do the numbers mean?', 'דגם': 'Model', 'אחוז הרכבים שלא שידרו חודש קלנדרי מלא וחזרו — תקלה או מוסך אפשריים': "Share of vehicles that didn't broadcast for a full calendar month and came back: a possible fault or garage visit",
    'אחוז הרכבים שהרישום שלהם בוטל סופית (פירוק, אובדן גמור וכדומה) — ממאגר משרד התחבורה': 'Share of vehicles whose registration was permanently canceled (scrapped, total loss and so on), from the Ministry of Transport registry',
    'רכבים שלפי המאגר הורדו מהכביש בידי המשטרה או פקחי משרד התחבורה': 'Vehicles taken off the road by the police or Ministry of Transport inspectors, per the registry',
    'ק"מ ליום פעילות': 'Km per day in service', 'חציון. הערכה לפי אורך הקווים שהרכב נסע בהם': 'Median. Estimated from the length of the lines the vehicle drove',
    'ק"מ בשנה (מד ק"מ רשמי)': 'Km per year (official odometer)', 'חציון: מד הק': 'Median: official odometer ÷ vehicle age',
    'לחיצה על כותרת ממיינת, לחיצה על דגם פותחת אותו.': 'Click a header to sort, click a model to open it.',
    'רכב יכול להיעלם גם כשעמד ברזרבה, לא רק בתקלה. רכב שעבר בין חברות נספר פעם אחת, והמעבר עצמו לא נחשב נפילה.': "A vehicle can also disappear while it's in reserve, not only when it breaks down. A vehicle that moved between operators counts once, and the move itself isn't a dropout.",
    'לפי שנתון · השוואה בין הדורות': 'By year · comparing generations',
    'רק רכבי קו. ק"מ — חציון לרכב. נסיעות ביום — ממוצע לרכב בימים שבהם נסע. שנתון עם פחות מ-10 רכבים בצבע חלש. רכב ישן נעלם יותר בלי קשר לדגם.': 'Line buses only. Km: median per vehicle. Trips per day: average per vehicle on the days it drove. Years with fewer than 10 vehicles are faded. Older vehicles disappear more, whatever the model.',
    'ק"מ ביום': 'Km per day', 'רכב אחד': '1 vehicle', 'רכב אחד, פעיל': '1 vehicle, active', 'רכב אחד, לא נצפה מעל חודש': '1 vehicle, not seen for over a month',
    'אצל אילו חברות הדגם הזה נפוץ': 'Which operators use this model', 'רכב שעבר בין חברות נספר בכל אחת': 'A vehicle that moved between operators counts at each one', 'פירוט ▾': 'Details ▾',
    'רכבים · פירוק, אובדן גמור וכדומה': 'vehicles · scrapped, total loss and so on', 'משטרה או פקחי משרד התחבורה': 'Police or Ministry of Transport inspectors',
    'לפי מאגרי משרד התחבורה. דגם ישן יותר מפורק יותר, בלי קשר לאמינות.': 'Per the Ministry of Transport registries. An older model is scrapped more, regardless of reliability.',
    'לפי שידורי האוטובוסים. רכב יכול להיעלם גם כשעמד ברזרבה. מעבר לחברה אחרת לא נחשב.': "Per the bus broadcasts. A vehicle can also disappear while in reserve. A move to another operator doesn't count.",
    'להשוואה לכל הדגמים': 'Compare with all models', 'כל הרכבים מהדגם הזה': 'All vehicles of this model', 'רכב מהדגם': 'A vehicle of this model',
    'לחיצה על כותרת ממיינת · ▾ ליד החברה מציג תאריכים לכל חברה.': 'Click a header to sort · ▾ next to the operator shows dates for each operator.',
    'קווים עיקריים': 'Main lines', 'הערכה בלבד: אורך המסלול המתוכנן של הקווים שבהם הרכב שידר, כפול מספר הנסיעות שנקלטו. לא ידוע אם כל נסיעה בוצעה במלואה — ייתכנו נסיעות חלקיות, קטעים בלי קליטת GPS או שידור חסר, ולא ידוע כמה נסיעות היו בכל קו.':
      "Estimate only: the planned route length of the lines the vehicle broadcast on, times the number of trips received. We don't know if every trip was driven in full: there may be partial trips, stretches without GPS reception or missing broadcasts, and we don't know how many trips there were on each line.",
    "איך מחושב הקילומטראז' המשוער": 'How the estimated mileage is calculated', 'המקור לאורכי המסלולים: שרטוטי הקווים של "הקו בזמן". ההערכה מכסה רק ימים שנסרקו.': 'Route lengths come from the line shapes of "Line History". The estimate covers only scanned days.',
    'סגירה': 'Close',
    // כרטיס הרכב
    'רכב קבלן': 'Contractor vehicle', 'שיתוף': 'Share', 'מעתיק קישור שפותח את כרטיס הרכב הזה ישירות': 'Copies a link that opens this vehicle card directly',
    'מושבים': 'Seats', 'צבע': 'Color', 'משקל כולל': 'Gross weight', 'רישיון בתוקף עד': 'License valid until', 'ק"מ שנמדדו (משוער)': 'Measured km (est.)',
    'בוטל סופית': 'Permanently deregistered', 'לא פעיל': 'Inactive', 'איפה הוא נסע': 'Where it drove', 'הצגה ▾': 'Show ▾', 'שנת ייצור': 'Production year',
    'נפילות וחזרות': 'Dropouts and returns', 'נסיעות ביום בממוצע': 'Trips per day on average', 'ק"מ ביום פעילות (משוער)': 'Km per day in service (est.)',
    'ק"מ שנמדדו בסך הכול (משוער)': 'Total measured km (est.)', 'תדירות שידור מיקום': 'Location broadcast frequency', 'מדד האמינות': 'Reliability index',
    '✅ פעיל': '✅ Active', '↩️ כבר לא משדר אצל המפעיל הזה': '↩️ No longer broadcasting with this operator',
    'הערכה גסה: אורך הקווים כפול מספר הנסיעות שנקלטו, רק בימים שנסרקו.': 'Rough estimate: line length times the number of trips received, only on scanned days.',
    'רכב קבלן נוסע בקווים של כמה חברות לפי עבודה, ולכן הופעה אצל כמה חברות היא רגילה.': 'A contractor vehicle drives lines of several operators as work comes, so appearing at several operators is normal.',
    'הרכב שידר תחת יותר ממפעיל אחד — כנראה הועבר בין חברות באותה קבוצה.': 'The vehicle broadcast under more than one operator, probably moved between operators in the same group.',
    'מד הקילומטרים הרשמי ': 'The official odometer', 'מספר מושבים': 'Number of seats', 'ארץ ייצור': 'Country of manufacture', 'סוג': 'Type', 'ללא מיגון': 'No armor',
    'עוד פרטים מהמאגר הממשלתי': 'More details from the government registry', 'המאגר הממשלתי': 'The government registry',
    'הרכב לא נמצא במאגר הרכב הציבורי — ייתכן שהוסר מהרישום, שההעשרה טרם רצה, או שהמזהה בשידור אינו לוחית.': "The vehicle isn't in the public vehicle registry. It may have been removed from registration, the enrichment may not have run yet, or the ID in the broadcast isn't a plate.",
    'עודכן': 'Updated', 'תמונת הרכב': 'Vehicle photo',
    'אין עדיין תמונה של הרכב הזה עצמו — מוצג רכב זהה: אותו דגם, אותה חברה': 'No photo of this exact vehicle yet. Showing an identical vehicle: same model, same operator',
    'אין עדיין תמונה של הרכב הזה עצמו — מוצג רכב זהה: אותו דגם, אותה חברה ואותו אשכול (אותה צביעה)': 'No photo of this exact vehicle yet. Showing an identical vehicle: same model, same operator and same cluster (same livery)',
    // שדות מאגר הרישוי
    'קוד יצרן': 'Manufacturer code', 'קוד דגם': 'Model code', 'כינוי מסחרי': 'Trade name', 'קוד צבע': 'Color code', 'סוג דלק': 'Fuel type', 'תוקף רישיון': 'License valid until',
    'עלייה לכביש': 'On the road since', 'קוד סוג רישוי': 'License type code', 'בעלות': 'Ownership', 'מספר שלדה': 'Chassis number', 'משקל כולל (ק"ג)': 'Gross weight (kg)',
    'גובה (ס"מ)': 'Height (cm)', 'מספר דלתות': 'Number of doors', 'קבוצת זיהום': 'Pollution group', 'רמת גימור': 'Trim level', 'טסט אחרון': 'Last inspection',
    'דגם מנוע': 'Engine model', 'נפח מנוע (סמ"ק)': 'Engine size (cc)', 'כוח סוס': 'Horsepower', 'מיזוג': 'Air conditioning', 'חלונות': 'Windows',
    'כריות אוויר': 'Airbags', 'מושבים ליד הנהג': 'Seats next to the driver', 'סיווג אירופי': 'EU class', 'סטטוס רישום': 'Registration status',
    'תאריך ביטול / הורדה מהכביש': 'Date deregistered / taken off the road', 'קוד ביטול': 'Deregistration code', 'מקור הנתון': 'Data source',
    'רשום ופעיל': 'Registered and active', 'בוטל: נשלח לפירוק': 'Deregistered: sent for scrapping', 'נשלח לפירוק': 'Sent for scrapping', 'בוטל: אובדן גמור': 'Deregistered: total loss',
    'מושבת זמנית (הרישיון הופקד)': 'Temporarily off the road (license deposited)', 'מושבת זמנית': 'Temporarily off the road', 'מושבת זמנית אצל סוחר': 'Temporarily off the road at a dealer',
    'יוצא לחו"ל': 'Exported abroad', 'הועבר לרשות הפלסטינית': 'Transferred to the Palestinian Authority', 'הועבר לרש"פ': 'Transferred to the PA',
    'הורד מהכביש (משטרה)': 'Taken off the road (police)', 'הורד מהכביש': 'Taken off the road', 'הורד מהכביש (משטרה, אחרי תאונה)': 'Taken off the road (police, after an accident)',
    'הורד מהכביש (פקחי משרד התחבורה)': 'Taken off the road (Ministry of Transport inspectors)',
    'כן': 'Yes', 'לא': 'No',
    // נתונים חשודים
    'בדיקה': 'Check', 'פרטים': 'Details', 'סגירה ▴': 'Close ▴', 'רשימה ▾': 'List ▾',
    'סתירות וערכים מוזרים במאגרים של משרד התחבורה (מאגר הרישוי ומאגר "ציי רכב אוטובוסים"), לעומת מה שרואים בשידורים. ברוב המקרים זו כנראה טעות ברישום, ולא בהכרח בעיה אמיתית ברכב.':
      'Contradictions and odd values in the Ministry of Transport registries (the licensing registry and the "Bus fleets" registry), compared with what the broadcasts show. In most cases it is probably a registration error, not necessarily a real problem with the vehicle.',
    'מספר מושבים שונה בשני המאגרים': 'Different number of seats in the two registries', 'כנראה אחד המאגרים לא עודכן אחרי החלפת ריפוד או הסבה, או טעות הקלדה.': 'Probably one of the registries was not updated after new upholstery or a conversion, or a typo.',
    'ציי רכב': 'Bus fleets', 'רישוי': 'Licensing', 'גודל הרכב לא מתאים למספר המושבים': "The vehicle size doesn't match the number of seats", 'גודל במאגר': 'Size in the registry',
    'אותו דגם רשום בכמה גדלים': 'The same model is registered in several sizes', 'גודל ברכב הזה': 'Size of this vehicle', 'הגודל ברוב הדגם': 'Size in most of the model',
    'רוב הרכבים מהדגם רשומים בגודל אחד, והרכבים האלה בגודל אחר. כנראה טעות ברישום, אבל לפעמים יש באמת גרסה אחרת של הדגם.': 'Most vehicles of the model are registered in one size, and these in another. Probably a registration error, but sometimes there really is another version of the model.',
    'מקובל בדגם': 'Usual for the model', 'מד ק"מ': 'Odometer', 'סביר עד': 'Plausible up to',
    'כמעט כולם אוטובוסים חדשים: כנראה מד הק"מ במאגר ציי רכב לא מתעדכן ברכבים חדשים אחרי שהם נכנסים למאגר. ברכבים ותיקים זה כנראה ערך חסר.': "Almost all are new buses: the odometer in the bus fleets registry probably doesn't update for new vehicles after they enter the registry. For older vehicles it's probably a missing value.",
    'נוסע אחרי ביטול ברישוי': 'Driving after deregistration', 'סטטוס ברישוי': 'Licensing status', 'מתאריך': 'From date',
    'לפי מאגר הרישוי הרכב בוטל או הורד מהכביש, ובשידורים הוא נצפה נוסע אחרי התאריך. כנראה איחור או טעות במאגר, או מספר רכב שגוי בשידור.': 'Per the licensing registry the vehicle was deregistered or taken off the road, but the broadcasts show it driving after that date. Probably a late update or error in the registry, or a wrong vehicle number in the broadcast.',
    'נוסע עם רישיון שפג': 'Driving with an expired license', 'רישיון עד': 'License until',
    'תוקף הרישיון במאגר עבר לפני יותר משבועיים, והרכב נצפה נוסע בעשרת הימים האחרונים. כנראה הרישיון חודש והמאגר עוד לא עודכן.': 'The license in the registry expired more than two weeks ago, and the vehicle was seen driving in the last ten days. The license was probably renewed and the registry not yet updated.',
    'נצפה בכביש לפני שנת הייצור': 'Seen on the road before the production year',
    'השידורים הראשונים של הרכב קודמים לשנת הייצור במאגר הרישוי. כנראה שנת הייצור רשומה לפי שנת הדגם, או שמספר הרכב שימש קודם רכב אחר.': 'The first broadcasts of the vehicle are earlier than the production year in the licensing registry. Probably the year is recorded as the model year, or the vehicle number was used by another vehicle before.',
    'הרכבים שבוטלו סופית': 'Permanently deregistered vehicles', 'עם קוד דגם': 'With a model code', 'בלי קוד דגם': 'Without a model code',
    'חברה ודגם': 'Operator and model',
    // לפי קו
    'הקווים העמוסים ביותר — חיפוש למעלה מוצא כל קו': 'The busiest lines. The search above finds any line', 'הקווים שלי, ואחריהם הקווים העמוסים ביותר — חיפוש למעלה מוצא כל קו': 'My lines, then the busiest lines. The search above finds any line',
    '⭐ הקו שלי': '⭐ My line', 'לא נמצא קו כזה': 'No such line found', 'כיוון:': 'Direction:', 'באוטובוס חשמלי': 'On an electric bus',
    'נסיעה מסוימת — באיזה אוטובוס היא יוצאת?': 'A specific trip: which bus does it leave on?', 'שעת יציאה': 'Departure time',
    'בחרו שעת יציאה כדי לראות באילו אוטובוסים הנסיעה נעשתה.': 'Pick a departure time to see which buses ran the trip.',
    'סוג הרכב — מה נקבע ומה נוסע בפועל': 'Vehicle type: what was set and what actually drives', 'נקבע ברישוי:': 'Set in the license:', 'נסע בפועל:': 'Actually drove:',
    'מהנסיעות ברכב קטן ממה שנקבע לקו': 'of trips on a vehicle smaller than set for the line', 'שעה': 'Hour', 'סה"כ': 'Total',
    'באדום: רכב קטן ממה שנקבע לקו ברישוי.': 'Red: a vehicle smaller than set for the line in the license.',
    'על איזה אוטובוס תעלה?': 'Which bus will you get on?', 'לפי נסיעות': 'By trips', 'לפי רכבים': 'By vehicles', 'חדשים': 'New',
    'מתוך כל הנסיעות בקו — כמה מהן נעשו בכל סוג.': 'Of all trips on the line, how many were made by each type.',
    'כמה אוטובוסים שונים מכל סוג נראו בקו (גם רכב שנסע בו פעם אחת נספר).': 'How many different buses of each type were seen on the line (a vehicle that drove it once counts too).',
    'הדגמים בקו — לחיצה פותחת את הדגם': 'Models on the line: click to open the model',
    // חיפוש
    'חברה ויצרן': 'Operator and manufacturer', 'יצרנים': 'Manufacturers', 'קווים': 'Kavim', 'מספרי רכב': 'Vehicle numbers',
    'לא נמצא — נסו שם חברה, עיר, דגם או מספר רכב': 'Nothing found. Try an operator, city, model or vehicle number',
    // שמות חברות שאין ב-common
    'דן נתיבים בעמ': 'Dan Netivim',
    // כותרת תחתונה (version.js) כשהשורה נגמרת ב"·"
    'מותר לצטט ולקשר בציון המקור ·': 'You may quote and link with credit ·', 'ק"מ': 'km', 'ירוק מטל': 'Metallic green',
    'מדד אמינות הדגמים · רק רכבי קו': 'Model reliability index · line buses only'
  };
  for (var a in VT) UI[a] = VT[a];
  for (var b in GOV) UI[b] = GOV[b];
  for (var mo in MONTHS) UI[mo] = MONTHS[mo];

  var N = '([\\d,.]+)';
  var R = function (s) { return new RegExp('^' + s + '$'); };
  var UIP = [
    // אשכול ברשימה (השם נשאר בעברית) — לפני "אשכול X", כי יש אשכולות ששמם מתחיל ב"אשכול"
    [R('([^←]+) ←'), function (m, c) { return K(c) + ' →'; }],
    // סוג רכב + מיגון בסוף ("בין-עירוני ממוגן ירי")
    [R('(.+) (ממוגן ירי ואבנים|ממוגן ירי|ממוגן אבנים)'), function (m, b, a) { var x = T(b), y = UI[a]; return x && y ? x + ', ' + y.toLowerCase() : null; }],
    [R('אשכולות עם "(.+)" · ([\\d,]+)'), function (m, q, n) { return 'Clusters with "' + K(q) + '" · ' + n; }],
    // יחידות ומונים
    [R(N + ' רכבים'), '$1 vehicles'], [R(N + ' פעילים'), '$1 active'], [R('\\(' + N + ' פעילים\\)'), '($1 active)'],
    [R(N + ' לא נצפו מעל חודש'), '$1 not seen for over a month'], [R(N + ' נפלו וחזרו'), '$1 dropped and returned'], [R(N + ' רכבים סה[״"]כ'), '$1 vehicles in total'],
    [R('מתוך ' + N + ' רכבים שנצפו'), 'of $1 vehicles seen'], [R('· ' + N + ' סה[״"]כ'), '· $1 total'], [R(N + ' סה[״"]כ'), '$1 total'], [R(N + ' חברות'), '$1 operators'],
    [R('· ' + N + ' רכבים'), '· $1 vehicles'], [R(N + ' רכבי קבלן לא נצפו מעל חודש'), '$1 contractor vehicles not seen for over a month'],
    [R(N + ' דגמים'), '$1 models'], [R('פי ' + N), '×$1'], [R(N + ' רכבי קבלן'), '$1 contractor vehicles'], [R(N + ' בחודש'), '$1 in the month'],
    [R('הצגת עוד ' + N + ' מתוך ' + N + ' שנותרו'), 'Show $1 more of the remaining $2'], [R('הצגת ' + N + ' רכבים'), 'Show $1 vehicles'],
    [R('כ-' + N + ' ק[״"]מ'), '~$1 km'], [R('כ-' + N), '~$1'], [R(N + ' ק[״"]מ'), '$1 km'], [R(N + ' ק[״"]ג'), '$1 kg'], [R(N + ' מושבים'), '$1 seats'],
    [R(N + ' ימים · ' + N + ' נסיעות סה[״"]כ'), '$1 days · $2 trips in total'], [R(N + ' \\(בימים שנמדדו\\)'), '$1 (on measured days)'],
    [R('מפרקי (\\d+) דלתות'), 'Articulated, $1 doors'], [R(N + ' ימים אחרונים'), 'Last $1 days'], [R(N + ' הימים האחרונים'), 'Last $1 days'],
    [R(N + ' עברו לחברה אחרת ⓘ'), '$1 moved to another operator ⓘ'], [R(N + ' נסיעות ביום לרכב בממוצע'), '$1 trips per vehicle per day on average'],
    [R('גיל ממוצע ' + N + ' שנים'), 'Average age $1 years'], [R('גיל ממוצע ' + N), 'Average age $1'], [R(N + ' נסיעות ביום לרכב'), '$1 trips a day per vehicle'],
    [R(N + '% חשמליים'), '$1% electric'], [R('מעל ' + N), 'Over $1'], [R('עד ' + N + ' שנים'), 'Up to $1 years'],     [R('נצפו בה אי-פעם: ' + N), 'Ever seen here: $1'], [R('השידורים עד ' + '([\\d.]+)'), 'Broadcasts up to $1'], [R('עדכון ' + '([\\d.]+)'), 'Updated $1'],
    [R('עדכון: ([\\d.]+)'), 'Updated: $1'], [R('\\(נכון ל-([\\d.]+)\\)'), '(as of $1)'], [R('ב-([\\d.]+)'), 'on $1'], [R('ב־([\\d.]+)'), 'on $1'],
    [R('מ-([\\d.]+) עד ([\\d.]+)'), 'from $1 to $2'], [R('מ-([\\d.]+)'), 'from $1'], [R('עד ([\\d.]+)'), 'to $1'],
    [R(N + ' \\(לפי המאגר הממשלתי\\)'), '$1 (per the government registry)'],
    [R('בלי רישיון בתוקף מעל שנה \\(לפי המאגר הממשלתי, נראה שם מ-([\\d.]+)\\)'), 'No valid license for over a year (per the government registry, seen there from $1)'],
    [R('(\\d+) · ' + N + ' רכבים'), '$1 · $2 vehicles'], [R('שנתון (\\d+) · ' + N), 'Year $1 · $2'], [R('שנתון (\\d+)'), 'Year $1'], [R('שנתון (\\d+) ואילך'), '$1 and newer'],
    [R('(\\d+) — ' + N + ' רכבים'), '$1 — $2 vehicles'], [R('· שנתון (\\d+)'), '· year $1'],
    [R('בשנת (\\d+)'), 'in $1'], [R(N + ' בשנת (\\d+)'), '$1 in $2'], [R('היו בשימוש בשנת (\\d+)'), 'were in use in $1'],
    [R('כמה רכבים מכל שנתון — וכמה מהם'), 'How many vehicles of each year, and how many of them are'],
    [R('כמה רכבים מכל שנתון — וכמה מהם (היו בשימוש בשנת \\d+|פעילים בפועל)'), function (m, x) { return 'How many vehicles of each year, and how many of them ' + (/פעילים/.test(x) ? 'are actually active' : 'were in use in ' + /\d+/.exec(x)[0]); }],
    [R('רכב נספר לשנת (\\d+) אם שידר נסיעות במהלכה \\(לפי חלון הפעילות שנמדד בדאטאבוס\\)\\. הנתונים מכסים מ-(\\S+) ואילך — ורק את התקופה שכבר נסרקה\\.'),
      'A vehicle counts for $1 if it broadcast trips during it (by the activity window measured in DataBus). The data covers $2 onward, and only the period already scanned.'],
    [R('רכבים מהצי הסדיר שלא שידרו מעל (\\d+) יום\\. רכבי קבלן שלא נצפו מעל חודש לא נספרים כאן'), 'Regular fleet vehicles that have not broadcast for over $1 days. Contractor vehicles not seen for over a month are not counted here'],
    [R('· עדכון ([\\d.]+) · העדכון הבא בלילה'), '· updated $1 · next update tonight'], [R('עדכון ([\\d.]+) · העדכון הבא בלילה'), 'Updated $1 · next update tonight'],
    [R('· העדכון הבא יום (\\S+), ([\\d.]+),? (?:בשעה )?(\\d+:\\d+)'), function (m, d, dt, t) { return '· next update ' + (WD[d] || d) + ', ' + dt + ', ' + t; }],
    [R('([\\d.]+) – ([\\d.]+)'), '$1 – $2'],
    // החברות וכרטיס החברה
    [R('🚐 רכבי קבלן: ' + N + ' פעילים( · ' + N + ' לא נצפו מעל חודש)? ⓘ'), function (m, a, r, b) { return '🚐 Contractor vehicles: ' + a + ' active' + (r ? ' · ' + b + ' not seen for over a month' : '') + ' ⓘ'; }],
    [R('הצי של (.+)'), function (m, o) { return KO(o) + ' fleet'; }], [R('כל הדגמים של (.+)'), function (m, b) { return 'All ' + TT(b) + ' models'; }],
    [R('· מסונן: (.+)'), function (m, x) { return '· filtered: ' + TT(x); }],
    // סינון
    [R('סינון ▾ \\((\\d+)\\)'), 'Filter ▾ ($1)'], [R('הצגת ' + N + ' רכבים'), 'Show $1 vehicles'], [R('(.+) ✕'), function (m, x) { var y = T(x); return y == null ? M(x) + ' ✕' : y + ' ✕'; }],
    // חיפוש
    [R('תוצאות למספר רכב "(.+)" · ' + N), 'Results for vehicle number "$1" · $2'], [R('הרכבים משנתון (\\d+) · ' + N), 'Vehicles from $1 · $2'],
    [R('כל הרכבים במעקב · ' + N), 'All tracked vehicles · $1'], [R(N + ' אוטובוסים'), '$1 buses'], [R(N + ' קווים'), '$1 lines'],
    [R('כל הקווים שמספרם (\\S+)'), 'All lines numbered $1'], [R('🔢 (.+)'), '🔢 $1'],
    [R('⭐ הרכבים שלי במעקב · ' + N), '⭐ My tracked vehicles · $1'], [R('לא נמצאו בשידורים: (.+)'), 'Not found in the broadcasts: $1'], [R('הרשימה נבחרת באזור האישי\\.'), 'The list is chosen in My area.'],
    // אשכול ביום
    [R('אשכולות(?: עם "(.+)")? · ' + N), function (m, q, n) { return 'Clusters' + (q ? ' with "' + q + '"' : '') + ' · ' + n; }],
    [R('אשכול (.+)'), function (m, c) { return 'Cluster ' + K(c); }], [R('חברת (.+)'), function (m, o) { return 'Operator ' + KO(o); }],
    [R('רק ב(.+)'), function (m, c) { return 'Only in ' + C(c); }], [R('מעורב: (.+)'), function (m, x) { return 'Mixed: ' + x.split(' + ').map(TT).join(' + '); }],
    [R('(ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת) ([\\d.]+)'), function (m, d, x) { return WD[d] + ' ' + x; }],
    [R('קו שייך לערים שבקצוות שלו \\(מוצא ויעד\\): קו בין-עירוני שרק עובר בעיר בדרך, כמו (\\d+) ממודיעין עילית לבית שמש דרך מודיעין, לא נחשב לה\\.(.*)'), function (m, n, r) {
      var s = 'A line belongs to the cities at its ends (origin and destination): an intercity line that only passes through a city on the way, like ' + n + ' from ' + P('מודיעין עילית') + ' to ' + P('בית שמש') + ' via ' + P('מודיעין מכבים רעות') + ", doesn't count for it.";
      r = r.trim(); if (!r) return s;
      return s + ' ' + r.split(/(?<=\.) /).map(function (x) {
        return x === 'בימים שעוד לא חושבו מחדש הספירה היא לפי כל עיר שהקו עוצר בה.' ? 'On days not yet recalculated, the count is by every city the line stops in.'
          : x === 'סוג הקו — לפי סיווג משרד התחבורה (ClusterToLine), לקווים שבהם הרכב נסע באשכול הזה באותו יום.' ? 'Line type: by the Ministry of Transport classification (ClusterToLine), for the lines the vehicle drove in this cluster that day.'
          : x === 'סוג הרכב — לפי רישיון הרכב במשרד התחבורה, לפי מספר הרכב בשידור.' ? "Vehicle type: by the vehicle's license at the Ministry of Transport, by the vehicle number in the broadcast."
          : x === 'ימים עם "—" נספרו לפני שהתחלנו לשמור את הפירוט.' ? 'Days with "—" were counted before we started saving the breakdown.' : x; }).join(' ');
    }],
    // ערים
    [R('(.+) \\(הפילוח החודשי לפי חברה ייבנה בריצה הקרובה\\)'), function (m, x) { return x + ' (the monthly breakdown by operator will be built in the next run)'; }],
    [R('החברות שפועלות בעיר · (.+) \\(הפילוח החודשי לפי חברה ייבנה בריצה הקרובה\\)'), function (m, x) { return 'Operators in the city · ' + TT(x) + ' (the monthly breakdown by operator will be built in the next run)'; }],
    [R('כמה אוטובוסים מכל שנתון מבצעים נסיעות בעיר \\(הפילוח החודשי ייבנה בריצה הקרובה\\)'), 'How many buses of each year drive in the city (the monthly breakdown will be built in the next run)'],
    [R('(ינואר|פברואר|מרץ|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר) (\\d{4})'), function (m, a, y) { return MONTHS[a] + ' ' + y; }],
    [R(N + ' רכבים שונים פעלו בעיר בחודש שנבחר'), '$1 different vehicles operated in the city in the selected month'],
    [R(N + ' פעילים עכשיו \\(שידרו בחודש האחרון, נכון ל-([\\d.]+)\\)'), '$1 active now (broadcast in the last month, as of $2)'], [R(N + ' סה[״"]כ שנצפו'), '$1 seen in total'],
    [R(N + ' רכבים שונים פועלים בעיר'), '$1 different vehicles operate in the city'], [R('כ-' + N + ' בחודש ממוצע'), '~$1 in an average month'],
    [R('הרכבים שפעלו ב(.+?)((?: · .+)?) · ' + N + ' רכבים'), function (m, c, r, n) { var rr = r ? r.slice(3).split(' · ').map(TT).join(' · ') : ''; return 'Vehicles that operated in ' + C(c) + (rr ? ' · ' + rr : '') + ' · ' + n + ' vehicles'; }],
    [R('רכבים ששידרו ב-(.+)'), function (m, x) { return 'vehicles that broadcast in ' + TT(x); }],
    // מעברים
    [R('רכבים שעברו בין חברות מאז ([\\d.]+)'), 'Vehicles that moved between operators since $1'],
    [R('(.+) · ' + N), function (m, a, n) { var x = T(a); if (x == null) { var mm = mdl(a); x = mm; } if (x == null) { if (O(a) !== a) x = O(a); } return x == null ? m : x + ' · ' + n; }],
    [R('([\\d.]+) · ' + N + ' רכבים עברו בין חברות'), '$1 · $2 vehicles moved between operators'],
    [R(N + ' רכבים עברו מ(.+) ל(.+?)((?: · .+)?)'), function (m, n, a, b, r) { return n + ' vehicles moved from ' + NM(a) + ' to ' + NM(b) + (r ? ' · ' + TT(r.slice(3)) : ''); }],
    [R('נצפה לאחרונה ב(.+)'), function (m, x) { return 'Last seen in ' + NM(x); }], [R('נצפה לראשונה ב(.+)'), function (m, x) { return 'First seen in ' + NM(x); }],
    [R('לאילו חברות עברו רכבים מ(.+) — לחיצה מציגה את הרכבים'), function (m, x) { return 'Which operators vehicles moved to from ' + NM(x) + ': click to show the vehicles'; }],
    [R('לאילו ערים עברו רכבים מ(.+)'), function (m, x) { return 'Which cities vehicles moved to from ' + NM(x); }],
    [R('מאילו חברות הגיעו רכבים ל(.+) — לחיצה מציגה את הרכבים'), function (m, x) { return 'Which operators vehicles came to ' + NM(x) + ' from: click to show the vehicles'; }],
    [R('מאילו ערים הגיעו רכבים ל(.+)'), function (m, x) { return 'Which cities vehicles came to ' + NM(x) + ' from'; }],
    [R('🏢 (.+)'), function (m, x) { return '🏢 ' + KO(x); }], [R('📍 (.+)'), function (m, x) { return '📍 ' + C(x); }],
    [R('(?:✓ )?רק מעברים של ממש \\((\\d+)\\+ ימים בכל צד\\)'), function (m, n) { return (/^✓/.test(m) ? '✓ ' : '') + 'Real moves only (' + n + '+ days on each side)'; }],
    [R('מעבר של ממש פירושו שהרכב שידר לפחות (\\d+) ימי פעילות גם במקור וגם ביעד\\. בלי הסינון נראים גם שידורים של יום-יומיים אצל חברה אחות'), 'A real move means the vehicle broadcast at least $1 days in service at both the origin and the destination. Without this filter you also see a day or two of broadcasts at a sister operator'],
    [R('"מעבר" — הרכב התחיל לנסוע ביעד אחרי שנסע במקור\\. בין חברות: מאז ([\\d.]+)\\. בין ערים: רק בחלק מהתקופה\\.'), '"Move": the vehicle started driving at the destination after driving at the origin. Between operators: since $1. Between cities: only for part of the period.'],
    [R('רכב "עבר" כשתקופת השידור שלו ביעד התחילה אחרי שהתחילה במקור ונמשכה אחריה\\. רכב משויך לעיר לפי הקווים שבהם שידר\\. (.+)'), function (m, r) {
      var s = 'A vehicle "moved" when its broadcast period at the destination started after the one at the origin and lasted beyond it. A vehicle is linked to a city by the lines it broadcast on. ';
      var c = /^מעבר מעיר לעיר בתוך אותה חברה נראה רק בימים שכבר נסרקו עם רישום החודשים של כל קו: (.+)\. השאר מתמלא בסריקות הבאות\.$/.exec(r);
      if (c) return s + 'A move from city to city within the same operator is visible only on days already scanned with the monthly record of each line: ' + c[1] + '. The rest will fill in with the next scans.';
      var x = T(r); return x == null ? m : s + x; }],
    [R('([\\d.]+) · (\\d+) רכבים'), '$1 · $2 vehicles'],
    [R('מ(.+)'), function (m, x) { if (/^[-\d]/.test(x)) return m; var y = NMX(x); return y ? 'From ' + y : m; }],
    [R('ל(.+)'), function (m, x) { var y = NMX(x); return y ? 'To ' + y : m; }],
    [R('עבר ל(.+)'), function (m, x) { return 'Moved to ' + KO(x); }], [R('פעיל · (.+)'), function (m, x) { return 'Active · ' + KO(x); }],
    // דגמים
    [R('נתוני הנפילות נבדקים בטווח (\\S+)–(\\S+) · מתרחב אחורה מדי לילה'), 'Dropout data checked for $1–$2 · extends back every night'],
    [R('אחוז הרכבים שנעלמו חודש או יותר וחזרו\\. רק דגמים עם (\\d+) רכבים ומעלה, בלי רכבי קבלן'), 'Share of vehicles that disappeared for a month or more and came back. Only models with $1 or more vehicles, without contractor vehicles'],
    [R('דגמים לפי אחוז הרכבים שנעלמו חודש\\+ וחזרו \\(תקלה אפשרית\\) — מ-(\\d+) רכבים ומעלה'), 'Models by share of vehicles gone for a month+ and back (a possible fault), from $1 vehicles up'],
    [R(N + ' בוטלו סופית'), '$1 permanently deregistered'], [R(N + ' הורדו מהכביש'), '$1 taken off the road'], [R(N + '% בוטלו'), '$1% deregistered'],
    [R(N + ' הורדו מהכביש · '), '$1 taken off the road · '], [R(N + '% נפלו'), '$1% dropped'], [R('גיל ' + N), 'Age $1'], [R(N + ' רכבי קו'), '$1 line buses'],
    [R(N + ' ק[״"]מ ליום'), '$1 km per day'], [R(N + ' ק[״"]מ בשנה'), '$1 km per year'], [R(N + ' נסיעות ביום'), '$1 trips per day'],
    [R('(.+) ועוד'), function (m, x) { var p = x.split(' · ').map(function (y) { return HEW.test(y) ? (mdl(y) || T(y)) : y; }); return p.some(function (y) { return y == null; }) ? m : p.join(' · ') + ' and more'; }],
    [R(N + ' רכבים · ' + N + ' פעילים · (.+) · (.+)'), function (m, a, b, c, d) { return a + ' vehicles · ' + b + ' active · ' + TT(c) + ' · ' + TT(d); }],
    [R('לפי השידורים שלנו: כמה רכבים מכל דגם נעלמו לחודש או יותר וחזרו, לעומת רכבים בני אותו גיל \\(פי 1 זה רגיל, מעל 1 נופל יותר\\)\\. לפי משרד התחבורה: כמה בוטלו סופית וכמה הורדו מהכביש\\. רק רכבי קו, דגמים עם (\\d+) רכבים ומעלה\\.(.*)'), function (m, n, r) {
      var s = 'By our broadcasts: how many vehicles of each model disappeared for a month or more and came back, compared with vehicles of the same age (×1 is normal, above 1 drops out more). By the Ministry of Transport: how many were permanently deregistered and how many taken off the road. Line buses only, models with ' + n + ' or more vehicles.';
      r = r.trim(); if (!r) return s; var x = T(r); return x == null ? m : s + ' ' + x; }],
    [R('בוטלו סופית והורדו מהכביש, לפי מאגרי משרד התחבורה\\. רק רכבי קו, בדגמים עם (\\d+) רכבים ומעלה\\.'), 'Permanently deregistered and taken off the road, per the Ministry of Transport registries. Line buses only, models with $1 or more vehicles.'],
    [R('"פי 1" — הדגם נופל כמו רכבים בני אותו גיל, ומעל 1 — נופל יותר\\. רק רכבי קו, בדגמים עם (\\d+) רכבים ומעלה\\.'), '"×1": the model drops out like vehicles of the same age, above 1 it drops out more. Line buses only, models with $1 or more vehicles.'],
    [R('פי 1 = כמו רכבים בני אותו גיל מכל הדגמים\\. מעל 1 = נופל יותר'), '×1 = like vehicles of the same age of all models. Above 1 = drops out more'],
    [R('(.+) ▾'), function (m, x) { var y = T(x); return y == null ? m : y + ' ▾'; }],
    [R(N + ' רכבים, כולם פעילים'), '$1 vehicles, all active'], [R(N + ' פעילים מתוך ' + N + ' רכבים'), '$1 active of $2 vehicles'], [R('נסעו ב-(\\d+) חברות'), 'drove at $1 operators'],
    [R('לא נספרו נסיעות בודדות אצל חברות אחרות: (.+)\\.'), function (m, x) { return 'A few trips at other operators were not counted: ' + TT(x) + '.'; }],
    [R('(.+) \\((רכב אחד|[\\d,]+ רכבים)\\)'), function (m, o, n) { return KO(o) + ' (' + TT(n) + ')'; }],
    [R('אמינות הדגם · ' + N + ' רכבי קו'), 'Model reliability · $1 line buses'],
    [R(N + ' רכבים · פירוק, אובדן גמור וכדומה'), '$1 vehicles · scrapped, total loss and so on'], [R(N + ' רכבים · נעלמו חודש\\+ וחזרו'), '$1 vehicles · gone a month+ and back'],
    [R(N + ' רכבים · לא שידרו מעל (\\d+) יום'), '$1 vehicles · no broadcast for over $2 days'], [R('ערים · ' + N), 'Cities · $1'], [R(N + ' ערים נוספות'), '$1 more cities'],
    [R('כמה רכבים מהדגם נסעו בקווים של כל עיר(?: · ' + N + ' ערים נוספות)?'), function (m, n) { return 'How many vehicles of the model drove on the lines of each city' + (n ? ' · ' + n + ' more cities' : ''); }],
    [R('קווים עיקריים · ' + N), 'Main lines · $1'], [R(N + '% מהנסיעות'), '$1% of trips'],
    [R('הקווים עם הכי הרבה נסיעות בדגם(?:, ([\\d.]+)–([\\d.]+))?\\. האחוז — מכל הנסיעות בקו'), function (m, a, b) { return 'The lines with the most trips on this model' + (a ? ', ' + a + '–' + b : '') + '. The percentage is of all trips on the line'; }],
    [R('🚌 (.+)'), function (m, x) { return '🚌 ' + M(x); }],
    // כרטיס הרכב
    [R('(.+) · (\\d{4}) · ' + N + ' מושבים'), function (m, t, y, n) { return TT(t) + ' · ' + y + ' · ' + n + ' seats'; }],
    [R('(\\d+) חברות'), '$1 operators'], [R('· עכשיו אצל'), '· now at'], [R('\\(נצפה לאחרונה ([\\d.]+)\\)'), '(last seen $1)'],
    [R('לפני כן: (.+)'), function (m, x) { return 'Before that: ' + x.split(', ').map(KO).join(', '); }],
    [R('· מ-([\\d.]+) עד ([\\d.]+)'), '· from $1 to $2'],
    [R('מהשידורים \\(דאטאבוס\\) — (.+)'), function (m, o) { return 'From the broadcasts (DataBus): ' + KO(o); }], [R('מהשידורים \\(דאטאבוס\\)'), 'From the broadcasts (DataBus)'],
    [R('לא שידר (\\S+)–(\\S+) וחזר'), 'No broadcast $1–$2, then returned'], [R('לא שידר (\\S+) וחזר'), 'No broadcast in $1, then returned'],
    [R('בטא (\\S+)'), 'Beta $1'], [R('(מפרקי \\d+ דלתות) (.+)'), function (m, a, b) { var x = T(a), y = T(b); return x && y ? x + ' ' + y : m; }],
    [R('היעלמות של חודש קלנדרי מלא וחזרה — תקלה/מוסך אפשריים · נבדק בטווח (\\S+)–(\\S+), מתרחב כל לילה'), 'Gone for a full calendar month and back: a possible fault or garage visit · checked for $1–$2, extending every night'],
    [R('משדר מיקום בממוצע כל (\\d+) שניות'), 'Broadcasts location every $1 seconds on average'],
    [R('ממאגר ציי רכב אוטובוסים — משרד התחבורה(?: \\(נכון ל-([\\d.]+)\\))?'), function (m, d) { return 'From the bus fleets registry, Ministry of Transport' + (d ? ' (as of ' + d + ')' : ''); }],
    [R('עוד פרטים מהמאגר הממשלתי'), 'More details from the government registry'],
    [R('במאגר: (.+)'), function (m, x) { return 'In the registry: ' + TT(x); }],
    [R('(.+) · ב-([\\d.]+)'), function (m, x, d) { var y = T(x); return y == null ? m : y + ' · on ' + d; }],
    [R('(.+) ב-([\\d.]+)'), function (m, x, d) { var y = T(x); return y == null ? m : y + ' on ' + d; }],
    [R('התוקף הקודם במאגר: (.+)'), function (m, x) { return 'Previous validity in the registry: ' + TT(x); }], [R('הערך הקודם במאגר: (.+)'), function (m, x) { return 'Previous value in the registry: ' + TT(x); }],
    [R('השינוי זוהה ב־([\\d.]+)'), 'Change detected on $1'],
    [R('↪ נסיעות בודדות אצל'), '↪ A few trips at'], [R(': ' + N + ' נסיעות ב-' + N + ' ימים, מ-([\\d.]+) עד ([\\d.]+)'), ': $1 trips on $2 days, from $3 to $4'], [R(': מ-([\\d.]+) עד ([\\d.]+)'), ': from $1 to $2'],
    [R('נסיעות בודדות — (.+)'), function (m, o) { return 'A few trips: ' + KO(o); }],
    [R('\\. הרכב דווח בשידורים בכמה נסיעות בקוד של החברה הזו, בתוך התקופה שבה פעל ב(.+) — זה לא מעבר בין חברות\\.'), function (m, o) { return ". The vehicle was reported in a few trips under this operator's code, within the period it operated at " + KO(o) + '. This is not a move between operators.'; }],
    [R('⚠️ לבדיקה: לפי המאגר הממשלתי — (.+) ב-([\\d.]+), אבל בשידורים הרכב נצפה נוסע אחרי התאריך הזה, לאחרונה ב-([\\d.]+)'), function (m, s, d, l) { return '⚠️ To check: per the government registry, ' + TT(s) + ' on ' + d + ', but the broadcasts show the vehicle driving after that date, most recently on ' + l; }],
    [R('לפי המידע הציבורי \\(המאגר עודכן ב-([\\d.]+)\\)\\. ייתכן שהרכב תוקן והמאגר טרם עודכן, או שיש טעות בזיהוי\\.'), 'Per the public information (registry updated on $1). The vehicle may have been repaired and the registry not yet updated, or the identification is wrong.'],
    [R('לפי המאגר הממשלתי: (.+) ב-([\\d.]+), אבל נצפה נוסע עד ([\\d.]+)'), function (m, s, d, l) { return 'Per the government registry: ' + TT(s) + ' on ' + d + ', but seen driving until ' + l; }],
    [R('לפי מאגר ״ציי רכב אוטובוסים״ של משרד התחבורה(?: \\(([\\d.]+)\\))?'), function (m, d) { return 'Per the Ministry of Transport "Bus fleets" registry' + (d ? ' (' + d + ')' : ''); }],
    [R('(.+) — לפי מאגר ציי רכב אוטובוסים'), function (m, x) { return TT(x) + ', per the bus fleets registry'; }],
    [R('(לא נצפה מעל (?:שנה|חודש)) · (.+)'), function (m, a, b) { var y = T(b); return y == null ? m : T(a) + ' · ' + y; }],
    // נתונים חשודים (fleet-suspect.json)
    [R('יותר מ-([\\d,]+) ק[״"]מ לכל שנה מאז הייצור, או יותר מ-([\\d,]+) ק[״"]מ בכלל\\. כנראה ספרה מיותרת או טעות הקלדה\\.'), 'More than $1 km per year since production, or more than $2 km in total. Probably an extra digit or a typo.'],
    [R('מד ק[״"]מ (\\d+) ברכב שנוסע'), 'Odometer $1 on a vehicle in service'],
    [R('מיניבוס עם יותר מ-(\\d+) מושבים, אוטובוס עם פחות מ-(\\d+) או מפרקי עם פחות מ-(\\d+)\\. כנראה טעות בשדה הגודל במאגר ציי רכב\\.'), 'A minibus with more than $1 seats, a bus with fewer than $2 or an articulated bus with fewer than $3. Probably an error in the size field of the bus fleets registry.'],
    [R('פחות מ-(\\d+) או יותר מ-(\\d+) מושבים ברכב שרשום כאוטובוס\\. כנראה טעות הקלדה במאגר הרישוי\\.'), 'Fewer than $1 or more than $2 seats on a vehicle registered as a bus. Probably a typo in the licensing registry.'],
    [R('רכבים ותיקים \\(לפני (\\d+)\\)'), 'Older vehicles (before $1)'], [R('רכבים חדשים \\((\\d+)\\)'), 'New vehicles ($1)'],
    [R('עדכון: ([\\d.]+) · רק רכבים שנצפו בשידורים\\. לחיצה על כרטיס פותחת את הרשימה, ולחיצה על רכב פותחת את כל פרטיו\\.'), 'Updated: $1 · only vehicles seen in the broadcasts. Click a card to open the list, and click a vehicle to open all its details.'],
    [R('מסונן לפי "(.+)"'), 'Filtered by "$1"'],
    // לפי קו
    [R('לפי שידורי האוטובוסים, מ-([\\d.]+) עד ([\\d.]+)\\.'), 'Per the bus broadcasts, from $1 to $2.'],
    [R('קו (\\S+) · (.+?)((?: · .+)?)'), function (m, n, o, r) { var rr = r ? ' · ' + r.slice(3).split(' · ').map(TT).join(' · ') : ''; return 'Line ' + n + ' · ' + KO(o) + rr; }],
    [R('(.+?) ↔ (.+?)((?: · .+)?)'), function (m, a, b, r) { var rr = r ? ' · ' + r.slice(3).split(' · ').map(TT).join(' · ') : ''; return C(a) + ' ↔ ' + C(b) + rr; }],
    [R('· (.+) ↔ (.+)'), function (m, a, b) { return '· ' + C(a) + ' ↔ ' + C(b); }], [R('· (.+)'), function (m, a) { var x = T(a); return x == null ? m : '· ' + x; }],
    [R('(.+) ← (.+)'), function (m, a, b) { return K(a) + ' → ' + K(b); }], [R('\\((.+)\\)'), function (m, a) { var x = T(a); return x == null ? m : '(' + x + ')'; }],
    [R('הנסיעה של (\\S+) · נצפתה ' + N + ' פעמים'), 'The $1 trip · seen $2 times'], [R('בחרו שעת יציאה \\(' + N + '\\)'), 'Pick a departure time ($1)'],
    [R('(\\d+:\\d+) · ' + N + ' פעמים'), '$1 · $2 times'],
    [R('סוג הרכב: (.+)'), function (m, x) { return 'Vehicle type: ' + x; }], [R('דלק: (.+)'), function (m, x) { return 'Fuel: ' + x.split(' · ').map(function (y) { var q = /^(.+) (\S+%)$/.exec(y); return q ? TT(q[1]) + ' ' + q[2] : TT(y); }).join(' · '); }],
    [R('(\\S+) (<?[\\d.]+%)'), function (m, a, p) { var x = T(a); return x == null ? m : x + ' ' + p; }],
    [R('הדגמים: (.+)'), function (m, x) { return 'Models: ' + x.split(' · ').map(function (y) { var q = /^(.+) (\S+%)$/.exec(y); return q ? (mdl(q[1]) || TT(q[1])) + ' ' + q[2] : M(y); }).join(' · '); }],
    [R('נסיעות ביום בממוצע, בכל שעה, לפי סוג הרכב שנסע \\(' + N + ' ימים\\)\\.( באדום: רכב קטן ממה שנקבע לקו ברישוי\\.)?'), function (m, n, r) { return 'Average trips per day, each hour, by the vehicle type that drove (' + n + ' days).' + (r ? ' Red: a vehicle smaller than set for the line in the license.' : ''); }],
    [R(N + ' נסיעות של ' + N + ' אוטובוסים שונים'), '$1 trips by $2 different buses'],
    [R('(\\d+):00'), '$1:00'],
    // יצרן ודגם — אחרון: כל טקסט שכולו יצרן, ארץ ודגם
    [/^(.+)$/, function (m, x) { var y = mdl(x); return y == null ? m : y; }]
  ];
  // שם עם תחילית ל/מ: חברה ("לחברת אגד"), עיר ("לירושלים") — רק כשיש לו תרגום
  function NMX(x) { var m = /^חברת (.+)$/.exec(x); if (m) return KO(m[1]); if (I.OPS && I.OPS[x]) return I.OPS[x]; return I.name(x) || null; }
  I.add({ UI: UI, UIP: UIP });

  /* i18n.js שומר את המפתחות אחרי key() (״ → ", ׳ → ') — גם הגרסה עם ״ ו-׳, כמו ב-bus-en.js */
  var keys = Object.keys(I.UI);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (!/["']/.test(k)) continue;
    var v = I.UI[k], a2 = k.replace(/"/g, '״').replace(/'/g, '׳');
    if (!Object.prototype.hasOwnProperty.call(I.UI, a2)) I.UI[a2] = v;
  }

  // באנגלית החץ "קדימה" פונה ימינה: שורת "איפה אני" (‹ → ›) וכפתורי החודש בלוח השנה
  if (I.en) {
    I.css('html[data-kb-lang="en"] .calhd button{transform:scaleX(-1)}' +
      'html[data-kb-lang="en"] th{text-align:left}html[data-kb-lang="en"] .mrow{text-align:left}html[data-kb-lang="en"] .pexp{text-align:left}' +
      'html[data-kb-lang="en"] .yrow .c{text-align:right}' +
      'html[data-kb-lang="en"] .csel select{padding:9px 34px 9px 14px}html[data-kb-lang="en"] .csel::after{left:auto;right:14px}' +
      'html[data-kb-lang="en"] td[style*="text-align:right"],html[data-kb-lang="en"] th[style*="text-align:right"]{text-align:left!important}' +
      'html[data-kb-lang="en"] td:first-child{border-radius:10px 0 0 10px}html[data-kb-lang="en"] td:last-child{border-radius:0 10px 10px 0}' +
      'html[data-kb-lang="en"] .mvax span:nth-child(2){direction:ltr}');
    var fix = function (root) {
      var w = document.createTreeWalker(root, 4), x;
      while ((x = w.nextNode())) {
        var pe = x.parentElement; if (!pe) continue;
        if (x.nodeValue.indexOf('‹') >= 0 && pe.closest('.crumb')) x.nodeValue = x.nodeValue.replace(/‹/g, '›');
        // "קווים" היא גם חברה (Kavim) — בכותרת של תוצאות החיפוש היא Lines
        else if (pe.tagName === 'H4' && pe.closest('.sugg') && x.nodeValue === 'Kavim') x.nodeValue = 'Lines';
      }
      // ישובים ששמם הוא גם מילה בממשק ("אזור", "אשכול", "יעד") — לפי השם ב-GTFS
      root.querySelectorAll('option[value^="city:"]').forEach(function (o) { var c = o.value.slice(5), n = I.name(c); if (n && I.UI[c] && o.textContent.indexOf(I.UI[c] + ' · ') === 0) o.textContent = n + o.textContent.slice(I.UI[c].length); });
      root.querySelectorAll('a.card[href*="city="] h2').forEach(function (h) { var c = new URLSearchParams((h.parentElement.getAttribute('href') || '').split('#')[1] || '').get('city'), n = c && I.name(c);
        if (n && I.UI[c] && h.firstChild && h.firstChild.nodeType === 3 && h.firstChild.nodeValue === I.UI[c]) h.firstChild.nodeValue = n; });
      var cs = /[#&]city=([^&]+)/.exec(location.hash), cn = cs && decodeURIComponent(cs[1]);
      if (cn && I.UI[cn] && I.name(cn)) root.querySelectorAll('.crumb b, .ophead h2').forEach(function (b) { if (b.textContent === I.UI[cn]) b.textContent = I.name(cn); });
      // תוויות של optgroup — i18n.js לא מתרגם את התכונה label
      root.querySelectorAll('optgroup[label]').forEach(function (g) { var t = I.tr(g.label, 1); if (t != null) g.label = t.trim(); });
    };
    document.addEventListener('DOMContentLoaded', function () {
      ['view', 'sugg'].forEach(function (id) { var v = document.getElementById(id); if (!v) return;
        fix(v); new MutationObserver(function () { fix(v); }).observe(v, { childList: true, subtree: true, characterData: true }); });
    });
  }
})(window.KBI18N);
