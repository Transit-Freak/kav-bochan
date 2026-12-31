/* דף הבית באנגלית (i18n/i18n.js): הכרטיסים מ-home/home.js, "קצת עליי" והכותרות.
   טקסט חדש או שהשתנה ב-home/home.js — להוסיף כאן את האנגלית (המפתח הוא הטקסט בעברית, בדיוק כמו שמוצג). */
(function (I) {
  if (!I) return;
  var NUM = { 'עשרה': 10, 'אחד-עשר': 11, 'שנים-עשר': 12, 'שלושה-עשר': 13, 'ארבעה-עשר': 14, 'חמישה-עשר': 15, 'שישה-עשר': 16,
    'שבעה-עשר': 17, 'שמונה-עשר': 18, 'תשעה-עשר': 19, 'עשרים': 20, 'עשרים ואחד': 21, 'עשרים ושניים': 22, 'עשרים ושלושה': 23,
    'עשרים וארבעה': 24, 'עשרים וחמישה': 25 };
  var EN = ['', '', '', '', '', '', '', '', '', '', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen',
    'Eighteen', 'Nineteen', 'Twenty', 'Twenty-one', 'Twenty-two', 'Twenty-three', 'Twenty-four', 'Twenty-five'];
  // החץ של "לכל הכלים" פונה קדימה — באנגלית ימינה
  I.css('html[data-kb-lang="en"] .ctas .btn-p svg{transform:scaleX(-1)}html[data-kb-lang="en"] header.top .nav a{white-space:nowrap}html[data-kb-lang="en"] .p-go svg{transform:scaleX(-1)}');
  I.add({
    UI: {
      // ניווט וכותרות ("כניסה" בכרטיס של כלי = פתיחת הכלי, לא כניסה לחשבון)
      'כניסה': 'Open',
      'ניווט ראשי': 'Main navigation', 'הכלים': 'Tools', 'קצת עליי': 'About me', 'שיתופי פעולה': 'Collaborations',
      'לכל הכלים': 'All tools', 'כל הכלים סביב העין הבוחנת': 'All the tools around the watching eye',
      'קווים ותחנות': 'Lines and stops', 'ביצועים בשטח': 'Performance on the street', 'מחירים ומסופים': 'Fares and terminals', 'משחק': 'Game',
      'הקו הבוחן — פלטפורמה לניתוח התחבורה הציבורית בישראל': 'HaKav HaBochen: tools for analysing public transport in Israel',
      'פלטפורמה לניתוח התחבורה הציבורית בישראל': 'Tools for analysing public transport in Israel',
      // הכרטיסים (home/home.js)
      'קווים ריקים ובזבזניים — מועמדים לביטול או צמצום': 'Empty, wasteful lines that are candidates to cut or reduce',
      'הקווים המצטיינים — הסטנדרט שאליו כדאי לשאוף': 'The best lines, the standard to aim for',
      'תקלות גאומטריות במסלולי הקווים — עיקופים ובליטות מיותרים': 'Geometry faults in line routes: needless detours and loops',
      'תחנות ששמן אינו תואם לרחוב שבכתובת': "Stops whose name doesn't match the street in their address",
      'קווים שחולפים ליד תחנה פעילה — בלי לעצור בה': 'Lines that pass an active stop without stopping there',
      'היסטוריית קווים מ-2003 ועד היום — מסלול, שרטוט, תחנות, שמות ולוחות זמנים': 'Line history from 2003 to today: route, map, stops, names and timetables',
      'מצגת PDF לנוסעים על שינוי בקו, עם מפה ותחנות חלופיות': 'A PDF for passengers about a line change, with a map and alternative stops',
      'אמינות הקווים, יציאות, סוגי רכבים, תיקופים ושינויים במסלול': 'Bus reliability, departures, vehicle types, fare validations and route changes',
      'המהירות של האוטובוסים בכל רחוב ובכל שעה, לפי המיקום שהם משדרים: איפה נתקעים, מתי, ואיזה יישוב הכי עמוס':
        'Bus speeds on every street at every hour, from the positions buses broadcast: where they get stuck, when, and which town is the most congested',
      'עבודות, אירועים, הפגנות וחסימות: כל השינויים הזמניים בקווים, עם המסלול העוקף על המפה, התחנות שבוטלו זמנית והתחנות החלופיות':
        'Roadworks, events, protests and closures: every temporary line change, with the detour on the map, the stops closed for now and the alternative stops',
      'איזה אוטובוס משובץ לכל נסיעה, עד שעתיים מראש, והאם הוא יספיק להגיע — לפי קו, תחנה או מספר רכב':
        'Which bus is assigned to each trip, up to two hours ahead, and whether it will make it in time. By line, stop or vehicle number',
      'כל האוטובוסים שנצפו בשידורי האיכון — לאיזו חברה כל רכב שייך, מאיזו שנה, מתי נצפה ומה פרטיו במאגר הרישוי':
        'Every bus seen in the tracking feed: its operator, its year, when it was seen and its licensing record',
      'האם כל רכבת הגיעה בזמן, לפי קו, תחנה ושעה': 'Did each train arrive on time? By line, station and hour',
      'כמה רכבות קלות מגיעות בזמן, בירושלים ובגוש דן': 'How many light rail trains arrive on time, in Jerusalem and Gush Dan',
      'איפה יש קליטה סלולרית לאורך המסילה, לכל חברה, בדור 4 ובדור 5': 'Where there is mobile signal along the railway, for each network, on 4G and 5G',
      'כלי למתכננים: האם האוטובוסים ליד תחנות הרכבת מגיעים בזמן לרכבת ויוצאים אחריה, עם המלצה כמה דקות להזיז':
        'A tool for planners: do the buses at train stations arrive before the train and leave after it? With a suggestion of how many minutes to shift',
      'כמה עולה הנסיעה — בודדת, יומי וחודשי, לכל קו או בין שתי תחנות': 'What a trip costs: single, daily and monthly, for any line or between two stops',
      'שני אוטובוסים או יותר שאמורים לצאת מאותו רציף מוצא באותה דקה — לפי לוח הרישוי הרשמי':
        'Two or more buses due to leave the same platform in the same minute, according to the official licensed timetable',
      'מתכננים קווי אוטובוס בקריית מלאכי בתלת־ממד. גרסת בטא — בכל שבוע נפתחים 2 מקומות לבודקים':
        'Plan bus lines in Kiryat Malakhi in 3D. Beta: 2 tester places open every week',
      'מתכננים קווי אוטובוס בקריית מלאכי בתלת־ממד.': 'Plan bus lines in Kiryat Malakhi in 3D.',
      'המקומות לבודקים השבוע מלאים': "This week's tester places are full", '— 2 מקומות חדשים בכל יום ראשון': ': 2 new places every Sunday',
      'ציון נגישות לתחבורה ציבורית ל-414 אזורי תעשייה': 'A public transport access score for 414 industrial zones',
      // קצת עליי
      'שלומי ליד שלט תחנה אישי שקיבל ליום הולדתו': 'Shlomi next to a personal bus stop sign he got for his birthday',
      'התחנה הפרטית שלי 🚏 מתנת יום הולדת 20 מההורים הכי נפלאים בעולם: מספר התחנה הוא תאריך הלידה שלי, והקווים על השלט — קווים ששיניתי.':
        'My own bus stop 🚏 a 20th birthday present from the most wonderful parents in the world: the stop number is my date of birth, and the lines on the sign are lines I got changed.',
      'שלום, שמי שלמה (שלומי) הרטמן, בן 20 מקריית מלאכי. תחבורה ציבורית זורמת אצלי בדם מגיל קטן.':
        "Hi, I'm Shlomo (Shlomi) Hartman, 20, from Kiryat Malakhi. Public transport has been in my blood since I was little.",
      'בין 2023 ל־2025 ערכתי המון בוויקיפדיה תחת השם': 'From 2023 to 2025 I edited Hebrew Wikipedia a lot as',
      '. ב־2026, כשנמאס לי מהתשובות הקבועות של משרד התחבורה — "אין תקציב" — חשבתי לעצמי: למה שלא אבנה אתר שמראה את כל הבזבוז? כך נולד קו פח.':
        '. In 2026, tired of the Ministry of Transport\'s standard answer ("there\'s no budget"), I thought: why not build a site that shows all the waste? That\'s how Kav Pach was born.',
      'בהתחלה הוא היה האתר היחיד, אבל לאט לאט הגיעו עוד רעיונות: קו באג, התחנה הבאה והקו המוזהב. כשנכנסה התחנה הבאה אמרתי לעצמי — למה לא אתר אחד שמרכז את כולם? וכך נוצר הקו הבוחן.':
        'At first it was the only site, but slowly more ideas came: Kav Bug, Next Stop and The Golden Line. When Next Stop arrived I asked myself why not one site that brings them all together? And so HaKav HaBochen was made.',
      'והדבר שהכי מדהים אותי: את כל האתרים האלה אני בונה יחד עם בינה מלאכותית (קלוד) — אני מביא את הרעיונות, הידע וההנחיות, והיא את הקוד. ככה קם כלי אחרי כלי בתוך ימים, בזמן שלמשרד התחבורה לוקח שנים להקים אתר אחד.':
        'And the part that amazes me most: I build all these sites together with AI (Claude). I bring the ideas, the knowledge and the directions, and it writes the code. That way tool after tool goes up in days, while the Ministry of Transport takes years to build one site.',
      'יש לכם רעיון לאתר? אשמח לשמוע —': "Got an idea for the site? I'd love to hear it:", 'כתבו לי': 'write to me',
      '. לך תדעו, אולי דווקא הרעיון שלכם יצא לפועל.': '. Who knows, maybe yours is the one that gets built.',
      // שיתופי פעולה
      'תחומים': 'Areas', 'תחום קידום תחבורה ציבורית — ההסתדרות': 'Public Transport Promotion Department, Histadrut',
      'רחוקים אבל שווים': 'Far but Equal'
    },
    UIP: [
      [/^(.+?) כלים לניתוח התחבורה הציבורית — במה לבחור\?$/, function (m, n) { return NUM[n] ? EN[NUM[n]] + ' tools for analysing public transport. Which one do you need?' : m; }],
      [/^🔒 (.+) · (בבנייה|בטא)$/, function (m, a, b) { return '🔒 ' + I.part(a) + ' · ' + (b === 'בטא' ? 'Beta' : 'Under construction'); }],
      [/^בטא (\S+)$/, 'Beta $1']
    ]
  });
})(window.KBI18N);
/* משחק הקווים וקו באג נשארים בעברית (המשחק — גרסת בטא קפואה; קו באג — מריפו אחר): בדף באנגלית מסומן "(Hebrew)" ליד השם
   בכרטיס ובתווית שסביב העין, והקישור מסומן hreflang="he" (גם בשם לקורא מסך) */
(function (I) {
  if (!I || !I.en) return;
  var HE = '[data-k="game"],[data-k="kavbug"]';
  I.css('html[data-kb-lang="en"] .kbh .card:is(' + HE + ') h2::after,html[data-kb-lang="en"] .kbh .orb:is(' + HE + ') b::after{content:" (Hebrew)";font-size:.62em;font-weight:600;letter-spacing:0;opacity:.7;white-space:nowrap}' +
    // "Open" בכרטיס: החץ פונה קדימה — באנגלית ימינה
    'html[data-kb-lang="en"] .kbh .card .go svg{transform:scaleX(-1)}');
  function mark() {
    document.querySelectorAll('a' + HE.split(',').join(',a')).forEach(function (a) {
      if (a.getAttribute('hreflang') !== 'he') a.setAttribute('hreflang', 'he');
      var l = a.getAttribute('aria-label');
      if (l && !/[\u0590-\u05FF]/.test(l) && !/\(Hebrew\)$/.test(l)) a.setAttribute('aria-label', l + ' (Hebrew)');
    });
  }
  function start() { mark(); var t = 0; new MutationObserver(function () { if (!t) t = setTimeout(function () { t = 0; mark(); }, 150); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-label'] }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window.KBI18N);
