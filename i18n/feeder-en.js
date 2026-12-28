/* הקו המזין באנגלית (i18n/i18n.js, feeder/index.html). המפתח: הטקסט בעברית בדיוק כמו שמוצג ב-feeder/index.html
   וב-feeder/core.js (רווחים מכווצים). שמות תחנות רכבת ואוטובוס, ערים ויעדים — רק מ-GTFS (I.part), ובלי תרגום
   נשארים בעברית (K). טקסט חדש או שהשתנה בכלי — להוסיף כאן. */
(function (I) {
  if (!I) return;
  var P = function (s) { return I.part(s); };
  var O = function (s) { return I.op ? I.op(s) : I.part(s); };
  var K = function (s) { var x = I.part(s); return x !== s ? x : '\u2068' + s + '\u2069'; };
  // "דן נתיבים בעמ" — אותה חברה כמו "דן נתיבים" ב-common-en.js
  var KO = function (a) { var b = a.replace(/ בעמ$/, ''), o = O(b); return o && o !== b ? o : K(a); };
  // הערים בבחירה הידנית של כיוון: השם המלא של העיר ב-GTFS
  var CITY = { 'תל אביב': 'תל אביב יפו', 'מודיעין': 'מודיעין מכבים רעות' };
  var KC = function (s) { return K(CITY[s] || s); };
  // שם כיוון של רכבות: "הרצליה / נהריה ועוד"
  var NM = function (s) {
    var more = / ועוד$/.test(s); s = s.replace(/ ועוד$/, '');
    return s.split(' / ').map(K).join(' / ') + (more ? ' and more' : '');
  };
  var CAT = { 'דורש עדכון': 'Needs update', 'גבולי': 'Borderline', 'תקין': 'OK', 'לבדיקה': 'Check', 'רחוק מרכבת': 'Far from train' };
  var CATR = '(דורש עדכון|גבולי|תקין|לבדיקה|רחוק מרכבת)';
  var WD = { "א'": 'Sun', "ב'": 'Mon', "ג'": 'Tue', "ד'": 'Wed', "ה'": 'Thu', 'שישי': 'Fri', 'שבת': 'Sat' };
  var WDR = "(א'|ב'|ג'|ד'|ה'|שישי|שבת)";
  var KIND = { 'ימי חול': 'weekdays', 'ימי שישי': 'Fridays', 'מוצאי שבת': 'Saturday nights', 'שישי': 'Friday' };
  var nd = function (s) { return s === 'יום אחד' ? '1 day' : s.replace(/^(\d+) ימים$/, '$1 days'); };
  var ND = '(יום אחד|\\d+ ימים)';
  var day = function (s) {   // "יום א' 21.12.2026" · "שישי 26.12.2026"
    var m = new RegExp('^(?:יום )?' + WDR + ' (\\d\\d\\.\\d\\d\\.\\d{4})$').exec(s);
    return m ? WD[m[1]] + ' ' + m[2] : s;
  };
  var DAYR = "((?:יום )?(?:א'|ב'|ג'|ד'|ה'|שישי|שבת) \\d\\d\\.\\d\\d\\.\\d{4})";
  var how = function (s) { return s === 'נמדד' ? 'measured' : s === 'לפי הלו"ז' ? 'by the timetable' : s.replace(/^לפי (.+)$/, function (m, x) { return 'from ' + K(x === 'תחנה קודמת' ? 'previous station' : x === 'תחנה הבאה' ? 'next station' : x); }); };
  // "רכבות ל..." / "רכבות מ..." — dirText ב-feeder/index.html
  function dirT(s) {
    var m;
    if ((m = /^רכבות (לכיוון|מכיוון) (.+?)(?: \((יעד|מוצא): (.+)\))?$/.exec(s))) {
      var q = m[2].replace(/ \(כל התחנות\)$/, ''), all = q !== m[2];
      return 'Trains ' + (m[1] === 'לכיוון' ? 'toward ' : 'from the direction of ') + (all ? KC(q) : K(q)) + (all ? ' (all stations)' : '') + (m[3] ? ' (' + (m[3] === 'יעד' ? 'to: ' : 'from: ') + NM(m[4]) + ')' : '');
    }
    if ((m = /^רכבות (לתל אביב|מתל אביב)(?: \((יעד|מוצא): (.+)\))?$/.exec(s)))
      return 'Trains ' + (m[1] === 'לתל אביב' ? 'to' : 'from') + ' Tel Aviv' + (m[2] ? ' (' + (m[2] === 'יעד' ? 'to: ' : 'from: ') + NM(m[3]) + ')' : '');
    if ((m = /^רכבות מ(.+)$/.exec(s))) return 'Trains from ' + NM(m[1]);
    if ((m = /^רכבות ל(.+)$/.exec(s))) return 'Trains to ' + NM(m[1]);
    return null;
  }

  var UI = {
    // הכותרת והבקרות
    'שולחן עבודה למתכננים': 'Planners\' workbench', 'האם האוטובוסים ליד הרכבת מגיעים בזמן לרכבת ויוצאים אחריה': 'Do buses near the station reach the train on time and leave after it',
    'אוטובוס ← רכבת': 'Bus → train', 'רכבת ← אוטובוס': 'Train → bus', 'ימים': 'Days',
    'האם האוטובוס מביא לרכבת בזמן': 'Does the bus get riders to the train on time', 'האם האוטובוס מחכה לנוסעי הרכבת': 'Does the bus wait for train riders',
    '⚙️ טווחים, סינון ותחנות': '⚙️ Ranges, filters and stations', 'טווחי זמן (דקות)': 'Time ranges (minutes)',
    'הפער בין האוטובוס לרכבת, כולל הליכה. המספר בכל טווח הוא הגבול העליון שלו.': 'The gap between the bus and the train, including walking. The number in each range is its upper limit.',
    'ברירת מחדל': 'Default', 'סינון': 'Filters',
    'קווים מזינים בלבד': 'Feeder lines only', 'מזינים + מסוף ליד הרכבת': 'Feeder + terminal nearby', 'כל הקווים': 'All lines',
    '"מזין" — קו שמשרד התחבורה הגדיר כקו מזין. "מסוף" — קו שמתחיל או נגמר ליד הרכבת.': '"Feeder": a line the Ministry of Transport defines as a feeder line. "Terminal": a line that starts or ends near the station.',
    'כל המפעילים': 'All operators', 'כיוון הרכבת': 'Train direction',
    'לאיזו רכבת נמדד החיבור. ברירת המחדל היא רכבות לתל אביב.': 'Which train the connection is measured to. The default is trains to Tel Aviv.',
    'תחנות רכבת': 'Train stations', 'חיפוש תחנה': 'Search station', 'באדום: חיבורים שדורשים עדכון': 'In red: connections that need an update',
    'כל התחנות': 'All stations', 'בעיר שלי': 'In my city', 'תחנה מועדפת': 'Favorite station',
    // כיוון הרכבת
    'רכבות לכיוון תל אביב': 'Trains toward Tel Aviv', 'רכבות שמגיעות מתל אביב': 'Trains arriving from Tel Aviv',
    'רכבות בכיוון ההפוך מתל אביב': 'Trains in the opposite direction from Tel Aviv', 'רכבות שמגיעות מהכיוון ההפוך': 'Trains arriving from the opposite direction',
    'הכיוון שהקו מותאם אליו': 'The direction the line is timed for', 'כל הכיוונים': 'All directions',
    'בתחנה הזו': 'At this station', 'לתחנה מסוימת': 'To a specific station', 'מתחנה מסוימת': 'From a specific station', 'יום בודד': 'Single day',
    // הטבלה
    'קווים לטיפול': 'Lines to fix', '⬇ ייצוא לאקסל (CSV)': '⬇ Export to Excel (CSV)',
    'קווים שכדאי להזיז': 'Lines worth moving', 'חיבורים שנבדקו': 'Connections checked',
    'תחנת רכבת': 'Train station', 'כיוון הרכבות': 'Train direction', 'מגיע מ': 'Comes from', 'נוסע ל': 'Goes to', 'נסיעות': 'Trips',
    'חלוקה': 'Breakdown', 'חציון': 'Median', 'המלצה': 'Advice', 'לאורך היום': 'Through the day', 'לפי שעה, 05–24': 'By hour, 05–24',
    'הכיוון של הקו': 'The line\'s direction', 'אין בתחנה הזו רכבות בכיוון שנבחר — מוצג הכיוון שהקו מותאם אליו': 'This station has no trains in the selected direction, so the direction the line is timed for is shown',
    'מזין': 'Feeder', 'קו שמשרד התחבורה מגדיר קו מזין': 'A line the Ministry of Transport defines as a feeder line',
    'מסוף': 'Terminal', 'קו שמתחיל או מסתיים ליד הרכבת': 'A line that starts or ends near the station',
    'אין חיבור': 'No connection', '· לא הכיוון שלו': '· not its direction', 'אין קווים בסינון הזה.': 'No lines match this filter.',
    'דקות, כולל הליכה': 'minutes, including walking',
    '"הכיוון של הקו": אין בתחנה רכבות בכיוון שנבחר, מוצג הכיוון שהקו מותאם אליו.': '"The line\'s direction": the station has no trains in the selected direction, so the direction the line is timed for is shown.',
    '"לא הכיוון שלו": לא הכיוון שהקו מותאם אליו. הזזה תפגע בכיוון השני.': '"Not its direction": not the direction the line is timed for. Moving it will hurt the other direction.',
    '"הכיוון של הקו": אין בתחנה רכבות בכיוון שנבחר, מוצג הכיוון שהקו מותאם אליו. "לא הכיוון שלו": לא הכיוון שהקו מותאם אליו. הזזה תפגע בכיוון השני.':
      '"The line\'s direction": the station has no trains in the selected direction, so the direction the line is timed for is shown. "Not its direction": not the direction the line is timed for. Moving it will hurt the other direction.',
    'נתונים: דאטאבוס': 'Data: DataBus', 'הליכה: © OpenStreetMap contributors': 'Walking: © OpenStreetMap contributors',
    // הפירוט של קו
    'לפירוט יום — מספר החיבורים, ואחוז מהם שדורש עדכון:': 'Per day: number of connections, and the share that needs an update:',
    'טוען את הנסיעות…': 'Loading trips…', 'אין פירוט ממוצע לכיוון הזה — אפשר לבחור יום למטה או למעלה.': 'No average breakdown for this direction. You can pick a day below or above.',
    'בלו"ז': 'Scheduled', 'האוטובוס בממוצע': 'Bus, average', 'הרכבת': 'Train', 'הרכבת שהגיעה': 'Arriving train', 'הרכבת בממוצע': 'Train, average', 'פער ממוצע': 'Average gap',
    'יוצא מהמוצא': 'Leaves the origin', 'מגיע': 'Arrives', 'יוצא': 'Leaves', 'משוער': 'Estimated', 'מוצא': 'Origin', 'אין רכבת': 'No train',
    'לא נמדד בתחנה הזו — לפי האיחור בתחנה הסמוכה באותה נסיעה': 'Not measured at this stop, based on the delay at the nearby stop on the same trip',
    '· המספר בסוגריים הוא הפער מהלו"ז · "משוער" — נמדד בתחנה הסמוכה': '· The number in brackets is the gap from the timetable · "Estimated": measured at the nearby stop',
    '"משוער" — נמדד בתחנה הסמוכה': '"Estimated": measured at the nearby stop',
    'הגעת האוטובוס': 'Bus arrival', 'יציאת האוטובוס': 'Bus departure', 'יציאת הרכבת': 'Train departure', 'הגעת הרכבת': 'Train arrival', 'איחור הרכבת': 'Train delay', 'פער': 'Gap',
    // איך זה מחושב
    'איך זה מחושב': 'How it is calculated', 'פרטים מלאים': 'Full details',
    'האוטובוסים:': 'Buses:', 'הרכבות:': 'Trains:', 'אוטובוס ← רכבת:': 'Bus → train:', 'רכבת ← אוטובוס:': 'Train → bus:', 'מזין:': 'Feeder:', 'מסוף:': 'Terminal:',
    'כיוון הרכבת:': 'Train direction:', 'אין רכבת:': 'No train:', 'המלצה:': 'Advice:', 'זמן הליכה:': 'Walking time:', 'ממוצע:': 'Average:',
    'הזמן שבו כל אוטובוס עבר בפועל בתחנה ליד הרכבת, מנתוני ה-GPS של דאטאבוס.': 'The time each bus actually passed the stop near the station, from DataBus GPS data.',
    'זמן אמיתי מדאטאבוס (נמדד ב-': 'Real time from DataBus (measured at ',
    'מהתחנות). בתחנה שלא נמדדה לוקחים את האיחור של התחנה הקרובה באותה נסיעה, ואם אין, את הלו"ז.': 'of the stations). At a station that was not measured, the delay of the nearest station on the same trip is used, and if there is none, the timetable.',
    'הרכבת הראשונה שיוצאת אחרי שהאוטובוס מגיע.': 'The first train that leaves after the bus arrives.',
    'הרכבת האחרונה שמגיעה לפני שהאוטובוס יוצא.': 'The last train that arrives before the bus leaves.',
    'קו שמשרד התחבורה מגדיר "קו מזין".': 'A line the Ministry of Transport defines as a "feeder line".',
    'קו שמתחיל או מסתיים עד 600 מ\' מהרכבת.': 'A line that starts or ends within 600 m of the station.',
    'ברירת המחדל היא רכבות לתל אביב. בתחנה בלי כיוון כזה מוצג הכיוון עם הכי הרבה חיבורים ("הכיוון של הקו"). בסינון אפשר לבחור כיוון אחר או תחנת יעד.':
      'The default is trains to Tel Aviv. At a station without that direction, the direction with the most connections is shown ("the line\'s direction"). In the filters you can pick another direction or a destination station.',
    'אוטובוס בלי רכבת עד שעה לפניו או אחריו לא נספר.': 'A bus with no train within an hour before or after it is not counted.',
    'כמה דקות להקדים או לאחר את הקו כדי שהחציון ייפול באמצע הטווח התקין. נקודת פתיחה לבדיקה, לא תיקון אוטומטי.': 'How many minutes to move the line earlier or later so the median falls in the middle of the OK range. A starting point to check, not an automatic fix.',
    'לפי מסלול הליכה ב-OpenStreetMap (בלי מסלול: לפי המרחק, "משוער"). הטווחים כוללים את ההליכה.': 'From a walking route in OpenStreetMap (no route: from the distance, "estimated"). The ranges include the walk.',
    'של 5 ימי חול, 3 ימי שישי או 3 מוצאי שבת. בהגדרות אחרות (טווחים, הליכה או "כל הקווים") מוצג רק היום האחרון.': 'Of 5 weekdays, 3 Fridays or 3 Saturday nights. With other settings (ranges, walking or "All lines") only the last day is shown.',
    'כל נסיעה נספרת פעם אחת, בתחנה הקרובה ביותר לרכבת. "משוער" פירושו שלא נמדד בתחנה הזו, ולכן לפי התחנה הסמוכה.': 'Each trip is counted once, at the stop closest to the station. "Estimated" means it was not measured at this stop, so it is based on the nearby stop.',
    'הזמן שבו כל אוטובוס עבר בפועל בתחנה ליד תחנת רכבת, מנתוני ה-GPS (SIRI) של דאטאבוס — אותו חישוב של מדד דיוק האוטובוסים.': 'The time each bus actually passed the stop near a train station, from DataBus GPS (SIRI) data. The same calculation as the bus punctuality index.',
    'זמן ההגעה בפועל לכל תחנה, מנתוני המיקום של הרכבות בדאטאבוס (מדד אמינות הרכבת). השידור של הרכבות מקוטע: בתחנה שלא נמדדה נלקח האיחור של התחנה הקרובה שנמדדה באותה נסיעה, ובלי מדידה — הלו"ז. רכבת לא יוצאת לפני הזמן, והקדמה של יותר מ-10 דק\' נחשבת מדידה שגויה.':
      'The actual arrival time at each station, from DataBus train location data (the rail reliability index). The train feed has gaps: at a station that was not measured, the delay of the nearest measured station on the same trip is used, and with no measurement, the timetable. A train does not leave early, and being more than 10 min early counts as a wrong measurement.',
    'לכל אוטובוס שהגיע (לא כזה שמתחיל בתחנה) — הרכבת הראשונה שיצאה אחריו, בכל כיוון בנפרד.': 'For each bus that arrived (not one that starts at the stop): the first train that left after it, in each direction separately.',
    'לכל אוטובוס שיצא (לא כזה שמסתיים בתחנה) — הרכבת האחרונה שהגיעה לפניו. הרכבות מקובצות לפי כיוון הנסיעה, ומוצגות לפי היעדים שלהן ("רכבות להרצליה / נהריה").':
      'For each bus that left (not one that ends at the stop): the last train that arrived before it. Trains are grouped by direction and shown by their destinations ("Trains to Herzliya / Nahariya").',
    'קו שמשרד התחבורה מגדיר "קווים מזינים" (ייחודיות הקו).': 'A line the Ministry of Transport defines as "feeder lines" (line type).',
    'קו שמתחיל או מסתיים עד 600 מ\' מתחנת הרכבת, או ששמו מזכיר רכבת.': 'A line that starts or ends within 600 m of the train station, or whose name mentions the train.',
    'ברירת המחדל — רכבות לכיוון תל אביב (באוטובוס ← רכבת: רכבות שעוד יעברו בתחנה בת"א; ברכבת ← אוטובוס: רכבות שכבר עברו בת"א). בתחנה שאין בה כיוון כזה, כמו תחנות ת"א עצמן או עפולה, מוצג הכיוון שהקו מותאם אליו — זה עם הכי הרבה חיבורים — ומסומן "הכיוון של הקו". בסינון אפשר לבחור את הכיוון ההפוך, את הכיוון של הקו, את כל הכיוונים, בתחנה שנבחרה — כל כיוון שלה בשמו, או ידנית לתחנה או לעיר: למשל בתחנת דימונה ו"רכבות לכיוון באר שבע (כל התחנות)" — כל רכבת שעוד תגיע לאחת מתחנות באר שבע (ברכבת ← אוטובוס: רכבת שכבר עברה בה).':
      'The default is trains toward Tel Aviv (in Bus → train: trains that will still pass a Tel Aviv station; in Train → bus: trains that already passed Tel Aviv). At a station without that direction, such as the Tel Aviv stations themselves or Afula, the direction the line is timed for is shown (the one with the most connections), marked "the line\'s direction". In the filters you can pick the opposite direction, the line\'s direction, all directions, at the selected station each of its directions by name, or a station or city by hand: for example, at Dimona station with "Trains toward Be\'er Sheva (all stations)", every train that will still reach one of the Be\'er Sheva stations (in Train → bus: a train that already passed there).',
    'אוטובוס שאין לו רכבת עד שעה לפניו או אחריו (שבת, שישי אחר הצהריים, לילה) לא נספר, ולא מוצמד בכוח לרכבת רחוקה.': 'A bus with no train within an hour before or after it (Saturday, Friday afternoon, night) is not counted, and is not forced onto a distant train.',
    'כמה דקות להקדים או לאחר את הקו כדי שהחציון ייפול באמצע הטווח התקין. זו נקודת פתיחה לבדיקה, לא תיקון אוטומטי — הזזה משפיעה גם על רכבות בכיוונים אחרים.': 'How many minutes to move the line earlier or later so the median falls in the middle of the OK range. This is a starting point to check, not an automatic fix: moving it also affects trains in other directions.',
    'מתחנת הרכבת לכל תחנת אוטובוס, לפי מסלול הליכה במפת OpenStreetMap (שרת ניווט OSRM, מתעדכן פעם בשבוע). כשאין מסלול — הערכה מהמרחק, מסומנת "משוער". הטווחים למעלה הם הפער בין האוטובוס לרכבת, כולל ההליכה.':
      'From the train station to each bus stop, by a walking route on the OpenStreetMap map (OSRM routing server, updated once a week). With no route, an estimate from the distance, marked "estimated". The ranges above are the gap between the bus and the train, including the walk.',
    'שלושה סיכומים נפרדים, כי לוחות הזמנים שונים לגמרי — 5 ימי החול האחרונים, 3 ימי שישי ו-3 מוצאי שבת. לכל נסיעה בלו"ז מחושב בממוצע מתי האוטובוס עבר ומתי הרכבת שלה יצאה. הסיכומים מוכנים מראש בהגדרות ברירת המחדל (הטווחים שבברירת המחדל, עד 7 דק\' הליכה, מזינים ומסוף); בהגדרות אחרות, או ביום בודד, החישוב רץ בדפדפן על קובץ היום.':
      'Three separate summaries, because the timetables are completely different: the last 5 weekdays, 3 Fridays and 3 Saturday nights. For each scheduled trip, the average time the bus passed and the time its train left are calculated. The summaries are prepared in advance for the default settings (the default ranges, up to 7 min walk, feeder and terminal); with other settings, or for a single day, the calculation runs in the browser on that day\'s file.',
    'נסיעה שעוצרת בכמה תחנות ליד הרכבת נספרת פעם אחת, בתחנה עם הכי מעט דקות הליכה. כשהמעבר בה לא נמדד (לרוב תחנת הסוף, כי השידור נפסק כשהנסיעה מסתיימת), הזמן משוער: הלו"ז של התחנה ועוד האיחור בתחנה הסמוכה שנמדדה באותה נסיעה. ליד זמן כזה כתוב "משוער".':
      'A trip that stops at several stops near the station is counted once, at the stop with the shortest walk. When the pass there was not measured (usually the last stop, because the feed stops when the trip ends), the time is estimated: the stop\'s timetable plus the delay at the nearby measured stop on the same trip. Such a time is marked "estimated".',
    // ייצוא CSV
    'כיוון ת"א': 'Tel Aviv direction', 'מק"ט': 'Route ID', 'סוג': 'Type', 'רחוק': 'Far', 'חציון (דק\')': 'Median (min)',
    'לת"א': 'To Tel Aviv', 'מת"א': 'From Tel Aviv', 'הפוך': 'Opposite', 'התחנה בת"א': 'Station in Tel Aviv', 'כן': 'Yes', 'לא': 'No',
    // האם חיכה לרכבת
    'האם חיכה לרכבת': 'Did it wait for the train', 'האם חיכה לרכבת:': 'Did it wait for the train:',
    'כשהרכבת מאחרת, האם הקו המזין מחכה לנוסעים שלה': 'When the train is late, does the feeder line wait for its passengers',
    'קווים מזינים בלבד, כולל קווים שמסומנים בירוק (מתואמי רכבת) בקובץ של משרד התחבורה. לכל נסיעה, הרכבת שהיא מתואמת אליה בלו"ז: האחרונה שמגיעה עד 20 דקות לפני היציאה ומשאירה זמן ללכת לאוטובוס. כשהרכבת איחרה: "חיכה" אם האוטובוס יצא אחרי שהנוסעים הספיקו להגיע אליו, או שהאיחור שלו דומה לאיחור של הרכבת. "לא חיכה" אם יצא לפני כן.':
      'Feeder lines only, including lines marked green (timed to the train) in the Ministry of Transport file. For each trip, the train it is timed to in the timetable: the last one that arrives up to 20 minutes before departure and leaves time to walk to the bus. When the train was late: "Waited" if the bus left after the passengers had time to reach it, or if its delay was close to the train\'s delay. "Didn\'t wait" if it left before that.',
    'באדום: נסיעות שיצאו בלי נוסעי הרכבת': 'In red: trips that left without the train passengers',
    'פעמים שהרכבת איחרה': 'Times the train was late', 'האוטובוס חיכה': 'The bus waited', 'יצא בלי נוסעי הרכבת': 'Left without the train passengers',
    'המתנה ממוצעת': 'Average wait', 'הרכבת שהוא מתואם אליה': 'Train it is timed to', 'הרכבת איחרה': 'Train late',
    'חיכה': 'Waited', 'לא חיכה': "Didn't wait", 'איחר בלי סיבה ברכבת': 'Late, train on time', 'אין מדידה': 'No data', 'אין מדידה לרכבת': 'No train data', 'הרכבת בזמן': 'Train on time',
    'הנוסעים באוטובוס': 'Passengers at the bus', 'האוטובוס יצא': 'Bus left', 'תוצאה': 'Result', 'בזמן': 'On time', 'יום': 'Day',
    'אין קווים מזינים בסינון הזה.': 'No feeder lines in this filter.', 'אין מקרים שהרכבת איחרה בהם, או שהאוטובוס איחר.': 'No cases where the train or the bus was late.',
    'אין נסיעה נוספת באותו יום': 'no later trip that day', "המתנה ממוצעת (דק')": 'Average wait (min)'
  };
  for (var c in CAT) UI[c] = CAT[c];

  var UIP = [
    // הטווחים והמקרא: "דורש עדכון 0–4" · "תקין 8–" · "רחוק מרכבת 18+"
    [new RegExp('^' + CATR + ' (\\d+(?:–\\d*)?|\\d+\\+)$'), function (m, c, r) { return CAT[c] + ' ' + r; }],
    // הפס של השעות: "7:00 · תקין" · "7:00 · דורש עדכון 3, גבולי 1, …"
    [new RegExp('^(\\d+:00) · (' + CATR.slice(1, -1) + '(?: \\d+)?(?:, (?:' + CATR.slice(1, -1) + ') \\d+)*)$'), function (m, h, l) {
      return h + ' · ' + l.split(', ').map(function (x) { var p = new RegExp('^' + CATR + '( \\d+)?$').exec(x); return CAT[p[1]] + (p[2] || ''); }).join(', ');
    }],
    [/^תחנות עד (\d+) דק' הליכה$/, 'Stops up to $1 min walk'], [/^עד (\d+) דק' הליכה$/, 'Up to $1 min walk'],
    [/^קווים מזינים \((\d+)\)$/, 'Feeder lines ($1)'], [/^הנסיעה הבאה אחרי (\d+) דק'$/, 'next trip $1 min later'],
    [/^(\d\d:\d\d) מ(.+)$/, function (m, t, n) { return t + ' from ' + K(n); }],
    [/^סכום של (\d+) (ימי חול|ימי שישי|מוצאי שבת), ([\d.–]+)$/, function (m, n, k, d) { return 'Total of ' + n + ' ' + KIND[k] + ', ' + d; }],
    [new RegExp('^בהגדרות אלה מוצג רק היום האחרון \\(' + DAYR + '\\), לא הסכום של כמה ימים\\.$'), function (m, d) { return 'With these settings only the last day (' + day(d) + ') is shown, not the total of several days.'; }],
    [/^(\d+) דק'$/, '$1 min'], [/^(-?\d+)'$/, "$1'"],
    [/^להקדים (\d+) דק'$/, '$1 min earlier'], [/^לאחר (\d+) דק'$/, '$1 min later'],
    [/^(\d+) ימים$/, '$1 days'],
    // "קווים לטיפול (12)" · "תחנה · קווים לטיפול (12)"
    [/^(?:(.+) · )?קווים לטיפול \((\d+)\)$/, function (m, s, n) { return (s ? K(s) + ' · ' : '') + 'Lines to fix (' + n + ')'; }],
    // הימים
    [new RegExp('^' + DAYR + '$'), function (m, d) { return day(d); }],
    [new RegExp('^(ימי חול|שישי|מוצאי שבת) · ממוצע ' + ND + '$'), function (m, k, n) { return (k === 'ימי חול' ? 'Weekdays' : k === 'שישי' ? 'Friday' : 'Saturday night') + ' · average of ' + nd(n); }],
    [new RegExp('^ממוצע ' + ND + ' (ימי חול|ימי שישי|מוצאי שבת), ([\\d.–]+)$'), function (m, n, k, d) { return 'Average of ' + nd(n) + ' (' + KIND[k] + '), ' + d; }],
    [/^(.+) · נתונים: דאטאבוס · הליכה: © OpenStreetMap contributors$/, function (m, a) { return P(a) + ' · Data: DataBus · Walking: © OpenStreetMap contributors'; }],
    [new RegExp('^בהגדרות אלה מוצג רק היום האחרון \\(' + DAYR + '\\), לא הממוצע\\.$'), function (m, d) { return 'With these settings only the last day (' + day(d) + ') is shown, not the average.'; }],
    [/^אין עדיין נתונים ל(ימי חול|שישי|מוצאי שבת)\.$/, function (m, k) { return 'No data yet for ' + KIND[k] + '.'; }],
    [/^טוען את (\d\d\.\d\d\.\d{4})…$/, 'Loading $1…'],
    [new RegExp('^כל הנסיעות, (?:ב(ימי חול|שישי|מוצאי שבת) האחרון|בממוצע של (\\d+) (ימי חול|ימי שישי|מוצאי שבת))$'), function (m, k1, n, k2) {
      return 'All trips, ' + (k1 ? 'on the last ' + (KIND[k1] === 'weekdays' ? 'weekday' : KIND[k1] === 'Friday' ? 'Friday' : 'Saturday night') : 'average of ' + n + ' ' + KIND[k2]);
    }],
    // כפתורי היום בפירוט: "א' 21.12 · 12 ·"
    [new RegExp('^' + WDR + ' (\\d\\d\\.\\d\\d) · (\\d+)( ·)?$'), function (m, w, d, n, t) { return WD[w] + ' ' + d + ' · ' + n + (t || ''); }],
    // הרכבת: "07:12 לנהריה" · "מתל אביב - סבידור מרכז"
    [/^(\d\d:\d\d) ל(.+)$/, function (m, t, s) { return t + ' to ' + NM(s); }],
    [/^(\d\d:\d\d) מ(.+)$/, function (m, t, s) { return t + ' from ' + NM(s); }],
    [/^ל(.+)$/, function (m, s) { var x = NM(s); return x.indexOf('\u2068') < 0 ? 'to ' + x : m; }],
    [/^מ(.+)$/, function (m, s) { var x = NM(s); return x.indexOf('\u2068') < 0 ? 'from ' + x : m; }],
    // האיחור של הרכבת: "+2 · נמדד" · "+2 · לפי חדרה מערב" · '0 · לפי הלו"ז'
    [/^([+-]?\d+) · (נמדד|לפי .+)$/, function (m, d, h) { return d + ' · ' + how(h); }],
    // תחנת האוטובוס והליכה: "שם · 3 דק' הליכה (משוער)"
    [/^(?:(.+) · )?(\d+) דק' הליכה( \(משוער\))?$/, function (m, s, n, e) { return (s ? K(s) + ' · ' : '') + n + ' min walk' + (e ? ' (estimated)' : ''); }],
    // כיוון הרכבות
    [/^רכבות .+$/, function (m) { return dirT(m) || m; }],
    [/^(.+) \(כל התחנות\)$/, function (m, s) { return KC(s) + ' (all stations)'; }],
    [/^\((יעד|מוצא): (.+)\)$/, function (m, k, s) { return '(' + (k === 'יעד' ? 'to: ' : 'from: ') + NM(s) + ')'; }],
    [/^(.+) בעמ$/, function (m) { return KO(m); }],
    // הכותרת התחתונה (a11y.js) מסתיימת ב-" ·" לפני הקישור, ולכן המנוע לא מפצל אותה — מתרגמים את מה שלפני
    [/^(.+) ·$/, function (m, a) { var x = P(a); return x !== a ? x + ' ·' : m; }]
  ];
  I.add({ UI: UI, UIP: UIP });
  if (!I.en) return;

  // תוויות של optgroup (המנוע מתרגם רק טקסט ומאפיינים מסוימים)
  var og = function (root) { (root.querySelectorAll ? root : document).querySelectorAll('optgroup[label]').forEach(function (g) { var l = g.getAttribute('label'), t = P(l); if (t !== l) g.setAttribute('label', t); }); };
  new MutationObserver(function (ms) { ms.forEach(function (m) { if (m.target && m.target.querySelectorAll) og(m.target); }); }).observe(document.documentElement, { childList: true, subtree: true });
  // ייצוא CSV: כל תא בעברית דרך המילון (שמות דרך GTFS)
  var B0 = window.Blob;
  if (B0) {
    var B = function (parts, opts) {
      if (opts && /text\/csv/.test(opts.type || '') && parts) parts = parts.map(function (p) {
        return typeof p === 'string' ? p.replace(/"((?:[^"]|"")*)"/g, function (m, c) { var s = c.replace(/""/g, '"'); if (!/[\u0590-\u05FF]/.test(s)) return m; var t = P(s); return '"' + (t === s && /^רכבות /.test(s) ? (dirT(s) || s) : t).replace(/\u2068|\u2069/g, '').replace(/"/g, '""') + '"'; }) : p;
      });
      return new B0(parts, opts);
    };
    B.prototype = B0.prototype; window.Blob = B;
  }
  I.css(
    // הפס העליון: מקום לכפתור "Back to HaKav HaBochen" משמאל; בטלפון בלי השם (index.html)
    'html[data-kb-lang="en"] .top-in{padding-left:224px}' +
    '@media (max-width:760px){html[data-kb-lang="en"] .top-in{padding-left:186px;padding-right:12px;justify-content:flex-end}}' +
    // החץ של הרשימה הנפתחת והזכוכית של החיפוש — לצד השני
    'html[data-kb-lang="en"] select{padding-left:12px;padding-right:34px;background-position:right 11px center}' +
    'html[data-kb-lang="en"] input[type=search]{padding-right:12px;padding-left:38px;background-position:left 12px center}' +
    'html[data-kb-lang="en"] th,html[data-kb-lang="en"] .stl button,html[data-kb-lang="en"] .stl a{text-align:left}' +
    'html[data-kb-lang="en"] .dw{right:auto;left:0}' +
    '@media (max-width:900px){html[data-kb-lang="en"] .c-pct,html[data-kb-lang="en"] .c-rec,html[data-kb-lang="en"] .d-gap,html[data-kb-lang="en"] .d-cat{text-align:right}}'
  );
})(window.KBI18N);
