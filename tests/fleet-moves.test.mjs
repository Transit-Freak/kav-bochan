// בדיקות ללוגיקת "מעברים" של צי הרכבים (fleet/moves.js)
// הרצה: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const FM = require('../fleet/moves.js');

// המקרה האמיתי ששאלו עליו (16.09): סולאריס מפרקית 8130484 — "קווים" על קווי
// פתח תקווה–תל אביב, ואז מטרופולין על קווי אלעד–תל אביב (חפיפה של חודש בשידורים)
const recs = [
  { op: 18, first: '2023-01-02', last: '2023-10-02', days: 190 },
  { op: 15, first: '2023-08-31', last: '2026-09-01', days: 700 },
];
const mv = { '18': [['פתח תקווה', 'תל אביב יפו'], null], '15': [['אלעד', 'תל אביב יפו'], null] };

test('החלפת חברה נחשבת מעבר, עם התאריכים הנכונים', () => {
  const m = FM.moves(recs, mv);
  const op = m.find((x) => x.from === 'op:18' && x.to === 'op:15');
  assert.ok(op, 'קווים → מטרופולין');
  assert.equal(op.left, '2023-10-02');
  assert.equal(op.arrived, '2023-08-31');
  assert.ok(!m.some((x) => x.from === 'op:15' && x.to === 'op:18'), 'לא בכיוון ההפוך');
});

test('עיר → עיר בין חברות: פתח תקווה → אלעד כן, תל אביב → תל אביב לא', () => {
  const m = FM.moves(recs, mv);
  assert.ok(m.some((x) => x.from === 'city:פתח תקווה' && x.to === 'city:אלעד'));
  assert.ok(!m.some((x) => x.from === 'city:תל אביב יפו' && x.to === 'city:תל אביב יפו'));
  // חברה → עיר: "עזב את קווים והגיע לאלעד"
  assert.ok(m.some((x) => x.from === 'op:18' && x.to === 'city:אלעד'));
});

test('שתי חברות במקביל שנים (קבוצת אגד) — לא מעבר', () => {
  const r = [
    { op: 3, first: '2024-09-20', last: '2026-05-07', days: 300 },
    { op: 135, first: '2024-09-20', last: '2026-04-05', days: 280 },
    { op: 14, first: '2025-07-19', last: '2026-09-01', days: 200 },
  ];
  const m = FM.moves(r, null);
  assert.equal(m.length, 0, JSON.stringify(m));
});

test('בליפ של יום אצל חברה אחות מסונן עם minDays', () => {
  const r = [
    { op: 35, first: '2023-01-01', last: '2026-09-01', days: 900 },
    { op: 14, first: '2024-08-27', last: '2024-08-27', days: 1 },
  ];
  assert.equal(FM.moves(r, null).length, 0, 'תקופה שמוכלת בתוך תקופה אחרת אינה מעבר');
  const r2 = [
    { op: 14, first: '2023-01-01', last: '2024-02-05', days: 3 },
    { op: 35, first: '2024-02-06', last: '2026-09-01', days: 500 },
  ];
  assert.equal(FM.moves(r2, null).length, 1);
  assert.equal(FM.moves(r2, null, { minDays: 5 }).length, 0);
});

test('בתוך אותה חברה: מעיר לעיר רק עם רישום חודשים, ורק אם העיר הראשונה נגמרה', () => {
  const r = [{ op: 15, first: '2025-06-01', last: '2026-09-01', days: 400 }];
  const i = (y, m) => (y - 2020) * 12 + (m - 1);
  const cm = { 'באר שבע': [i(2025, 6), i(2025, 12)], 'אלעד': [i(2026, 2), i(2026, 9)], 'תל אביב יפו': [i(2025, 6), i(2026, 9)] };
  const m = FM.moves(r, { '15': [Object.keys(cm), cm] });
  assert.deepEqual(m.map((x) => x.from + '>' + x.to), ['city:באר שבע>city:אלעד']);
  assert.equal(m[0].left, '2025-12-31');
  assert.equal(m[0].arrived, '2026-02-01');
  // בלי רישום חודשים — אין מעברים בתוך אותה חברה
  assert.equal(FM.moves(r, { '15': [Object.keys(cm), null] }).length, 0);
});

