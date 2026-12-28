#!/usr/bin/env node
// הקו המזין — סיכום שבועי מוכן מראש (שלמה 14.10: "תוודא שהאתר ידע לסכם כבר, שלא ייקח הרבה זמן טעינה").
// מריץ את feeder/core.js — אותו חישוב בדיוק של הדף — על 7 הימים האחרונים שיש להם גם נתוני אוטובוסים
// (bus/data/feeder/D.json) וגם נתוני רכבות (rail/data/days/D.json), בהגדרות ברירת המחדל של הדף
// (טווחים 0–4/5–7/8–12/13–17, עד 7 דק' הליכה, קווים מזינים ומסוף), ומצרף לכל תחנה × כיוון × קו.
// הדף טוען את הסיכום (קטן) במקום שבעה קובצי יום; שינוי טווחים, הליכה או "כל הקווים" — חישוב מחדש מקובץ יום.
//
// שלושה סיכומים נפרדים (שלמה 15.10: "בדיקה נפרדת לשישי ומוצ"ש") — לוחות הזמנים שונים לגמרי:
//   --kind wk   ימי חול (א'–ה'), 5 האחרונים       → summary.json,      trips/
//   --kind fri  שישי, 3 האחרונים                  → summary-fri.json,  trips-fri/
//   --kind sat  שבת (בפועל מוצ"ש — אוטובוס בלי רכבת עד שעה לא נספר), 3 האחרונות → summary-sat.json, trips-sat/
//   node tools/feeder_summary.mjs [--kind wk] [--days N]
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const KIND = arg('--kind', 'wk');
const KINDS = { wk: { n: 5, wd: [0, 1, 2, 3, 4], sfx: '' }, fri: { n: 3, wd: [5], sfx: '-fri' }, sat: { n: 3, wd: [6], sfx: '-sat' } };
if (!KINDS[KIND]) { console.error('--kind wk|fri|sat'); process.exit(1); }
const N = +arg('--days', KINDS[KIND].n) || KINDS[KIND].n;
const weekday = (d) => new Date(d + 'T12:00:00Z').getUTCDay();
const FD = path.join(ROOT, 'bus/data/feeder'), RD = path.join(ROOT, 'rail/data/days');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

// core.js בסביבת דפדפן מדומה: fetch קורא מהדיסק
const ctx = { window: {}, document: { currentScript: { src: 'file:///feeder/core.js' } }, console, Math, JSON, Object, Array, Set, Map, Promise, String, Number, isFinite, Infinity };
ctx.fetch = async (u) => {
  const p = path.join(ROOT, String(u).replace(/^file:\/\/\//, '').replace(/\?.*$/, ''));
  if (!fs.existsSync(p)) return { ok: false, status: 404 };
  return { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(p, 'utf8')) };
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'feeder/core.js'), 'utf8'), ctx);
const K = ctx.window.FeederCore;
K.C.STN = read('rail/data/stations.json');

const days = fs.readdirSync(FD).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.slice(0, 10))
  .filter((d) => KINDS[KIND].wd.includes(weekday(d)) && fs.existsSync(path.join(RD, d + '.json'))).sort().slice(-N);
if (!days.length) { console.error(KIND + ': אין ימים עם נתוני אוטובוסים ורכבות יחד'); process.exit(0); }

