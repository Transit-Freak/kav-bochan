/* מדד דיוק האוטובוסים באנגלית (i18n/i18n.js, bus/index.html). המפתח: הטקסט בעברית בדיוק כמו שמוצג ב-bus/app.js
   (רווחים מכווצים). טקסט עם מספרים, תאריכים, שמות — תבנית ב-UIP. שמות תחנות וערים — רק מ-GTFS (I.part),
   אשכולות — נשארים בעברית (K). טקסט חדש או שהשתנה ב-bus/app.js — להוסיף כאן את האנגלית. */
(function (I) {
  if (!I) return;
  var P = function (s) { return I.part(s); };
  var O = function (s) { return I.op ? I.op(s) : I.part(s); };
  // שם בלי תרגום (אשכול, תחנה בלי תרגום ב-GTFS) — נשאר בעברית, בבידוד כיווני (FSI…PDI)
  var K = function (s) { var x = I.part(s); return x !== s ? x : '\u2068' + s + '\u2069'; };
  var KO = function (a) { var o = O(a); return o && o !== a ? o : K(a); };
  // סוג יום (DTNAME)
  var DT = { 'ימי חול (ראשון–חמישי)': 'weekdays (Sunday–Thursday)', 'ימי שישי': 'Fridays', 'מוצאי שבת': 'Saturday nights' };
  // גודל וסוג הרכב (מאגר ציי הרכב): "מיניבוס עירוני", "אוטובוס בינעירוני ממוגן ירי"
  var VSZ = { 'מיניבוס': 'minibus', 'מידיבוס': 'midibus', 'אוטובוס': 'bus', 'מפרקי': 'articulated bus' };
  var VKD = { 'עירוני': 'Urban', 'בינעירוני': 'Intercity' }, VPR = { 'אבן': 'stone-proof', 'ירי': 'bulletproof' };
  function veh(s) {
    var m = /^(\S+)(?: (מפרקי))?(?: (עירוני|בינעירוני))?(?: ממוגן (אבן|ירי))?$/.exec(String(s).trim());
    if (!m || !VSZ[m[1]]) return K(s);
    var sz = m[2] ? 'articulated bus' : VSZ[m[1]];
    var t = m[3] ? VKD[m[3]] + ' ' + sz : sz.charAt(0).toUpperCase() + sz.slice(1);
    return t + (m[4] ? ', ' + VPR[m[4]] : '');
  }
  var MONTHS = { 'ינואר': 'January', 'פברואר': 'February', 'מרץ': 'March', 'אפריל': 'April', 'מאי': 'May', 'יוני': 'June', 'יולי': 'July',
    'אוגוסט': 'August', 'ספטמבר': 'September', 'אוקטובר': 'October', 'נובמבר': 'November', 'דצמבר': 'December' };
  // כותרת התקופה (heroHtml, periodTxt): "21.12 – 27.12.2026 · 7 ימים · רק ימי שישי"
  var TT = function (s) { return String(s).split(' · ').map(P).join(' · '); };
  // "קו 5 ובקו 7" → "line 5 and line 7"
  var lines = function (s) { return s.split(' וב').map(function (x) { return x.replace(/^קו /, 'line '); }).join(' and '); };
  var hours = function (s) { return s.split(' ו-').join(' and '); };
  // סוף המשפט בכרטיס התחנה: " בעיקר בקו 5 ובקו 7, בשעות 07:00–09:00 ו-16:00–18:00."
  function stopRest(s) {
    s = (s || '').trim(); if (!s) return '';
    var L = /בעיקר ב(קו .+?)(?:,|\.$)/.exec(s), H = /בשעות (.+)\.$/.exec(s);
    if (!L && !H) return ' ' + s;
    return ' Mostly ' + (L ? 'on ' + lines(L[1]) : '') + (H ? (L ? ', ' : '') + 'at ' + hours(H[1]) : '') + '.';
  }

  var UI = {
    // הדף (index.html)
    'נגב מערבי': 'Western Negev', 'עמק האלה': 'Elah Valley', 'כרמיאל-משגב': 'Karmiel-Misgav',
    'ללא שיוך עירוני': 'No municipality', 'דן נתיבים בעמ': 'Dan Netivim', 'אודליה מוניות בעמ': 'Odelia Taxis',
    'מדד הדיוק בתחבורה הציבורית:': 'Punctuality in public transport:', '🚆 רכבת': '🚆 Train', '🚈 רכבת קלה': '🚈 Light rail', '🚌 אוטובוסים': '🚌 Buses',
    'טוען נתונים…': 'Loading data…', 'נתוני משרד התחבורה דרך דאטאבוס': 'Ministry of Transport data via DataBus',
    'עדיין אין ימים מחושבים.': 'No days calculated yet.',
    // יחידות ומילים בודדות
    'דק׳': 'min', 'בזמן': 'On time', 'מוקדם': 'Early', 'איחור': 'Late', 'באיחור': 'Late', 'בלו״ז': 'Scheduled', 'ניתנו': 'Given', 'בפועל': 'Actual',
    'מתוכנן': 'Planned', 'שיא': 'Peak', 'שאר היום': 'Rest of day', 'הספיק': 'Made it', 'למה': 'Why', 'ולמה': 'and why', 'יום': 'Day', 'שעה': 'Hour',
    'מסלול': 'Route', 'מסלולים': 'Routes', 'הגעות': 'Arrivals', 'נצפו': 'Observed', 'לא נצפו': 'Not observed', 'אחת': 'One', 'לא ידוע': 'Unknown',
    'ללא אשכול': 'No cluster', 'צמודים': 'Bunched', 'רווח כפול': 'Double gap', 'זוגות': 'Pairs', 'יציאה': 'Departure', 'מ־': 'From', 'עד': 'To',
    'כל הימים': 'All days', 'מוצ״ש': 'Sat. night', 'טווח': 'Range', 'סה״כ': 'Total', 'אין נתונים': 'No data', 'אין מדידות': 'No measurements',
    'שידור חלקי': 'Partial broadcast', '✕ סגירה': '✕ Close', 'כנראה קליטה': 'probably reception',
    'מיניבוס': 'Minibus', 'מידיבוס': 'Midibus', 'אוטובוס מפרקי': 'Articulated bus', 'מפרקי': 'Articulated bus',
    'קו עירוני': 'Urban line', 'קו בינעירוני': 'Intercity line', 'קו אזורי': 'Regional line',
    // לשוניות
    'מבט כללי': 'Overview', 'יציאה מוקדמת': 'Early departures', 'דוח יציאות': 'Departure report', 'מפעילים ואשכולות': 'Operators and clusters',
    'הסדרנים והפקקים': 'Dispatchers and traffic', 'לפי אזור': 'By area', 'לפי עיר': 'By city', 'לפי תחנה': 'By stop', 'לפי קו': 'By line',
    'התקבצות': 'Bunching', 'איפה האוטובוס נעלם': 'Where buses vanish', 'חריגה מסוג הרכב': 'Wrong vehicle size', 'הנסיעות שאיחרו': 'Late trips',
    'אמינות השידורים': 'Broadcast reliability', 'תדירות שידור GPS': 'GPS broadcast frequency',
    'מהמפעיל (או האזור) הכי פחות מדויק ועד הכי מדויק': 'From the least to the most punctual operator (or area)',
    // בחירת התקופה ולוח השנה
    'יום קודם': 'Previous day', 'יום הבא': 'Next day', 'בחירת יום': 'Pick a day', 'בחירת יום ▾': 'Pick a day ▾', 'חודש קודם': 'Previous month', 'חודש הבא': 'Next month',
    'סוג יום': 'Day type', 'כל הימים בתקופה': 'All days in the period',
    'רק נסיעות שהסתיימו לפי הלו״ז — מתעדכן כל כמה דקות': 'Only trips that ended by the timetable. Updates every few minutes',
    'אפור בהיר: אין נתונים · נקודה: שידור חלקי באותו יום': 'Light gray: no data · Dot: partial broadcast that day',
    'אפשר לבחור יום אחד, את 7 או 30 הימים האחרונים יחד, או טווח תאריכים.': 'Pick one day, the last 7 or 30 days together, or a date range.',
    'טוען את נתוני התקופה…': 'Loading the period data…', 'טוען את נתוני הימים…': 'Loading the day data…', 'אין נתונים לתקופה': 'No data for the period',
    // הסיכום למעלה
    'יציאה בזמן מהמוצא': 'On-time departure from origin', 'אין מדידה בתחנת המוצא': 'No measurement at the origin stop',
    'איחור ממוצע בתחנה': 'Average delay at a stop', 'מעל 20 דקות': 'Over 20 minutes', 'נסיעות שנצפו': 'Trips observed',
    'סגול: מוקדם · ירוק: בזמן · צהוב עד אדום: איחור': 'Purple: early · Green: on time · Yellow to red: late',
    'נסיעה שלא נצפתה יכולה להיות נסיעה שלא יצאה, או אוטובוס שלא שידר.': 'An unobserved trip may be a trip that did not run, or a bus that did not broadcast.',
    'מוקדם (יותר מ-2 דק׳)': 'Early (more than 2 min)', 'בזמן (עד 5 דק׳)': 'On time (up to 5 min)', 'איחור 5–10 דק׳': 'Late 5–10 min',
    'איחור 10–20 דק׳': 'Late 10–20 min', 'איחור מעל 20 דק׳': 'Late over 20 min',
    // מבט כללי
    'התפלגות ההגעות לתחנות': 'Distribution of stop arrivals', 'כל הגעה לתחנה, לפי הפער מהלו״ז.': 'Every stop arrival, by its gap from the timetable.',
    'אחוז בזמן, יום אחרי יום': 'On-time share, day by day',
    'כמה מההגעות לתחנות היו בזמן בכל יום שנמדד. לחיצה על יום בלוח השנה למעלה פותחת אותו.': 'How many stop arrivals were on time on each measured day. Click a day in the calendar above to open it.',
    'הגעות לתחנות לפי השעה ביום': 'Stop arrivals by hour of day', 'אחוז בזמן לפי השעה ביום': 'On-time share by hour of day',
    'לפי השעה שבה האוטובוס היה אמור להגיע לתחנה: כמה הגיעו בזמן, כמה הקדימו ביותר מ-2 דקות, וכמה איחרו ביותר מ-5 דקות.': 'By the hour the bus was due at the stop: how many arrived on time, how many were more than 2 minutes early, and how many were more than 5 minutes late.',
    'לפי השעה שבה האוטובוס היה אמור להגיע לתחנה. ירוק: 80% ומעלה בזמן, צהוב: 65%–80%, כתום: 50%–65%, אדום: פחות מ-50%.': 'By the hour the bus was due at the stop. Green: 80% or more on time, yellow: 65%–80%, orange: 50%–65%, red: under 50%.',
    'נסיעות שלא נצפו, לפי השעה ביום': 'Unobserved trips by hour of day',
    'כמה מהנסיעות בלו״ז לא נראו בכלל בשידורים, לפי שעת היציאה המתוכננת. נסיעה כזו לא יצאה, או יצאה בלי שידור.': 'How many scheduled trips never showed up in the broadcasts, by planned departure hour. Such a trip did not run, or ran without broadcasting.',
    // יציאה מוקדמת
    'אוטובוסים שיצאו מהמוצא לפני הזמן': 'Buses that left the origin early',
    'נסיעות שיצאו מהתחנה הראשונה יותר מ-2 דקות לפני הזמן — הנוסע שהגיע בזמן פספס.': 'Trips that left the first stop more than 2 minutes early. A passenger who came on time missed the bus.',
    'איך זה מחושב': 'How it is calculated', 'איך זה נמדד': 'How it is measured',
    'המכשיר באוטובוס מופעל כמה דקות לפני היציאה, ולכן יש דגימות מיקום של הרכב עומד ברציף. רגע היציאה נקבע כשהרכב מתחיל לזוז לאורך המסלול.': 'The device on the bus is switched on a few minutes before departure, so there are location samples of the bus standing at the platform. The departure moment is when the bus starts moving along the route.',
    'יציאות מוקדמות, יום אחרי יום': 'Early departures, day by day',
    'מכל הנסיעות שנמדדה בהן היציאה מהמוצא, כמה יצאו מוקדם.': 'Of all trips with a measured departure from the origin, how many left early.',
    'התפלגות היציאה מהמוצא': 'Distribution of departures from the origin',
    'כל נסיעה שנמדדה בתחנת המוצא, לפי הפער בין היציאה בפועל לשעה שבלו״ז.': 'Every trip measured at the origin stop, by the gap between the actual departure and the scheduled time.',
    'לפי מפעיל': 'By operator', 'לפי אשכול': 'By cluster', 'הקווים שיוצאים מוקדם הכי הרבה': 'Lines that leave early most often',
    'כיוון של קו עם 10 יציאות שנמדדו לפחות. לחיצה על מספר הקו פותחת את הפירוט שלו.': 'Line directions with at least 10 measured departures. Click a line number to open its details.',
    'יצאו מוקדם (יותר מ-2 דק׳ לפני)': 'Left early (more than 2 min before)', 'בזמן (עד 5 דק׳ אחרי)': 'On time (up to 5 min after)',
    'אין מדידות בתחנת המוצא': 'No measurements at the origin stop', 'יציאות שנמדדו': 'Departures measured',
    'יצאו מוקדם': 'Left early', 'יצאו בזמן': 'Left on time', 'יצאו באיחור': 'Left late',
    'עד 5 דקות אחרי השעה שבלו״ז.': 'Up to 5 minutes after the scheduled time.', 'מהנסיעות שנצפו נמדדה יציאתן': 'of observed trips had their departure measured',
    'בשאר הנסיעות השידור התחיל כשהרכב כבר היה בדרך, או שהעמידה במוצא לא זוהתה בוודאות.': 'On the other trips the broadcast started when the bus was already on its way, or its stop at the origin was not identified for sure.',
    // לפי אזור
    'לפי אזור גיאוגרפי': 'By geographic area', 'כל הגעה נספרת באזור של התחנה, גם בקו בינעירוני.': 'Each arrival counts in the area of its stop, also on intercity lines.',
    'כל תחנה בארץ משויכת למרחב (לפי המוקד העירוני הקרוב אליה) ולמחוז. קו ירושלים–באר שבע נספר בירושלים על התחנות שבירושלים, ובנגב על אלה שבנגב. כך אפשר להשוות אזורים בלי להחליט למי שייך קו בינעירוני.': 'Every stop in Israel belongs to an area (by the nearest urban hub) and a district. A Jerusalem–Beersheba line counts in Jerusalem for its stops in Jerusalem, and in the Negev for those in the Negev. This way areas can be compared without deciding who an intercity line belongs to.',
    'אין נתוני אזור לימים שנבחרו (החישוב לפי אזור קיים מ-21.09.2026; ימים קודמים מתמלאים בהדרגה).': 'No area data for the selected days (calculated from 21.09.2026; earlier days are being filled in gradually).',
    'מחוז / מרחב': 'District / area', 'מהנסיעות שמוצאן באזור': 'Of trips that start in the area', 'אחוז הזוגות הצמודים בתחנות שבאזור': 'Share of bunched pairs at stops in the area',
    'הקווים שנמדדו במרחב': 'Lines measured in the area', 'שורה מודגשת היא מחוז, ומתחתיה המרחבים שבו.': 'A bold row is a district, with its areas below it.',
    '"חלק במרחב" — כמה מהקו עובר כאן. קו שפחות מ-80% ממנו עובר כאן חוצה אזורים, ומסומן באפור.': '"Share in area": how much of the line runs here. A line with less than 80% of it here crosses areas and is shown in gray.',
    'הגעות במרחב': 'Arrivals in area', 'חלק במרחב': 'Share in area', 'חוצה אזורים': 'crosses areas',
    // מחוזות ומרחבים (החלוקה של הקו הבוחן, לא שמות מ-GTFS)
    'המרכז': 'Center', 'הצפון': 'North', 'הדרום': 'South', 'יהודה ושומרון': 'Judea and Samaria',
    'ירושלים והסביבה': 'Jerusalem area', 'תל אביב וגוש דן': 'Tel Aviv and Gush Dan', 'חיפה והקריות': 'Haifa and the Krayot',
    'פתח תקווה ובקעת אונו': 'Petah Tikva and Ono Valley', 'חולון ובת ים': 'Holon and Bat Yam', 'אשדוד ואשקלון': 'Ashdod and Ashkelon',
    'נצרת והעמקים': 'Nazareth and the valleys', 'באר שבע והנגב': 'Beersheba and the Negev', 'עכו, נהריה וכרמיאל': 'Akko, Nahariya and Karmiel',
    'ראשון לציון ורחובות': 'Rishon LeZion and Rehovot', 'הרצליה ורעננה': "Herzliya and Ra'anana", 'חדרה והכרמל': 'Hadera and the Carmel',
    'מודיעין ולוד': "Modi'in and Lod", 'נתניה והשרון': 'Netanya and the Sharon', 'מעלה אדומים וגוש עציון': "Ma'ale Adumim and Gush Etzion",
    'בית שמש ומטה יהודה': 'Beit Shemesh and Mate Yehuda', 'טבריה והכנרת': 'Tiberias and the Sea of Galilee', 'צפת וקריית שמונה': 'Safed and Kiryat Shmona',
    'דימונה וערד': 'Dimona and Arad', 'אילת והערבה': 'Eilat and the Arava', 'אריאל והשומרון': 'Ariel and Samaria', 'בית שאן': "Beit She'an",
    // התקבצות
    'התקבצות אוטובוסים': 'Bus bunching', 'שני אוטובוסים של אותו קו שמגיעים יחד, ואחריהם המתנה ארוכה.': 'Two buses of the same line arriving together, followed by a long wait.',
    'לכל תחנה ולכל קו נבדקים זוגות של נסיעות עוקבות בלוח הזמנים עם הפרש מתוכנן של עד 20 דקות. "צמודים": ההפרש בפועל קטן מ-30% מהמתוכנן (או שהשני עקף את הראשון). "רווח כפול": ההפרש בפועל לפחות כפול מהמתוכנן, כלומר הנוסע חיכה פי שניים. נמדד בכל תחנה לאורך הקו, לא רק במוצא.': 'For every stop and line we check pairs of consecutive timetable trips planned up to 20 minutes apart. "Bunched": the actual gap is under 30% of the planned one (or the second bus overtook the first). "Double gap": the actual gap is at least twice the planned one, so passengers waited twice as long. Measured at every stop along the line, not only at the origin.',
    'התקבצות לפי השעה ביום': 'Bunching by hour of day',
    'אחוז הזוגות הצמודים, לפי השעה המתוכננת של הנסיעה השנייה בזוג. ירוק: מתחת ל-5% · אדום: 20% ומעלה.': 'Share of bunched pairs, by the planned hour of the second trip in the pair. Green: under 5% · Red: 20% or more.',
    'הקווים שמתקבצים הכי הרבה': 'Lines that bunch the most',
    'כיוון של קו עם 30 זוגות לפחות. לחיצה על מספר הקו פותחת את הפירוט שלו.': 'Line directions with at least 30 pairs. Click a line number to open its details.',
    'התחנות שבהן זה קורה הכי הרבה': 'Stops where it happens the most', 'דוגמאות': 'Examples', 'זוגות שהגיעו הכי צמוד יחסית למתוכנן.': 'Pairs that arrived closest together relative to the plan.',
    'זוגות שנבדקו': 'Pairs checked', 'זוגות צמודים': 'Bunched pairs', 'מרווח סביר': 'Reasonable gap', 'בין 30% לכפול מהמתוכנן.': 'Between 30% and twice the planned gap.',
    'הנסיעה השנייה הגיעה באיחור של לפחות מרווח שלם: הנוסע חיכה פי שניים מהמובטח.': 'The second trip came at least one full gap late: passengers waited twice as long as promised.',
    'ימים בלי הנתון': 'Days without this data', 'מהימים שנבחרו, ימים שחושבו לפני שנוסף מדד ההתקבצות.': 'Selected days that were calculated before bunching was added.',
    'אין נתוני התקבצות לימים שנבחרו (החישוב קיים מ-21.09.2026; ימים קודמים מתמלאים בהדרגה).': 'No bunching data for the selected days (calculated from 21.09.2026; earlier days are being filled in gradually).',
    'חיפוש מספר קו…': 'Search a line number…', 'מרווח מתוכנן': 'Planned gap', 'מרווח בפועל': 'Actual gap', 'השני הגיע קודם': 'Second came first', 'אין דוגמאות': 'No examples',
    // כרטיס התחנה (מ"איפה האוטובוס נתקע")
    'טוען את התחנה…': 'Loading the stop…', 'אין נתוני התקבצות לתחנה הזו.': 'No bunching data for this stop.', 'מה הבעיה:': 'The problem:', 'ב-': 'At', 'בימי חול': 'On weekdays',
    'צמודים, כל היום': 'Bunched, all day', 'הנוסע חיכה פי שניים מהמובטח': 'Passengers waited twice as long as promised',
    'ירוק: מתחת ל-5% צמודים · אדום: 20% ומעלה. בכחול: השעה שבחרת.': 'Green: under 5% bunched · Red: 20% or more. Blue: the hour you picked.',
    'הקווים שמתקבצים בתחנה': 'Lines that bunch at this stop', 'לכיוון': 'Towards', 'כל הפעמים שהאוטובוסים הגיעו צמודים': 'Every time the buses arrived bunched',
    'הרשימה המלאה תתווסף בעדכון הלילי הקרוב.': 'The full list will be added in the next nightly update.', 'לא נמצאו זוגות צמודים בתחנה הזו.': 'No bunched pairs found at this stop.',
    'כל השעות': 'All hours', 'שעה בלו״ז': 'Scheduled time', 'הגיעו בהפרש': 'Gap on arrival', 'השני עקף': 'Second overtook', 'פחות מדקה': 'Under a minute',
    '← חזרה למפה': '← Back to the map', '· למטה: ההתקבצות בכל הארץ': '· Below: bunching across Israel',
    // מפעילים ואשכולות
    'אותם מדדים לכל חברת אוטובוסים. לחיצה על כותרת עמודה ממיינת, לחיצה על שם המפעיל מציגה את הקווים שלו.': 'The same measures for each bus operator. Click a column header to sort, click an operator name to see its lines.',
    'אשכול הוא קבוצת קווים שיוצאת למכרז אחד ומופעלת בידי חברה אחת.': 'A cluster is a group of lines tendered together and run by one operator.',
    'אין עדיין נתוני אשכולות (הקטלוג מתעדכן בריצה הבאה)': 'No cluster data yet (the catalog updates on the next run)',
    'נסיעות בלו״ז': 'Scheduled trips', 'הגעות נמדדו': 'Arrivals measured', 'בזמן בתחנות': 'On time at stops', 'איחור ממוצע': 'Average delay', 'מעל 20 דק׳': 'Over 20 min',
    'נראו עד הסוף': 'Seen to the end', 'סינון הקווים למפעיל הזה': 'Filter the lines to this operator', 'הקווים של האשכול': "The cluster's lines",
    '"נראו עד הסוף", "רק בהתחלה": עד איפה נראה האוטובוס לאורך המסלול. פירוט — ב"איפה האוטובוס נעלם".': '"Seen to the end", "Only at the start": how far along the route the bus was seen. Details in "Where buses vanish".',
    'האשכול של כל קו לפי רשימת ClusterToLine של משרד התחבורה': "Each line's cluster is from the Ministry of Transport ClusterToLine list",
    'מתחת לשם האשכול: תת-האזורים שלו, כשיש': 'Under the cluster name: its sub-areas, if any',
    'בזמן בקווים עירוניים': 'on time on urban lines', 'בזמן בקווים אזוריים': 'on time on regional lines', 'בזמן בקווים בינעירוניים': 'on time on intercity lines',
    // הסדרנים והפקקים
    'האם הסדרנים מתחשבים בפקקים': 'Do dispatchers allow for traffic?',
    'בלוח הזמנים הרשמי לכל נסיעה יש זמן קבוע. בשעות העומס הנסיעה לוקחת יותר, ולכן סדרן שמתחשב בפקקים נותן לאוטובוס יותר זמן עד הנסיעה הבאה שלו.': 'In the official timetable each trip has a fixed time. At busy hours the trip takes longer, so a dispatcher who allows for traffic gives the bus more time before its next trip.',
    'לפי הלו״ז הרשמי': 'Official timetable', 'הזמן שהחברה נתנה עד הנסיעה הבאה': 'Time the operator gave until the next trip', 'כמה הנסיעה לקחה בפועל': 'How long the trip actually took',
    'כל החברות': 'All operators', 'בשעות השיא, כל החברות': 'Peak hours, all operators', 'בשאר היום': 'Rest of the day',
    'האוטובוס הספיק להגיע לפני הנסיעה הבאה': 'The bus made it before its next trip', 'אין מספיק נסיעות': 'Not enough trips',
    'הקווים של החברה ←': "Operator's lines →", 'האוטובוס הגיע לסוף הנסיעה לפחות דקה לפני הנסיעה הבאה שלו': 'The bus reached the end of the trip at least a minute before its next trip',
    'כל הקווים': 'All lines', 'הפס: למה יצאו באיחור': 'Bar: why trips left late', 'למה הנסיעות יצאו באיחור': 'Why trips left late', 'למה יצאו באיחור': 'Why trips left late',
    'לכל נסיעה שיצאה מהתחנה הראשונה יותר מ-3 דקות אחרי הזמן, בדקנו מה עשה אותו אוטובוס לפני כן.': 'For every trip that left the first stop more than 3 minutes late, we checked what the same bus did before.',
    'הגיע באיחור מהנסיעה הקודמת': 'Arrived late from the previous trip', 'חיכה במסוף ויצא באיחור': 'Waited at the terminal and left late', 'אין נסיעה קודמת': 'No previous trip',
    'חיכה במסוף': 'Waited at the terminal', 'נסיעה מנהלית': 'Deadhead trip',
    'מספר קו או עיר, למשל: 2 קרית מלאכי': 'Line number or city in Hebrew, e.g. 2 קרית מלאכי', 'מיון': 'Sort',
    'הכי הרבה נסיעות': 'Most trips', 'הכי פחות הספיקו': 'Fewest made it', 'הכי פחות זמן בשיא': 'Least time at peak', 'לפי מספר קו': 'By line number',
    'בפועל (דק׳)': 'Actual (min)', 'לא נמצא קו עם 5 נסיעות לפחות': 'No line with at least 5 trips found',
    'עוקבים אחרי כל אוטובוס לפי מספר הרכב, מנסיעה לנסיעה.': 'We follow each bus by its vehicle number, from trip to trip.',
    ': הזמן שלוח הזמנים הרשמי נותן לנסיעה, מהתחנה הראשונה עד האחרונה.': ': the time the official timetable gives the trip, from the first stop to the last.',
    ': הזמן מהיציאה של הנסיעה עד היציאה הבאה של אותו אוטובוס, לפי לוח הזמנים. זה הזמן שהחברה נתנה בפועל לנסיעה.': ": the time from the trip's departure to the same bus's next departure, by the timetable. This is the time the operator really gave the trip.",
    ': כמה הנסיעה לקחה, מהיציאה שנמדדה עד ההגעה לסוף.': ': how long the trip took, from the measured departure to arrival at the end.',
    ': האוטובוס הגיע לסוף לפחות דקה לפני היציאה הבאה שלו.': ': the bus reached the end at least a minute before its next departure.',
    'שעות שיא: יציאה בין 06:00 ל-09:00 או בין 15:00 ל-19:00. כשהאוטובוס יוצא שוב יותר מ-90 דקות אחרי הסוף (חניון, הפסקה), זה לא נחשב.': 'Peak hours: departures 06:00–09:00 or 15:00–19:00. When the bus leaves again more than 90 minutes after the end (depot, break), it is not counted.',
    ': נסיעה יצאה באיחור אם יצאה יותר מ-3 דקות אחרי הזמן.': ': a trip left late if it left more than 3 minutes after its time.',
    ': האוטובוס סיים את הנסיעה הקודמת שלו פחות מדקה לפני הזמן של היציאה.': ': the bus finished its previous trip less than a minute before the departure time.',
    ': הגיע לפחות דקה לפני ובכל זאת יצא באיחור.': ': arrived at least a minute early and still left late.',
    ': הנסיעה הראשונה שלו ביום, או שהגיע מהחניון.': ': its first trip of the day, or it came from the depot.',
    ': סוף הנסיעה הקודמת לא נמדד.': ': the end of the previous trip was not measured.',
    ': זמן משוער לפי המרחק, כי האוטובוס לא משדר בדרך.': ': estimated time by distance, because the bus does not broadcast on the way.',
    // איפה האוטובוס נעלם
    'עד איפה נראה כל אוטובוס לאורך המסלול. היעלמות היא קליטה גרועה, או נסיעה שלא הושלמה.': 'How far along the route each bus was seen. Vanishing means poor reception, or a trip that was not completed.',
    'משרד התחבורה סופר נסיעה כ"בוצעה" אם האוטובוס דיווח בתחנת המוצא. כאן עוקבים אחרי כל נסיעה תחנה אחרי תחנה: האם נראתה עד סוף המסלול, נעלמה באמצע הדרך, נראתה רק בהתחלה, או שידרה מיקום 5 דקות ומעלה בלי לזוז על המסלול. היעלמות יכולה להיות קליטה גרועה, נסיעה שקוצרה, או נסיעה שדווחה ולא נסעה. תחנה שבה אוטובוסים של כמה חברות נעלמים היא כנראה בעיית קליטה, לא של החברה.': 'The Ministry of Transport counts a trip as "run" if the bus reported at the origin stop. Here we follow each trip stop by stop: whether it was seen to the end of the route, vanished midway, was seen only at the start, or broadcast its location for 5 minutes or more without moving along the route. Vanishing can mean poor reception, a shortened trip, or a trip that was reported but not driven. A stop where buses of several operators vanish probably has a reception problem, not an operator one.',
    'עד הסוף': 'To the end', 'חלק מהדרך': 'Part of the way', 'רק בהתחלה': 'Only at the start', 'שודרו ולא זזו': 'Broadcast, did not move',
    'נסיעות ששודרו': 'Trips broadcast', 'עד איפה נראו': 'How far seen', 'באמצע הדרך': 'Midway', 'לא זזו': 'Did not move', 'לא שידרו בכלל': 'No broadcast at all', 'קליטה בדרך': 'Reception en route',
    'נמדדו עד שתי התחנות האחרונות של המסלול': 'Measured up to the last two stops of the route', 'נמדדו רק בשלוש התחנות הראשונות': 'Measured only at the first three stops',
    'נמדדו רק בשלוש התחנות הראשונות, או לא זזו': 'Measured only at the first three stops, or did not move',
    'נמדדו בתחילת המסלול ונעלמו באמצע': 'Measured at the start of the route and vanished midway', 'שידרו 5 דקות ומעלה בלי להתקדם על המסלול': 'Broadcast for 5 minutes or more without moving along the route',
    'נסיעות בלו״ז בלי שום שידור: לא בוצעו, או בוצעו בלי שידור': 'Scheduled trips with no broadcast at all: not run, or run without broadcasting',
    'נסיעות בלו״ז בלי שום שידור: לא בוצעו, או בוצעו בלי שידור (כל המסלול של הקווים שעוברים בעיר)': 'Scheduled trips with no broadcast at all: not run, or run without broadcasting (the whole route of lines through the city)',
    'כמה מהתחנות שבאמצע המסלול נקלטו (תחנות שהאוטובוס ודאי עבר)': 'Share of mid-route stops that were picked up (stops the bus surely passed)',
    'יצאו מהתחנה הראשונה עד 2 דק׳ לפני ועד 5 דק׳ אחרי הלו״ז': 'Left the first stop from 2 min early to 5 min late', 'הגעות לתחנות באיחור של יותר מ-20 דקות': 'Stop arrivals more than 20 minutes late',
    'עד איפה לאורך המסלול נראו הנסיעות ששודרו': 'How far along the route broadcast trips were seen',
    'נראו עד סוף המסלול': 'Seen to the end of the route', 'נעלמו באמצע הדרך': 'Vanished midway', 'נראו רק בהתחלה': 'Seen only at the start',
    'שידרו 5 דק׳ ומעלה ולא זזו': 'Broadcast 5+ min without moving', 'שידרו ולא זזו': 'Broadcast, did not move',
    'מהתחנות שבדרך נקלטו, כשהאוטובוס משדר': 'of stops en route were picked up while the bus was broadcasting',
    'מהתחנות שבדרך נקלטו (השאר: חורי GPS)': 'of stops en route were picked up (the rest: GPS gaps)',
    'מפעילים עם 20 נסיעות לפחות. "לא זזו": שידרו 5 דקות ומעלה בלי להתקדם על המסלול.': 'Operators with at least 20 trips. "Did not move": broadcast for 5 minutes or more without moving along the route.',
    'אותם ארבעה מדדים לכל כיוון של כל קו, מהקו שהכי הרבה נסיעות שלו לא נראו עד הסוף. לחיצה על מספר הקו פותחת את הפירוט שלו, תחנה אחרי תחנה.': 'The same four measures for each direction of each line, starting with the line with the most trips not seen to the end. Click a line number for its stop-by-stop details.',
    'חיפוש קו: מספר, יעד או מפעיל': 'Search a line: number, or destination/operator in Hebrew',
    'התחנות שאחריהן נסיעות נעלמות': 'Stops after which trips vanish',
    'התחנה האחרונה שבה נראה האוטובוס בנסיעות שנעלמו באמצע הדרך. כמה חברות שונות נעלמות שם: אחת, כנראה עניין של החברה; כמה, כנראה קליטה או מסוף שבו הנסיעה "מתחלפת".': 'The last stop where the bus was seen on trips that vanished midway. How many different operators vanish there: one, probably an operator issue; several, probably reception or a terminal where the trip "switches".',
    'נסיעות שנעלמו אחריה': 'Trips that vanished after it', 'אין תחנות עם 5 היעלמויות ומעלה': 'No stops with 5 or more vanished trips',
    'חורי קליטה באמצע הדרך': 'Reception gaps en route', 'עברו': 'Passed', 'נקלטו': 'Picked up',
    'תחנות שהאוטובוסים ודאי עברו בהן (נמדדו לפניהן ואחריהן) ובכל זאת פחות מ-70% מהמעברים נקלטו.': 'Stops the buses surely passed (measured before and after them) where still less than 70% of passings were picked up.',
    // חריגה מסוג הרכב
    'סוג הרכב מול מה שנקבע לקו': 'Vehicle vs. what was set for the line',
    'הרכב שהגיע בפועל מול גודל הרכב שנקבע לקו (למשל מיניבוס במקום אוטובוס).': 'The vehicle that actually came vs. the vehicle size set for the line (for example a minibus instead of a bus).',
    'לכל קו משרד התחבורה קובע גודל רכב: מיניבוס, מידיבוס, אוטובוס או אוטובוס מפרקי. הרכב שהגיע בפועל — לפי מספר הרכב בשידור ומאגר ציי הרכב של המשרד.': 'For each line the Ministry of Transport sets a vehicle size: minibus, midibus, bus or articulated bus. The vehicle that actually came is found from the vehicle number in the broadcast and the Ministry fleet database.',
    'אין עדיין נתוני רכב לתקופה הזו (מחושב מהריצה הבאה)': 'No vehicle data for this period yet (calculated from the next run)',
    'מהנסיעות הגיע רכב קטן ממה שנקבע לקו': 'of trips got a smaller vehicle than set for the line', 'רכב גדול ממה שנקבע': 'a larger vehicle than set',
    'נסיעות עם רכב מזוהה': 'Trips with an identified vehicle', 'רכב קטן יותר': 'Smaller vehicle', 'רכב גדול יותר': 'Larger vehicle',
    'כל המפעילים': 'All operators', 'הכי הרבה רכב קטן יותר': 'Most smaller vehicles', 'הכי הרבה רכב גדול יותר': 'Most larger vehicles',
    'נקבע לקו': 'Set for the line', 'הגיע בפועל (הנפוץ)': 'Actually came (most common)', 'אין קווים כאלה': 'No such lines',
    'רק קווים עם 5 נסיעות לפחות שבהן הרכב מזוהה': 'only lines with at least 5 trips with an identified vehicle',
    'רכבי קבלן ורכבים שאינם במאגר המשרד לא נספרים': 'contractor vehicles and vehicles not in the Ministry database are not counted',
    'בנתונים הישנים נשמר רק גודל הרכב הנפוץ. אין בהם פירוט נסיעות שמאפשר לחשב אחוז אוטובוסים עירוניים ובינעירוניים.': 'Older data keeps only the most common vehicle size. It has no trip breakdown to compute the share of urban and intercity buses.',
    'נקבע לקו:': 'Set for the line:', 'הגיע בפועל:': 'Actually came:',
    // לפי עיר
    'הדיוק בתחנות שבתוך העיר, מכל הקווים שעוברים בה.': 'Punctuality at stops inside the city, for all lines passing through it.',
    'חיפוש עיר או יישוב…': 'Search a city or town in Hebrew…', 'הקווים שעוברים בעיר': 'Lines through the city',
    'נסיעות בלו״ז של הקווים שעוברים בעיר שלא שידרו מיקום בכלל — לא בוצעו, או בוצעו בלי שידור': 'Scheduled trips of lines through the city that broadcast no location at all: not run, or run without broadcasting',
    'בזמן, בתחנות שבעיר': 'On time, at stops in the city', 'הגיעו מוקדם מדי': 'Arrived too early', 'איחור מעל 20 דקות': 'Over 20 minutes late',
    'לא נצפו: אי ביצוע משוער': 'Not observed: estimated missed trips', 'הדיוק של כל קו בקטע שבתוך העיר.': "Each line's punctuality on its section inside the city.",
    'אין עדיין פירוט קווים לעיר הזו ליום הזה (מחושב מהריצה הבאה)': 'No line breakdown for this city on this day yet (calculated from the next run)',
    'מסלולים בעיר': 'Routes in the city', 'הגעות בעיר': 'Arrivals in the city', 'רק הקווים של המפעיל הזה בעיר': "Only this operator's lines in the city",
    'הכי הרבה הגעות': 'Most arrivals', 'הכי לא מדייקים': 'Least punctual', 'הכי מדייקים': 'Most punctual', 'הכי הרבה לא נצפו': 'Most not observed', 'דירוג:': 'Rank:',
    '📍 העיר שלי': '📍 My city',
    // לפי קו
    'כל כיוון של כל קו בנפרד. לחיצה על קו — איפה בדרך נצבר האיחור.': 'Each direction of each line separately. Click a line to see where along the way the delay builds up.',
    'הכי הרבה יציאות מוקדמות': 'Most early departures', 'הכי הרבה נעלמו בדרך': 'Most vanished en route', 'כל האשכולות': 'All clusters',
    'חיפוש קו: מספר, יעד…': 'Search a line: number, destination in Hebrew…', '⭐ הקו שלי': '⭐ My line', 'אין נסיעות מתוכננות לחישוב': 'No planned trips to calculate',
    'מאיפה בא האיחור': 'Where the delay comes from', 'ביציאה מהמוצא, בממוצע': 'At departure from the origin, on average',
    'נצברו בדרך': 'Added on the way', 'הושלמו בדרך': 'Made up on the way', 'בסוף המסלול, בממוצע': 'At the end of the route, on average',
    'הקו כמעט לא מאחר.': 'The line is hardly ever late.', 'בדרך הקו משלים זמן: כנראה יש בלו״ז זמן עודף.': 'The line makes up time on the way: the timetable probably has slack.',
    'רוב האיחור נוצר בדרך: עומס בכביש, או לו״ז שלא מתאים לזמני הנסיעה.': 'Most of the delay builds up on the way: traffic, or a timetable that does not fit real travel times.',
    'רוב האיחור כבר ביציאה מהמוצא: זה אצל המפעיל (נהגים, אוטובוסים, נסיעה קודמת שאיחרה).': 'Most of the delay is already there at departure: it is on the operator (drivers, buses, a late previous trip).',
    'האיחור מתחלק בין היציאה מהמוצא לבין הדרך.': 'The delay is split between the departure and the way.',
    'כל נסיעה בלו״ז של הקו, אם נצפתה ומתי יצאה, עם הורדה לאקסל: בדוח היציאות ←': 'Every scheduled trip of the line, whether it was seen and when it left, with an Excel download: in the departures report →',
    'איכות הזמנים בזמן אמת': 'Real-time timestamp quality', 'דיווחים': 'Reports', 'ישנים (5 דק׳ ויותר)': 'Stale (5+ min)', 'מהעתיד (יותר מדקה)': 'From the future (1+ min)',
    'נמדד מ-30.12.2026. הנתונים יופיעו אחרי החישוב הבא.': 'Measured from 30.12.2026. The data will appear after the next run.',
    'כמה מחכים בתחנה': 'How long people wait at the stop', 'הקו תדיר, ולכן מה שחשוב הוא הרווחים בין האוטובוסים.': 'The line is frequent, so what matters is the gaps between buses.',
    'המתנה עודפת בקווים תדירים': 'Excess waiting on frequent lines', 'המתנה לפי הלו״ז': 'Scheduled wait', 'המתנה בפועל': 'Actual wait', 'המתנה עודפת': 'Excess wait',
    'בקו שמתוכנן לצאת כל 15 דקות או פחות, הנוסע מגיע לתחנה בלי להסתכל על הלו״ז. כמה הוא מחכה בממוצע תלוי ברווחים בין האוטובוסים: שני אוטובוסים יחד ואחריהם רווח ארוך מאריכים את ההמתנה, גם אם כל אחד מהם מאחר מעט. "המתנה עודפת" היא ההפרש בין ההמתנה בפועל לבין ההמתנה לפי הלו״ז. רק תחנות שנמדדו בהן 90% מהנסיעות של הקו לפחות.': 'On a line scheduled every 15 minutes or less, passengers arrive at the stop without checking the timetable. How long they wait on average depends on the gaps between buses: two buses together followed by a long gap stretch the wait, even when each is only a little late. "Excess wait" is the actual wait minus the scheduled wait. Only stops where at least 90% of the line\'s trips were measured.',
    'נסיעות שלא נצפו מול תיקופי רב-קו': 'Unseen trips vs Rav-Kav validations',
    'נסיעה שלא נצפתה יכולה להיות נסיעה שלא יצאה, או נסיעה שיצאה בלי שהמכשיר באוטובוס שידר. התיקופים של משרד התחבורה מבדילים ביניהן: לכל קו וכיוון בדקנו כמה נוסעים מתקפים בנסיעה רגילה, ובכל יום כמה נסיעות התיקופים מסבירים. זו הערכה: לא כל נוסע מתקף, והנוסעים משתנים מיום ליום. התיקופים מתפרסמים פעם בחודש.': 'An unseen trip may be a trip that never left, or one that ran while the device on the bus did not transmit. The Ministry of Transport validations tell them apart: for each line and direction we checked how many passengers validate on a normal trip, and each day how many trips the validations account for. This is an estimate: not every passenger validates, and ridership changes from day to day. Validations are published once a month.',
    'מהן נסעו לפי התיקופים: המכשיר לא שידר': 'Of these ran according to validations: the device did not transmit', 'מהן בלי תיקופים: כנראה לא יצאו': 'Of these without validations: probably did not run',
    'נסיעות בלו״ז': 'Scheduled trips', 'לא נצפו': 'Not seen', 'נסעו לפי התיקופים': 'Ran by validations', 'בלי תיקופים': 'No validations', 'הקווים עם הכי הרבה נסיעות שלא נצפו': 'Lines with the most unseen trips',
    'בלו״ז': 'Scheduled', 'מתקפים בנסיעה': 'Validations per trip', 'טוען את התיקופים…': 'Loading validations…', 'המקור: תיקופי מסלקה בתחבורה ציבורית (data.gov.il)': 'Source: public transport clearing validations (data.gov.il)',
    'שינויים שנכנסו בקו בתקופה': 'Changes to the line in this period', 'עמודה לכל יום: כמה נסיעות היו בלו״ז. בכתום: יום שבו נכנס שינוי. כדאי להשוות את הימים שלפניו ואחריו.': 'A bar for each day: how many trips were scheduled. In orange: a day a change took effect. Compare the days before and after it.',
    'הפירוט המלא של כל שינוי בהקו בזמן ←': 'Full details of each change in Line History →', 'בתקופה הזו לא נכנס שינוי בקו.': 'No change to the line took effect in this period.', 'כל השינויים בקו בהקו בזמן ←': 'All changes to the line in Line History →',
    'קו חדש': 'New line', 'הקו בוטל': 'Line cancelled', 'שינוי מסלול': 'Route change', 'שינוי קצה המסלול': 'Route end changed', 'הארכת קו': 'Line extended', 'קיצור קו': 'Line shortened',
    'שינוי תחנות': 'Stops changed', 'תחנות נוספו': 'Stops added', 'תחנות ירדו': 'Stops removed', 'שינוי לו״ז': 'Timetable change', 'שינוי תגבור': 'Extra-bus change', 'שינוי סוג הקו': 'Line type changed',
    'שינוי נגישות': 'Accessibility change', 'שינוי רציף': 'Platform change', 'החלפת מפעיל': 'Operator changed', 'שינוי יעד': 'Destination changed', 'שינוי מספר': 'Line number changed',
    'בזמן, בכל התחנות': 'On time, at all stops', 'יציאה מוקדמת מהמוצא': 'Early departure from origin',
    'ירוק: 80% ומעלה בזמן · אדום: פחות מ-50%.': 'Green: 80% or more on time · Red: under 50%.', 'האיחור הממוצע לאורך הקו': 'Average delay along the line',
    'עמודה לכל תחנה, מהמוצא (ימין) ליעד. איפה שהעמודות קופצות, שם הקו מאבד זמן.': 'One bar per stop, from the origin (left) to the destination. Where the bars jump, the line loses time.',
    'תחנה אחרי תחנה': 'Stop by stop', 'איפה שהאיחור קופץ, שם הקו מאבד זמן. איפה ש"מהמתוכנן" יורד, שם האוטובוסים נעלמים.': 'Where the delay jumps, the line loses time. Where "Of planned" drops, buses vanish.',
    'אין עדיין פירוט לתחנות ליום הזה (מחושב מהריצה הבאה)': 'No stop breakdown for this day yet (calculated from the next run)',
    'מהמתוכנן': 'Of planned', 'אין מספר מתוכנן לתחנה': 'No planned number for the stop',
    'בתחנת המוצא נמדדת היציאה, ובשאר התחנות ההגעה. יציאה נמדדת רק כשהרכב נראה עומד במוצא, ולכן שם "מהמתוכנן" נמוך יותר.': 'At the origin stop the departure is measured, at the other stops the arrival. A departure is measured only when the bus is seen standing at the origin, so "Of planned" is lower there.',
    // הנסיעות שאיחרו
    'הנסיעות שאיחרו הכי הרבה': 'The latest trips',
    'נסיעות בודדות שבאחת התחנות איחרו 20 דקות ומעלה, מהגרועה ביותר. לחיצה על נסיעה מציגה אותה תחנה אחרי תחנה: מתוכנן, בפועל והפער.': 'Single trips that were 20 minutes or more late at some stop, worst first. Click a trip to see it stop by stop: planned, actual and the gap.',
    'אין פירוט תחנות': 'no stop details', 'אין פירוט תחנות לנסיעה הזו': 'No stop details for this trip', 'אחרונה שנמדדה': 'last measured', 'הקו בדאטאבוס ↗': 'The line on DataBus ↗',
    'טוען שמות תחנות…': 'Loading stop names…',
    '"בפועל" בתחנת המוצא הוא רגע היציאה, ובשאר התחנות רגע ההגעה (דיוק של כחצי דקה). תחנות שהאוטובוס לא שידר לידן לא מופיעות.': '"Actual" at the origin stop is the departure moment, and at the other stops the arrival moment (accurate to about half a minute). Stops where the bus did not broadcast nearby are not shown.',
    // איך זה נמדד (בתחתית)
    'משווים כל אוטובוס, דקה אחרי דקה, ללוח הזמנים של אותו יום.': "We compare every bus, minute by minute, with that day's timetable.",
    'משרד התחבורה משדר כל דקה איפה נמצא כל אוטובוס בארץ ומה התחנה הבאה שלו. דאטאבוס (הסדנא לידע ציבורי) שומרים את השידורים, ואנחנו משווים כל נסיעה ללוח הזמנים של אותו יום: מתי האוטובוס היה אמור להגיע לכל תחנה, ומתי הגיע. המקורות: שידורי המיקום (SIRI), לוח הזמנים (GTFS) ורשימת האשכולות (ClusterToLine) של משרד התחבורה.': "Every minute the Ministry of Transport broadcasts where every bus in Israel is and what its next stop is. DataBus (The Public Knowledge Workshop) stores the broadcasts, and we compare each trip with that day's timetable: when the bus was due at each stop, and when it arrived. Sources: the Ministry of Transport location broadcasts (SIRI), timetable (GTFS) and cluster list (ClusterToLine).",
    'הגעה לתחנה:': 'Arrival at a stop:', 'כשהמרחק לתחנה מגיע לאפס או כשהתחנה הבאה מתחלפת. הדיוק כחצי דקה.': 'when the distance to the stop reaches zero or the next stop changes. Accurate to about half a minute.',
    'יציאה מהמוצא:': 'Departure from the origin:', 'הרגע שהאוטובוס מתחיל לזוז אחרי שעמד ברציף.': 'the moment the bus starts moving after standing at the platform.',
    'בזמן:': 'On time:', 'עד 2 דקות לפני ועד 5 דקות אחרי הלו״ז.': 'from 2 minutes early to 5 minutes late.',
    'מוקדם:': 'Early:', 'יותר מ-2 דקות לפני. כל הגעה לתחנה נספרת בנפרד.': 'more than 2 minutes early. Each stop arrival counts separately.',
    'לא נצפו:': 'Not observed:', 'נסיעות בלו״ז בלי שום שידור. אי אפשר לדעת אם לא יצאו או יצאו בלי שידור, ולכן הן מוצגות בנפרד מהדיוק.': 'scheduled trips with no broadcast at all. There is no way to know if they did not run or ran without broadcasting, so they are shown apart from punctuality.',
    'עד איפה נראה:': 'How far seen:', 'התחנה האחרונה שבה נמדדה הנסיעה. "קליטה בדרך": כמה מהתחנות שבאמצע נמדדו.': 'the last stop where the trip was measured. "Reception en route": how many mid-route stops were measured.',
    'עיר, אזור ואשכול:': 'City, area and cluster:', 'כל הגעה נספרת בעיר ובאזור של התחנה. קו שעובר בכמה ערים נמדד בכל עיר בנפרד. האשכול לפי רשימת משרד התחבורה.': 'each arrival counts in the city and area of its stop. A line through several cities is measured in each city separately. The cluster is from the Ministry of Transport list.',
    'התקבצות:': 'Bunching:', 'שני אוטובוסים עוקבים של אותו קו שהגיעו צמודים (פחות מ-30% מהמרווח המתוכנן) או ברווח כפול. נבדק רק בקווים שיוצאים לפחות כל 20 דקות.': 'two consecutive buses of the same line that arrived bunched (less than 30% of the planned gap) or with a double gap. Checked only on lines that run at least every 20 minutes.',
    'לא נספרים:': 'Not counted:', 'תקלות שידור, נסיעה רחוקה מאוד מהלו״ז שלה, וימים שבהם נצפו פחות מ-30% מהנסיעות.': 'broadcast faults, a trip very far from its timetable, and days with less than 30% of trips observed.',
    // אמינות השידורים
    'אין נתונים לימים שנבחרו': 'No data for the selected days',
    'ציון יחסי, שבו המפעיל הטוב ביותר מקבל 100: כמה שידורי מיקום מזויפים, וכמה נסיעות שודרו בשעה הלא נכונה.': 'A relative score where the best operator gets 100: how many fake location broadcasts, and how many trips were broadcast at the wrong time.',
    'חצי מהציון — זיופי GPS: שידור שהאוטובוס נמצא במקום שאין בו שום רחוב שאוטובוסים נוסעים בו (ים, שטח פתוח). חצי — נסיעות ששודרו בשעה אחרת: השידור הראשון הגיע יותר משעה אחרי שעת היציאה בלו"ז, או שהרכב המשיך לשדר על הנסיעה 4 שעות ומעלה. בכל מרכיב המפעיל הטוב ביותר מקבל 100 והגרוע ביותר 0. את המקומות המזויפים עצמם רואים במפה של': 'Half of the score is fake GPS: a broadcast placing the bus where there is no street buses drive on (sea, open land). Half is trips broadcast at another time: the first broadcast came more than an hour after the scheduled departure, or the bus kept broadcasting on the trip for 4 hours or more. In each part the best operator gets 100 and the worst 0. You can see the fake locations themselves on the map of',
    '(שכבה "זיופי GPS").': '("Fake GPS" layer).', 'זיופי GPS': 'Fake GPS', 'ציון': 'Score', 'ציון יחסי: הכי טוב 100, הכי גרוע 0': 'Relative score: best 100, worst 0',
    'זיופים ל-1,000 שידורים': 'Fakes per 1,000 broadcasts', 'נסיעות בשעה אחרת': 'Trips at another time', 'זיופים': 'Fakes',
    'הקווים עם הכי הרבה זיופי GPS': 'Lines with the most fake GPS', 'הקווים עם הכי הרבה נסיעות בשעה אחרת': 'Lines with the most trips at another time',
    'הרכבים עם הכי הרבה זיופי GPS': 'Vehicles with the most fake GPS', 'רכב שחוזר שוב ושוב — כנראה מכשיר תקול.': 'A vehicle that shows up again and again probably has a faulty device.',
    'מספר רכב': 'Vehicle number',
    // לפי תחנה
    'כל הקווים בתחנה אחת. אפשר לחפש לפי שם, עיר או המספר שעל השלט.': 'All lines at one stop. Search by name, city or the number on the sign.',
    'טוען את רשימת התחנות…': 'Loading the stop list…', 'שם תחנה, עיר או מק״ט — למשל: הרצל ראשון לציון': 'Stop name or city in Hebrew, or stop code, e.g. הרצל ראשון לציון',
    'בחרו תחנה כדי לראות את כל הקווים שעוברים בה': 'Pick a stop to see all the lines that pass through it', 'לא נמצאה תחנה כזו': 'No such stop found',
    'טוען את נתוני התחנות…': 'Loading the stop data…', 'מההגעות היו בזמן': 'of arrivals were on time', 'הגיעו מוקדם מדי (יותר מ-2 דק׳)': 'Arrived too early (more than 2 min)',
    'מפת התחנה': 'Stop map', 'אחוז ההגעות המוקדמות לכל תחנה נשמר מהימים שמעובדים מ-24.11.2026.': 'The share of early arrivals at each stop is kept from days processed from 24.11.2026.',
    // דוח יציאות
    'דוח יציאות מתחנת המוצא': 'Origin departure report', 'כמה נסיעות יצאו מהמוצא בזמן, מוקדם או באיחור — כמו דוח הביצוע של המשרד.': 'How many trips left the origin on time, early or late, like the Ministry performance report.',
    'מספר קו, למשל 261': 'Line number, e.g. 261', 'לא נמצא קו כזה בתקופה שנבחרה': 'No such line in the selected period',
    '🖨 הדפסה': '🖨 Print', '⬇ הורדה לאקסל (CSV)': '⬇ Download for Excel (CSV)',
    'איך זה נמדד, ומה ההבדל מהדוח של המשרד': 'How it is measured, and how it differs from the Ministry report',
    ': כל הנסיעות של הקו בלוח הזמנים (GTFS) של אותו יום.': ": all trips of the line in that day's timetable (GTFS).",
    ': נסיעות ששידרו מיקום (SIRI) ונמדדו לאורך המסלול.': ': trips that broadcast a location (SIRI) and were measured along the route.',
    ': לא נמצא להן שידור. המשרד סופר אותן כ"לא בוצעו"; כאן אי אפשר להבחין בין נסיעה שלא יצאה לנסיעה שיצאה בלי שידור, ולכן השם הוא "לא נצפו".': ': no broadcast was found for them. The Ministry counts them as "not run"; here a trip that did not leave cannot be told apart from one that left without broadcasting, so they are called "not observed".',
    'יציאה נמדדה': 'Departure measured', ': הרכב נראה עומד בתחנת המוצא ואז מתחיל לזוז.': ': the bus is seen standing at the origin stop and then starts moving.',
    ': עד 2 דקות לפני השעה שבלו״ז ועד 5 דקות אחריה.': ': from 2 minutes before the scheduled time to 5 minutes after it.',
    ': יותר מ-2 דקות לפני.': ': more than 2 minutes before.', ': יותר מ-5 דקות אחרי.': ': more than 5 minutes after.',
    'השידורים נשמרים פעם בדקה, ולכן רגע היציאה מדויק בערך לדקה. נסיעה שהשידור שלה התחיל כשהרכב כבר היה בדרך נספרת כ"נצפתה" בלי מדידת יציאה.': 'Broadcasts are saved once a minute, so the departure moment is accurate to about a minute. A trip whose broadcast started when the bus was already on its way counts as "observed" without a departure measurement.',
    'המספרים דומים לדוח המשרד אבל לא זהים לו: המשרד מקבל מהמפעילים דיווח מלא, וכאן הכל מהשידורים הציבוריים.': 'The numbers are close to the Ministry report but not the same: the Ministry gets full reports from the operators, while here everything comes from the public broadcasts.',
    'כיוון של קו שלא נצפתה בו אף נסיעה באותו יום לא נכנס לפירוט לפי קו, ולכן הסכום של הקווים קצת נמוך מהשורה של המפעיל.': 'A line direction with no observed trip that day is left out of the per-line breakdown, so the sum of the lines is a bit below the operator row.',
    'הרכב נראה עומד במוצא ואז זז': 'The bus was seen standing at the origin and then moved', 'נסיעות בלו״ז בלי שום שידור': 'Scheduled trips with no broadcast at all',
    'הרכב שידר, אבל לא נראה עומד במוצא לפני היציאה': 'The bus broadcast, but was not seen standing at the origin before departure',
    'דוח היציאות של הקו': "The line's departure report", 'הקווים של המפעיל': "The operator's lines",
    'קו = כל הכיוונים והחלופות שלו (לפי המק״ט). לחיצה על מספר הקו פותחת את הדוח שלו: לפי כיוון, לפי שעה ולפי נסיעה.': 'A line means all its directions and variants (by makat). Click a line number to open its report: by direction, by hour and by trip.',
    'לחיצה על מפעיל מציגה את הקווים שלו. אפשר גם לבחור אשכול או לחפש מספר קו.': 'Click an operator to see its lines. You can also pick a cluster or search for a line number.',
    'הקו לא נמדד בתקופה שנבחרה.': 'The line was not measured in the selected period.', 'חזרה לרשימה': 'Back to the list', '✕ לכל הקווים': '✕ All lines',
    'לפי כיוון': 'By direction', 'מדד הדיוק של הכיוון': "This direction's punctuality", 'טוען את הנסיעות…': 'Loading the trips…',
    'לפי שעה ולפי נסיעה': 'By hour and by trip',
    'הפירוט לפי שעה ולפי נסיעה נשמר מהימים שמעובדים מ-24.11.2026. הסיכום למעלה — מכל הימים בתקופה.': 'The breakdown by hour and by trip is kept from days processed from 24.11.2026. The summary above covers all days in the period.',
    'לפי שעת היציאה בלו״ז': 'By scheduled departure hour', 'נצפו, יציאה לא נמדדה': 'Observed, departure not measured',
    'יצאו הכי מאוחר': 'Left latest', 'אין נסיעות שיצאו יותר מ-5 דק׳ באיחור': 'No trips left more than 5 min late',
    'אין נסיעות שיצאו יותר מ-2 דק׳ לפני הזמן': 'No trips left more than 2 min early', 'כל הנסיעות נצפו': 'All trips were observed', 'יצאה': 'Left'
  };

  var N = '([\\d,]+)', PC = '(\\d+%)', D1 = '([+\\-\u2212]?[\\d.,]+|—)';
  var R = function (s) { return new RegExp('^' + s + '$'); };
  var UIP = [
    [/^נוסע שמגיע לתחנה בזמן אקראי מחכה בממוצע ([\d.,]+) דק׳, לעומת ([\d.,]+) דק׳ לפי הלו״ז\.$/, 'A passenger arriving at a random time waits $1 min on average, against $2 min by the timetable.'],
    [/^([\d,]+) כיווני קווים תדירים$/, '$1 frequent line directions'],
    [/^\u2060(.+)$/, function (m, a) { return O(a); }],   // שם מפעיל מסומן (opTxt ב-bus/app.js)
    [/^נסיעות לא נצפו \(([\d.,]+%) מהנסיעות בלו״ז\)$/, 'trips not seen ($1 of scheduled trips)'],
    [/^בלי ימים שבהם חסרו אצלנו נתוני זמן אמת: (.+)$/, 'excluding days when our real-time data was missing: $1'],
    [/^כל דקה משרד התחבורה מחזיר את המיקום האחרון של כל אוטובוס ואת השעה שבה הוא נשלח\. "ישן": המיקום נשלח לפני 5 דקות ויותר, כלומר המכשיר באוטובוס לא שלח מיקום חדש\. "מהעתיד": השעה במכשיר מקדימה ביותר מדקה\. כל דקה שמיקום ישן חוזר נספרת שוב\. בכל המפעילים: ([\d.]+%) ישנים, ([\d.]+%) מהעתיד\.$/, 'Every minute the Ministry of Transport returns the last position of each bus and the time it was sent. "Stale": the position was sent 5 or more minutes earlier, so the device on the bus did not send a new one. "From the future": the device clock is more than a minute ahead. Each minute a stale position repeats is counted again. All operators: $1 stale, $2 from the future.'],
    [/^([\d,]+) נסיעות בלו״ז$/, '$1 scheduled trips'],
    [/^([\d.,]+%) מהנסיעות יצאו מהמוצא באיחור, ו-([\d.,]+%) מההגעות לתחנות היו באיחור \(יותר מ-5 דקות\)\.$/, '$1 of trips left the origin late, and $2 of stop arrivals were late (more than 5 minutes).'],
    // יחידות
    [/^\u200e?([+\-\u2212]?[\d.,]+|—) דק[׳']$/, function (m, v) { return v === '—' ? '—' : v + ' min'; }],
    [/^(\d+)׳$/, '$1′'], [/^בטא (\S+)$/, 'Beta $1'],
    [/^(\d+) ימים$/, '$1 days'], [/^(\d+) שנ[׳']$/, '$1 s'],
    [R(N + ' מתוך ' + N), '$1 of $2'], [R('מתוך ' + N + ' בלו[״"]ז'), 'of $1 scheduled'],
    [R(N + ' מתוך ' + N + ' ימים'), '$1 of $2 days'],
    [R(N + ' הגעות'), '$1 arrivals'], [R(N + ' מסלולים'), '$1 routes'], [R(N + ' זוגות'), '$1 pairs'], [R(N + ' פעמים'), '$1 times'],
    [R(N + ' אשכולות'), '$1 clusters'], [R(N + ' נסיעות ·'), '$1 trips ·'], [R(N + ' נסיעות באיחור'), '$1 late trips'],
    [R(N + ' נסיעות נצפו'), '$1 trips observed'], [R(N + ' נסיעות ששודרו'), '$1 trips broadcast'],
    // אחוזים עם תווית
    [R(PC + ' בזמן'), '$1 on time'], [R(PC + ' מוקדם'), '$1 early'], [R(PC + ' באיחור'), '$1 late'], [R(PC + ' לא נצפו'), '$1 not observed'],
    [R(PC + ' צמודים'), '$1 bunched'], [R(PC + ' יצאו מוקדם'), '$1 left early'], [R(PC + ' נראו עד הסוף'), '$1 seen to the end'],
    [R(PC + ' רכב שונה מהנקבע'), '$1 different vehicle'], [R(PC + ' מעל 20 דק[׳\']'), '$1 over 20 min'], [R(PC + ' מעל 10 דק[׳\']'), '$1 over 10 min'],
    [R('(\\d+%)–(\\d+%) בזמן'), '$1–$2 on time'], [R('(\\d+)% מההגעות לתחנות היו בזמן'), '$1% of stop arrivals were on time'],
    [R(PC + ' עד \u200e?([+\\-\u2212]?[\\d.,]+)'), '$1 within $2'],
    // שמות עם מספר או אחוז: "חיכה במסוף ויצא באיחור: 3 (75%)", "עד הסוף 35%"
    [/^(.+): ([\d,]+)(?: \((\d+%)\))?$/, function (m, a, n, p) { var x = P(a); return x === a ? m : x + ': ' + n + (p ? ' (' + p + ')' : ''); }],
    [/^(.+) (\d+%)$/, function (m, a, p) { var x = P(a); return x === a ? m : x + ' ' + p; }],
    [/^(.+) ·$/, function (m, a) { return P(a) + ' ·'; }],
    [/^· (.+)$/, function (m, a) { return '· ' + P(a); }],
    // תאריכים ותקופה
    [/^(\S+) (\d{4})$/, function (m, a, y) { return MONTHS[a] ? MONTHS[a] + ' ' + y : m; }],
    [/^היום \(עד (\d+:\d+)\)$/, 'Today (until $1)'],
    [/^רק (.+)$/, function (m, a) { return DT[a] ? 'Only ' + DT[a] : m; }],
    [/^רק (.+) מתוך התקופה$/, function (m, a) { return DT[a] ? 'Only ' + DT[a] + ' in the period' : m; }],
    [/^חלקי — נסיעות שהסתיימו עד (\d+:\d+)$/, 'partial: trips that ended by $1'],
    [/^כל הימים בטווח יחד, עד (\d+) ימים, מ-(.+) ואילך\. אפשר לבחור רק ימי חול, רק שישי או רק מוצאי שבת\.$/, function (m, n, d) { return 'All days in the range together, up to ' + n + ' days, from ' + P(d) + ' on. You can pick only weekdays, only Fridays or only Saturday nights.'; }],
    [/^(\d+) הימים האחרונים יחד\. אפשר לבחור רק ימי חול, רק שישי או רק מוצאי שבת\.$/, 'The last $1 days together. You can pick only weekdays, only Fridays or only Saturday nights.'],
    [/^מעודכן (\d+\.\d+) בשעה (\d+:\d+)$/, 'Updated $1 at $2'],
    [/^הנתונים לא נטענו \((.*)\)$/, 'The data did not load ($1)'],
    // הסיכום למעלה
    [/^(?:(.+)\. )?([\d,]+) הגעות לתחנות\. "בזמן" פירושו עד 2 דקות לפני הלו[״"]ז ועד 5 דקות אחריו\.$/, function (m, t, n) { return (t ? TT(t) + '. ' : '') + n + ' stop arrivals. "On time" means from 2 minutes early to 5 minutes late.'; }],
    [/^בזמן, אם סופרים גם את הנסיעות שלא נצפו כלל \((\d+%) מהנסיעות בלו[״"]ז\) כנסיעות שלא הגיעו בזמן\.$/, 'on time, if trips never observed ($1 of scheduled trips) are counted as not on time.'],
    [/^חציון \u200e?([+\-\u2212]?[\d.,]+) דק[׳']$/, 'Median $1 min'], [/^ב-(\d+%) מההגעות עד \u200e?([+\-\u2212]?[\d.,]+) דק[׳']$/, '$1 of arrivals within $2 min'],
    [/^ועוד ([\d,]+) תגבורים$/, 'plus $1 extra trips'],
    [R(N + ' נסיעות נצפו מתוך ' + N), '$1 of $2 trips observed'], [R(N + ' מתוך ' + N + ' נסיעות בלו[״"]ז'), '$1 of $2 scheduled trips'],
    [/^(\d\d:\d\d)–(\d\d:\d\d)$/, '$1–$2'],
    // לשונית מבט כללי: רכב (vehicleDetails)
    [/^לפי מספר הרכב ששודר ומאגר ציי הרכב של משרד התחבורה(?:, מתאריך (.+?))?\. נספר לפי נסיעות\.$/, function (m, d) { return 'By the broadcast vehicle number and the Ministry of Transport fleet database' + (d ? ', dated ' + d : '') + '. Counted by trips.'; }],
    [/^(.+) מתוך ([\d,]+) נסיעות\.$/, function (m, a, n) { var ok = true, out = a.split(' · ').map(function (x) { var y = /^(.+) ב-([\d,]+)$/.exec(x); if (!y) ok = false; return y ? veh(y[1]) + ': ' + y[2] : x; }); return ok ? out.join(' · ') + ', of ' + n + ' trips.' : m; }],
    [/^([^.]+)\.$/, function (m, a) { var p = a.split(' / '); if (!p.every(function (x) { return /^(מיניבוס|מידיבוס|אוטובוס|מפרקי)/.test(x); })) return m; return p.map(veh).join(' / ') + '.'; }],
    [/^(מיניבוס|מידיבוס|אוטובוס|מפרקי)( .+)?$/, function (m) { return veh(m); }],
    [R(N + ' נסיעות נוספות הן מנתונים ישנים בלי הפירוט הזה\\.'), '$1 more trips are from older data without this breakdown.'],
    // לוח השנה
    // מסלול "תחנה-עיר ← תחנה-עיר" (ובטבלאות: "מסלול · מפעיל · אשכול")
    [/^([^·]+) ← ([^·]+)$/, function (m) { return m.split(' ← ').map(K).join(' → '); }],
    [/^([^·]+ ← [^·]+) · ([^·]+)$/, function (m, r, a) { return r.split(' ← ').map(K).join(' → ') + ' · ' + KO(a); }],
    [/^אשכול ([^·]+) · מק[״"]ט (\d+) · ([^·]+)$/, function (m, c, n, d) { return 'Cluster ' + K(c) + ' · Makat ' + n + ' · ' + P(d); }],
    [/^([^·]+ ← [^·]+) · ([^·]+) · ([^·]+)$/, function (m, r, a, c) { return r.split(' ← ').map(K).join(' → ') + ' · ' + KO(a) + ' · ' + K(c); }],
    // הסדרנים והפקקים
    [/^החישוב מתחיל מהימים שמעובדים מ-([\d.]+)\.$/, 'This calculation starts with days processed from $1.'],
    [/^(\d+%) מהנסיעות שיצאו באיחור הגיעו בנסיעה מנהלית ממקום אחר\.(?: ב-([\d,]+) מהן לוח הזמנים לא השאיר מספיק זמן לדרך\.)?$/, function (m, p, n) { return p + ' of late departures came on a deadhead trip from elsewhere.' + (n ? ' In ' + n + ' of them the timetable left too little time for the drive.' : ''); }],
    [/^([\d,]+) יצאו באיחור \((\d+%|—)\), בממוצע \u200e?(-?[\d.,]+|—) דק[׳']\. מאלה שהגיעו באיחור מהנסיעה הקודמת, (\d+%|—) — כי גם הנסיעה הקודמת יצאה באיחור\.$/, '$1 left late ($2), $3 min on average. Of those that arrived late from the previous trip, $4 did because the previous trip also left late.'],
    [/^מהנסיעה הקודמת (\d+%|—)$/, 'previous trip $1'], [/^במסוף (\d+%|—)$/, 'at terminal $1'], [/^בלי קודמת (\d+%|—)$/, 'no previous $1'],
    [/^לפי ([\d,]+) ימים\.(?: לימים שלפני ([\d.]+) אין את החישוב הזה\.)?$/, function (m, n, d) { return 'Based on ' + n + ' days.' + (d ? ' Days before ' + d + ' do not have this calculation.' : ''); }],
    [/^הקווים של ([^·]+)$/, function (m, a) { return O(a) + ' lines'; }],
    [/^([\d,]+) כיווני קו עם 5 נסיעות לפחות\.$/, '$1 line directions with at least 5 trips.'],
    [/^עוד ([\d,]+) ←$/, '$1 more →'],
    // טבלאות: כותרת ממוינת "הגעות נמדדו ▼"
    [/^(.+) ([▼▲])$/, function (m, a, s) { var x = P(a); return x === a ? m : x + ' ' + s; }],
    [/^הצגת כל ([\d,]+) הקווים$/, 'Show all $1 lines'], [/^הצגת כל ([\d,]+) הערים$/, 'Show all $1 cities'],
    [/^הצגת עוד ([\d,]+) מתוך ([\d,]+)$/, 'Show $1 more of $2'],
    [/^מוצגים 80 מתוך ([\d,]+)$/, 'Showing 80 of $1'],
    [/^מוצג(?:ים|ות) ([\d,]+) מתוך ([\d,]+) — כול[םן] בקובץ להורדה\.$/, 'Showing $1 of $2. All are in the download file.'],
    // איפה האוטובוס נעלם
    [/^([\d,]+) מסלולים עם 10 נסיעות ששודרו לפחות \(כיוון וחלופה נספרים בנפרד\)$/, '$1 routes with at least 10 broadcast trips (directions and variants count separately)'],
    [/^הנתון הזה מחושב מהריצה של ([\d.]+) ואילך\. (ליום הזה|לתקופה הזו) אין אותו עדיין\.$/, function (m, d, w) { return 'This is calculated from the run of ' + d + ' on. ' + (w === 'ליום הזה' ? 'This day' : 'This period') + ' does not have it yet.'; }],
    [/^נסיעות בלו[״"]ז שלא שידרו בכלל \((\d+%|—)\)$/, 'scheduled trips with no broadcast at all ($1)'],
    // אשכולות
    [/^(.+) ועוד$/, function (m, a) { return O(a) + ' and more'; }],
    [/^איחור ממוצע \u200e?([+\-\u2212]?[\d.,]+|—) דק[׳']$/, function (m, v) { return 'Average delay ' + v + (v === '—' ? '' : ' min'); }],
    [/^אשכול ([^·]+)$/, function (m, a) { return 'Cluster ' + K(a); }],
    // חריגה מסוג הרכב
    [/^נסיעות שבהן גם הרכב וגם סוג הקו ידועים \((\d+%|—) מהנסיעות שנצפו\)$/, 'trips where both the vehicle and the line type are known ($1 of observed trips)'],
    [/^([\d,]+) מסלולים של ([^·]+)$/, function (m, n, a) { return n + ' ' + O(a) + ' routes'; }],
    // לפי עיר
    [/^כל ההגעות לתחנות שבתחומי (.+), וכל הנסיעות של הקווים שעוברים בה$/, function (m, c) { return 'All arrivals at stops within ' + K(c) + ', and all trips of lines through it'; }],
    [/^(\d+%) מהנסיעות לא נצפו \(לא בוצעו, או בלי שידור\)\. נספרות לאורך כל המסלול, לא רק בקטע שבעיר\.$/, '$1 of trips were not observed (not run, or no broadcast). Counted along the whole route, not only on the section in the city.'],
    [/^הקווים שעוברים ב([^·]+)$/, function (m, c) { return 'Lines through ' + K(c); }],
    [/^המפעילים ב([^·]+)$/, function (m, c) { return 'Operators in ' + K(c); }],
    [/^([\d,]+) מסלולים ב(.+?)(?: של (.+?))? \(כיוון וחלופה נספרים בנפרד\)$/, function (m, n, c, a) { return n + ' routes in ' + K(c) + (a ? ' of ' + O(a) : '') + ' (directions and variants count separately)'; }],
    [/^([\d,]+) מסלולים(?: של (.+?))?(?: באשכול (.+?))? \(כיוון וחלופה נספרים בנפרד\)$/, function (m, n, a, c) { return n + ' routes' + (a ? ' of ' + O(a) : '') + (c ? ' in cluster ' + K(c) : '') + ' (directions and variants count separately)'; }],
    [/^בדירוג רק קווים עם לפחות ([\d,]+) נסיעות בלו[״"]ז$/, 'ranking only lines with at least $1 scheduled trips'],
    [/^בדירוג רק קווים עם לפחות ([\d,]+) הגעות שנמדדו בעיר$/, 'ranking only lines with at least $1 arrivals measured in the city'],
    [/^בדירוג רק קווים עם לפחות ([\d,]+) נסיעות ששודרו$/, 'ranking only lines with at least $1 broadcast trips'],
    [/^בדירוג רק קווים עם לפחות ([\d,]+) נסיעות שנצפו$/, 'ranking only lines with at least $1 observed trips'],
    [/^([\d,]+) יישובים עם 50 הגעות לפחות\.$/, '$1 towns with at least 50 arrivals.'],
    [/^([\d,]+) מתוך ([\d,]+) נסיעות לא שידרו מיקום בכלל$/, '$1 of $2 trips broadcast no location at all'],
    // לפי קו
    [/^([\d,]+) מתוך ([\d,]+) נסיעות מתוכננות לא נצפו$/, '$1 of $2 planned trips not observed'],
    [/^כיוון (.+)$/, function (m, a) { return /[\u0590-\u05FF]/.test(a) ? m : 'Direction ' + a; }],
    [/^חלופה (.+)$/, function (m, a) { return /[\u0590-\u05FF]/.test(a) ? m : 'Variant ' + a; }],
    [/^נסיעות נצפו מתוך ([\d,]+)$/, 'trips observed out of $1'],
    [/^([\d,]+) הגעות נמדדו מתוך ([\d,]+) נסיעות מתוכננות שעוברות בתחנה$/, '$1 arrivals measured of $2 planned trips through the stop'],
    // הנסיעות שאיחרו
    [/^\+([\d,]+) דק[׳'] לכל היותר$/, '+$1 min at most'],
    [/^יציאה מתוכננת (\d\d:\d\d)$/, 'Planned departure $1'],
    [/^האיחור הגדול נמדד ב([^·]+)$/, function (m, s) { return 'Largest delay at ' + K(s); }],
    [/^\(שם בוחרים את הכיוון ואת הנסיעה של (\d\d:\d\d)\)$/, '(pick the direction and the $1 trip there)'],
    [/^אין נסיעות עם איחור מעל 20 דקות(?: אצל (.+?))?(?: באשכול (.+?))?$/, function (m, a, c) { return 'No trips more than 20 minutes late' + (a ? ' at ' + O(a) : '') + (c ? ' in cluster ' + K(c) : ''); }],
    // יציאה מוקדמת
    [/^([\d,]+) מתוך ([\d,]+) נסיעות שנמדדה בהן היציאה מהמוצא עזבו יותר מ-2 דקות לפני השעה שבלו[״"]ז\.$/, '$1 of $2 trips with a measured origin departure left more than 2 minutes before the scheduled time.'],
    [/^(\d+%|—) מהנסיעות יצאו מהמוצא באיחור של יותר מ-20 דקות\.$/, '$1 of trips left the origin more than 20 minutes late.'],
    // לפי אזור
    [/^מחוז ([^·]+)$/, function (m, a) { return K(a) + ' district'; }],
    [/^([\d,]+) מסלולים עם (\d+) הגעות לפחות$/, '$1 routes with at least $2 arrivals'],
    [/^([\d,]+) מהם חוצי-אזור$/, '$1 of them cross areas'],
    // התקבצות
    [/^הגיעו צמודים לאוטובוס הקודם של אותו קו\.(.*)$/, function (m, r) { return 'arrived bunched with the previous bus of the same line.' + stopRest(r); }],
    [/^מהאוטובוסים הגיעו לתחנה צמודים לאוטובוס הקודם של אותו קו\.(.*)$/, function (m, r) { return 'of buses arrived at the stop bunched with the previous bus of the same line.' + stopRest(r); }],
    [/^התחנה שבחרת במפה: ([^·]+)$/, function (m, s) { return 'The stop you picked on the map: ' + (s === 'תחנה' ? 'stop' : K(s)); }],
    [/^צמודים ב-(\d\d:\d\d)$/, 'Bunched at $1'],
    [/^([\d,]+) מתוך ([\d,]+) זוגות(?: בשעה הזו)?$/, function (m, a, b) { return a + ' of ' + b + ' pairs' + (/בשעה הזו$/.test(m) ? ' in this hour' : ''); }],
    [/^([\d,]+) מתוך ([\d,]+) זוגות של נסיעות עוקבות \(עד 20 דקות בלו[״"]ז\) הגיעו לתחנה בהפרש של פחות מ-30% מהמתוכנן, או בסדר הפוך\.$/, '$1 of $2 pairs of consecutive trips (up to 20 minutes apart in the timetable) reached the stop less than 30% of the planned gap apart, or in reverse order.'],
    [/^הגיע בפועל ב-(\d\d:\d\d)$/, 'Actually arrived at $1'],
    [/^\(במקום (\d+)\)$/, '(instead of $1)'],
    [/^(\d\d:\d\d) ו-(\d\d:\d\d)$/, '$1 and $2'],
    [/^([\d,]+) מסלולים עם 30 זוגות לפחות(, מוצגים 50 הראשונים)?$/, function (m, n, s) { return n + ' routes with at least 30 pairs' + (s ? ', showing the first 50' : ''); }],
    // אמינות השידורים
    [/^הציון הגבוה ביותר: (\d+)$/, 'Highest score: $1'], [/^הציון הנמוך ביותר: (\d+)$/, 'Lowest score: $1'],
    // לפי תחנה
    [/^ועוד (הרבה|[\d,]+) תחנות — אפשר להוסיף לחיפוש את העיר או את שם הרחוב השני$/, function (m, n) { return (n === 'הרבה' ? 'Many' : n) + ' more stops. You can add the city or the cross street to the search'; }],
    [/^רציפים נוספים באותו שם:$/, 'Other platforms with the same name:'],
    [/^לא נמדדו הגעות בתחנה הזו (ביום הזה|בתקופה הזו)\.$/, function (m, w) { return 'No arrivals were measured at this stop ' + (w === 'ביום הזה' ? 'on this day' : 'in this period') + '.'; }],
    [/^הגעות נמדדו(?: מתוך ([\d,]+) בלו[״"]ז \((\d+%)\))?$/, function (m, a, p) { return 'Arrivals measured' + (a ? ' of ' + a + ' scheduled (' + p + ')' : ''); }],
    [/^קווים · ([\d,]+) כיווני נסיעה$/, 'lines · $1 directions'],
    [/^"מהמתוכנן": כמה מהנסיעות שבלו[״"]ז נמדדו בתחנה\.(.*)$/, function (m, r) { var b = '"Of planned": how many scheduled trips were measured at the stop.'; r = r.trim(); if (!r) return b; var x = P(r); return x === r ? m : b + ' ' + x; }],
    [/^אחוז ההגעות המוקדמות: לפי ([\d,]+) מתוך ([\d,]+) ימים \(מ-([\d.]+)\)\.$/, 'The share of early arrivals is based on $1 of $2 days (from $3).'],
    [/^([\d,]+) הגעות נמדדו מתוך ([\d,]+) נסיעות בלו[״"]ז שעוברות בתחנה$/, '$1 arrivals measured of $2 scheduled trips through the stop'],
    // דוח יציאות
    [/^מק[״"]ט (\S+)$/, 'Makat $1'],
    [/^([\d,]+) מתוך ([\d,]+) יציאות שנמדדו$/, '$1 of $2 measured departures'],
    [/^([\d,]+) נסיעות בלו[״"]ז\.(?: לפי ([\d,]+) מתוך ([\d,]+) ימים \(הפירוט נשמר מ-([\d.]+)\)\.)?$/, function (m, n, a, b, d) { return n + ' scheduled trips.' + (a ? ' Based on ' + a + ' of ' + b + ' days (breakdown kept from ' + d + ').' : ''); }],
    [/^הנסיעות שלא נצפו \(([\d,]+)\)$/, 'Trips not observed ($1)']
  ];
  I.add({ UI: UI, UIP: UIP });
  /* i18n.js שומר את המפתחות אחרי key() (״ → ", ׳ → ') אבל מחפש את הטקסט כמו שהוא, ולכן מפתח עם ״ או ׳
     (לו״ז, דק׳, מק״ט, א׳…ש׳) לא נמצא. עד שזה יתוקן במנוע: גם הגרסה עם ״ ו-׳ */
  var keys = Object.keys(I.UI);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (!/["']/.test(k)) continue;
    var v = I.UI[k], a = k.replace(/"/g, '״').replace(/'/g, '׳');
    if (!Object.prototype.hasOwnProperty.call(I.UI, a)) I.UI[a] = v;
    // מפתח שהיה במקור עם " או ' אמיתיים (למשל ציטוט "בזמן") — גם בלי ההחלפה
  }
  for (var u in UI) { var q = u.replace(/\s+/g, ' ').trim(); if (!Object.prototype.hasOwnProperty.call(I.UI, q)) I.UI[q] = UI[u]; }
})(window.KBI18N);