test('המרת מדד חודש לתאריכים', () => {
  assert.equal(FM.mFirst(0), '2020-01-01');
  assert.equal(FM.mLast(1), '2020-02-29');
  assert.equal(FM.mLast(80), '2026-09-30');
});

// לוחית אחת = רכב אחד (18.11): וולבו BZL 31688003 — דן, אגד ואז קווים
const bzl = [
  { op: 3, first: '2025-03-30', last: '2025-09-02', days: 100, r: 9.0, kd: 180, kt: 21992 },
  { op: 5, first: '2024-12-29', last: '2025-01-12', days: 10, r: 6.4, kd: 149, kt: 1784 },
  { op: 18, first: '2025-11-07', last: '2026-11-17', days: 290, r: 10.0, kd: 170, kt: 40533 },
];
const O = { updated: '2026-11-18', retireDays: 30 };

test('רכב שעבר בין חברות — רכב אחד, פעיל, עם שרשרת החברות לפי הזמן', () => {
  const p = FM.plate(bzl, O);
  assert.equal(p.first, '2024-12-29');
  assert.equal(p.last, '2026-11-17');
  assert.equal(p.active, true);
  assert.deepEqual(p.chain, [5, 3, 18]);
  assert.equal(p.kt, 21992 + 1784 + 40533);
  assert.ok(p.r > 9 && p.r < 10, String(p.r));
  assert.equal(p.gaps, null);
});

test('ירד מהשירות רק כשהתקופה האחרונה בכלל נגמרה מזמן', () => {
  const p = FM.plate(bzl.slice(0, 2), O);
  assert.equal(p.active, false);
});

test('חודש בלי שידור אצל חברה אחת, כשהרכב שידר אצל אחרת — לא נפילה; חודש בלי שידור בכלל — נפילה', () => {
  const r = [
    { op: 3, first: '2024-01-01', last: '2026-11-10', gaps: [['2025-03', '2025-05'], ['2026-02', '2026-02']] },
    { op: 14, first: '2025-03-02', last: '2025-05-20' },
  ];
  assert.deepEqual(FM.plate(r, O).gaps, [['2026-02', '2026-02']]);
});

test('נסיעות בודדות אצל חברה אחרת לא נכנסות לשרשרת', () => {
  const r = [
    { op: 3, first: '2024-01-01', last: '2026-11-10' },
    { op: 34, first: '2025-01-01', last: '2025-01-02', occ: true },
  ];
  assert.deepEqual(FM.plate(r, O).chain, [3]);
});

// הגבול של 120 יום הוא חפיפה (כמה זמן החברה הקודמת המשיכה לשדר אחרי שהחדשה התחילה), לא פער.
// פער בין החברות הוא עדיין מעבר.
const pair = (aLast, bFirst) => [
  { op: 5, first: '2024-01-01', last: aLast, days: 200 },
  { op: 15, first: bFirst, last: '2026-11-01', days: 300 },
];
const isMove = (r) => FM.moves(r, null).some((x) => x.from === 'op:5' && x.to === 'op:15');

test('חפיפה של בדיוק 120 יום — מעבר', () => {
  assert.ok(isMove(pair('2025-05-01', '2025-01-01')));   // 120 יום
});
test('חפיפה של 121 יום — לא מעבר', () => {
  assert.ok(!isMove(pair('2025-05-02', '2025-01-01')));  // 121 יום
});
test('פער של 121 יום ויותר בין החברות — עדיין מעבר', () => {
  assert.ok(isMove(pair('2025-01-01', '2025-05-02')));
  assert.ok(isMove(pair('2025-01-01', '2026-01-01')));
});
test('חפיפה קצרה ופער קצר — מעבר', () => {
  assert.ok(isMove(pair('2025-01-20', '2025-01-01')));
  assert.ok(isMove(pair('2025-01-01', '2025-01-10')));
});