const O = { walk: 7, lines: 1, th: K.DEF_TH.slice() };   // ברירת המחדל בדף
const mid = (O.th[1] + O.th[2] - 1) / 2;
const out = { built: new Date().toISOString(), kind: KIND, days, th: O.th, walk: O.walk, lines: O.lines, meas: 0, modes: {}, routes: {}, dirs: {} };
const agg = { to: new Map(), from: new Map() };
const trips = {};   // תחנת רכבת → { names, modes: { to|from: { כיוון|route_id: [נסיעות] } } } — קובץ לכל תחנה
// האם חיכה לרכבת (core.js waitRows): לכל קו מזין בתחנה — סכום על פני הימים, והמקרים שהרכבת איחרה בהם
const wagg = new Map();
let measSum = 0;
for (const [di, d] of days.entries()) {
  await K.load(d);
  measSum += K.C.meas;
  for (const r of K.waitRows(O)) {
    const key = r.st + '|' + r.rid;
    let a = wagg.get(key);
    if (!a) { a = { st: r.st, rid: r.rid, num: r.num, op: r.op, from: r.from, to: r.to, mkt: r.R[3], dn: new Map(), cnt: [0, 0, 0, 0, 0], ws: 0, wn: 0, c: [] }; wagg.set(key, a); }
    r.cnt.forEach((v, i) => a.cnt[i] += v);
    a.dn.set(r.dir.name, (a.dn.get(r.dir.name) || 0) + r.n);
    const R1 = (v) => Math.round(v * 10) / 10;
    for (const x of r.rows) {
      if (x.v === 1) { a.ws += x.dep; a.wn++; }
      // מקרה: [יום (מספר ב-days), שעה בלו"ז, יצא בפועל, הרכבת בלו"ז, איחור הרכבת, מאיפה הרכבת, הנוסעים באוטובוס, תוצאה, המתנה לנסיעה הבאה]
      if (x.v >= 1 && x.v <= 3) a.c.push([di, R1(x.sched), R1(x.act), R1(x.tr.p), R1(Math.max(0, x.tr.delay)), x.tr.orig, R1(x.need), x.v, x.nx == null ? null : R1(x.nx)]);
    }
  }
  for (const mode of ['to', 'from']) {
    for (const r of K.allRows(Object.assign({ mode }, O))) {
      const key = r.st + '|' + r.dir.dk + '|' + r.rid;
      let a = agg[mode].get(key);
      if (!a) {
        a = { st: r.st, dk: r.dir.dk, rid: r.rid, num: r.num, op: r.op, from: r.from, to: r.to, feed: r.feed, mkt: r.R[3],
          name: r.dir.name, via: r.dir.via, ta: r.dir.ta, pass: new Set(), cnt: [0, 0, 0, 0, 0], gaps: [], hours: {}, days: {}, trips: {} };
        agg[mode].set(key, a);
      }
      a.name = r.dir.name; a.feed = Math.max(a.feed, r.feed); r.dir.pass.forEach((q) => a.pass.add(q));
      r.cnt.forEach((v, i) => a.cnt[i] += v);
      for (const x of r.rows) if (x.c < 4) a.gaps.push(Math.round(x.gap * 10) / 10);
      // לכל נסיעה בלו"ז (לפי השעה המתוכננת) — הזמנים בפועל על פני השבוע, והרכבת שהיא מתחברת אליה
      // (שלמה 14.10: "לרשום מתי כל נסיעה מגיעה בממוצע, ויוצאת — ברגיל אם זו תחנת מוצא — או בממוצע")
      for (const x of r.rows) {
        const k = Math.round(x.sched);
        const t = (a.trips[k] = a.trips[k] || { n: 0, act: 0, gap: 0, gn: 0, pos: x.pos, est: 0, tr: new Map() });
        t.n++; t.act += x.act; if (x.est) t.est++;
        if (isFinite(x.gap)) { t.gap += x.gap; t.gn++; }
        if (x.tr) { const tk = Math.round(x.tr.p) + '|' + (mode === 'to' ? x.tr.dest : x.tr.orig); const e = t.tr.get(tk) || { n: 0, t: 0 }; e.n++; e.t += x.tr.t; t.tr.set(tk, e); }
      }
      for (const [h, c] of Object.entries(r.hours)) { const t = (a.hours[h] = a.hours[h] || [0, 0, 0, 0, 0]); c.forEach((v, i) => t[i] += v); }
      a.days[d] = [r.cnt[0], r.cnt[0] + r.cnt[1] + r.cnt[2] + r.cnt[3]];   // דורש עדכון, חיבורים
    }
  }
}
out.meas = Math.round(1000 * measSum / days.length) / 1000;
// הצבע של כל שעה: הקטגוריה שרוב החיבורים בה (כמו בדף); "-" = אין נסיעות בשעה הזו
const hourStr = (hs) => { let s = ''; for (let h = 5; h < 24; h++) { const c = hs[h]; if (!c) { s += '-'; continue; } const n = c[0] + c[1] + c[2] + c[3] || 1; s += c[0] / n > .5 ? 0 : c[1] / n > .5 ? 1 : c[2] / n >= .5 ? 2 : c[3] ? 3 : 4; } return s; };
for (const mode of ['to', 'from']) {
  const rows = [...agg[mode].values()];
  for (const a of rows) {
    a.gaps.sort((x, y) => x - y);
    a.conn = a.gaps.length;
    a.med = a.conn ? a.gaps[a.conn >> 1] : null;
    a.shift = a.med == null || (a.med >= O.th[1] && a.med < O.th[2]) ? 0 : Math.round(mode === 'to' ? a.med - mid : mid - a.med);
  }
  // הכיוון שהקו מותאם אליו בתחנה — על פני כל השבוע (כמו allRows ליום אחד)
  const best = new Map();
  for (const a of rows) {
    if (!a.conn) continue;
    const k = a.st + '|' + a.rid, b = best.get(k), sc = (x) => [x.conn, -Math.abs(x.med - mid)];
    if (!b || sc(a)[0] > sc(b)[0] || (sc(a)[0] === sc(b)[0] && sc(a)[1] > sc(b)[1])) best.set(k, a);
  }
  const main = new Set(best.values());
  // פירוט (שעות, ימים, נסיעות) — לכיוון שהקו מותאם אליו ולשני הכיוונים ביחס לת"א, שאפשר לבחור בדף (שלמה 15.10)
  const keep = (a) => main.has(a) || a.ta !== 0;
  // שורה: [תחנה, כיוון, route_id, ראשי, cnt×5, חציון, הזזה, שעות, ימים]; פרטי הקו והכיוון — פעם אחת, למטה
  // הנסיעות של כל קו (רק הכיוון שהקו מותאם אליו) — לקובץ נפרד, שנטען רק כשפותחים קו:
  // [שעה בלו"ז, ימים, בפועל בממוצע, פער ממוצע, קטגוריה, 0 מוצא/1 באמצע/2 סוף, משוער (ימים),
  //  הרכבת: שעה בלו"ז, יעד/מוצא (מספר ברשימת השמות), בפועל בממוצע]
  for (const a of rows) {
    if (!keep(a)) continue;
    const list = Object.entries(a.trips).map(([k, t]) => {
      const g = t.gn ? t.gap / t.gn : null;
      const tr = [...t.tr.entries()].sort((x, y) => y[1].n - x[1].n)[0];
      const T = (trips[a.st] = trips[a.st] || { days, names: [], modes: {} });
      let ti = null;
      if (tr) { const nm = tr[0].split('|').slice(1).join('|'); ti = T.names.indexOf(nm); if (ti < 0) { T.names.push(nm); ti = T.names.length - 1; } }
      return [+k, t.n, Math.round(t.act / t.n * 10) / 10, g == null ? null : Math.round(g * 10) / 10, g == null ? 4 : K.cat(g, O.th), t.pos, t.est,
        tr ? +tr[0].split('|')[0] : null, ti, tr ? Math.round(tr[1].t / tr[1].n * 10) / 10 : null];
    }).sort((x, y) => x[0] - y[0]);
    const T = trips[a.st];
    if (T) (T.modes[mode] = T.modes[mode] || {})[a.dk + '|' + a.rid] = list;
  }
  out.modes[mode] = rows.filter((a) => a.cnt.some((v) => v)).map((a) => {
    const m = main.has(a), k = keep(a);
    out.routes[a.rid] = [a.num, a.op, a.from, a.to, a.feed, a.mkt];
    (out.dirs[mode] = out.dirs[mode] || {})[a.st + '|' + a.dk] = [a.name, a.via, a.ta, [...a.pass].sort()];
    return [a.st, a.dk, a.rid, m ? 1 : 0, ...a.cnt, a.med == null ? null : Math.round(a.med * 10) / 10, a.shift,
      k ? hourStr(a.hours) : '', k ? days.map((d) => a.days[d] || [0, 0]) : 0];
  });
}
out.wait = { cols: { row: 'st,rid,כיוון הרכבות,בזמן,חיכה,לא חיכה,איחר בלי סיבה,אין מדידה,המתנה ממוצעת (דק\')', c: 'st|rid → [יום, בלו"ז, בפועל, רכבת בלו"ז, איחור הרכבת, מוצא הרכבת, הנוסעים באוטובוס, 1 חיכה/2 לא חיכה/3 איחר בלי סיבה, המתנה לנסיעה הבאה] (דקות מחצות)' },
  rows: [], c: {} };
