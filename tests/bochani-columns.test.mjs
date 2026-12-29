// בוחני (bochani/bot.js) קורא עמודות לפי מספר מתוך קובצי הנתונים של האתר. כאן נבדק, על הנתונים עצמם,
// שבכל עמודה ש-COL ב-bot.js מצביע עליה יש את מה שמצופה ממנה. אם סדר העמודות ישתנה, הבדיקה נכשלת
// עם שם הקובץ והעמודה, במקום שבוחני יענה בשקט תשובה שגויה (שלמה 29.12).
// הנתונים נקראים מהריפו (ב-GitHub יש את כולם), או מתיקייה ב-BOCHANI_DATA. קובץ שחסר בעותק המקומי — מדולג.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = process.env.BOCHANI_DATA || REPO;
const src = fs.readFileSync(path.join(REPO, 'bochani/bot.js'), 'utf8');
const m = src.match(/\/\/ COL-JSON-START\s*const COL = ([\s\S]*?);\s*\/\/ COL-JSON-END/);
const COL = m ? JSON.parse(m[1]) : null;

function load(rel) {
  const p = path.join(ROOT, rel);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
}
const isStr = (x) => typeof x === 'string' && x.trim() !== '';
const isInt = (x) => Number.isInteger(x) && x >= 0;
const isDate = (x) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);

// כל עמודה: מה היא צריכה להיות, ובכמה מהשורות לפחות (עמודה שיכולה להיות ריקה — חלק)
function check(file, rows, cols, rules) {
  assert.ok(rows.length > 50, `${file}: רק ${rows.length} שורות`);
  for (const [name, [ok, desc, share = 0.98]] of Object.entries(rules)) {
    assert.ok(name in cols, `COL ב-bot.js: חסרה העמודה "${name}" של ${file}`);
    const i = cols[name];
    const good = rows.filter((r) => ok(r[i])).length;
    assert.ok(good >= share * rows.length,
      `${file}: בעמודה ${i} ("${name}") אמור להיות ${desc}, אבל רק ${good} מתוך ${rows.length} שורות מתאימות. דוגמה: ${JSON.stringify(rows[0][i])}`);
  }
}

test('COL נמצא ב-bot.js', () => {
  assert.ok(COL, 'לא נמצא COL בין COL-JSON-START ל-COL-JSON-END ב-bochani/bot.js');
});

test('מדד הדיוק: שורות הקווים (bus/data/periods/30.json)', (t) => {
  const P = load('bus/data/periods/30.json');
  if (!P) return t.skip('הקובץ לא בעותק הזה');
  const R = load('bus/data/routes.json') || {};
  check('periods/30.json', P.routes, COL.route, {
    id: [(x) => isStr(x) && x in R, 'מזהה קו שקיים ב-routes.json', 0.95],
    sched: [isInt, 'מספר הנסיעות בלו"ז'],
    obs: [isInt, 'מספר הנסיעות שנצפו'],
    meas: [isInt, 'מספר ההגעות שנמדדו'],
    arr: [(x) => Array.isArray(x) && x.length === 5 && x.every(isInt), 'חמש קבוצות של הגעות (מוקדם, בזמן, איחורים)'],
    dep: [(x) => Array.isArray(x) && x.length === 5 && x.every(isInt), 'חמש קבוצות של יציאות מהתחנה הראשונה'],
  });
  const rows = P.routes.filter((r) => r[COL.route.meas] > 0);
  const bad = rows.filter((r) => r[COL.route.arr].reduce((a, b) => a + b, 0) !== r[COL.route.meas]).length;
  assert.ok(bad <= rows.length * 0.02, `periods/30.json: בעמודה "arr" הסכום לא שווה למספר ההגעות ב-${bad} שורות`);
});

test('מדד הדיוק: פרטי הקווים (bus/data/routes.json)', (t) => {
  const R = load('bus/data/routes.json');
  if (!R) return t.skip('הקובץ לא בעותק הזה');
  check('routes.json', Object.values(R), COL.meta, {
    rd: [(x) => isStr(x) && /^\d+$/.test(x), 'מק"ט (ספרות)'],
    line: [(x) => x === '' || (isStr(x) && /^\d{1,4}[א-ת]?$/.test(x)), 'מספר קו, כמו 261 או 5א (או ריק)', 0.98],
    name: [(x) => isStr(x) && x.includes('<->'), 'שם המסלול, "מוצא<->יעד"', 0.95],
    op: [(x) => isStr(x) && !/^\d+$/.test(x), 'שם המפעיל'],
    via: [(x) => x == null || typeof x === 'string', 'טקסט (אשכול) או ריק'],
  });
});

test('צי הרכבים: הרכבים (fleet/data/fleet.json)', (t) => {
  const F = load('fleet/data/fleet.json');
  if (!F) return t.skip('הקובץ לא בעותק הזה');
  const V = F.operators.flatMap((o) => o.vehicles);
  check('fleet.json', V, COL.veh, {
    plate: [(x) => isStr(x) && /^\d{5,8}$/.test(x), 'מספר רישוי'],
    first: [isDate, 'תאריך ראשון שנראה (YYYY-MM-DD)'],
    last: [isDate, 'תאריך אחרון שנראה (YYYY-MM-DD)'],
    year: [(x) => x == null || (Number.isInteger(x) && x >= 1985 && x <= 2035), 'שנתון בין 1985 ל-2035'],
    model: [(x) => x == null || (isStr(x) && !/^\d+$/.test(x)), 'שם דגם'],
    type: [(x) => x == null || (isStr(x) && x.startsWith('צבורי')), 'סוג רישיון ("צבורי ...")', 0.9],
  });
  const years = V.filter((v) => v[COL.veh.year] != null).length;
  assert.ok(years > V.length * 0.5, `fleet.json: רק ל-${years} מתוך ${V.length} רכבים יש שנתון בעמודה ${COL.veh.year}`);
});

test('צי הרכבים לפי קו (fleet/data/fleet-lines.json)', (t) => {
  const L = load('fleet/data/fleet-lines.json');
  if (!L) return t.skip('הקובץ לא בעותק הזה');
  check('fleet-lines.json', L.lines, COL.fl, {
    op: [isInt, 'מספר המפעיל (ref)'],
    line: [(x) => isStr(x) && /^\d{1,4}[א-ת]?$/.test(x), 'מספר קו', 0.95],
    name: [isStr, 'עיר או תיאור'],
    veh: [isInt, 'מספר רכבים'],
    trips: [isInt, 'מספר נסיעות'],
    models: [(x) => Array.isArray(x) && x.every((y) => Array.isArray(y) && y.length === 3 && isInt(y[0]) && y[0] < L.models.length),
      'רשימת [דגם, רכבים, נסיעות]'],
    elec: [(x) => Array.isArray(x) && x.length === 2 && x.every(isInt), '[רכבים חשמליים, נסיעות]'],
  });
});
