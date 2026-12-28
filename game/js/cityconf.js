// העיר שבמשחק. כל עיר היא מפה נפרדת (שלב נפרד) עם שמירה משלה.
// הרשימה: world/cities.json (שם ותיקייה לכל עיר; אותו קובץ משמש את כלי הבנייה ב-tools/).
// הבחירה: ‎?city=<מזהה> בכתובת, אחרת העיר האחרונה שנבחרה במכשיר (busgame.city), אחרת ברירת המחדל.
// השמירות: busgame.<מזהה העיר>.<שם> — לקריית מלאכי אלה בדיוק המפתחות שהיו עד עכשיו, כך ששמירה קיימת לא משתנה.
export const DEFAULT_CITY = 'kiryat-malachi';
const CHOICE = 'busgame.city';
const ok = s => typeof s === 'string' && /^[a-z0-9-]{1,40}$/.test(s);
let id = null;
try { id = new URLSearchParams(location.search).get('city'); } catch { }
if (!ok(id)) { try { id = localStorage.getItem(CHOICE); } catch { } }
export const CITY_ID = ok(id) ? id : DEFAULT_CITY;
export const cityKey = name => `busgame.${CITY_ID}.${name}`;
// מפתח שהיה משותף לפני שהיו ערים (בלי מזהה עיר): בקריית מלאכי נשאר כמו שהיה, בעיר אחרת — לפי העיר
export const legacyKey = name => CITY_ID === DEFAULT_CITY ? `busgame.${name}` : cityKey(name);

// חניונים שאוטובוסים מורשים לחנות בהם במסוף (sim.js, parkplan.js): רשימה ידנית לכל עיר — מזהה OSM, שם, ונקודה בתוך החניון.
// אדם אישר רק את החניון הזה (ליד מרכז ביג קסטינה, כ-15,500 מ"ר). לא להוסיף חניונים אחרים בלי אישור
const BUS_LOTS = {
  'kiryat-malachi': [{ osm: 84013230, name: 'חניון מרכז ביג קסטינה', lat: 31.72800, lon: 34.75507 }],
  // נוף הגליל: החניון היחיד שמסומן באוטובוסים ב-OSM (bus=designated, כ-5,100 מ"ר, בצד של נצרת). שלמה אישר 16.12
  'nof-hagalil': [{ osm: 930413113, name: 'חניון האוטובוסים', lat: 32.69931, lon: 35.29689 }],
  // רחובות: חניון אגד ברחוב לובה אליאב (קו 15 מתחיל ונגמר בו; כ-2,500 מ"ר). ב-OSM מסומן כבניין — as_parking ב-world/cities.json. אושר על ידי שלמה (20.12)
  'rehovot': [{ osm: 149582159, name: 'חניון אגד', lat: 31.89142, lon: 34.78337 }],
  // בית שמש: חניה משולבת (שלמה אישר 28.12) — חניון ביג ליד מסוף הרכבת (כ-11,900 מ"ר, שם מתחילים ונגמרים רוב הקווים העירוניים),
  // והחניה המסומנת לאוטובוסים ב-OSM ליד מסוף אליהו הנביא ברמת בית שמש (bus=designated, כ-410 מ"ר)
  'beit-shemesh': [{ osm: 92117930, name: 'חניון ביג', lat: 31.75723, lon: 34.98742 },
    { osm: 1196927747, name: 'חניון האוטובוסים ברמת בית שמש', lat: 31.70546, lon: 34.99985 }],
};
export const busLots = () => BUS_LOTS[CITY_ID] || [];

// פרטי העיר הנוכחית (מתמלא ב-loadCities): name — השם להצגה, dir — תיקיית קבצי העולם (עם / בסוף)
export const cityInfo = { id: CITY_ID, name: '', dir: 'world/', all: {} };
export async function loadCities() {
  const d = await (await fetch('world/cities.json')).json();
  cityInfo.all = d.cities || {};
  const c = cityInfo.all[CITY_ID];
  if (!c) { forget(); throw new Error('אין עיר כזו: ' + CITY_ID); }
  cityInfo.name = c.name; cityInfo.dir = c.dir.replace(/\/*$/, '/');
  cityInfo.entries = c.entries || null; cityInfo.towns = c.towns || null;      // residents.js: מי שבא מבחוץ
  cityInfo.inspDay = c.inspectors_day || [1, 3];      // ops.js: כמה פעמים ביום פקחים מחכים בתחנה ועולים (מינימום, מקסימום)
  return cityInfo;
}
function forget() { try { localStorage.removeItem(CHOICE); } catch { } }
// מעבר לעיר אחרת: הבחירה נשמרת, והדף נטען מחדש עם העולם והשמירה של העיר
export function switchCity(to) {
  if (!ok(to) || to === CITY_ID) return;
  try { localStorage.setItem(CHOICE, to); } catch { }
  const u = new URL(location.href); u.searchParams.set('city', to); location.href = u.toString();
}
// עיר שהקבצים שלה לא נטענו (עוד לא נבנתה): חוזרים לברירת המחדל
export function backToDefault() {
  if (CITY_ID === DEFAULT_CITY) return false;
  forget(); const u = new URL(location.href); u.searchParams.delete('city'); location.replace(u.toString()); return true;
}
// האם המפתח שייך לעיר הנוכחית (ל"התחל מחדש": מוחקים רק את העיר הזו; מפתחות כלליים ישנים שייכים לברירת המחדל)
export function ownKey(k) {
  if (k === CHOICE || !k.startsWith('busgame.')) return false;
  if (k.startsWith(`busgame.${CITY_ID}.`)) return true;
  if (CITY_ID !== DEFAULT_CITY) return false;
  return !Object.keys(cityInfo.all).some(c => c !== CITY_ID && k.startsWith(`busgame.${c}.`));
}
