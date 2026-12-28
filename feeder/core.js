/* הקו המזין — החישוב המשותף לכל התצוגות (14.10.2026).
   אוטובוסים: bus/data/feeder/D.json — מעבר בפועל בכל תחנה עד 600 מ' מתחנת רכבת (tools/bus_reliability.py).
   רכבות: rail/data/days/D.json — איחור ההגעה לכל תחנה (tools/rail_reliability.py). נמדד בכשליש מהתחנות;
   בשאר — האיחור של התחנה הקרובה שנמדדה באותה נסיעה, ובלי מדידה — הלו"ז. רכבת לא יוצאת לפני הזמן.
   כיוון רכבת = התחנה הבאה (ביציאה) או הקודמת (בהגעה). לכל כיוון מסומן אם הוא לתל אביב (ביציאה: הרכבת
   עוד עוברת בתחנה בת"א; בהגעה: היא כבר עברה בת"א) — ברירת המחדל בדף (שלמה 15.10). */
window.FeederCore = (function () {
  "use strict";
  const CATS = [
    { k: "upd", label: "דורש עדכון", c: "#D7263D" },
    { k: "edge", label: "גבולי", c: "#F4B400" },
    { k: "ok", label: "תקין", c: "#00A65A" },
    { k: "chk", label: "לבדיקה", c: "#1E5BC6" },
    { k: "far", label: "רחוק מרכבת", c: "#C9CED6" },
  ];
  const DEF_TH = [5, 8, 13, 18];   // גבולות עליונים (לא כולל), בדקות: 0–4 / 5–7 / 8–12 / 13–17 / 18+
  const C = { F: null, RAIL: null, STN: {}, TR: {}, meas: 0, day: "", W: null, G: null };
  // תחנות תל אביב: מרכז (סבידור), השלום, ההגנה, האוניברסיטה
  const TA = new Set(["17038", "17046", "17104", "17036"]);
  const base = (document.currentScript && document.currentScript.src.replace(/feeder\/core\.js.*$/, "")) || "../";

  const fmt = (m) => { m = Math.round(m); const h = Math.floor(m / 60) % 24, mm = ((m % 60) + 60) % 60; return String(h).padStart(2, "0") + ":" + String(mm).padStart(2, "0"); };
  const fmtD = (d) => d.slice(8, 10) + "." + d.slice(5, 7) + "." + d.slice(0, 4);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const side = (x) => { x = (x || "").trim(); const i = x.lastIndexOf("-"); return i > 0 ? x.slice(0, i).trim() : x; };
  const ends = (long) => { const p = (long || "").split("<->"); return [side(p[0]), side((p[1] || "").replace(/-\d+[א-ת#]*$/, ""))]; };
  const cat = (g, th) => { for (let i = 0; i < 4; i++) if (g < th[i]) return i; return 4; };
  async function getJSON(u) { const r = await fetch(base + u, { cache: "no-cache" }); if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }

  async function days() {
    const [idx, st] = await Promise.all([getJSON("bus/data/feeder/index.json"), getJSON("rail/data/stations.json")]);
    C.STN = st;
    const out = [];
    for (const d of idx.days.slice().reverse()) {
      try { const r = await fetch(base + "rail/data/days/" + d + ".json", { method: "HEAD", cache: "no-cache" }); if (r.ok) out.push(d); } catch (e) { /* אין */ }
      if (out.length >= 14) break;
    }
    return out;
  }

  async function load(d) {
    [C.F, C.RAIL] = await Promise.all([getJSON("bus/data/feeder/" + d + ".json"), getJSON("rail/data/days/" + d + ".json")]);
    // זמני הליכה בפועל (tools/feeder_walk.py, OSRM על מפת OpenStreetMap); בלעדיהם — הערכה מהמרחק
    if (!C.W) { try { C.W = (await getJSON("bus/data/feeder/walk.json")).w || {}; } catch (e) { C.W = {}; } }
    // קווים מתואמי רכבת לפי הצבע שלהם ב-GTFS של משרד התחבורה (route_color ירוק) — מק"ט-כיוון (tools/bus_reliability.py)
    if (!C.G) { try { C.G = new Set((await getJSON("bus/data/feeder/green.json")).g || []); } catch (e) { C.G = new Set(); } }
    C.day = d;
    const TR = {}, STN = C.STN;
    let meas = 0, all = 0;
    for (const ride of C.RAIL.rides) {
      const s = ride.s, n = s.length;
      const dest = (STN[String(s[n - 1][0])] || [ride.nm])[0], orig = (STN[String(s[0][0])] || [""])[0];
      // הקדמה של יותר מ-10 דק' היא הצמדה שגויה של השידור, לא רכבת מוקדמת — כאילו לא נמדד
      const m = (i) => (s[i][2] != null && s[i][2] >= -10 ? s[i][2] : null);
      // לכל תחנה ברצף: האם יש תחנת ת"א לפניה / אחריה
      const taB = [], taA = [];
      for (let i = 0, f = false; i < n; i++) { taB[i] = f; if (TA.has(String(s[i][0]))) f = true; }
      for (let i = n - 1, f = false; i >= 0; i--) { taA[i] = f; if (TA.has(String(s[i][0]))) f = true; }
      for (let i = 0; i < n; i++) {
        let d_ = m(i), how = "נמדד";
        if (d_ == null) {
          let j = i - 1; while (j >= 1 && m(j) == null) j--;
          if (j >= 1) { d_ = m(j); how = "לפי " + ((STN[String(s[j][0])] || ["תחנה קודמת"])[0]); }
          else { let k = i + 1; while (k < n && m(k) == null) k++; if (k < n) { d_ = m(k); how = "לפי " + ((STN[String(s[k][0])] || ["תחנה הבאה"])[0]); } }
        }
        all++; if (m(i) != null) meas++;
        const p = s[i][1]; if (p == null) continue;
        const delay = d_ == null ? 0 : d_;
        const e = { p, delay, how: d_ == null ? "לפי הלו\"ז" : how, dest, orig, nm: ride.nm, id: ride.id };
        const t = (TR[String(s[i][0])] = TR[String(s[i][0])] || { dep: [], arr: [] });
        // ta: 1 = לכיוון ת"א (ביציאה) / מכיוון ת"א (בהגעה), -1 = הכיוון ההפוך, 0 = התחנה עצמה בת"א
        const inTA = TA.has(String(s[i][0]));
        // s, i — הרצף של הרכבת והמקום בו, כדי לדעת לאילו תחנות היא ממשיכה (או מאילו הגיעה) — לבחירה ידנית של כיוון
        if (i < n - 1) t.dep.push(Object.assign({ t: p + Math.max(0, delay), dk: String(s[i + 1][0]), ta: inTA ? 0 : taA[i] ? 1 : -1, s, i }, e));
        if (i > 0) t.arr.push(Object.assign({ t: p + delay, dk: String(s[i - 1][0]), ta: inTA ? 0 : taB[i] ? 1 : -1, s, i }, e));
      }
    }
    for (const t of Object.values(TR)) { t.dep.sort((a, b) => a.t - b.t); t.arr.sort((a, b) => a.t - b.t); }
    C.TR = TR; C.meas = all ? meas / all : 0;
  }

  const stations = () => Object.keys(C.F.st).filter((c) => C.TR[c] && C.STN[c]);

  // הנסיעות של כל מסלול בתחנות הסמוכות. o = {mode, walk, lines}
  // דקות הליכה מתחנת הרכבת לתחנת האוטובוס: לפי מסלול הליכה אמיתי, ואם אין — מהמרחק האווירי
  // (פי 1.3 לעיקולי הדרך, 80 מ' לדקה), מסומן משוער
  function walkOf(code, x) {
    const w = C.W && C.W[code] && C.W[code][x[0]];
    return w ? { min: w[1] / 60, m: w[0], real: true } : { min: x[2] * 1.3 / 80, m: Math.round(x[2] * 1.3), real: false };
  }
  // o.walk — דקות הליכה מרביות
  function busTrips(code, o) {
    const F = C.F, seen = new Set();
    const near = (F.st[code] || []).filter((x) => !seen.has(x[0]) && seen.add(x[0]))
      .map((x) => [x[0], x[1], x[2], walkOf(code, x)]).filter((x) => x[3].min <= o.walk);
    const termNear = new Set();
    for (const [sc] of F.st[code] || []) for (const [rid, v] of Object.entries(F.p[sc] || {})) for (let i = 0; i < v.length; i += 3) if (v[i] % 10 !== 1) { termNear.add(rid); break; }
    const byRid = {};
    for (const [sc, sname, dist, wk] of near) {
      for (const [rid, v] of Object.entries(F.p[sc] || {})) {
        for (let i = 0; i < v.length; i += 3) {
          // מקום ברצף: 0 מוצא, 1 באמצע, 2 סוף; +10 = הזמן משוער (לא נמדד כאן — מתחנה סמוכה באותה נסיעה)
          const pos = v[i] % 10, est = v[i] >= 10;
          if (o.mode === "to" && pos === 0) continue;     // יוצא מכאן — לא מביא נוסעים לרכבת
          if (o.mode === "from" && pos === 2) continue;   // מסיים כאן — לא לוקח נוסעים מהרכבת
          (byRid[rid] = byRid[rid] || []).push({ sc, sname, dist, wk, est, pos, sched: v[i + 1] / 60, act: v[i + 2] / 60 });
        }
      }
    }
    const out = [];
    for (const [rid, ps] of Object.entries(byRid)) {
      ps.sort((a, b) => a.sched - b.sched);
      const trips = [];
      for (const x of ps) {   // אותה נסיעה בשתי תחנות סמוכות — התחנה הקרובה לרכבת
        const last = trips[trips.length - 1];
        // אותה נסיעה בכמה תחנות ליד הרכבת — התחנה עם הכי מעט דקות הליכה (שלמה 14.10)
        if (last && x.sched - last.sched <= 6 && x.sc !== last.sc) { if (x.wk.min < last.wk.min) trips[trips.length - 1] = x; }
        else trips.push(x);
      }
      const R = F.r[rid] || ["?", "", "", "", "", 0];
      // 2 מזין: לפי ייחודיות הקו, או מתואם רכבת לפי הצבע ב-GTFS · 1 מסוף
      const feed = R[5] || (C.G && C.G.has(R[3] + "-" + R[4])) ? 2 : (termNear.has(rid) || /רכבת/.test(R[2])) ? 1 : 0;
      if (feed >= o.lines) out.push({ rid, R, feed, num: R[0], op: R[1], from: ends(R[2])[0], to: ends(R[2])[1], trips });
    }
    return out;
  }

  function directions(code, mode) {
    const tr = C.TR[code]; if (!tr) return [];
    const list = mode === "to" ? tr.dep : tr.arr, by = {};
    for (const x of list) (by[x.dk] = by[x.dk] || []).push(x);
    return Object.entries(by).map(([dk, trains]) => {
      const cnt = {}; trains.forEach((x) => { const e = mode === "to" ? x.dest : x.orig; cnt[e] = (cnt[e] || 0) + 1; });
      // השם — לאן הרכבות נוסעות (או מאיפה הן באות), לפי היעדים הנפוצים; לא התחנה הבאה (שלמה 14.10)
      const all = Object.entries(cnt).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
      const name = all.slice(0, 2).join(" / ") + (all.length > 2 ? " ועוד" : ""), via = (C.STN[dk] || ["?"])[0];
      // הכיוון של רוב הרכבות: לת"א (1), הפוך (-1), או התחנה בת"א (0)
      const sum = trains.reduce((a, x) => a + x.ta, 0), ta = sum > 0 ? 1 : sum < 0 ? -1 : 0;
      // pass — התחנות שהרכבות בכיוון הזה ממשיכות אליהן (ביציאה) או הגיעו מהן (בהגעה)
      const pass = new Set();
      trains.forEach((x) => (mode === "to" ? x.s.slice(x.i + 1) : x.s.slice(0, x.i)).forEach((q) => pass.add(String(q[0]))));
      return { dk, trains, name, via, ta, pass: [...pass], label: (mode === "to" ? "רכבות ל" : "רכבות מ") + name, sub: (mode === "to" ? "התחנה הבאה: " : "התחנה הקודמת: ") + via, n: trains.length };
    }).sort((a, b) => b.n - a.n);
  }

  // אין רכבת עד שעה מהאוטובוס (שבת, שישי אחר הצהריים, לילה) — הנסיעה לא נספרת, ולא מוצמדת בכוח לרכבת רחוקה
  // (שלמה 15.10: "אם אין רכבת, המערכת לא תכריח בכוח למצוא רכבת")
  const NOTR = 60;
  // לכל נסיעת אוטובוס: הרכבת הבאה (הגעה לרכבת) או הקודמת (יציאה מהרכבת) באותו כיוון.
  // shift — ההזזה שמביאה את החציון לאמצע הטווח התקין (חיובי = לאחר, שלילי = להקדים)
  function evalDir(lines, dir, o) {
    const T = dir.trains, ts = T.map((x) => x.t), th = o.th;
    const lb = (v) => { let lo = 0, hi = ts.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ts[m] < v) lo = m + 1; else hi = m; } return lo; };
    const mid = (th[1] + th[2] - 1) / 2;
    return lines.map((l) => {
      const rows = l.trips.map((x) => {
        let tr = null, gap = Infinity;
        if (o.mode === "to") { const k = lb(x.act); if (k < T.length) { tr = T[k]; gap = tr.t - x.act; } }
        else { const k = lb(x.act + 1e-9) - 1; if (k >= 0) { tr = T[k]; gap = x.act - tr.t; } }
        return Object.assign({ gap, c: cat(gap, th), tr }, x);
      }).filter((r) => r.gap <= NOTR);
      const cnt = [0, 0, 0, 0, 0]; rows.forEach((r) => cnt[r.c]++);
      const conn = rows.filter((r) => r.c < 4).map((r) => r.gap).sort((a, b) => a - b);
      const med = conn.length ? conn[conn.length >> 1] : null;
      // הגעה לרכבת: פער קטן → להקדים (שלילי). יציאה מהרכבת: פער קטן → לאחר (חיובי)
      const shift = med == null || (med >= th[1] && med < th[2]) ? 0 : Math.round(o.mode === "to" ? med - mid : mid - med);
      const hours = {};   // שעה → מונה קטגוריות
      rows.forEach((r) => { const h = Math.floor(r.act / 60) % 24; (hours[h] = hours[h] || [0, 0, 0, 0, 0])[r.c]++; });
      return Object.assign({ rows, cnt, n: rows.length, conn: conn.length, med, shift, hours, dir }, l);
    }).sort((a, b) => (b.feed - a.feed) || (b.cnt[0] - a.cnt[0]) || (b.n - a.n));
  }

  // כל הצירופים (תחנה × כיוון × קו) — לרשימת העבודה.
  // main: הכיוון שהקו מותאם אליו בתחנה — זה עם הכי הרבה חיבורים (פער עד הטווח "לבדיקה"), ובשוויון החציון
  // הקרוב לטווח התקין. שלמה 14.10 על 10א בקריית מלאכי: "מותאם לרכבת לתל אביב" — לכיוון קריית גת אין לו חיבור.
  function allRows(o) {
    const out = [];
    for (const c of stations()) {
      const lines = busTrips(c, o); if (!lines.length) continue;
      const best = {};
      for (const d of directions(c, o.mode)) for (const l of evalDir(lines, d, o)) {
        if (!l.n) continue;
        const r = Object.assign({ st: c, stName: C.STN[c][0], main: false }, l);
        out.push(r);
        const b = best[l.rid], score = (x) => [x.conn, -Math.abs((x.med == null ? 99 : x.med) - (o.th[1] + o.th[2] - 1) / 2)];
        if (r.conn && (!b || score(r)[0] > score(b)[0] || (score(r)[0] === score(b)[0] && score(r)[1] > score(b)[1]))) best[l.rid] = r;
      }
      for (const r of Object.values(best)) r.main = true;
    }
    return out;
  }

  // האם חיכה לרכבת (שלמה 28.12: "קו 10א של השעה 18:12 יצא בפועל ב-18:21 בגלל עיכוב של הרכבת").
  // רק קווים מזינים, ביציאה מהרכבת. לכל נסיעה — הרכבת שהיא מתואמת אליה לפי הלו"ז: ההגעה האחרונה בלו"ז
  // שמשאירה זמן ללכת לאוטובוס, עד WAIT_MAX דקות לפני היציאה שלו. לכל קו בתחנה — כיוון הרכבות שהכי הרבה
  // נסיעות שלו מתואמות אליו. הנוסעים מגיעים לאוטובוס בהגעה בפועל של הרכבת + ההליכה.
  //   v: 0 הרכבת בזמן · 1 הרכבת איחרה והאוטובוס חיכה · 2 הרכבת איחרה והאוטובוס יצא לפני שהנוסעים הגיעו
  //      3 הרכבת בזמן והאוטובוס יצא באיחור · 4 אין מדידה לרכבת
  const WAIT_MAX = 20, LATE = 1, OTHER = 5, TRL = 2;
  function waitTrip(x, T) {
    let lo = 0, hi = T.length;
    const lim = x.sched - x.wk.min + LATE;
    while (lo < hi) { const m = (lo + hi) >> 1; if (T[m].p <= lim) lo = m + 1; else hi = m; }
    const tr = lo > 0 ? T[lo - 1] : null;
    if (!tr || x.sched - tr.p > WAIT_MAX) return null;
    const D = Math.max(0, tr.delay), need = tr.p + D + x.wk.min, late = need - x.sched, dep = x.act - x.sched;
    // חיכה: יצא אחרי שנוסעי הרכבת הספיקו להגיע, או שהאיחור שלו דומה לאיחור של הרכבת (ההליכה בפועל קצרה מההערכה).
    // אוטובוס שמאחר הרבה יותר מהרכבת לא חיכה לה (קו 10 בחדרה מערב מאחר 8–10 דק' כל יום, גם כשהרכבת בזמן)
    const kept = (late > LATE && x.act >= need - LATE) || (D >= TRL && dep >= Math.max(TRL, D - 2) && dep <= D + 3);
    const v = tr.how === 'לפי הלו"ז' ? 4 : kept ? 1 : late > LATE ? 2 : dep > OTHER ? 3 : 0;
    return Object.assign({ tr, need, late, dep, v }, x);
  }
  function waitRows(o) {
    const out = [];
    for (const c of stations()) {
      const lines = busTrips(c, { mode: "from", walk: o.walk, lines: 2 }); if (!lines.length) continue;
      const dirs = directions(c, "from").map((d) => Object.assign({}, d, { byP: d.trains.slice().sort((a, b) => a.p - b.p) }));
      for (const l of lines) {
        let best = null;
        for (const d of dirs) {
          const rows = l.trips.filter((x) => x.pos !== 2).map((x) => waitTrip(x, d.byP)).filter(Boolean);
          if (rows.length && (!best || rows.length > best.rows.length)) best = { d, rows };
        }
        if (!best) continue;
        // יצא בלי נוסעי הרכבת — כמה הם חיכו לנסיעה הבאה של הקו (nx, דקות), אם יש כזו באותו יום
        best.rows.sort((a, b) => a.sched - b.sched);
        best.rows.forEach((x) => { if (x.v !== 2) return; const y = best.rows.find((z) => z.act >= x.need); x.nx = y ? y.act - x.need : null; });
        const cnt = [0, 0, 0, 0, 0]; best.rows.forEach((r) => cnt[r.v]++);
        const w = best.rows.filter((r) => r.v === 1);
        out.push(Object.assign({ st: c, stName: C.STN[c][0], dir: best.d, rows: best.rows, cnt, n: best.rows.length,
          wait: w.length ? w.reduce((a, r) => a + r.dep, 0) / w.length : null }, l));
      }
    }
    return out.sort((a, b) => (b.cnt[2] - a.cnt[2]) || (b.cnt[1] - a.cnt[1]) || (b.n - a.n));
  }

  const shiftText = (s, conn) => conn === 0 ? "אין חיבור" : !s ? "תקין" : (s < 0 ? "להקדים " + (-s) : "לאחר " + s) + " דק'";

  const walkText = (wk) => Math.max(1, Math.round(wk.min)) + " דק' הליכה" + (wk.real ? "" : " (משוער)");

  // בחירת השורות לפי כיוון הרכבת. dir: "ta" לכיוון ת"א (ברירת המחדל) · "away" הכיוון ההפוך · "main" הכיוון שהקו
  // מותאם אליו · "all" · "dk:<קוד>" כיוון מסוים בתחנה st · "via:<קוד>" לתחנה מסוימת (שלמה 15.10: "מדימונה לבאר שבע"). בתחנה שאין בה כיוון כזה (תחנות ת"א עצמן) — הכיוון של הקו,
  // מסומן fb. שורה = {st, rid, dir:{dk, ta}, main, conn, n}
  function pick(rows, dir, st) {
    if (dir === "all") return rows;
    if (dir === "main") return rows.filter((r) => r.main);
    if (dir.startsWith("dk:")) return rows.filter((r) => r.st === st && r.dir.dk === dir.slice(3));
    // "via:<תחנה>" — בחירה ידנית: רכבות שנוסעות לתחנה הזו (או מגיעות ממנה), בכל תחנה; לכל קו הכיוון עם הכי הרבה חיבורים
    if (dir.startsWith("via:")) {
      const q = dir.slice(4).split(","), best = new Map();   // תחנה אחת, או כמה (כל התחנות בעיר)
      for (const r of rows) {
        if (!q.some((c) => (r.dir.pass || []).includes(c))) continue;
        const k = r.st + "|" + r.rid, b = best.get(k);
        if (!b || r.conn > b.conn || (r.conn === b.conn && r.n > b.n)) best.set(k, r);
      }
      return [...best.values()];
    }
    const want = dir === "away" ? -1 : 1, best = new Map(), main = new Map();
    for (const r of rows) {
      const k = r.st + "|" + r.rid;
      if (r.main) main.set(k, r);
      if (r.dir.ta === want) { const b = best.get(k); if (!b || r.conn > b.conn || (r.conn === b.conn && r.n > b.n)) best.set(k, r); }
    }
    const out = [];
    for (const k of new Set([...best.keys(), ...main.keys()])) {
      const r = best.get(k) || main.get(k);
      out.push(Object.assign({}, r, { fb: !best.has(k) }));
    }
    return out;
  }

  return { C, CATS, DEF_TH, TA, NOTR, WAIT_MAX, waitRows, pick, walkText, walkOf, fmt, fmtD, esc, ends, cat, days, load, stations, busTrips, directions, evalDir, allRows, shiftText };
})();
