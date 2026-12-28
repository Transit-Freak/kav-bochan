/* המחירון באנגלית (i18n/i18n.js, fares/index.html). המפתח: הטקסט בעברית בדיוק כמו שמוצג בדף (רווחים מכווצים).
   טקסט עם מספרים, מרחקים ומחירים — תבנית ב-UIP. שמות תחנות, ערים ויעדים — רק מ-GTFS (I.part); שם בלי תרגום
   נשאר בעברית (K). שמות המוצרים: Rav-Kav, stored value, daily pass, monthly pass — כמו שמשרד התחבורה ורב-קו קוראים להם.
   טקסט חדש או שהשתנה ב-fares/index.html — להוסיף כאן את האנגלית. */
(function (I) {
  if (!I) return;
  var P = function (s) { return I.part(s); };
  var O = function (s) { return I.op ? I.op(s) : I.part(s); };
  var K = function (s) { var x = I.part(s); return x !== s ? x : '\u2068' + s + '\u2069'; };
  var KO = function (a) { var o = O(a); return o && o !== a ? o : K(a); };
  // צבעי אזורי התעריף (bus.gov.il)
  var ZN = { 'צהוב': 'Yellow', 'ירוק': 'Green', 'תכלת': 'Light blue', 'כחול': 'Blue', 'סגול': 'Purple', 'אפור': 'Gray' };
  var KM = function (s) { return s.replace(/ ק"מ$/, ' km').replace(/^מעל (.+)$/, 'over $1'); };
  // יעד הקו מ-line-history: "תחנה-עיר ↔ תחנה-עיר-1#" (כיוון וחלופה בסוף)
  function dest(s) {
    var m = /^(.+) ↔ (.+?)(-\d+[#\u05d0-\u05ea\d]*)?$/.exec(String(s).trim());
    if (!m) return K(s);
    var suf = m[3] || '';
    return K(m[1]) + ' ↔ ' + K(m[2]) + (/[\u0590-\u05FF]/.test(suf) ? '\u2068' + suf + '\u2069' : suf);
  }
  // שם תחנה בתוך משפט: "תחנה · עיר" או "תחנה"
  var ST = function (s) { return String(s).split(' · ').map(K).join(' · '); };
  var NOTE = {
    'מרחק אווירי בין תחנות העלייה והירידה (כך נקבע התעריף הרשמי)': 'Straight-line distance between the boarding and alighting stops (this is how the official fare is set)',
    'מרחק אווירי בין התחנות': 'Straight-line distance between the stops'
  };
  function note(s) {
    if (NOTE[s]) return NOTE[s];
    var m = /^מרחק אווירי בין התחנות · מחושב למרכז (.+) — המחיר לתחנה אחרת בעיר עשוי להיות שונה$/.exec(s);
    if (m) return NOTE['מרחק אווירי בין התחנות'] + ' · Calculated for the center of ' + m[1].split(' ול').map(K).join(' and ') + '. The price from another stop in the city may differ';
    m = /^רכבת ישראל · (.+) ← (.+?)( · הזוג הזה לא נמצא במחירון הרשמי, המחיר משוער לפי המרחק)?$/.exec(s);
    if (m) return 'Israel Railways · ' + K(m[1]) + ' → ' + K(m[2]) + (m[3] ? ' · This pair is not in the official price list, so the price is estimated by distance' : '');
    return null;
  }

  var UI = {
    // בדף הזה "אשכול" הוא רק המועצה האזורית (עיר ב-GTFS: Eshkol), לא "Cluster" של common-en.js
    'אשכול': 'Eshkol',
    // הכותרת והבחירה
    'המחירון — כמה עולה כל קו בתחבורה הציבורית': 'Fares: how much every public transport line costs',
    'המחיר הרשמי לנסיעה שלכם': 'The official price of your trip',
    'בחרו איך לחפש': 'Choose how to search',
    'בחרו קו ותחנות, שתי תחנות או שתי תחנות רכבת — ונציג את המחיר.': 'Pick a line and stops, two stops or two train stations, and we will show the price.',
    'איך זה מחושב': 'How it is calculated',
    'בחלק מהקווים המחיר אחיד לכל הקו, ובשאר הוא תלוי במרחק בין תחנת העלייה לירידה. הכלי מזהה לבד את סוג הקו ומציג את המחיר הנכון.': 'On some lines the price is the same for the whole line; on the rest it depends on the distance between the boarding and alighting stops. The tool detects the line type and shows the right price.',
    'לפי קו': 'By line', 'לפי תחנות': 'By stops', 'לפי רכבת': 'By train',
    '🏷️ מגיעה לי הנחה?': '🏷️ Am I eligible for a discount?',
    'חיפוש קו': 'Search for a line', 'הקלידו מספר קו… (למשל 351)': 'Type a line number… (for example 351)',
    'תחנת עלייה': 'Boarding stop', 'תחנת ירידה': 'Alighting stop', 'החלפת כיוון': 'Switch direction', 'החלפת כיוון הנסיעה': 'Switch the trip direction',
    'מתחנת רכבת': 'From train station', 'לתחנת רכבת': 'To train station', 'בחרו תחנה…': 'Pick a station…',
    'מתחנת…': 'From stop…', 'עד תחנת…': 'To stop…', 'שם תחנה, עיר או כתובת…': 'Stop name, city or address…',
    'ניקוי תחנת המוצא': 'Clear the origin stop', 'ניקוי תחנת היעד': 'Clear the destination stop',
    'אפשר גם ללחוץ על המפה כדי לבחור את התחנה הקרובה — קודם מוצא, אח"כ יעד': 'You can also click the map to pick the nearest stop: origin first, then destination',
    '🔍 התקרבו על המפה כדי לבחור תחנה בלחיצה מדויקת': '🔍 Zoom in on the map to pick a stop with a precise click',
    // תוצאה ריקה והודעות
    'בחרו קו ותחנות, או שתי תחנות — והמחיר יופיע כאן': 'Pick a line and stops, or two stops, and the price will show here',
    'בחרו שתי תחנות — והמחיר יופיע כאן': 'Pick two stops and the price will show here',
    'בחרו שתי תחנות רכבת — והמחיר יופיע כאן': 'Pick two train stations and the price will show here',
    'בחרו שתי תחנות שונות': 'Pick two different stops', 'טוען את תחנות הרכבת…': 'Loading the train stations…',
    'תחנות הרכבת לא נטענו. נסו שוב.': 'The train stations did not load. Try again.',
    'אין מספיק נתוני תחנות לקו הזה כדי לחשב מרחק': 'There is not enough stop data for this line to calculate a distance',
    '⚠ שגיאה בטעינת נתוני הקו — נסו שוב': '⚠ Error loading the line data. Try again',
    '⚠ שגיאה בטעינת רשימת הקווים — רעננו את הדף ונסו שוב': '⚠ Error loading the list of lines. Refresh the page and try again',
    '⏳ טוען את רשימת הקווים…': '⏳ Loading the list of lines…', 'לא נמצא קו תואם': 'No matching line found',
    '⚠ שגיאה בטעינת רשימת התחנות — עברו לשונית וחזרו כדי לנסות שוב': '⚠ Error loading the list of stops. Switch tabs and come back to try again',
    '⏳ טוען את רשימת התחנות…': '⏳ Loading the list of stops…', 'לא נמצאה תחנה תואמת': 'No matching stop found',
    '⏳ מחפש כתובות…': '⏳ Searching addresses…', '📍 כתובות:': '📍 Addresses:', 'התחנות הקרובות לכתובת:': 'Stops near the address:',
    '📍 גם כתובת לא נמצאה — כדאי לכתוב רחוב + עיר (למשל "הרצל 10 חדרה") ולבדוק את האיות': '📍 No address found either. Try street + city (for example "הרצל 10 חדרה") and check the spelling',
    'הכתובת': 'The address',
    'הקו הזה לא נמצא במחירון היום': 'This line is not in the fare list today',
    // סוגי קווים
    'אוטובוס': 'Bus', 'קו לפי דרישה': 'On-demand line', 'רכבת': 'Train', 'רכבת קלה': 'Light rail',
    // התוצאה
    'המחיר המודגש מתאים לנסיעה שבחרתם': 'The highlighted price matches the trip you picked',
    'לא זמין': 'Not available', 'אין כרטיס כזה למרחק הזה': 'There is no such ticket for this distance',
    'נסיעה בודדת · אוטובוס': 'Single ride · Bus', 'נסיעה בודדת · רכבת': 'Single ride · Train',
    'חופשי יומי': 'Daily pass', 'חופשי יומי + רכבת': 'Daily pass + train', 'חופשי חודשי ארצי': 'National monthly pass',
    'חופשי חודשי + רכבת': 'Monthly pass + train', 'חופשי חודשי · פריפריה': 'Monthly pass · Periphery',
    '🎫 לקו הזה תעריף רשמי אחיד: מחיר הנסיעה קבוע לכל אורכו, בלי תלות במרחק.': '🎫 This line has an official flat fare: the price is the same along the whole line, whatever the distance.',
    '🏝️ הנסיעה נוגעת באזור אילת — מוצג מחיר הפטור ממע"מ (המחיר הארצי חלקי 1.18).': '🏝️ The trip touches the Eilat area, so the VAT-free price is shown (the national price divided by 1.18).',
    '🚆 מחיר הרכבת נלקח ישירות מהמחירון הרשמי לזוג התחנות הזה.': '🚆 The train price is taken directly from the official price list for this pair of stations.',
    '⚖️ המרחק כמעט בדיוק על גבול בין שני אזורים — במקרים כאלה המחיר בפועל נקבע לפי מדידת משרד התחבורה, שיכולה ליפול לכל צד של הגבול.': '⚖️ The distance is almost exactly on the border between two zones. In such cases the actual price follows the Ministry of Transport measurement, which can fall on either side of the border.',
    '🚌 בקווים העירוניים והאזוריים באילת המחיר 6.77 ₪. המחיר למעלה הוא לנסיעה בקו בינעירוני.': '🚌 On urban and regional lines in Eilat the price is ₪6.77. The price above is for an intercity line.',
    '🚆 קו רכבת/רק"ל — המנוי "חופשי חודשי ארצי" הרגיל לא כולל רכבת, צריך את המנוי "+ רכבת".': '🚆 Train / light rail line: the regular "National monthly pass" does not include the train. You need the "+ train" pass.',
    // טבלת התעריפים
    'טבלת התעריפים המלאה': 'The full fare table',
    'נסיעה בודדת כוללת נסיעת מעבר חינם בין קווים תוך 90 דקות. חופשי יומי וחודשי נמכרים כמנוי נפרד ולא בהכרח כדאיים לנסיעה בודדת.': 'A single ride includes a free transfer between lines within 90 minutes. Daily and monthly passes are sold separately and are not necessarily worth it for a single ride.',
    'באילת המחירים זולים יותר, כי אין בה מע"מ. שורת "פריפריה" היא החופשי החודשי לנסיעות קצרות מחוץ למטרופולינים.': 'Prices in Eilat are lower because there is no VAT there. The "Periphery" row is the monthly pass for short trips outside the metropolitan areas.',
    'אזור / מרחק': 'Zone / distance', 'נסיעה בודדת': 'Single ride', '+ רכבת': '+ train', 'חופשי חודשי': 'Monthly pass', 'ארצי': 'national',
    'פריפריה': 'Periphery', 'מחוץ למטרופולינים · עד 40 ק"מ': 'Outside metro areas · up to 40 km',
    // מקורות
    'לפי נתוני משרד התחבורה הרשמיים.': 'Based on official Ministry of Transport data.',
    '📚 מאיפה המידע ומה המגבלות?': '📚 Where the data comes from, and its limits',
    'טבלת התעריפים': 'Fare table',
    '— של משרד התחבורה (': 'from the Ministry of Transport (',
    '), ונבדקת כל שבוע מול הטבלה הרשמית בקובצי הקווים.': '), checked every week against the official table in the line files.',
    '— פורסמה על ידי הרשות הארצית לתחבורה ציבורית, משרד התחבורה.': 'published by the National Public Transport Authority, Ministry of Transport.',
    '— נבדק ידנית ב-14.8.2026, ובנוסף אומת מול טבלת התעריפים הרשמית שבקובצי ה-GTFS (fare_rules) על כל 968 אלף זוגות התחנות המתומחרים בה: 99.85% התאמה מלאה, והשאר — זוגות שהמשרד סיווג אחרת (רובם צמודים ממש לגבול אזור) — מיושרים אוטומטית לפי הטבלה הרשמית, שמתעדכנת כאן כל שבוע.': 'checked by hand on 14.8.2026, and also verified against the official fare table in the GTFS files (fare_rules) on all 968 thousand priced stop pairs: 99.85% match exactly. The rest, pairs the Ministry classified differently (most of them right on a zone border), are aligned automatically to the official table, which is updated here every week.',
    'המרחק': 'Distance',
    '— קו אווירי בין תחנת העלייה לירידה, כמו שמשרד התחבורה מחשב.': 'a straight line between the boarding and alighting stops, as the Ministry of Transport calculates it.',
    'איך נמדד המרחק': 'How the distance is measured',
    '— בשני המצבים: קו אווירי ישיר בין תחנת העלייה לתחנת הירידה. זו לא הפשטה שלנו — כך משרד התחבורה עצמו קובע את אזור התעריף (נבדק אמפירית מול המחירים הרשמיים; מדידה לאורך המסלול דווקא טועה בכ-6% מהמקרים, כי היא מענישה קווים מפותלים).': 'in both modes: a direct straight line between the boarding stop and the alighting stop. This is not our simplification. It is how the Ministry of Transport itself sets the fare zone (checked against the official prices; measuring along the route is actually wrong in about 6% of cases, because it penalizes winding lines).',
    'תעריף אחיד': 'Flat fare',
    '— ביותר ממחצית הקווים המחיר קבוע לכל הקו. הכלי מזהה אותם לבד.': 'on more than half of the lines the price is the same for the whole line. The tool detects them.',
    'קווים בתעריף אחיד': 'Flat-fare lines',
    '— יותר ממחצית הקווים בארץ (עירוניים, שאטלים ועוד) מתומחרים רשמית במחיר קבוע לכל הקו, בלי תלות במרחק. הכלי מזהה אותם ומציג את המחיר האחיד — וגם במצב "לפי תחנות": הכלי מצליב אילו קווים עוצרים בשתי התחנות שנבחרו, ואם ביניהן נוסעים רק קווי תעריף אחיד, זה המחיר שמוצג.': 'more than half of the lines in Israel (urban, shuttles and more) officially have a fixed price for the whole line, whatever the distance. The tool detects them and shows the flat price. Also in "By stops" mode: the tool checks which lines stop at both selected stops, and if only flat-fare lines run between them, that is the price shown.',
    '— מתומחרת רשמית לפי מחירון תחנות ולא לפי מרחק אווירי, שנוטה מעט לטובת הנוסע. כשבוחרים שתי תחנות רכבת, מוצג המחיר המדויק מהמחירון הרשמי.': 'is officially priced by a station price list, not by straight-line distance, and it leans slightly in the passenger\'s favor. When you pick two train stations, the exact price from the official list is shown.',
    '— נסיעה מאילת או אליה זולה בכ-15% (בלי מע"מ), בשני הכיוונים.': 'a trip from or to Eilat is about 15% cheaper (no VAT), in both directions.',
    'אזור אילת': 'Eilat area',
    '— נסיעות שנוגעות בליבת אילת (העיר, אילות, באר אורה ונמל רמון) זולות בכ-15% (פטור ממע"מ): 6.77 ₪ במקום 8 ₪ בעירוני, וכן הלאה — המחיר הארצי חלקי 1.18. ההנחה חלה בשני הכיוונים, גם ביציאה מאילת וגם בכניסה אליה (בדקנו: מתוך 4,261 זוגות מחירי אילת רשמיים — אפס עם מחיר שונה בין הכיוונים). הקווים העירוניים של אילת והאזוריים של חבל אילות הם בתעריף אחיד 6.77 ₪ לכל הקו. נסיעות פנים-ערבה שלא נוגעות באילת (יטבתה↔קטורה וכו\') הן במחיר ארצי מלא, כולל 87.32 ₪ לנסיעות הארוכות מעל 225 ק"מ.': 'trips that touch the core of Eilat (the city, Eilot, Be\'er Ora and Ramon Airport) are about 15% cheaper (VAT exempt): ₪6.77 instead of ₪8 on urban lines, and so on, the national price divided by 1.18. The discount applies in both directions, leaving Eilat and entering it (we checked: of 4,261 official Eilat price pairs, none has a different price between directions). Eilat urban lines and Hevel Eilot regional lines have a flat fare of ₪6.77 for the whole line. Trips inside the Arava that do not touch Eilat (Yotvata↔Ketura and so on) pay the full national price, including ₪87.32 for long trips over 225 km.',
    'סוגי קווים': 'Line types',
    '— אוטובוס, קווי דרישה, רכבת ורכבת קלה נכללים במחשבון (בקווי רכבת/רק"ל מוצג מחיר הרכבת, לא האוטובוס). מוניות שירות וכבלים לא נכללים — יש להם מבנה תעריפים נפרד לגמרי.': 'bus, on-demand lines, train and light rail are included in the calculator (for train and light rail lines the train price is shown, not the bus price). Shared taxis and cable cars are not included; they have a completely separate fare structure.',
    '🎟️ המחירים מלאים, בלי הנחות גיל או סטודנט.': '🎟️ Prices are full prices, without age or student discounts.',
    'פירוט הנחות ›': 'Discount details ›',
    '🎟️ הנחות (ילד/נוער, אזרח ותיק, גיל 67+ ועוד) לא מחושבות כאן — מוצג המחיר המלא בלבד. מחירי המנויים (חופשי יומי וחודשי) לא קיימים בקובצי ה-GTFS, ולכן הם מושווים אוטומטית כל שבוע למחירון הרשמי של רב-פס.': '🎟️ Discounts (child/youth, senior citizen, age 67+ and more) are not calculated here; only the full price is shown. Pass prices (daily and monthly) are not in the GTFS files, so they are compared automatically every week with the official Rav-Pass price list.',
    'חיפוש כתובות': 'Address search',
    '— במצב "לפי תחנות" אפשר להקליד גם כתובת; האיתור נעשה מול מרשם הכתובות הארצי (GovMap, מרכז מיפוי ישראל), עם Nominatim של OpenStreetMap כגיבוי. הכתובת שהוקלדה נשלחת לשירותים האלה בלבד.': 'in "By stops" mode you can also type an address. It is looked up in the national address registry (GovMap, Survey of Israel), with OpenStreetMap Nominatim as a backup. The address you type is sent only to these services.',
    'מצאתם מחיר שגוי?': 'Found a wrong price?',
    '— למרות כל הבדיקות, יכולות להיות טעויות: תעריפים מתעדכנים, ונתוני המקור לא תמיד מושלמים.': 'despite all the checks, there may be mistakes: fares get updated, and the source data is not always perfect.',
    'דווחו בטופס קצר': 'Report it in a short form', 'ואתקן (או במייל:': 'and I will fix it (or by email:',
    'נבנה ומתוחזק על ידי שלמה הרטמן · רעיון האתר: קובי משה · חלק ממשפחת': 'Built and maintained by Shlomo Hartman · Site idea: Kobi Moshe · Part of the',
    '· יכולות להיות טעויות —': 'family · There may be mistakes:', 'מצאתם? דווחו ואתקן': 'Found one? Report it and I will fix it',
    // דיווח על טעות
    '🛠️ דיווח על טעות': '🛠️ Report a mistake', 'מה שגוי?': 'What is wrong?',
    'למשל: נסעתי בקו הזה אתמול ושילמתי 14.5 ₪, לא 8 ₪': 'For example: I rode this line yesterday and paid ₪14.5, not ₪8',
    'איך לחזור אליכם? (לא חובה)': 'How can we reach you? (optional)', 'מייל או טלפון': 'Email or phone', 'שליחה': 'Send',
    '💡 טיפ: חשבו קודם את הנסיעה הבעייתית — והדיווח יכלול אותה אוטומטית.': '💡 Tip: calculate the problem trip first, and the report will include it automatically.',
    'כתבו מה שגוי ואז שלחו': 'Write what is wrong, then send', '⏳ שולח…': '⏳ Sending…', '✅ נשלח — תודה רבה!': '✅ Sent. Thank you!',
    '⚠ השליחה נכשלה —': '⚠ Sending failed:', 'שלחו במייל במקום': 'send by email instead',
    // מגיעה לי הנחה?
    'מגיעה לי הנחה לפי מקום המגורים?': 'Am I eligible for a discount by where I live?',
    'הנחת פריפריה ושכונות: בחרו עיר ורחוב ובדקו אם מגיעה לכם הנחה. הבדיקה כאן היא לערים שבהן הזכאות משתנה בין שכונות.': 'Periphery and neighborhood discount: pick a city and street to check if you are eligible. This check is for cities where eligibility varies between neighborhoods.',
    'עיר או יישוב': 'City or town', 'רחוב': 'Street', 'מס׳ בית': 'House no.', "מס' בית": 'House no.',
    'טוען את הקובץ…': 'Loading the file…', 'הנתונים עוד לא זמינים — נסו שוב מאוחר יותר': 'The data is not available yet. Try again later',
    'הקובץ לא נטען — נסו לרענן': 'The file did not load. Try refreshing',
    'בחרו עיר מהרשימה': 'Pick a city from the list', 'ביישוב הזה הזכאות זהה בכל הרחובות. בודקים אותה דרך רב-קו.': 'In this town eligibility is the same on every street. Check it through Rav-Kav.',
    'בחרו רחוב מהרשימה': 'Pick a street from the list', 'הרחוב לא מופיע בקובץ של היישוב': 'The street is not in the file for this town',
    'ברחוב הזה הזכאות תלויה במספר הבית — הקלידו אותו': 'On this street eligibility depends on the house number. Type it in',
    'מספר הבית לא מופיע בקובץ': 'The house number is not in the file',
    '50% הנחה': '50% discount', 'בכל התחבורה הציבורית, לתושבי הכתובת': 'on all public transport, for residents of this address',
    'לא זכאים להנחה לפי מקום המגורים': 'Not eligible for a discount by place of residence',
    'ייתכן שמגיעה הנחה אחרת: גיל, סטודנטים, חיילים, נכות': 'Another discount may apply: age, students, soldiers, disability',
    'מדד חברתי-כלכלי': 'Socio-economic index', 'מדד פריפריה': 'Periphery index', 'מתוך 10': 'of 10',
    'לפי המדדים האלה משרד התחבורה קובע את הזכאות.': 'The Ministry of Transport sets eligibility by these indexes.',
    'נסיעה בודדת באוטובוס בעיר:': 'A single urban bus ride:', 'במקום': 'instead of',
    // האזור האישי
    '⭐ הקווים שלי:': '⭐ My lines:', '⭐ נסיעות שמורות:': '⭐ Saved trips:',
    // a11y.js — שורת זכויות היוצרים מסתיימת ב-" ·" ולכן הפיצול לפי מפרידים של המנוע לא מתרגם אותה
    '© 2026 שלמה הרטמן · נבנה בעזרת בינה מלאכותית לפי הנחיותיו · מותר לצטט ולקשר בציון המקור ·': '© 2026 Shlomo Hartman · Built with AI, following his directions · You may quote and link with credit ·'
  };
  for (var z in ZN) UI[z] = ZN[z];

  var NUM = '(\\d[\\d,.]*)';
  var R = function (s) { return new RegExp('^' + s + '$'); };
  var UIP = [
    [/^בטא (\S+)$/, 'Beta $1'],
    // תחנת הרכבת בעזריאלי: בנתוני הרכבת רק "השלום", והכלי מוסיף "תל אביב" (כמו Tel Aviv Center / Tel Aviv Haganah ב-GTFS)
    [/^תל אביב השלום$/, function (m) { var x = P('השלום'); return x !== 'השלום' ? 'Tel Aviv ' + x : m; }],
    // מרחקים ומחירים
    [/^(\d[\d.]*)–(\d[\d.]*) ק"מ$/, '$1–$2 km'], [/^מעל (\d+) ק"מ$/, 'over $1 km'],
    [R(NUM + ' מ[׳\']'), '$1 m'], [R(NUM + ' ק"מ'), '$1 km'],
    [/^באילת: ₪([\d.]+)$/, 'In Eilat: ₪$1'],
    [/^אזור (\S+) · (.+)$/, function (m, z, l) { return ZN[z] ? ZN[z] + ' zone · ' + KM(l) : m; }],
    [/^(.+): כ-([\d.]+) ק"מ$/, function (m, n, k) { var x = note(n); return x ? x + ': about ' + k + ' km' : m; }],
    // רשימת התחנות של הקו (select): "שם · מס' 12345"
    [/^(.+) · מס' (\d+)$/, function (m, a, n) { return ST(a) + ' · No. ' + n; }],
    [/^מרכז (.+): (.+) · מס' (\d+)$/, function (m, c, a, n) { return 'Center of ' + K(c) + ': ' + K(a) + ' · No. ' + n; }],
    // הקו שנבחר: "🚌 351 · יעד (מפעיל)"
    [/^· (.+ ↔ .+)$/, function (m, d) { return '· ' + dest(d); }],
    [/^(.+ ↔ .+)$/, function (m, d) { return dest(d); }],
    [/^\((.+)\)$/, function (m, a) { return '(' + KO(a) + ')'; }],
    // לפי תחנות
    [/^📍 מרכז (.+)$/, function (m, c) { return '📍 Center of ' + K(c); }],
    [/^מרכז (.+) — לתחנה מדויקת לחצו עליה במפה$/, function (m, c) { return 'Center of ' + K(c) + '. For an exact stop, click it on the map'; }],
    [/^מוצא: (.+)$/, function (m, a) { return 'Origin: ' + K(a); }], [/^יעד: (.+)$/, function (m, a) { return 'Destination: ' + K(a); }],
    // הערות התעריף האחיד
    [/^🎫 בין שתי התחנות נוסעים רק קווים בתעריף אחיד \(קווים (.+)\) — המחיר קבוע לכל הקו, בלי תלות במרחק\.$/, '🎫 Only flat-fare lines run between the two stops (lines $1). The price is the same for the whole line, whatever the distance.'],
    [/^🎫 בין שתי התחנות נוסע רק קו אחד, בתעריף אחיד \(קו (.+)\) — המחיר קבוע לכל הקו, בלי תלות במרחק\.$/, '🎫 Only one line runs between the two stops, with a flat fare (line $1). The price is the same for the whole line, whatever the distance.'],
    [/^🎫 קווים (.+) בתעריף אחיד: המחיר בהם ₪([\d.]+)\. המחיר למעלה הוא לשאר הקווים\.$/, '🎫 Lines $1 have a flat fare of ₪$2. The price above is for the other lines.'],
    [/^🎫 קו (.+) בתעריף אחיד: המחיר בו ₪([\d.]+)\. המחיר למעלה הוא לשאר הקווים\.$/, '🎫 Line $1 has a flat fare of ₪$2. The price above is for the other lines.'],
    [/^📋 האזור הותאם לטבלת התעריפים הרשמית — משרד התחבורה מסווג את זוג התחנות הזה לאזור ה(\S+), למרות שלפי המרחק לבדו הוא היה נופל לאזור ה(\S+)\.$/, function (m, a, b) { return '📋 The zone was matched to the official fare table: the Ministry of Transport puts this pair of stops in the ' + (ZN[a] || a) + ' zone, although by distance alone it would fall in the ' + (ZN[b] || b) + ' zone.'; }],
    [/^המחיר המודגש מתאים לנסיעה שבחרתם · "לא זמין" — אין כרטיס כזה למרחק הזה$/, 'The highlighted price matches the trip you picked · "Not available": there is no such ticket for this distance'],
    // דיווח
    [/^🎫 מצורף לדיווח אוטומטית: (.+)$/, function (m, a) { return '🎫 Attached to the report automatically: ' + a; }],
    // הנחה
    [/^לפי קובץ "זכאות להנחה בתחבורה ציבורית" של משרד התחבורה(?: \(עודכן ([\d.]+)\))?\. את ההנחה מפעילים בפרופיל ברב-קו\.$/, function (m, d) { return 'Based on the Ministry of Transport file "Eligibility for public transport discounts"' + (d ? ' (updated ' + d + ')' : '') + '. You activate the discount in your Rav-Kav profile.'; }],
    [/^(\d+) ₪$/, '₪$1'],
    // נסיעות שמורות
    [/^(🚆 )?([^←]+) ← ([^←]+)$/, function (m, t, a, b) { return (t || '') + K(a.trim()) + ' → ' + K(b.trim()); }],
    [/^לא נמצאה תחנת רכבת בשם (.+)$/, function (m, a) { return 'No train station named ' + K(a); }],
    [/^לא נמצאה תחנה או עיר בשם (.+)$/, function (m, a) { return 'No stop or city named ' + K(a); }]
  ];
  I.add({ UI: UI, UIP: UIP });
  // מפתח עם ״ או ׳ — גם בגרסה שהמנוע מחפש (כמו ב-bus-en.js)
  var keys = Object.keys(I.UI);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i]; if (!/["']/.test(k)) continue;
    var a = k.replace(/"/g, '״').replace(/'/g, '׳');
    if (!Object.prototype.hasOwnProperty.call(I.UI, a)) I.UI[a] = I.UI[k];
  }
})(window.KBI18N);