for (const a of wagg.values()) {
  out.routes[a.rid] = out.routes[a.rid] || [a.num, a.op, a.from, a.to, 2, a.mkt];
  const dn = [...a.dn.entries()].sort((x, y) => y[1] - x[1])[0][0];
  out.wait.rows.push([a.st, a.rid, dn, ...a.cnt, a.wn ? Math.round(a.ws / a.wn * 10) / 10 : null]);
  if (a.c.length) out.wait.c[a.st + '|' + a.rid] = a.c;
}
out.cols = { row: 'st,dk,rid,main,upd,edge,ok,chk,far,med,shift,hours(05–23: 0–4 קטגוריה, - אין),days([דורש עדכון, חיבורים] לכל יום ב-days)', routes: 'rid → [קו, מפעיל, מגיע מ, נוסע ל, 2 מזין/1 מסוף, מק"ט]', dirs: 'מצב → תחנה|כיוון → [יעדי הרכבות, התחנה הבאה/הקודמת, 1 לת"א / -1 הפוך / 0 התחנה בת"א, התחנות שהרכבות ממשיכות אליהן / הגיעו מהן]' };
const SFX = KINDS[KIND].sfx;
fs.writeFileSync(path.join(FD, 'summary' + SFX + '.json'), JSON.stringify(out));
const TD = path.join(FD, 'trips' + SFX);
fs.rmSync(TD, { recursive: true, force: true }); fs.mkdirSync(TD);
let sz2 = 0;
for (const [st, T] of Object.entries(trips)) { const f = path.join(TD, st + '.json'); fs.writeFileSync(f, JSON.stringify(T)); sz2 = Math.max(sz2, fs.statSync(f).size); }
const sz = fs.statSync(path.join(FD, 'summary' + SFX + '.json')).size;
console.log(`סיכום הקו המזין (${KIND}): ${days.length} ימים (${days[0]}–${days[days.length - 1]}) · ${out.modes.to.length} + ${out.modes.from.length} שורות · ${(sz / 1e6).toFixed(2)}MB · נסיעות: ${Object.keys(trips).length} קבצים, הגדול ${(sz2 / 1e6).toFixed(2)}MB`);
