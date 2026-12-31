/* איפה האוטובוס נתקע באנגלית (i18n/i18n.js, bus-speed/index.html). המפתח: הטקסט בעברית בדיוק כמו שמוצג
   ב-bus-speed/app.js (רווחים מכווצים). טקסט עם מספרים, שעות, תאריכים — תבנית ב-UIP. שמות תחנות, יישובים ויעדים —
   רק מ-GTFS (I.part); שם בלי תרגום נשאר בעברית (K). טקסט חדש או שהשתנה ב-bus-speed/app.js — להוסיף כאן.
   בנוסף (רק באנגלית): תוויות של optgroup, הודעות alert() וקובץ האקסל עוברים דרך המילון. */
(function (I) {
  if (!I) return;
  var P = function (s) { return I.part(s); };
  var O = function (s) { return I.op ? I.op(s) : I.part(s); };
  var K = function (s) { var x = I.part(s); return x !== s ? x : '\u2068' + s + '\u2069'; };
  var KO = function (a) { var o = O(a); return o && o !== a ? o : K(a); };
  var HE = /[\u0590-\u05FF]/;
  var KMH = 'קמ[״"]ש', MIN = "דק[׳']";
  var DIRS = { 'צפון': 'north', 'צפון-מזרח': 'northeast', 'מזרח': 'east', 'דרום-מזרח': 'southeast', 'דרום': 'south',
    'דרום-מערב': 'southwest', 'מערב': 'west', 'צפון-מערב': 'northwest' };
  var DAYS = { 'ראשון': 'Sunday', 'שני': 'Monday', 'שלישי': 'Tuesday', 'רביעי': 'Wednesday', 'חמישי': 'Thursday', 'שישי': 'Friday', 'שבת': 'Saturday' };
  var WD = { 'א': 'Sun', 'ב': 'Mon', 'ג': 'Tue', 'ד': 'Wed', 'ה': 'Thu', 'ו': 'Fri', 'ש': 'Sat' };
  var MONTHS = { 'ינואר': 'January', 'פברואר': 'February', 'מרץ': 'March', 'אפריל': 'April', 'מאי': 'May', 'יוני': 'June', 'יולי': 'July',
    'אוגוסט': 'August', 'ספטמבר': 'September', 'אוקטובר': 'October', 'נובמבר': 'November', 'דצמבר': 'December' };
  // dayName: "ראשון 21.12" · dayShort: "א׳ 21.12" · ylabel: אחד מהם, או "3 הימים שנבחרו"
  function day(s) {
    s = String(s).trim();
    var m = /^(ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת) (\d+\.\d+)$/.exec(s);
    if (m) return DAYS[m[1]] + ' ' + m[2];
    m = /^([אבגדהוש])[׳'] (\d+\.\d+)$/.exec(s);
    if (m) return WD[m[1]] + ' ' + m[2];
    m = /^(\d+) הימים שנבחרו$/.exec(s);
    if (m) return 'the ' + m[1] + ' selected days';
    return K(s);
  }
  var Day = function (s) { var x = day(s); return x.charAt(0).toUpperCase() + x.slice(1); };
  // "יום א׳" (בחירת היום בעומס בתחנה)
  var WDL = { 'יום א׳': 'Sunday', 'יום ב׳': 'Monday', 'יום ג׳': 'Tuesday', 'יום ד׳': 'Wednesday', 'יום ה׳': 'Thursday', 'שישי': 'Friday' };
  var wdl = function (s) { return WDL[s] || WDL[String(s).replace(/'/g, '׳')] || day(s); };
  var lower = function (s) { return s && /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; };

  var UI = {
    // index.html
    'לדף הבית של הקו הבוחן': 'To the HaKav HaBochen home page', 'חיפוש יישוב…': 'Search for a town…', 'חיפוש יישוב': 'Search for a town',
    'כלים': 'Tools', 'מפה — מהירות לפי שעה': 'Map: speed by hour', 'מהירות': 'Speed', 'שכבות — מהירות והתקבצות': 'Layers: speed and bunching',
    'שכבות': 'Layers', 'המקום שנבחר — כל השעות': 'The selected place: all hours', 'מקום': 'Place', 'השוואת יישובים': 'Compare towns',
    'יישובים': 'Towns', 'מקרא': 'Legend', 'הורדת סיכום לאקסל': 'Download a summary to Excel', 'אקסל': 'Excel', 'על הנתונים': 'About the data',
    'מידע': 'Info', 'לוח צד': 'Side panel', 'סגירת הלוח': 'Close the panel',
    'סוג היום': 'Day type', 'א׳–ה׳': 'Sun–Thu', "א'–ה'": 'Sun–Thu', 'ממוצע ימי החול בחודש האחרון': 'Weekday average for the last month',
    'ממוצע ימי שישי בחודש האחרון': 'Friday average for the last month', 'לפי יום': 'By day',
    'יום אחד או כמה ימים — מול הממוצע החודשי': 'One or more days, against the monthly average',
    'מה מציגים': 'What to show', 'המהירות הממוצעת בשעה שנבחרה': 'The average speed at the selected hour', 'האטה': 'Slowdown',
    'כמה לאט יותר מהשעות המהירות של היום (06:00–21:00) באותו מקום': 'How much slower than the fastest hours of the day (06:00–21:00) at the same place',
    'שעה': 'Hour', 'הפעלה — המפה עוברת שעה אחרי שעה': 'Play: the map moves hour by hour',
    "כל קטע צבוע הוא כ-100 מ' של רחוב בכיוון נסיעה אחד (בצד ימין של הכביש). לחיצה עליו מציגה את כל שעות היום.": 'Each colored segment is about 100 m of street in one direction of travel (on the right side of the road). Click it to see every hour of the day.',
    'מפה': 'Map', 'ניווט במפה': 'Map navigation', 'הגדלה': 'Zoom in', 'הקטנה': 'Zoom out', 'תצוגה ארצית': 'National view',
    'המיקום שלי': 'My location', 'צפון': 'North', 'צ': 'N', 'זום': 'Zoom', 'תקופה': 'Period',
    'מקורות: מיקומי האוטובוסים (SIRI) של משרד התחבורה דרך דאטאבוס, הסדנא לידע ציבורי · מספר התושבים: רשות האוכלוסין וההגירה (data.gov.il) ·': 'Sources: bus locations (SIRI) from the Ministry of Transport via DataBus, the Public Knowledge Workshop · Residents: Population and Immigration Authority (data.gov.il) ·',
    '© תורמי': '©', 'קמ״ש': 'km/h', 'קמ"ש': 'km/h',
    // הודעות בשורת המצב
    'התקרבו למפה כדי לראות כל רחוב': 'Zoom in to see every street', 'התקרבו עוד קצת': 'Zoom in a little more',
    'לא התקבל מיקום': 'Could not get your location', 'הנתונים עוד לא מוכנים': 'The data is not ready yet',
    // תוויות במפה
    'לחיצה — כל שעות היום והקווים': 'Click: every hour of the day and the lines', 'לחיצה — כל שעות היום': 'Click: every hour of the day',
    'לחיצה — השעות העמוסות והמעבר כולו': 'Click: the busy hours and the whole stretch', 'לחיצה — איפה האוטובוס היה באמת': 'Click: where the bus really was',
    'מסלול מזויף — אוטובוס אחד': 'Fake route: one bus', 'המיקום האמיתי': 'The real location', 'תחנה': 'Stop',
    // התקבצות בתחנה
    'התקבצות לפי שעה': 'Bunching by hour', 'מעט נסיעות': 'Few trips', 'כל היום, ימי חול': 'All day, weekdays', 'זוגות שנבדקו': 'Pairs checked',
    'אחוז האוטובוסים שהגיעו צמוד לקודם (פחות מ-30% מהמרווח שבלו"ז).': 'Share of buses that arrived right behind the previous one (less than 30% of the scheduled gap).',
    'הקווים שהגיעו כאן צמודים — כל קו לעצמו': 'Lines that arrived bunched here, each line on its own', 'לכיוון': 'Towards', 'צמודים': 'Bunched',
    'הפירוט המלא ←': 'Full details →',
    // עומס בתחנה
    'אין כאן מספיק נתונים כדי לדעת אם התור מאט את התנועה': 'Not enough data here to tell whether the queue slows traffic',
    'התחנה עצמה מעכבת': 'The stop itself causes delays', '— כשיש בה תור, האוטובוסים לפניה איטיים יותר': '— when there is a queue, buses before it are slower',
    'התחנה מעכבת מעט': 'The stop causes some delay', '— רק בחלק מהשעות': '— only at some hours',
    'העיכוב כאן מהכביש, לא מהתחנה': 'The delay here comes from the road, not the stop', '— המהירות כמעט זהה גם כשיש בה תור': '— the speed is almost the same even with a queue',
    'יום:': 'Day:', 'ממוצע ימי החול': 'Weekday average', 'יום בשבוע': 'Day of the week', 'תאריך': 'Date',
    'הבחירה משנה רק את גרף התור. המהירות היא תמיד ממוצע ימי החול.': 'This choice changes only the queue chart. The speed is always the weekday average.',
    'אוטובוסים בממוצע': 'Buses on average', 'רציפים בתחנה': 'Bays at the stop', 'כל הפרטים — לפי שעה ⤢': 'All details by hour ⤢',
    'תור בתחנה לפי שעה': 'Queue at the stop by hour', 'אילו קווים עומדים כאן יחד': 'Which lines stand here together',
    'שני קווים שעמדו בתחנה באותה דקה — כמה פעמים ביום בממוצע': 'Two lines at the stop in the same minute: how many times a day on average',
    'עם קו': 'With line', 'פעמים ביום': 'Times a day', 'בעיקר ב-': 'Mostly at', 'הקווים בתחנה': 'Lines at the stop',
    'מתוך הזמן שהקו עמד בתחנה — כמה היה בזמן תור': 'Of the time the line stood at the stop, how much was during a queue', 'בתור': 'In a queue',
    'עומס בתחנה — כל הפרטים': 'Stop crowding: all details', '· המהירות והקווים — ממוצע כל ימי החול': 'Speed and lines: average of all weekdays',
    "מהירות ב-300 מ' לפני התחנה": 'Speed in the 300 m before the stop', 'עמודות — כשיש תור · קו — כשהתחנה פנויה': 'Bars: with a queue · Line: when the stop is free',
    'זמן עם תור': 'Time with a queue', 'מהירות כשהתחנה פנויה': 'Speed when the stop is free', 'מהירות כשיש תור': 'Speed with a queue', 'הפרש': 'Difference',
    'המהירות כשיש תור לעומת כשהתחנה פנויה. במינוס — לאט יותר כשיש תור': 'Speed with a queue compared to when the stop is free. Negative: slower with a queue',
    'הפרש במינוס — האוטובוסים לאטיים יותר כשיש תור.': 'A negative difference means buses are slower with a queue.',
    // זיופי GPS
    'מיקום מזויף': 'Fake location', 'מפעיל': 'Operator', 'מספר רכב': 'Vehicle number', 'הנסיעה של': 'Trip at',
    'איפה הוא היה באמת': 'Where it really was', 'המרחק מהמיקום האמיתי': 'Distance from the real location',
    'אי אפשר לנסוע ככה — השידורים האלה לא נכנסים למהירויות': 'No bus can travel like that. These broadcasts are left out of the speeds',
    'ירוק במפה — המיקום האמיתי, כחול — המסלול המזויף.': 'On the map, green is the real location and blue is the fake route.',
    'דוח אמינות השידורים ב״כל ידע״ ←': 'Signal reliability report in Kol Yeda →',
    // שכבות
    'מהירות האוטובוסים': 'Bus speed', 'הצבע לאורך הכביש — כמה מהר נוסעים בכל קטע': 'Color along the road: how fast buses go on each segment',
    'התקבצות בתחנות': 'Bunching at stops', 'תחנות שבהן אוטובוסים מגיעים צמודים': 'Stops where buses arrive bunched',
    'עומס בתחנות': 'Crowding at stops', 'תחנות שבהן עומדים 3 אוטובוסים ומעלה': 'Stops where 3 or more buses stand', 'זיופי GPS': 'GPS fakes',
    'מיקומים מזויפים, בלי כביש בסביבה': 'Fake locations, with no road nearby',
    'מהירות והתקבצות יחד: איפה שהאוטובוס גם איטי וגם מתקבץ — שם נתיב לתחבורה ציבורית יעזור הכי הרבה.': 'Speed and bunching together: where buses are both slow and bunched, a bus lane will help the most.',
    // סיכום התצוגה
    'אין נתונים בתחום המפה': 'No data in the map area', 'מקטעים עם נתונים': 'Segments with data', 'מהירות ממוצעת': 'Average speed',
    'מתחת ל-12 קמ"ש': 'Under 12 km/h',
    'כל עיגול הוא יישוב. הצבע מראה את המהירות, והגודל את מספר התושבים. התקרבו כדי לראות כל רחוב.': 'Each circle is a town. The color shows the speed, and the size the number of residents. Zoom in to see every street.',
    'כל עיגול הוא יישוב. הצבע מראה את ההאטה, והגודל את מספר התושבים. התקרבו כדי לראות כל רחוב.': 'Each circle is a town. The color shows the slowdown, and the size the number of residents. Zoom in to see every street.',
    'כל עיגול הוא יישוב. הצבע מראה את המהירות, והגודל את מספר התושבים.': 'Each circle is a town. The color shows the speed, and the size the number of residents.',
    'כל עיגול הוא יישוב. הצבע מראה את ההאטה, והגודל את מספר התושבים.': 'Each circle is a town. The color shows the slowdown, and the size the number of residents.',
    // המקום שנבחר
    'לחצו על קו במפה (בזום קרוב) כדי לראות את המהירות שם בכל שעות היום.': 'Click a line on the map (zoomed in) to see the speed there at every hour of the day.',
    'מהירות לפי שעה': 'Speed by hour', 'השעה האיטית ביותר': 'Slowest hour', 'מהירות רגילה ביום': 'Normal daytime speed',
    'ממוצע 3 השעות המהירות בין 06:00 ל-21:00': 'Average of the 3 fastest hours between 06:00 and 21:00', 'מדידות (28 יום)': 'Measurements (28 days)',
    'במפות Google': 'On Google Maps', 'מעט נתונים': 'Little data', 'הכי איטי ביום': 'Slowest in the day',
    'כל פס הוא קטע; המסומן — הקטע שנבחר. משמאל לימין בכיוון הנסיעה.': 'Each bar is a segment; the marked one is the selected segment. Left to right in the direction of travel.',
    'אין כאן מספיק נסיעות כדי לדעת מה השעות העמוסות': 'Not enough trips here to tell the busy hours',
    'אין כאן שעה עמוסה במיוחד': 'No especially busy hour here', '— המהירות כמעט זהה כל היום': '— the speed is almost the same all day',
    'השעות העמוסות:': 'Busy hours:', '— בלי איטיות חריגה לעומת הממוצע': '— no unusual slowness compared to the average',
    // לוח השנה
    'השבוע האחרון (7 ימים)': 'Last week (7 days)', 'מ־': 'From', 'עד': 'To', 'חודש קודם': 'Previous month', 'חודש הבא': 'Next month',
    // יישובים
    'מעל 200 אלף': 'Over 200k', '100–200 אלף': '100k–200k', '50–100 אלף': '50k–100k', '20–50 אלף': '20k–50k', 'עד 20 אלף': 'Up to 20k',
    'תושבים:': 'Residents:', 'השוואה בין יישובים בגודל דומה, בימים א׳–ה׳. לחיצה על כותרת ממיינת.': 'Compare towns of similar size, Sunday to Thursday. Click a header to sort.',
    'מספר התושבים: רשות האוכלוסין וההגירה,': 'Residents: Population and Immigration Authority,', 'יישוב': 'Town', 'תושבים': 'Residents', 'שעת שיא': 'Peak hour',
    'מהירות בשעה שנבחרה': 'Speed at the selected hour', 'כמה לאט יותר בשעת השיא': 'How much slower at the peak hour',
    'השעה האיטית ביותר בין 06:00 ל-20:00': 'The slowest hour between 06:00 and 20:00',
    '"האטה": כמה לאט יותר בשעת השיא, לעומת השעות המהירות של היום (06:00–21:00). "שעת שיא": השעה האיטית ביותר בין 06:00 ל-20:00.': '"Slowdown": how much slower at the peak hour, compared to the fastest hours of the day (06:00–21:00). "Peak hour": the slowest hour between 06:00 and 20:00.',
    'לא נמצא יישוב': 'No town found', '📍 העיר שלי': '📍 My city',
    // מקרא
    'האטה — כמה לאט יותר מהשעות המהירות של היום (06:00–21:00) באותו מקום': 'Slowdown: how much slower than the fastest hours of the day (06:00–21:00) at the same place',
    'מעט נסיעות בשעה הזו': 'Few trips at this hour', 'התקבצות בתחנה — אוטובוסים שהגיעו צמודים': 'Bunching at the stop: buses that arrived bunched',
    'עומס בתחנה — חלק מהזמן שעמדו בה 3 אוטובוסים או יותר': 'Stop crowding: share of the time with 3 or more buses at it',
    'כמעט בלי אוטובוסים בשעה הזו': 'Almost no buses at this hour', 'עיגול גדול יותר — יותר אוטובוסים בתחנה בממוצע': 'A bigger circle means more buses at the stop on average',
    'מיקום מזויף בשעה שנבחרה — לחיצה מראה איפה האוטובוס היה באמת': 'A fake location at the selected hour. Click to see where the bus really was',
    // על הנתונים
    'מהירות האוטובוסים בכל קטע רחוב, כולל עצירות בתחנות וברמזורים.': 'Bus speed on every street segment, including stops at bus stops and traffic lights.',
    'כל דקה משדר כל אוטובוס בנסיעה את המיקום והמהירות שלו. דאטאבוס של הסדנא לידע ציבורי שומר את השידורים, ומהם מחושבת המהירות הממוצעת בכל קטע, בכל כיוון ובכל שעה. זו לא מהירות הרכבים הפרטיים. ככל שהמספר נמוך יותר, האוטובוס נתקע שם יותר.': 'Every minute, each bus on a trip broadcasts its location and speed. DataBus of the Public Knowledge Workshop keeps the broadcasts, and from them we calculate the average speed on each segment, in each direction and at each hour. This is not the speed of private cars. The lower the number, the more the bus gets stuck there.',
    'שעה עם פחות מ-5 דגימות במקום מסוים לא מוצגת.': 'An hour with fewer than 5 samples at a place is not shown.',
    'מספר התושבים בכל יישוב (להשוואת היישובים): רשות האוכלוסין וההגירה, דרך': 'Residents of each town (for comparing towns): Population and Immigration Authority, via',
    // אקסל
    'קובץ עם שלושה גיליונות: היישובים לפי שעה, כל הקטעים שבתחום המפה כרגע, והמקום שנבחר.': 'A file with three sheets: towns by hour, all segments in the current map area, and the selected place.',
    'הורדה (xlsx)': 'Download (xlsx)', 'רחובות ביישוב': 'Streets in a town',
    'כל הקטעים שיש בהם מספיק נתונים (לפחות 6 שעות ביום): רחוב, כיוון, המהירות בכל שעה בא׳–ה׳ ובשישי, וממוצע.': 'All segments with enough data (at least 6 hours a day): street, direction, the speed at each hour on Sun–Thu and on Friday, and the average.',
    'להקליד או לבחור': 'Type or pick', 'רחוב (לא חובה — ריק = כל הרחובות)': 'Street (optional; empty = all streets)', 'שעות': 'Hours',
    'מ-': 'From', 'עד': 'to', 'מכין…': 'Preparing…', 'בחרו יישוב': 'Pick a town', 'אין נתונים ליישוב': 'No data for this town',
    // הכותרות של הלוח
    'המקום שנבחר': 'Selected place',
    'הימים שבחרתם מול הממוצע החודשי.': 'The days you picked, against the monthly average.', 'ממוצע ימי שישי בחודש האחרון.': 'Friday average for the last month.',
    'ממוצע ימי החול בחודש האחרון.': 'Weekday average for the last month.',
    // קובץ האקסל (כותרות וגיליונות)
    'רחוב': 'Street', 'כיוון': 'Direction', 'רוחב': 'Latitude', 'אורך': 'Longitude', 'דגימות': 'Samples', 'סוג יום': 'Day type',
    'האטה (%)': 'Slowdown (%)', 'מהירות בשעת השיא': 'Speed at peak hour', 'בלי עומס (קמ"ש)': 'Free-flow (km/h)',
    'ממוצע א׳–ה׳ (קמ"ש)': 'Sun–Thu average (km/h)', 'ממוצע שישי (קמ"ש)': 'Friday average (km/h)',
    'קטעים': 'Segments', 'קטעים במפה': 'Segments on the map', 'מקום נבחר': 'Selected place', 'כל יום בנפרד': 'Each day', 'תאריך': 'Date',
    'לפי הימים שנבחרו בלוח, וכשנבחרו כמה ימים — גם גיליון עם כל יום בנפרד.': 'By the days picked in the calendar; with several days, also a sheet for each day.',
    'גם הממוצע של הימים שנבחרו בלוח.': 'Also the average of the days picked in the calendar.'
  };
  for (var d in DIRS) UI[d] = DIRS[d].charAt(0).toUpperCase() + DIRS[d].slice(1);
  UI['צפון'] = 'North';
  for (var w in WDL) UI[w] = WDL[w];

  var CTL = {
    'הימים שבחרתם מול הממוצע החודשי.': 'The days you picked, against the monthly average.', 'ממוצע ימי שישי בחודש האחרון.': 'Friday average for the last month.',
    'ממוצע ימי החול בחודש האחרון.': 'Weekday average for the last month.',
    'האטה: כמה לאט יותר מהממוצע באותה שעה.': 'Slowdown: how much slower than the average at the same hour.',
    'האטה: כמה לאט יותר מהשעות המהירות של היום (06:00–21:00) באותו מקום.': 'Slowdown: how much slower than the fastest hours of the day (06:00–21:00) at the same place.'
  };
  var UIP = [
    // הסבר מתחת לבחירת היום
    [/^(הימים שבחרתם מול הממוצע החודשי\.|ממוצע ימי שישי בחודש האחרון\.|ממוצע ימי החול בחודש האחרון\.) (האטה: .+)$/, function (m, a, b) { return CTL[a] && CTL[b] ? CTL[a] + ' ' + CTL[b] : m; }],
    // מהירויות
    [new RegExp('^(\\d+(?:\\.\\d+)?) ' + KMH + '$'), '$1 km/h'],
    [new RegExp('^עד (\\d+) ' + KMH + '$'), 'Up to $1 km/h'], [new RegExp('^מעל (\\d+) ' + KMH + '$'), 'Over $1 km/h'],
    [new RegExp('^(\\d+)–(\\d+) ' + KMH + '$'), '$1–$2 km/h'],
    [/^עד (\d+)% לאט יותר$/, 'Up to $1% slower'], [/^מעל (\d+)%$/, 'Over $1%'],
    [/^פחות מ-(\d+)%$/, 'Under $1%'], [/^(\d+)% ומעלה$/, '$1% or more'],
    [/^(\d+)% מהזמן$/, '$1% of the time'], [/^(\d[\d,]*) תושבים$/, '$1 residents'],
    [new RegExp('^עד (\\d+(?:\\.\\d+)?) ק[״"]מ$'), 'Up to $1 km'],
    // תווית על קטע: "לכיוון צפון" ו"[יום, ]08:00: 25 קמ"ש · בממוצע 30"
    [/^לכיוון (\S+)$/, function (m, d) { return DIRS[d] ? 'Heading ' + DIRS[d] : m; }],
    [new RegExp('^(?:(.+?), )?(\\d\\d:\\d\\d): (?:(\\d+(?:\\.\\d+)?) ' + KMH + '|(מעט נסיעות))(?: · בממוצע (\\d+(?:\\.\\d+)?))?(?: · (\\d+)% לאט יותר מהשעות המהירות)?$'),
      function (m, y, h, v, few, avg, sl) {
        return (y ? Day(y) + ', ' : '') + h + ': ' + (few ? 'few trips' : v + ' km/h') + (avg ? ' · average ' + avg : '') + (sl ? ' · ' + sl + '% slower than the fastest hours' : '');
      }],
    // התקבצות בתחנה
    [/^(\d\d:\d\d): (\d+)% מהאוטובוסים הגיעו צמודים \((\d[\d,]*) מתוך (\d[\d,]*)\)$/, '$1: $2% of buses arrived bunched ($3 of $4)'],
    [/^(\d\d:\d\d): מעט נסיעות$/, '$1: few trips'],
    [/^(\d\d:\d\d) · (\d+)% \((\d[\d,]*) מתוך (\d[\d,]*)\)$/, '$1 · $2% ($3 of $4)'],
    [/^(\d+)% צמודים · (\d+)% מרווח כפול$/, '$1% bunched · $2% double gap'],
    [/^"מרווח כפול" — הנוסעים חיכו פי 2 מהמתוכנן\.(?: (\d+) ימי חול אחרונים\.)?$/, function (m, n) { return '"Double gap": passengers waited twice as long as planned.' + (n ? ' Last ' + n + ' weekdays.' : ''); }],
    // עומס בתחנה
    [/^(\d\d:\d\d): כמעט בלי אוטובוסים$/, '$1: almost no buses'],
    [/^(\d\d:\d\d): ב-(\d+)% מהזמן עמדו בתחנה 3 אוטובוסים או יותר$/, '$1: 3 or more buses stood at the stop $2% of the time'],
    [/^תור בתחנה ב-(\d\d:\d\d)$/, 'Queue at the stop at $1'],
    [/^באיזה חלק מהזמן עמדו בתחנה (3 אוטובוסים או יותר|3\+ אוטובוסים)(?: · (.+))?$/, function (m, a, d) { return 'Share of the time with 3 or more buses at the stop' + (d ? ' · ' + wdl(d) : ''); }],
    [/^"תור" — 3 אוטובוסים או יותר בתחנה באותה דקה\. נספרים רק קווים שעוצרים בתחנה, בכיוון שלה\.(?: (\d+) ימי חול אחרונים\.)?$/, function (m, n) { return '"Queue": 3 or more buses at the stop in the same minute. Only lines that stop there, in its direction, are counted.' + (n ? ' Last ' + n + ' weekdays.' : ''); }],
    [/^(\d+) ימי חול אחרונים\.$/, 'Last $1 weekdays.'],
    [/^· (\d+) · עומס בתחנה$/, '· $1 · Stop crowding'],
    [/^(יום [אבגדה]׳|שישי) (\d+\.\d+)$/, function (m, d, t) { return WDL[d] + ' ' + t; }],
    // "ליעד" ליד מספר הקו — רק כשיש לשם תרגום
    [/^ל(.+)$/, function (m, x) { var y = P(x); return y !== x ? 'to ' + y : m; }],
    // זיופי GPS
    [/^קו (\S+) \((.+?)\) · (\d\d:\d\d(?:–\d\d:\d\d)?)(?:, (.+))?$/, function (m, l, a, t, d) { return 'Line ' + l + ' (' + KO(a) + ') · ' + t + (d ? ', ' + Day(d) : ''); }],
    [/^אין זיופי GPS ב-(\d\d:\d\d) בימים שנבחרו$/, 'No GPS fakes at $1 on the selected days'],
    [/^· (.+?), (\d\d:\d\d(?:–\d\d:\d\d)?)$/, function (m, d, t) { return '· ' + Day(d) + ', ' + t; }],
    [new RegExp('^אוטובוס אחד שידר מיקום שהוא לא היה בו(?: — (\\d+) שידורים(?: במשך (\\d+) דקות)?, ואז חזר למקום האמיתי|(, ומיד חזר למקום האמיתי))$'),
      function (m, n, mins, now) { return 'One bus broadcast a location where it was not' + (now ? ', and returned to its real location right away' : ': ' + n + ' broadcasts' + (mins ? ' over ' + mins + ' minutes' : '') + ', then it returned to its real location'); }],
    // סיכום התצוגה
    [/^בתחום המפה, (\d\d:\d\d)$/, 'In the map area, $1'],
    // אקסל — הימים שנבחרו בלוח (טווח, ממוצע, יום בשבוע)
    [/^((?:\d\d:\d\d )?\(?\d+\.\d+–\d+\.\d+), (\d+) ימים(\)?)$/, '$1, $2 days$3'],
    [/^ממוצע (.+) \(קמ"ש\)$/, function (m, x) { var y = P(x); return y !== x || !HE.test(x) ? 'Average ' + y + ' (km/h)' : m; }],
    [/^([אבגדהוש])׳ (\d+\.\d+)$/, function (m, d, t) { return { 'א': 'Sun', 'ב': 'Mon', 'ג': 'Tue', 'ד': 'Wed', 'ה': 'Thu', 'ו': 'Fri', 'ש': 'Sat' }[d] + ' ' + t; }],
    // המעבר כולו
    [new RegExp('^המעבר כולו ברחוב לכיוון (\\S+) — (\\d+(?:\\.\\d+)?) ק[״"]מ$'), function (m, d, k) { return DIRS[d] ? 'The whole stretch heading ' + DIRS[d] + ': ' + k + ' km' : m; }],
    [new RegExp('^(?:(\\d\\d:\\d\\d) · )?(\\d+(?:\\.\\d+)?) ' + KMH + ' · (\\d+) ' + MIN + '$'), function (m, h, v, n) { return (h ? h + ' · ' : '') + v + ' km/h · ' + n + ' min'; }],
    [new RegExp('^(\\d\\d:\\d\\d) · (\\d+(?:\\.\\d+)?) ' + KMH + '$'), '$1 · $2 km/h'],
    // אתמול מול הממוצע (odd)
    [/^(.+): מעט נסיעות כאן — אי אפשר לדעת$/, function (m, y) { return Day(y) + ': few trips here, so we cannot tell'; }],
    [/^(.+): יום רגיל$/, function (m, y) { return Day(y) + ': a normal day'; }],
    [/^(.+): איטי מהרגיל$/, function (m, y) { return Day(y) + ': slower than usual'; }],
    [/^(\d\d:\d\d) — (\d+) במקום (\d+)$/, '$1 — $2 instead of $3'],
    [/^(.+): כמה לאט יותר מהממוצע החודשי באותה שעה$/, function (m, y) { return Day(y) + ': how much slower than the monthly average at the same hour'; }],
    // הערה מתחת לגרפים של המקום שנבחר
    [/^(?:העמודות — (.+); הקו הדק — הממוצע החודשי\.|(הקו הדק בכל גרף הוא הכיוון השני\.)|(אין כאן מספיק נתונים לכיוון השני\.)) המהירות כוללת עצירות בתחנות וברמזורים\.$/,
      function (m, y, o, n) { return (y ? 'Bars: ' + day(y) + '; thin line: the monthly average.' : o ? 'The thin line in each chart is the other direction.' : 'Not enough data here for the other direction.') + ' The speed includes stops at bus stops and traffic lights.'; }],
    // לוח השנה
    [/^(ינואר|פברואר|מרץ|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר) (\d{4})$/, function (m, a, y) { return MONTHS[a] + ' ' + y; }],
    [/^(ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת) (\d+\.\d+)$/, function (m, a, d) { return DAYS[a] + ' ' + d; }],
    [/^([אבגדהוש])[׳'] (\d+\.\d+)$/, function (m, a, d) { return WD[a] + ' ' + d; }],
    [/^(.+?)\. אפשר לסמן כמה ימים\. אפור: אין נתונים \(שבת, או לפני (.+)\)\.$/, function (m, a, d) {
      var x = /^(\d+) ימים — מוצג הממוצע שלהם$/.exec(a);
      return (x ? x[1] + ' days, showing their average' : Day(a)) + '. You can mark several days. Gray: no data (Saturday, or before ' + day(d) + ').';
    }],
    // יישובים
    [/^מיון לפי (.+)$/, function (m, a) { var x = P(a); return x === a && HE.test(a) ? m : 'Sort by ' + lower(x); }],
    // על הנתונים
    [/^התקופה: (\d+) ימי חול(?: ו-(\d+) ימי שישי)? מ-28 הימים האחרונים\. חגים וימים חריגים לא נספרים\. מתעדכן כל לילה\.$/, function (m, n, f) { return 'The period: ' + n + ' weekdays' + (f ? ' and ' + f + ' Fridays' : '') + ' from the last 28 days. Holidays and unusual days are not counted. Updated every night.'; }],
    // הודעות (alert)
    [/^לא מצאתי את היישוב "(.+)" — בחרו מהרשימה$/, function (m, a) { return 'Could not find the town "' + P(a) + '". Pick one from the list'; }],
    [/^אין קטעים ברחוב "(.+)" ב(.+)$/, function (m, s, c) { return 'No segments on "' + s + '" in ' + P(c); }],
    [/^ההורדה נכשלה: (.+)$/, function (m, e) { return 'Download failed: ' + P(e); }],
    // אקסל: "08:00 א׳–ה׳", "08:00 (שישי)"
    [/^(\d\d:\d\d) (א׳–ה׳|שישי)$/, function (m, h, d) { return h + ' ' + (d === 'שישי' ? 'Friday' : 'Sun–Thu'); }],
    [/^(\d\d:\d\d) \((א׳–ה׳|שישי)\)$/, function (m, h, d) { return h + ' (' + (d === 'שישי' ? 'Friday' : 'Sun–Thu') + ')'; }]
  ];
  I.add({ UI: UI, UIP: UIP });
  if (!I.en) return;

  /* תוויות של optgroup — המנוע לא מתרגם את התכונה label */
  function og(root) {
    if (!root || !root.querySelectorAll) return;
    var l = root.querySelectorAll('optgroup[label]');
    for (var i = 0; i < l.length; i++) { var t = I.tr(l[i].getAttribute('label')); if (t) l[i].setAttribute('label', t.trim()); }
  }
  new MutationObserver(function (ms) { ms.forEach(function (m) { for (var i = 0; i < m.addedNodes.length; i++) og(m.addedNodes[i].parentNode || m.addedNodes[i]); }); })
    .observe(document.documentElement, { childList: true, subtree: true });
  /* alert() של הכלי (אקסל) */
  var al = window.alert;
  window.alert = function (s) { return al.call(window, P(String(s))); };
  /* קובץ האקסל באנגלית: כותרות, ערכים בעברית שיש להם תרגום (כיוון, יישוב, סוג יום), שמות הגיליונות והקובץ, משמאל לימין */
  var cell = function (v) { return typeof v === 'string' && HE.test(v) ? P(v) : v; };
  function wrap(X) {
    if (!X || !X.utils || X.__kbEn) return;
    X.__kbEn = 1;
    var aoa = X.utils.aoa_to_sheet, app = X.utils.book_append_sheet, wf = X.writeFile;
    X.utils.aoa_to_sheet = function (rows) { var a = [].slice.call(arguments); a[0] = (rows || []).map(function (r) { return (r || []).map(cell); }); return aoa.apply(this, a); };
    X.utils.book_append_sheet = function (wb, ws, nm) { if (ws) ws['!views'] = [{ RTL: false }]; return app.call(this, wb, ws, cell(nm)); };
    X.writeFile = function (wb, fn) {
      var a = [].slice.call(arguments), m = /^מהירות-האוטובוסים(?:-(.+))?\.xlsx$/.exec(fn || '');
      if (m) a[1] = 'bus-speed' + (m[1] ? '-' + m[1].split('-').map(P).join('-') : '') + '.xlsx';
      return wf.apply(this, a);
    };
  }
  try {
    var X0 = window.XLSX;
    Object.defineProperty(window, 'XLSX', { configurable: true, get: function () { if (X0) wrap(X0); return X0; }, set: function (v) { X0 = v; } });
    if (X0) wrap(X0);
  } catch (e) { /* בלי עטיפה — האקסל בעברית */ }

  /* עברית שנשארת בפריסה משמאל לימין */
  I.css(
    'html[data-kb-lang="en"] #bar{padding-left:214px}' +
    // בטלפון: הכפתור "חזרה" קטן יותר, והמתג על המפה בצד שמאל (ליד הצפון)
    '@media (max-width:760px){html[data-kb-lang="en"] #bar{padding-left:158px}html[data-kb-lang="en"] .kb-home{font-size:10.5px !important;padding:9px 9px !important;left:8px !important}' +
    'html[data-kb-lang="en"] .brand h1{font-size:12px;line-height:1.05}html[data-kb-lang="en"] #bar .kb-lang.kb-lang-in{right:auto;left:62px}}' +
    // החיפוש: הזכוכית משמאל
    'html[data-kb-lang="en"] .search input{padding:0 12px 0 38px}html[data-kb-lang="en"] .search .si{right:auto;left:12px}' +
    // טבלאות: טקסט לשמאל, מספרים לימין
    'html[data-kb-lang="en"] table.t th,html[data-kb-lang="en"] table.t td{text-align:left}html[data-kb-lang="en"] table.t td.n{text-align:right}' +
    'html[data-kb-lang="en"] .kv b{text-align:right}' +
    // המפה: הניווט בצד ימין, הצפון בשמאל — כמו בעברית, מראה
    'html[data-kb-lang="en"] .mapctl{left:auto;right:14px}html[data-kb-lang="en"] .north{right:auto;left:14px}' +
    '@media (max-width:760px){html[data-kb-lang="en"] .mapctl{right:10px}html[data-kb-lang="en"] .north{left:10px}}'
  );
})(window.KBI18N);
