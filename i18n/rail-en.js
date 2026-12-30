/* מדד אמינות הרכבת ומדד אמינות הרכבת הקלה באנגלית (i18n/i18n.js; rail/index.html ו-light-rail/index.html, שניהם
   טוענים את rail/app.js). המפתח: הטקסט בעברית בדיוק כמו שמוצג (רווחים מכווצים). טקסט עם מספרים, תאריכים, שמות — תבנית ב-UIP.
   שמות תחנות וערים — רק מ-GTFS (I.part); שם בלי תרגום נשאר בעברית (K). טקסט חדש או שהשתנה ב-rail/app.js — להוסיף כאן. */
(function (I) {
  if (!I) return;
  var HE = /[\u0590-\u05FF]/;
  var P = function (s) { return I.part(s); };
  // שם בלי תרגום (תחנה בלי תרגום ב-GTFS) — נשאר בעברית, בבידוד כיווני (FSI…PDI)
  // לפני שהשמות מ-GTFS נטענו — לא עוטפים (התבנית נכשלת, והטקסט מתורגם שוב כשהשמות מגיעים)
  var NM = function () { return I.name('ירושלים') != null; };
  var K = function (s) { var x = I.part(s); return x !== s ? x : NM() ? '\u2068' + s + '\u2069' : s; };
  // תחנה: שם מ-GTFS, או השם בעברית; null כשזה לא נראה כמו שם (מספר, יחידה) — אז התבנית לא חלה
  var S = function (s) { s = String(s).trim(); var x = I.part(s); if (x !== s) return x; return /[\d.:;!?]/.test(s) || s.length > 45 || !HE.test(s) || !NM() ? null : '\u2068' + s + '\u2069'; };
  // "מוצא ← יעד" → "Origin → Destination"
  var OD = function (s) { return String(s).split(' ← ').map(function (x) { return HE.test(x) ? K(x) : x; }).join(' → '); };
  // שם קו: "תל אביב מרכז ← חיפה מרכז", ברכבת הקלה "ירושלים · קו 1 · הדסה עין כרם ← נווה יעקב"
  var LN = function (s) {
    return String(s).split(' · ').map(function (x) { var m = /^קו (\S+)$/.exec(x); if (m) return 'Line ' + m[1]; if (x.indexOf(' ← ') > 0) return OD(x); return HE.test(x) ? K(x) : x; }).join(' · ');
  };
  // "בין חיפה מרכז לבת גלים": מחפשים את ה-ל שבין שני שמות
  var between = function (s) {
    var i = -1;
    while ((i = s.indexOf(' ל', i + 1)) > 0) { var a = s.slice(0, i), b = s.slice(i + 2); if (I.part(a) !== a && I.part(b) !== b) return [a, b]; }
    i = s.lastIndexOf(' ל'); return i > 0 && S(s.slice(0, i)) && S(s.slice(i + 2)) ? [s.slice(0, i), s.slice(i + 2)] : null;
  };
  var D = function (s) { return P(s); };   // heDate: "ראשון, 27.12.2026" / "היום (עד 17:03)"
  var DY = function (n) { return n === '1' ? '1 day' : n + ' days'; };
  var MONTHS = { 'ינואר': 'January', 'פברואר': 'February', 'מרץ': 'March', 'אפריל': 'April', 'מאי': 'May', 'יוני': 'June', 'יולי': 'July',
    'אוגוסט': 'August', 'ספטמבר': 'September', 'אוקטובר': 'October', 'נובמבר': 'November', 'דצמבר': 'December' };
  var WHEN = { 'ליום הזה': 'for this day', 'לתקופה הזו': 'for this period', 'ביום הזה': 'on this day', 'בתקופה הזו': 'in this period' };

  // ההסברים בתחתית "איפה נצבר איחור" (GAIN_HOW) ו"על המדד" (METHOD)
  var HOW_ARR = 'בכל דקה רכבת ישראל משדרת לכל רכבת את מיקום ה-GPS ואת "התחנה הנוכחית" לפי מערכת המעקב שלה, גם כשאין GPS (בנתב"ג, במנהרות, כשהמשדר תקוע). ההגעה היא הדקה הראשונה שבה הרכבת עומדת בתחנה לפי ה-GPS; בלי GPS — הדקה שבה "התחנה הנוכחית" התחלפה אליה. כך נמדדות כ-85% מההגעות, לעומת כ-40% לפי GPS בלבד. בבדיקה מול המדידה לפי GPS ההפרש החציוני הוא 0 דקות, ו-90% מההגעות בטווח של דקה וחצי.';
  var HOW_ARR_EN = function () { return 'Every minute Israel Railways broadcasts, for each train, its GPS location and its "current station" from its own tracking system, even without GPS (at ' + I.part('נתב"ג') + ', in tunnels, when the transmitter is stuck). The arrival is the first minute the train stands at the station by GPS; without GPS, the minute the "current station" changed to it. This way about 85% of arrivals are measured, compared with about 40% by GPS alone. Checked against GPS-only measurement, the median difference is 0 minutes, and 90% of arrivals are within a minute and a half.'; };

  var UI = {
    // הדף (index.html)
    'מדד הדיוק בתחבורה הציבורית:': 'Punctuality in public transport:', '🚆 רכבת': '🚆 Train', '🚈 רכבת קלה': '🚈 Light rail', '🚌 אוטובוסים': '🚌 Buses',
    '📶 קליטה ברכבת': '📶 Train Reception', 'טוען נתונים…': 'Loading data…',
    'עדיין אין נתונים — הריצה הראשונה מתבצעת הלילה': 'No data yet. The first run happens tonight',
    // מונחים (ברכבת: תחנה = station)
    'תחנה': 'Station', 'תחנות': 'Stations', 'יציאה': 'Departure', 'רכבת': 'Train', 'רכבות': 'Trains', 'דק׳': 'min', 'דקות': 'minutes',
    'גוש דן': 'Gush Dan', 'יום': 'Day', 'שעה': 'Time', 'מתוך': 'Out of', 'בזמן': 'On time', 'נמדדו': 'Measured', 'הקדימו': 'Early', 'חציון': 'Median',
    'איחור': 'Late', 'איחור קל': 'Slightly late', 'איחור חמור': 'Very late', 'הקדימה': 'Early', 'לא נמדד': 'Not measured', 'ללא שידור': 'No broadcast',
    'מתוכנן': 'Planned', 'בפועל': 'Actual', 'אין נתונים': 'No data', 'אין נסיעות': 'No trips', 'במוצא': 'At origin',
    // הדליים
    'בזמן (עד 5 דק׳)': 'On time (up to 5 min)', 'איחור 5–10 דק׳': 'Late 5–10 min', 'איחור 10–20 דק׳': 'Late 10–20 min', 'איחור מעל 20 דק׳': 'Late over 20 min',
    // לוח השנה ובחירת התקופה
    'חודש קודם': 'Previous month', 'חודש הבא': 'Next month', 'אפור בהיר: אין נתונים · נקודה: שידור חלקי באותו יום': 'Light gray: no data · Dot: partial broadcast that day',
    'כל התקופה': 'Whole period', 'או יום אחד:': 'Or one day:', 'יום קודם': 'Previous day', 'יום הבא': 'Next day', 'מעבר ליום האחרון': 'Go to the last day',
    'בחירת יום': 'Pick a day', 'בחירת יום ▾': 'Pick a day ▾', 'יום אחד': '1 day',
    // בורר העיר (רכבת קלה)
    'בחירת עיר': 'Choose a city', 'לבחור עיר:': 'City:', 'הכל': 'All',
    // הסיכום למעלה
    'איחור ממוצע': 'Average delay', 'מעל 20 דקות': 'Over 20 minutes', 'נסיעות בלו״ז': 'Scheduled trips', 'הגיעו ליעד מוקדם': 'Arrived early',
    'ביטול או תקלת שידור': 'Cancelled, or a broadcast fault', 'בזמן ביעד': 'on time at destination',
    'מהרכבות הגיעו בזמן': 'of trains arrived on time', 'רכבות שהגיעו בזמן': 'Trains that arrived on time', 'רכבות בזמן': 'Trains on time',
    'מההגעות לתחנות היו בזמן, כולל תחנות הביניים': 'of station arrivals were on time, including intermediate stations',
    'היום עד עכשיו:': 'Today so far:', 'אין חלוקה לפי עיר': 'No breakdown by city',
    'ליום הזה אין חלוקה לפי עיר. אפשר לבחור "הכל".': 'This day has no breakdown by city. You can pick "All".',
    // לשוניות
    'מבט כללי': 'Overview', 'לוח הנסיעות': 'Trip board', 'לפי קו': 'By line', 'לפי תחנה': 'By station', 'איפה נצבר איחור': 'Where delay builds up', 'תקלות GPS': 'GPS faults',
    'צריך לבחור יום · לחצו ליום האחרון': 'One day only · Click for the latest', 'צריך לבחור יום': 'One day only', 'לחצו ליום האחרון': 'Click for the latest',
    // מבט כללי
    '⭐ הקווים שלי': '⭐ My lines', 'נבחרו באזור האישי': 'chosen in My area', 'מהקווים שלי': 'One of my lines',
    'התפלגות האיחור ביעד': 'Delay distribution at destination',
    'איחור ביעד בלבד. עיכוב בדרך שהושלם עד היעד לא נספר.': 'Delay at the destination only. A delay en route that was made up by the destination does not count.',
    'איחור ביעד בלבד. עיכוב בדרך שהושלם עד היעד לא נספר. הגעה מוקדמת לתחנה האחרונה מראה בדרך כלל שבלו״ז יש יותר זמן ממה שהנסיעה צריכה. ההגעות המוקדמות נספרות גם ב"בזמן".': 'Delay at the destination only. A delay en route that was made up by the destination does not count. An early arrival at the last station usually shows that the timetable gives more time than the trip needs. Early arrivals are also counted as "on time".',
    'אין רכבות שנמדדו': 'No trains measured', 'התפלגות ההגעות לתחנות': 'Distribution of station arrivals',
    'כל עצירה בכל תחנה בדרך. כאן גם עיכוב באמצע הדרך נספר.': 'Every stop at every station on the way. Here a delay midway also counts.', 'אין הגעות שנמדדו': 'No arrivals measured',
    'רכבות בזמן ליעד, יום אחרי יום': 'Trains on time at destination, day by day', 'הגעות בזמן לתחנות, יום אחרי יום': 'On-time station arrivals, day by day',
    'כולל תחנות ביניים': 'including intermediate stations', 'איחור ממוצע ביעד, יום אחרי יום': 'Average delay at destination, day by day',
    'בזמן לפי שעת היציאה': 'On time by departure hour', 'אחוז הרכבות שנמדדו באיחור של עד 5 דק׳': 'Share of measured trains up to 5 min late',
    '90% ומעלה': '90% or more', 'מתחת ל-75%': 'Under 75%',
    // לוח הנסיעות
    'לוח הנסיעות של היום': "The day's trip board", 'חיפוש: קו, תחנה, מספר רכבת': 'Train number, or a Hebrew name',
    'איחור מעל 5 דק׳': 'Over 5 min late', 'מעל 20 דק׳': 'Over 20 min',
    'איחור קל — 5 עד 10 דק׳. איחור — 10 עד 20 דק׳. איחור חמור — מעל 20 דק׳. "לא נמדד" — היה שידור, אבל לא ליד התחנות.': 'Slightly late: 5 to 10 min. Late: 10 to 20 min. Very late: over 20 min. "Not measured": there was a broadcast, but not near the stations.',
    'הקדימה — הגיעה יותר מ-3 דק׳ לפני הלו״ז. איחור קל — 5 עד 10 דק׳. איחור — 10 עד 20 דק׳. איחור חמור — מעל 20 דק׳. "לא נמדד" — היה שידור, אבל לא ליד התחנות.': 'Early: arrived more than 3 min before the timetable. Slightly late: 5 to 10 min. Late: 10 to 20 min. Very late: over 20 min. "Not measured": there was a broadcast, but not near the stations.',
    'אין פירוט נסיעות ליום הזה': 'No trip details for this day', 'תחנות שנמדדו': 'Stations measured', 'בכמה מהתחנות נמדדה ההגעה': 'At how many stations the arrival was measured',
    // לפי קו / לפי תחנה
    '"נמדדו" — נסיעות שהיה בהן שידור מיקום. לחיצה על כותרת ממיינת.': '"Measured": trips with a location broadcast. Click a header to sort.',
    'לחיצה: באיזו תחנה הקו מתעכב': 'Click: at which station the line is delayed', 'פירוט לפי תחנה ←': 'By station →',
    'איחור ההגעה לתחנה, בנסיעות שנמדדו בה': 'Arrival delay at the station, on trips measured there',
    // איפה נצבר איחור
    'איפה הרכבות צוברות איחור': 'Where trains build up delay', 'סינון לפי קו:': 'Filter by line:', 'כל הקווים': 'All lines', 'כל הקווים בעיר': 'All lines in the city',
    'כל קטע צבוע לפי כמה דקות איחור נוספו בו בממוצע. במינוס — הרכבת צמצמה את האיחור.': 'Each section is colored by how many minutes of delay were added in it on average. Negative: the train reduced its delay.',
    'איחור שנוסף בקטע:': 'Delay added in a section:', 'עד 0.3 דק׳': 'Up to 0.3 min', 'מעל 2 דק׳': 'Over 2 min',
    'אין קליטת GPS (נמדד לפי שידור התחנה)': 'No GPS reception (measured by the station broadcast)', 'קו עבה יותר — יותר רכבות': 'Thicker line: more trains',
    'מפגש רכבות': 'Train crossing', 'עצירה בדרך': 'Stop en route', 'רכבת שבוטלה': 'Cancelled train',
    'הקטעים שבהם נוסף הכי הרבה איחור': 'Sections where the most delay was added', 'לפי סך הדקות שנוספו': 'by total minutes added', 'לפי הדקות שאבדו': 'by minutes lost',
    'קטע': 'Section', 'נוסף בממוצע': 'Added on average', 'סך דקות שנוספו': 'Total minutes added', 'נטו לרכבת': 'Net per train', 'דקות שאבדו': 'Minutes lost', 'דקות שהושלמו': 'Minutes made up',
    'דקות שאבדו פחות דקות שהושלמו, חלקי מספר הרכבות': 'Minutes lost minus minutes made up, divided by the number of trains', 'סך הדקות שרכבות איבדו בקטע (רכבת שהשלימה זמן נספרת כאפס)': 'All minutes trains lost on the section (a train that made up time counts as zero)', 'סך הדקות שרכבות השלימו בקטע': 'All minutes trains made up on the section',
    '"דקות שאבדו": כל הדקות שרכבות איבדו בקטע. "דקות שהושלמו": כל הדקות שרכבות השלימו בו. "נטו לרכבת": ההפרש, חלקי מספר הרכבות. "2 דק׳ ומעלה": אחוז הרכבות שאיבדו בקטע לפחות 2 דק׳. "הכי הרבה": התוספת הגדולה ביותר ברכבת אחת.': '"Minutes lost": all the minutes trains lost on the section. "Minutes made up": all the minutes trains made up on it. "Net per train": the difference, divided by the number of trains. "2+ min": share of trains that lost at least 2 min on the section. "Most": the largest addition on one train.', '2 דק׳ ומעלה': '2+ min', 'הכי הרבה': 'Most',
    'אחוז הרכבות שאיבדו בקטע לפחות 2 דק׳': 'Share of trains that lost at least 2 min in the section', 'התוספת הגדולה ביותר ברכבת אחת': 'The largest addition on a single train',
    'ללא GPS': 'No GPS', 'אין קליטת GPS': 'No GPS reception', 'ברוב הנסיעות אין GPS בקטע הזה — נמדד לפי שידור התחנה': 'Most trips have no GPS on this section. Measured by the station broadcast',
    '"2 דק׳ ומעלה": אחוז הרכבות שאיבדו בקטע לפחות 2 דק׳. "הכי הרבה": התוספת הגדולה ביותר ברכבת אחת.': '"2+ min": the share of trains that lost at least 2 min in the section. "Most": the largest addition on a single train.',
    'אין קטעים שנמדדו': 'No sections measured',
    'יציאה באיחור מתחנת המוצא': 'Late departure from the origin station', 'איחור כבר לפני שהרכבת זזה': 'delay before the train even moves',
    'תחנת מוצא': 'Origin station', 'רכבות שנמדדו': 'Trains measured', 'איחור ממוצע ביציאה': 'Average departure delay', '3 דק׳ ומעלה': '3+ min',
    'אחוז הרכבות שיצאו באיחור של 3 דק׳ או יותר': 'Share of trains that left 3 min late or more', 'אין מדידות': 'No measurements',
    '"3 דק׳ ומעלה": אחוז הרכבות שיצאו באיחור כזה.': '"3+ min": the share of trains that left that late.',
    '"3 דק׳ ומעלה": אחוז הרכבות שיצאו באיחור כזה. תחנות תת-קרקעיות (יצחק נבון, מודיעין מרכז) כמעט לא נמדדות — אין בהן GPS.': function () { return '"3+ min": the share of trains that left that late. Underground stations (' + I.part('ירושלים/יצחק נבון') + ', ' + I.part('מודיעין מרכז') + ') are hardly measured: they have no GPS.'; },
    'המתנות במפגש רכבות': 'Waits at train crossings', 'מסילה יחידה': 'single track', 'לא נמצאו המתנות במפגש': 'No crossing waits found',
    'הרכבת שחיכתה': 'Waiting train', 'עמדה': 'Stood', 'יצאה באיחור': 'Left late', 'חיכתה לרכבת': 'Waited for train', 'שהגיעה באיחור': 'Which arrived late',
    'במסילה יחידה רכבת מחכה בתחנה לרכבת מהכיוון השני. כשזו מאחרת, גם הממתינה מאחרת.': 'On single track a train waits at a station for the train from the other direction. When that one is late, the waiting train is late too.',
    'יצאו מוקדם מתחנה': 'Left a station early', 'יצאו מוקדם': 'Left early',
    'רכבת שיצאה מתחנת ביניים יותר מ-3 דק׳ לפני הזמן בלו״ז. מי שמגיע לתחנה לפי הלו״ז עלול לפספס אותה.': 'A train that left an intermediate station more than 3 min before its timetable time. Someone who comes to the station by the timetable may miss it.',
    'היציאה נמדדת בשידור הראשון שבו הרכבת כבר זזה, כך שהיא לא נמדדת מוקדם מהיציאה בפועל.': 'The departure is the first broadcast in which the train is already moving, so it is never measured earlier than the actual departure.',
    'המתנות בצמתים': 'Waits at junctions', 'איפה ענף מצטרף למסילה של קו אחר': "where a branch joins another line's track",
    'בצומת רכבת עלולה לחכות לרכבת של קו אחר: כששתיהן נכנסות לאותה מסילה, או כשרכבת שפונה לענף חוצה את המסילה של הרכבת שמגיעה מולה. "איבדו זמן" — איחור של דקה ומעלה שנוסף בקטע שבין הצומת לתחנה הסמוכה.': 'At a junction a train may wait for a train of another line: when both enter the same track, or when a train turning onto a branch crosses the track of the train coming toward it. "Lost time": a delay of a minute or more added on the section between the junction and the nearby station.',
    'הצומת באהרונוביץ׳': function () { return 'The ' + I.part("אהרונוביץ'") + ' junction'; },
    'הצומת ליד התחנה המרכזית': function () { return 'The junction near ' + I.part('התחנה המרכזית'); },
    'קו 1 מפתח תקווה אל אהרונוביץ׳': function () { return 'Line 1 from ' + I.part('פתח תקווה') + ' to ' + I.part("אהרונוביץ'"); },
    'קווים 2 ו-3 מקרית אריה אל אהרונוביץ׳': function () { return 'Lines 2 and 3 from ' + I.part('קרית אריה') + ' to ' + I.part("אהרונוביץ'"); },
    'קו 1 מאהרונוביץ׳ לפתח תקווה': function () { return 'Line 1 from ' + I.part("אהרונוביץ'") + ' to ' + I.part('פתח תקווה'); },
    'קווים 2 ו-3 מאהרונוביץ׳ לקרית אריה': function () { return 'Lines 2 and 3 from ' + I.part("אהרונוביץ'") + ' to ' + I.part('קרית אריה'); },
    'קו 1 מהתחנה המרכזית אל הטורים': function () { return 'Line 1 from ' + I.part('התחנה המרכזית') + ' to ' + I.part('הטורים'); },
    'קווים 3 ו-4 אל הטורים': function () { return 'Lines 3 and 4 to ' + I.part('הטורים'); },
    'קו 1 מהטורים לתחנה המרכזית': function () { return 'Line 1 from ' + I.part('הטורים') + ' to ' + I.part('התחנה המרכזית'); },
    'קווים 3 ו-4 מהטורים': function () { return 'Lines 3 and 4 from ' + I.part('הטורים'); },
    'קווים 3 ו-4 לא משדרים מיקום, ולכן רואים כאן רק כמה זמן קו 1 מאבד בצומת, בלי לדעת אם חיכה להם או לרמזור.': 'Lines 3 and 4 do not broadcast their location, so here we only see how much time line 1 loses at the junction, without knowing whether it waited for them or for a traffic light.',
    'נסיעה בצומת': 'Movement at the junction', 'איבדו זמן': 'Lost time', 'סך הדקות שאבדו': 'Total minutes lost', 'איבדה': 'Lost', 'מה קרה': 'What happened',
    'נכנסו לאותה מסילה': 'Entered the same track', 'חצתה את המסילה שלה': 'Crossed its track',
    '"חיכתה לרכבת": רכבת שאיבדה דקה ומעלה, כשבאותו זמן עברה בצומת רכבת שהתנועה שלה מתנגשת בשלה. זו הערכה לפי זמני ההגעה לתחנות, לא לפי הרמזורים בצומת.': '"Waited for train": a train that lost a minute or more while a train whose movement conflicts with it passed the junction at the same time. This is an estimate from the station arrival times, not from the junction traffic lights.',
    'עצירות בדרך, בין תחנות': 'Stops en route, between stations', 'מסומנות במפה בכתום': 'shown in orange on the map', 'בין': 'Between',
    'עברה ליד באותו זמן': 'Passed nearby at the same time', 'לא נמצאו (נאסף מ-07.10.2026)': 'None found (collected from 07.10.2026)',
    'רכבת שעמדה מעל דקה וחצי רחוק מתחנה — לרוב רמזור אדום. "עברה ליד": כנראה הרכבת שבגללה חיכתה.': 'A train that stood for over a minute and a half away from a station, usually at a red signal. "Passed nearby": probably the train it waited for.',
    'רכבת שעמדה מעל דקה וחצי יותר מ-200 מ׳ מכל תחנה — לרוב רמזור אדום. "עברה ליד": רכבת אחרת שעברה עד 1.5 ק״מ משם באותו זמן.': 'A train that stood for over a minute and a half more than 200 m from any station, usually at a red light. "Passed nearby": another train that passed within 1.5 km at the same time.',
    'בוטלו באמצע המסלול': 'Cancelled mid-route', 'מסומנות במפה בעיגול אדום': 'red circle on the map', 'נעצרה ב': 'Stopped at',
    'תחנות שלא הגיעה אליהן': 'Stations not reached', 'המשיכה מהתחנה': 'Continued from the station', 'המשיכה לשדר ולא התקדמה': 'Kept broadcasting, did not move',
    'הפסיקה לשדר': 'Stopped broadcasting', 'לא נמצאה רכבת באותו יום': 'No train found that day', 'לא נמצאו': 'None found', 'חשד לתקלה בשידור': 'Suspected broadcast fault',
    'השידורים של הנסיעה המשיכו במסלול, אבל קפצו בין מקומות': "The trip's broadcasts continued along the route, but jumped between places",
    'רכבת שלא הגיעה לתחנה הבאה גם 20 דקות אחרי הזמן. תקלת משדר עלולה להיראות כמו ביטול.': 'A train that did not reach the next station even 20 minutes after its time. A transmitter fault can look like a cancellation.',
    'ההגעה לפי GPS.': 'Arrival by GPS.', 'ההגעה לפי GPS, ובלעדיו לפי התחנה ששידרה רכבת ישראל.': 'Arrival by GPS, and without it by the station Israel Railways broadcast.',
    'איך זה מחושב': 'How it is calculated',
    'הלשונית הזו, וגם הפירוט לפי תחנה בחלון של קו, מחושבים ממעקב נפרד, דקה אחר דקה. לכן המספרים כאן יכולים להיות שונים מעט מהמבט הכללי.': 'This tab, and the by-station breakdown in a line window, are calculated from separate minute-by-minute tracking. So the numbers here may differ slightly from the overview.',
    'הלשונית הזו מחושבת ממעקב נפרד, דקה אחר דקה. לכן המספרים כאן יכולים להיות שונים מעט מהמבט הכללי.': 'This tab is calculated from separate minute-by-minute tracking. So the numbers here may differ slightly from the overview.',
    'הגעה לתחנה:': 'Arrival at a station:',
    'האיחור בהגעה לתחנה שבסוף הקטע, פחות האיחור בתחנה שבתחילתו. העמידה בתחנה שבתחילת הקטע נכללת בו.': 'The arrival delay at the station at the end of the section, minus the delay at the station at its start. The dwell at the start station is included.',
    'יציאה מתחנת המוצא:': 'Departure from the origin station:', 'נמדדת רק כשה-GPS מראה את הרכבת זזה ליד התחנה.': 'Measured only when GPS shows the train moving near the station.',
    'נמדדת רק כשה-GPS מראה את הרכבת זזה ליד התחנה. בתחנות תת-קרקעיות (ירושלים יצחק נבון, מודיעין מרכז) ה-GPS לא מתעדכן עד היציאה מהמנהרה.': function () { return 'Measured only when GPS shows the train moving near the station. At underground stations (' + I.part('ירושלים/יצחק נבון') + ', ' + I.part('מודיעין מרכז') + ') GPS does not update until the train leaves the tunnel.'; },
    'מפגש רכבות:': 'Train crossings:',
    'במסילה יחידה (עמק יזרעאל, באר שבע–דימונה, אשקלון–באר שבע דרך שדרות ונתיבות, המסילה המזרחית). מופיעה רכבת שעמדה בתחנה ויצאה עד 2.5 דקות אחרי שהגיעה אליה רכבת מהקטע שאליו היא ממשיכה.': function () { return 'On single track (' + I.part('עמק יזרעאל') + ', ' + I.part('באר שבע') + '–' + I.part('דימונה') + ', ' + I.part('אשקלון') + '–' + I.part('באר שבע') + ' via ' + I.part('שדרות') + ' and ' + I.part('נתיבות') + ', the Eastern Railway). Listed: a train that stood at a station and left up to 2.5 minutes after a train arrived there from the section it continues to.'; },
    'עצירה בדרך:': 'Stop en route:',
    'רכבת שעמדה לפי ה-GPS יותר מדקה וחצי במקום שרחוק יותר מ-600 מ׳ מכל תחנה — לרוב רמזור אדום או המתנה שהמסילה שלפניה תתפנה. "עברה ליד" היא רכבת אחרת ששידרה מיקום עד 1.5 ק"מ משם בזמן העמידה.': 'A train that stood by GPS for over a minute and a half more than 600 m from any station, usually at a red signal or waiting for the track ahead to clear. "Passed nearby" is another train that broadcast a location within 1.5 km while it stood.',
    'רכבת שעמדה לפי ה-GPS יותר מדקה וחצי במקום שרחוק יותר מ-200 מ׳ מכל תחנה — לרוב רמזור אדום.': 'A train that stood by GPS for over a minute and a half more than 200 m from any station, usually at a red light.',
    'בוטלה באמצע המסלול:': 'Cancelled mid-route:',
    'לא הגיעה לתחנה הבאה 20 דקות אחרי שהייתה אמורה (ההגעה בפועל לתחנה האחרונה + זמן הנסיעה המתוכנן). או שהמשיכה לשדר ונשארה במקום, או שהפסיקה לשדר בזמן שרכבות אחרות המשיכו — ובמקרה השני רק כשנותרו לה לפחות 3 תחנות, כי כמעט כל הרכבות מפסיקות לשדר תחנה-שתיים לפני היעד. דוגמה: ב-5.10 בבוקר נמצאו 6 רכבות כאלה בין תל אביב ללוד, בזמן שתנועת הרכבות שם הופסקה.': function () { return 'Did not reach the next station 20 minutes after it should have (the actual arrival at the last station + the planned travel time). Either it kept broadcasting and stayed in place, or it stopped broadcasting while other trains carried on. The second case counts only when at least 3 stations were left, because almost all trains stop broadcasting a station or two before the destination. Example: on the morning of 5.10, 6 such trains were found between ' + I.part('תל אביב יפו') + ' and ' + I.part('לוד') + ', while train traffic there was halted.'; },
    'לא הגיעה לתחנה הבאה 20 דקות אחרי שהייתה אמורה (ההגעה בפועל לתחנה האחרונה + זמן הנסיעה המתוכנן). או שהמשיכה לשדר ונשארה במקום, או שהפסיקה לשדר בזמן שרכבות אחרות המשיכו — ובמקרה השני רק כשנותרו לה לפחות 5 תחנות, כי השידור נפסק לפעמים כמה תחנות לפני היעד.': 'Did not reach the next station 20 minutes after it should have (the actual arrival at the last station + the planned travel time). Either it kept broadcasting and stayed in place, or it stopped broadcasting while other trains carried on. The second case counts only when at least 5 stations were left, because the broadcast sometimes stops a few stations before the destination.',
    'חשד לתקלה בשידור:': 'Suspected broadcast fault:',
    'נסיעה שנראית כאילו בוטלה, אבל אחרי שנעצרה אותו קרון עבר לפי ה-GPS לפחות 3 מהתחנות שנותרו לה, לפי הסדר ובזמן סביר — תחת תווית של נסיעה אחרת, או שאותה נסיעה המשיכה בשידור של קרון אחר. הרכבת המשיכה, רק השידור התחלף, ולכן היא לא נספרת כביטול. קרון שחזר על עקבותיו עובר בתחנות בסדר הפוך, ונשאר ביטול.': 'A trip that looks cancelled, but after it stopped the same car passed, by GPS, at least 3 of its remaining stations, in order and in reasonable time, under the label of another trip; or the same trip continued in the broadcast of another car. The train carried on, only the broadcast changed, so it is not counted as cancelled. A car that turned back passes the stations in reverse order, and stays a cancellation.',
    'המתנות בצמתים:': 'Waits at junctions:',
    'בצומת באהרונוביץ׳ ובצומת ליד התחנה המרכזית בירושלים. "איבדו זמן" — איחור של דקה ומעלה שנוסף בין התחנה שלפני הצומת לתחנה שאחריו. "חיכתה לרכבת" — באותו זמן עברה בצומת רכבת של קו אחר שהתנועה שלה מתנגשת: שתיהן נכנסו לאותה מסילה, או שאחת פנתה לענף וחצתה את המסילה של השנייה.': function () { return 'At the ' + I.part("אהרונוביץ'") + ' junction and the junction near ' + I.part('התחנה המרכזית') + ' in ' + I.part('ירושלים') + '. "Lost time": a delay of a minute or more added between the station before the junction and the station after it. "Waited for train": at the same time a train of another line with a conflicting movement passed the junction: both entered the same track, or one turned onto a branch and crossed the track of the other.'; },
    'יצאו מוקדם מתחנה:': 'Left a station early:',
    'יציאה מתחנת ביניים יותר מ-3 דק׳ לפני הזמן בלו״ז. היציאה היא השידור הראשון שבו הרכבת כבר זזה, או ההגעה עצמה כשהרכבת עברה בתחנה בלי לעמוד דקה שלמה.': 'A departure from an intermediate station more than 3 min before its timetable time. The departure is the first broadcast in which the train is already moving, or the arrival itself when the train passed the station without standing a full minute.',
    'בכל דקה הרכבת הקלה משדרת לכל נסיעה את מיקום ה-GPS. ההגעה היא הדקה הראשונה שבה הרכבת עומדת עד 150 מ׳ מהתחנה, ואם לא נקלטה עומדת — השידור הראשון עד 150 מ׳ ממנה. כשמיקום הנסיעה קופץ בין שני מקומות (שני קרונות משדרים כאותה נסיעה), נשארים השידורים שמתקדמים לאורך הקו.': 'Every minute the light rail broadcasts the GPS location of each trip. The arrival is the first minute the train stands within 150 m of the station, and if it was not caught standing, the first broadcast within 150 m of it. When a trip\'s location jumps between two places (two cars broadcasting as the same trip), the broadcasts that move forward along the line are kept.',
    // תקלות GPS
    'שידור תקין': 'Normal broadcast', 'תקועה, ליד רכבת אמיתית': 'Stuck, next to a real train', 'מיקום תקוע': 'Stuck location', 'מיקום בתחנת היעד': 'Location at the destination station',
    'רכבת אחרת עברה עד 500 מ׳ ממנה': 'another train passed within 500 m', 'אותה נקודה 20 דקות ומעלה': 'same point for 20 minutes or more',
    'המיקום קופץ לתחנה שאליה היא נוסעת': 'the location jumps to the station it is heading to',
    'רכבות משדרות עכשיו מיקום תקוע': 'trains are broadcasting a stuck location right now', 'רכבות עם תקלת GPS': 'trains with a GPS fault',
    'ההקפאות הארוכות': 'The longest freezes',
    'רכבת שמשדרת את אותו מיקום 20 דקות ומעלה, בזמן שהתחנה שלה ממשיכה להתקדם. באפליקציות היא נראית עומדת, ולפעמים ליד רכבת אחרת שבאמת נוסעת.': 'A train that broadcasts the same location for 20 minutes or more while its station keeps advancing. In apps it looks like it is standing still, sometimes next to another train that really is moving.',
    'קפואה': 'Frozen', 'משך': 'Duration', 'איפה נתקעה': 'Where it got stuck', 'התחנה האחרונה שמשדרת': 'Last station broadcast', 'עברה לידה': 'Passed by it', 'אין הקפאות': 'No freezes',
    'לא נספרות עמידה בתחנה והקפאות קצרות בתחנות מקורות ותת-קרקעיות, שבהן ה-GPS לא קולט.': 'Standing at a station, and short freezes at covered and underground stations where GPS has no reception, are not counted.',
    // חלון הקו
    'הקו צובר הכי הרבה איחור בקטע': 'The line builds up the most delay on the section', 'איחור בהגעה': 'Arrival delay', 'נוסף בקטע שלפניה': 'Added on the section before',
    'עמידה בתחנה': 'Dwell at station',
    '"נוסף בקטע שלפניה": כמה איחור נוצר בדרך מהתחנה הקודמת. "עמידה": זמן העמידה בתחנה.': '"Added on the section before": how much delay built up on the way from the previous station. "Dwell": the time standing at the station.',
    'חיכתה לרכבת אחרת במפגש': 'Waited for another train at a crossing', 'לכל הקווים על המפה ←': 'All lines on the map →',
    // חלון הנסיעה
    'המסלול והשידורים בדאטאבוס ↗': 'The route and broadcasts on DataBus ↗',
    '"בפועל" — אומדן בדיוק של כדקה. "לא נמדד" — לא היה שידור ליד התחנה.': '"Actual": an estimate accurate to about a minute. "Not measured": there was no broadcast near the station.',
    // על המדד
    'על המדד': 'About the index', 'השוואה לילית של כל נסיעה ללו״ז, לפי שידורי המיקום ב': 'A nightly comparison of every trip with the timetable, by the location broadcasts on ',
    'דאטאבוס': 'DataBus', 'של הסדנא לידע ציבורי.': ' by the Public Knowledge Workshop.',
    'השידור הראשון בנקודה הקרובה ביותר לתחנה, אם היא עד 500 מ׳ ממנה. הדיוק כדקה.': 'The first broadcast at the point closest to the station, if it is within 500 m of it. Accurate to about a minute.',
    'בזמן:': 'On time:', 'עד 5 דקות איחור. מוצג גם 5–10, 10–20 ומעל 20 דקות.': 'Up to 5 minutes late. Also shown: 5–10, 10–20 and over 20 minutes.',
    'בזמן ביעד:': 'On time at destination:',
    'כל רכבת פעם אחת, לפי התחנה האחרונה שנמדדה. השידור נפסק פעמים רבות לפני היעד, ולכן מצוין עד איפה נמדד.': 'Each train once, by the last station measured. The broadcast often stops before the destination, so it says how far it was measured.',
    'הגעות בזמן לתחנות:': 'On-time station arrivals:', 'כל הגעה לכל תחנה, כמו במדד האוטובוסים.': 'Every arrival at every station, as in the bus index.',
    'לא נמדד:': 'Not measured:',
    'היציאה מתחנת המוצא, כי המיקום נתקע בתחנה גם אחרי שהרכבת יצאה. רכבת בלי שום שידור לא נספרת כאיחור ולא כביטול, ומוצגת בנפרד.': 'The departure from the origin station, because the location stays stuck at the station even after the train has left. A train with no broadcast at all counts neither as late nor as cancelled, and is shown separately.',
    'איפה נצבר איחור:': 'Where delay builds up:',
    'הלשונית הזו וחלון הקו מחושבים ממעקב נפרד, דקה אחר דקה, שבו ההגעה נקבעת גם לפי "התחנה הנוכחית" ששידרה רכבת ישראל, ונמדדת גם היציאה מהמוצא. ההסבר המלא בתחתית הטאב.': 'This tab and the line window are calculated from separate minute-by-minute tracking, where the arrival is also set by the "current station" Israel Railways broadcast, and the departure from the origin is measured too. The full explanation is at the bottom of the tab.',
    'הלשונית הזו מחושבת ממעקב נפרד, דקה אחר דקה, שבו נמדדת גם היציאה מהמוצא. ההסבר המלא בתחתית הטאב.': 'This tab is calculated from separate minute-by-minute tracking, where the departure from the origin is measured too. The full explanation is at the bottom of the tab.'
  };
  UI[HOW_ARR] = HOW_ARR_EN;

  var N = '([\\d,]+)', PC = '(\\d+(?:\\.\\d)?%|—)', X = '\u200e?([+\\-\u2212]?[\\d.,]+|—)', MIN = ' דק[׳\']', LZ = 'בלו[״"]ז', KM = 'ק[״"]מ';
  var R = function (s) { return new RegExp('^' + s + '$'); };
  var mn = function (v) { return v === '—' ? '—' : v + ' min'; };
  var UIP = [
    // יחידות
    [R(X + MIN), function (m, v) { return mn(v); }],
    [/^בטא (\S+)$/, 'Beta $1'], [R(N + ' ימים'), '$1 days'],
    [R(N + ' מתוך ' + N), '$1 of $2'], [R(N + ' רכבות'), function (m, n) { return n === '1' ? '1 train' : n + ' trains'; }],
    [R(N + ' רכבות ' + LZ), '$1 scheduled trains'], [R(N + ' נסיעות ' + LZ), '$1 scheduled trips'],
    [R(N + ' הגעות'), '$1 arrivals'], [R(N + ' קטעים'), '$1 sections'], [R(N + ' המתנות'), '$1 waits'], [R(N + ' עצירות'), '$1 stops'],
    [R(N + ' פעמים'), '$1 times'], [R(N + ' הארוכות'), 'top $1'], [R('רכבת (\\S+(?: \\(\\d\\d:\\d\\d\\))?)'), 'Train $1'],
    [R(N + ' שידורי מיקום'), '$1 location broadcasts'], [/^יציאה (\d\d:\d\d)$/, 'Departure $1'],
    [R('יציאה ' + X + MIN), function (m, v) { return 'Departure ' + mn(v); }],
    [/^(.+) ([▼▲])$/, function (m, a, s) { var x = P(a); return x === a ? m : x + ' ' + s; }],
    [/^(.+) ·$/, function (m, a) { var x = P(a); return x === a ? m : x + ' ·'; }],
    [/^· (.+)$/, function (m, a) { var x = P(a); return x === a ? m : '· ' + x; }],
    [/^(.+): ([\d,]+)$/, function (m, a, n) { var x = P(a); return x === a ? m : x + ': ' + n; }],
    [/^עודכן (\d+:\d+)$/, 'Updated $1'],
    // תאריכים
    [/^היום \(עד (\d+:\d+)\)$/, 'Today (until $1)'],
    [/^(\S+) (\d{4})$/, function (m, a, y) { return MONTHS[a] ? MONTHS[a] + ' ' + y : m; }],
    // לוח השנה ובורר העיר
    [R('שידור חלקי: ' + N + ' מתוך ' + N + ' רכבות'), 'Partial broadcast: $1 of $2 trains'],
    [R(PC + ' בזמן'), '$1 on time'],
    [/^(.+), ולכן ההשוואה בין הערים עוד לא מדויקת\.$/, function (m, a) {
      var ok = true, out = a.split(', ').map(function (x) { var y = /^ב(.+) יש עדיין רק (יום אחד|([\d,]+) ימים) מלאים$/.exec(x); if (!y) { ok = false; return x; } return K(y[1]) + ' has only ' + (y[3] ? y[3] + ' full days' : '1 full day') + ' so far'; });
      return ok ? out.join(', ') + ', so the comparison between the cities is not accurate yet.' : m; }],
    // הסיכום למעלה
    [R(PC + ' מהרכבות הגיעו בזמן ליעד'), '$1 of trains reached their destination on time'],
    [R(PC + ' בזמן ליעד'), '$1 on time at destination'],
    [R('חצי מהרכבות עד ' + X + MIN), function (m, v) { return 'Half of trains within ' + mn(v); }],
    [R(PC + ' מהרכבות עד ' + X + MIN), function (m, p, v) { return p + ' of trains within ' + mn(v); }],
    [R('על ' + N + ' רכבות שנמדדו'), 'Based on $1 measured trains'],
    [R('מעל (\\d+)' + MIN + ': ' + PC), 'Over $1 min: $2'],
    [R('נמדדו ' + PC), 'Measured $1'], [R('רק ' + PC + ' נמדדו עד התחנה האחרונה'), 'only $1 measured to the last station'],
    [R('יותר מ-(\\d+)' + MIN + ' לפני הלו[״"]ז'), 'More than $1 min before the timetable'],
    [R('הקדימו \\(יותר מ-(\\d+)' + MIN + ' לפני הלו[״"]ז\\)'), 'Early (more than $1 min before the timetable)'],
    [R('בזמן \\(מ-(\\d+)' + MIN + ' לפני עד (\\d+)' + MIN + ' איחור\\)'), 'On time (from $1 min early to $2 min late)'],
    [R(N + ' הגעות שנמדדו ב-' + N + ' תחנות'), '$1 arrivals measured at $2 stations'],
    [R(PC + ' מעל (\\d+)' + MIN), '$1 over $2 min'], [R(PC + ' הקדימו ביותר מ-(\\d+)' + MIN), '$1 more than $2 min early'],
    [R(N + ' הגעות, כולל תחנות ביניים'), '$1 arrivals, including intermediate stations'],
    [/^כמה רכבות הגיעו בזמן — עד 5 דקות איחור, לפי לוח הזמנים ומיקום הרכבת בפועל\. (?:נתונים מיום (.+?) \(תחילת המדידה\) עד יום (.+?) \(היום המלא האחרון\)|נתונים ל(.+?))(?:, והיום עד (\d+:\d+) · מתעדכן כל לילה, והיום — כל 10 דקות\.| · מתעדכן כל לילה\.)$/, function (m, a, b, one, t) {
      return 'How many trains arrived on time (up to 5 minutes late), by the timetable and the actual train location. ' + (one ? 'Data for ' + D(one) : 'Data from ' + D(a) + ' (when measurement began) to ' + D(b) + ' (the last full day)') +
        (t ? ', and today until ' + t + ' · Updated every night, and today every 10 minutes.' : ' · Updated every night.'); }],
    [R('ביום זה דאטאבוס קלט שידורי מיקום רק מ-' + N + ' מתוך ' + N + ' רכבות ש' + LZ + '\\. המספרים של היום הזה אינם מייצגים, והוא אינו נכלל בממוצעי התקופה\\.'), 'On this day DataBus received location broadcasts from only $1 of $2 scheduled trains. The numbers for this day are not representative, and it is not included in the period averages.'],
    [/^חלקי — רק רכבות שסיימו את הנסיעה עד (\d+:\d+) \(עודכן ב-(\d+:\d+)\)$/, 'Partial: only trains that finished their trip by $1 (updated at $2)'],
    [/^רכבות שסיימו עד (\d+:\d+)$/, 'Trains that finished by $1'],
    [/^לא נכללו ([\d,]+) ימים עם שידור חלקי: (.+)$/, 'Excluded $1 days with a partial broadcast: $2'],
    [/^(יום אחד|([\d,]+) ימים) בתקופה עוד בלי חלוקה לפי עיר, ולא נכללו: (.+)$/, function (m, a, n, d) { return n ? n + ' days in the period have no breakdown by city yet, and were not included: ' + d : '1 day in the period has no breakdown by city yet, and was not included: ' + d; }],
    [R('מבוסס על ' + N + ' ימים שיש להם מעקב מפורט \\((.+)\\), מתוך ' + N + ' הימים בתקופה\\.'), 'Based on $1 days with detailed tracking ($2), of the $3 days in the period.'],
    [/^אין נסיעות של הקווים שלך (ביום הזה|בתקופה הזו): (.+)$/, function (m, w, l) { return 'No trips on your lines ' + WHEN[w] + ': \u2068' + l + '\u2069'; }],
    // הקווים שלא משדרים (רכבת קלה)
    [/^((?:קו|קווים) .+? (?:פועל|פועלים) אבל לא (?:משדר|משדרים) מיקום, ולכן לא (?:נמדד|נמדדים)\.(?: |$))+$/, function (m) {
      var ok = true, out = m.split(/(?<=\.) /).map(function (x) {
        var y = /^(קו|קווים) (.+?)(?: ב(ירושלים|גוש דן))? (?:פועל|פועלים) אבל לא (?:משדר|משדרים) מיקום, ולכן לא (?:נמדד|נמדדים)\.$/.exec(x.trim());
        if (!y) { ok = false; return x; }
        var one = y[1] === 'קו', ls = y[2].replace(/ \(ב-([\d,]+) מתוך ([\d,]+) ימים\)/g, ' (on $1 of $2 days)').replace(/ ו-/g, ' and ');
        return (one ? 'Line ' : 'Lines ') + ls + (y[3] ? ' in ' + P(y[3]) : '') + (one ? ' runs but does not broadcast its location, so it is not measured.' : ' run but do not broadcast their location, so they are not measured.'); });
      return ok ? out.join(' ') : m; }],
    [R(N + ' נסיעות ' + LZ + ' (ב-' + N + ' ימים|שהסתיימו עד עכשיו|ביום הזה|ב-([\\d.]+))'), function (m, n, w, d, dd) { return n + ' scheduled trips ' + (d ? 'over ' + d + ' days' : dd ? 'on ' + dd : w === 'ביום הזה' ? 'on this day' : 'that ended so far'); }],
    // שם קו (גם "מספר · קו", בטבלאות המפגשים)
    [/^([^·]+) ← ([^·]+)$/, function (m, a, b) { var x = S(a), y = S(b); return x && y ? x + ' → ' + y : m; }],
    [/^(ירושלים|גוש דן) · קו (\S+) · ([^·]+ ← [^·]+)$/, function (m) { return LN(m); }],
    // לוח הנסיעות
    [R('הצגת כל ' + N + ' הנסיעות'), 'Show all $1 trips'],
    [/^עד (.+)$/, function (m, s) { var x = S(s); return x ? 'up to ' + x : m; }],
    [R(X + MIN + ' (ביעד|עד .+)'), function (m, v, w) { if (w === 'ביעד') return mn(v) + ' at destination'; var x = S(w.slice(3)); return x ? mn(v) + ' up to ' + x : m; }],
    [R('(.+): (מוצא|לא נמדד|' + X + MIN + ')'), function (m, s, w, v) { var x = S(s); if (!x) return m; return x + ': ' + (w === 'מוצא' ? 'origin' : w === 'לא נמדד' ? 'not measured' : mn(v)); }],
    // תרשימים (התווית במעבר עכבר)
    [R('בזמן: ' + PC + ' מתוך ' + N + ' רכבות שנמדדו'), 'On time: $1 of $2 measured trains'],
    [R('בזמן: ' + PC + ' מתוך ' + N + ' הגעות לתחנות'), 'On time: $1 of $2 station arrivals'],
    [R('הקדימו: ' + PC), 'Early: $1'], [R('מעל 20' + MIN + ': ' + PC), 'Over 20 min: $1'],
    [R('ממוצע ' + X + MIN), function (m, v) { return 'Average ' + mn(v); }], [R('ללא שידור ' + PC), 'No broadcast $1'],
    [R('שידור חלקי: ' + N + ' מתוך ' + N + ' רכבות — לא נכלל'), 'Partial broadcast: $1 of $2 trains. Not included'], [/^שידור חלקי — לא נכלל$/, 'Partial broadcast. Not included'],
    [R('איחור ממוצע ' + X + MIN), function (m, v) { return 'Average delay ' + mn(v); }], [R('חציון ' + X), 'median $1'],
    [R('90% מהרכבות עד ' + X + MIN), function (m, v) { return '90% of trains within ' + mn(v); }],
    [/^יציאה בשעה (\d+:\d+)–(\d+:\d+)$/, 'Departure at $1–$2'],
    [R('בזמן ' + PC + ' מתוך ' + N + ' שנמדדו \\(' + N + ' ' + LZ + '\\)'), 'On time $1 of $2 measured ($3 scheduled)'],
    [R('הקדימו ' + PC), 'Early $1'],
    // איפה נצבר איחור
    [R('נמדדו ' + PC + ' מההגעות לתחנות'), '$1 of station arrivals measured'],
    [/^עוד לא חושב (ליום הזה|לתקופה הזו)\.(?: יש נתונים מ-(.+) עד (.+)\.)?$/, function (m, w, a, b) { return 'Not calculated yet ' + WHEN[w] + '.' + (a ? ' Data is available from ' + D(a) + ' to ' + D(b) + '.' : ''); }],
    [R('ועוד ' + N + ' בחשד לתקלה בשידור'), 'plus $1 suspected broadcast faults'],
    [R(N + ' נסיעות שלא נספרו כביטול: הרכבת המשיכה במסלול, רק השידור שלה התחלף'), '$1 trips not counted as cancelled: the train continued on its route, only its broadcast changed'],
    [R(PC + ' מהיציאות מתחנות ביניים'), '$1 of departures from intermediate stations'],
    [R('(ירושלים|גוש דן) · ' + N + ' פעמים חיכתה רכבת לרכבת של קו אחר'), function (m, c, n) { return P(c) + ' · ' + n + " times a train waited for another line's train"; }],
    [R(N + ' פעמים חיכתה רכבת לרכבת של קו אחר'), "$1 times a train waited for another line's train"],
    [R('רכבת (.+?(?: \\(\\d\\d:\\d\\d\\))?) \\((.+)\\) ב-(\\d\\d:\\d\\d), (\\d+)' + MIN + ' אחרי'), function (m, t, l, h, n) { return 'Train ' + t + ' (' + LN(l) + ') at ' + h + ', ' + n + ' min later'; }],
    [R('רכבת (.+?(?: \\(\\d\\d:\\d\\d\\))?) \\((.+)\\) ב-(\\d\\d:\\d\\d)'), function (m, t, l, h) { return 'Train ' + t + ' (' + LN(l) + ') at ' + h; }],
    [R('רכבת (.+?(?: \\(\\d\\d:\\d\\d\\))?) \\((.+)\\)'), function (m, t, l) { return 'Train ' + t + ' (' + LN(l) + ')'; }],
    [/^המשיכה מכאן: (.+)$/, function (m, a) { var x = P(a); return x === a ? m : 'Continued from here: ' + x; }],
    [/^הקרון המשיך במסלול, אבל שודר כנסיעה (בכיוון ההפוך|אחרת): (.+)$/, function (m, w, v) { return 'The car continued along the route, but was broadcast as ' + (w === 'אחרת' ? 'another trip' : 'a trip in the opposite direction') + ': ' + (HE.test(v) ? K(v) : v); }],
    [/^הנסיעה המשיכה במסלול, בשידור של קרון (.+)$/, function (m, v) { return 'The trip continued along the route, in the broadcast of car ' + (HE.test(v) ? K(v) : v); }],
    [R('(.+) ← (.+): ' + X + MIN + ' בממוצע · ' + N + ' רכבות'), function (m, a, b, v, n) { return K(a) + ' → ' + K(b) + ': ' + mn(v) + ' on average · ' + n + (n === '1' ? ' train' : ' trains'); }],
    [/^ב-(\d+%) מהנסיעות — נמדד לפי שידור התחנה$/, 'on $1 of trips. Measured by the station broadcast'],
    [/^✖ (.+): (רכבת נעצרה כאן|([\d,]+) רכבות נעצרו כאן)$/, function (m, s, w, n) { return '✖ ' + K(s) + ': ' + (n ? n + ' trains stopped here' : 'a train stopped here'); }],
    [/^⇄ מפגש רכבות ב(.+)$/, function (m, s) { var x = S(s); return x ? '⇄ Train crossing at ' + x : m; }],
    [R('רכבת (\\S+) חיכתה (במוצא|' + X + MIN + ') לרכבת (\\S+)(?: \\(שאיחרה ' + X + MIN + '\\))?'), function (m, t, w, v, o, l) { return 'Train ' + t + ' waited ' + (w === 'במוצא' ? 'at the origin' : mn(v)) + ' for train ' + o + (l ? ' (which was ' + mn(l) + ' late)' : ''); }],
    [R('ועוד ' + N), 'and $1 more'], [/^⏸ עצירה בדרך$/, '⏸ Stop en route'],
    [/^בין (.+)$/, function (m, s) { var p = between(s); return p ? 'Between ' + K(p[0]) + ' and ' + K(p[1]) : m; }],
    [/^באותו זמן עברה ליד: (.+)$/, function (m, a) { var ok = true, out = a.split(/, (?=רכבת )/).map(function (x) { var y = P(x); if (y === x) ok = false; return y; }); return ok ? 'Passed nearby at the same time: ' + out.join(', ') : m; }],
    // תקלות GPS
    [/^עוד אין נתוני תקלות GPS (לפי עיר )?(ליום הזה|לתקופה הזו)\.$/, function (m, c, w) { return 'No GPS fault data' + (c ? ' by city' : '') + ' ' + WHEN[w] + ' yet.'; }],
    [R(PC + ' מהרכבות שידרו מיקום תקין'), '$1 of trains broadcast a normal location'],
    [/^ההקפאה הארוכה (\d+:\d+) שע[׳']$/, 'longest freeze $1 h'],
    [/^מתעדכן כל 10 דקות$/, 'Updates every 10 minutes'],
    [R(PC + ' מ-' + N + ' רכבות ' + LZ), '$1 of $2 scheduled trains'],
    [/^([\d,]+) מהימים בתקופה עוד בלי נתוני תקלות GPS( לפי עיר)?\.$/, function (m, n, c) { return n + ' of the days in the period have no GPS fault data' + (c ? ' by city' : '') + ' yet.'; }],
    [/^בתחנת (.+)$/, function (m, s) { var x = S(s); return x ? 'At ' + x : m; }],
    [R('([\\d.]+) ' + KM + ' מ(.+)'), function (m, k, s) { var x = S(s); return x ? k + ' km from ' + x : m; }],
    // חלון הקו
    [/^אין לקו הזה נתוני מעקב (ביום הזה|בתקופה הזו)\.$/, function (m, w) { return 'This line has no tracking data ' + WHEN[w] + '.'; }],
    [R('יציאה מהמוצא: ' + X + MIN + ' בממוצע \\(' + N + ' רכבות\\)'), function (m, v, n) { return 'Origin departure: ' + mn(v) + ' on average (' + n + (n === '1' ? ' train)' : ' trains)'); }],
    [R(': ' + X + MIN + ' בממוצע לרכבת\\.(?: בתחנה האחרונה שנמדדה \\((.+)\\) האיחור הממוצע ' + X + MIN + '\\.)?'), function (m, v, s, w) { return ': ' + mn(v) + ' on average per train.' + (s ? ' At the last measured station (' + K(s) + ') the average delay is ' + mn(w) + '.' : ''); }],
    // ההסבר בתחתית "איפה נצבר איחור" עם המספרים של התקופה
    [/^(בכל דקה רכבת ישראל משדרת .+ בטווח של דקה וחצי\.) בתקופה שנבחרה: ([\d,]+) הגעות לפי GPS ו-([\d,]+) לפי שידור התחנה\.$/, function (m, a, g, s) { return (a === HOW_ARR ? HOW_ARR_EN() : a) + ' In the selected period: ' + g + ' arrivals by GPS and ' + s + ' by the station broadcast.'; }],
    [/^הנתונים לא נטענו \((.*)\)$/, 'The data did not load ($1)']
  ];
  // ערך שתלוי בשמות מ-GTFS (נטענים אחרי המילון) — כתבנית, כדי שיחושב בזמן התרגום
  var RX = function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
  Object.keys(UI).forEach(function (k) { if (typeof UI[k] === 'function') { UIP.unshift([new RegExp('^' + RX(k.replace(/\s+/g, ' ').trim()) + '$'), UI[k]]); delete UI[k]; } });
  I.add({ UI: UI, UIP: UIP });
  // לפני התבניות המשותפות (common-en: "N תחנות" → stops; ברכבת: stations)
  I.UIP.unshift([/^([\d,]+) תחנות$/, function (m, n) { return n === '1' ? '1 station' : n + ' stations'; }], [/^([\d,]+) קווים$/, '$1 lines']);

  // באנגלית הדף משמאל לימין: מה שנקבע ב-base.css/theme.css בצד קבוע (right/left) — בצד השני
  I.css(
    'html[data-kb-lang="en"]{direction:ltr}' +
    'html[data-kb-lang="en"] th{text-align:left}' +
    'html[data-kb-lang="en"] .tabbar .tab small{margin-right:0;margin-left:6px}' +
    '@media (min-width:1024px){html[data-kb-lang="en"] .tabbar .tab{text-align:left}}' +
    '@media (min-width:761px){html[data-kb-lang="en"] .cal{right:auto;left:0}}' +
    'html[data-kb-lang="en"] .route::before{right:auto;left:20px}@media (max-width:760px){html[data-kb-lang="en"] .route::before{left:16px}}' +
    'html[data-kb-lang="en"] .rs .dot{margin-right:0;margin-left:3px}' +
    'html[data-kb-lang="en"] .leaflet-tooltip,html[data-kb-lang="en"] .leaflet-popup-content{direction:ltr}' +
    // "חזרה" — חץ שמאלה; "קדימה" (הכפתור "היום עד עכשיו", ‹ במקור) — ימינה
    'html[data-kb-lang="en"] .todaybtn .tgo{transform:scaleX(-1)}' +
    // מסך צר: "Back to HaKav HaBochen" ארוך יותר מהעברית — קצת יותר צפוף, כדי שלא יכסה את כפתור הנגישות
    '@media (max-width:400px){html[data-kb-lang="en"] a.kb-home.kb-home{padding:9px 10px;font-size:12px}html[data-kb-lang="en"] .hdr-in{gap:8px}}' +
    'html[data-kb-lang="en"] #rq{background-position:left 13px center;padding:0 14px 0 40px}' +
    '@media (min-width:1024px){html[data-kb-lang="en"] .tabbar .tab small{white-space:normal}}' +
    // "חזרה לקו הבוחן" — בצד הסוף (ימין), לפני מתג השפה, כדי שלא יכסה את שם האתר
    'html[data-kb-lang="en"] a.kb-home.kb-home{left:auto;right:max(14px,calc((100vw - 1180px)/2 + 24px))}' +
    'html[data-kb-lang="en"] .rv span{max-width:118px;text-align:center;line-height:1.25}' +
    // טבלאות בטלפון: הכותרות באנגלית ארוכות — נשברות לשתי שורות, עמודת השם צרה יותר, והטבלה נגללת בתוך המסגרת שלה.
    // צל בקצה מראה שיש עוד עמודות (נעלם כשמגיעים לקצה). במצב כהה dark/rail.css קובע את הרקע — בלי הצל
    '@media (max-width:760px){html[data-kb-lang="en"] th{white-space:normal;min-width:60px;line-height:1.3;vertical-align:bottom}' +
    'html[data-kb-lang="en"] td.nm{min-width:136px}' +
    'html[data-kb-lang="en"] .tblbox{overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch}' +
    'html[data-kb-lang="en"]:not(.kb-dark) .tblbox{background:linear-gradient(to right,#fff 30%,rgba(255,255,255,0)) left center/40px 100% no-repeat local,' +
    'linear-gradient(to left,#fff 30%,rgba(255,255,255,0)) right center/40px 100% no-repeat local,' +
    'radial-gradient(farthest-side at 0 50%,rgba(15,23,42,.2),rgba(15,23,42,0)) left center/14px 100% no-repeat scroll,' +
    'radial-gradient(farthest-side at 100% 50%,rgba(15,23,42,.2),rgba(15,23,42,0)) right center/14px 100% no-repeat scroll,#fff}}'
  );

  /* מפתחות עם ״ ו-׳ (לו״ז, דק׳) — גם בגרסה עם ״ ו-׳, ליתר ביטחון (כמו ב-bus-en.js) */
  var keys = Object.keys(I.UI);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i]; if (!/["']/.test(k)) continue;
    var a = k.replace(/"/g, '״').replace(/'/g, '׳');
    if (!Object.prototype.hasOwnProperty.call(I.UI, a)) I.UI[a] = I.UI[k];
  }
})(window.KBI18N);
