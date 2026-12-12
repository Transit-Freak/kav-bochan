// חניה במסוף מחוץ לנתיב — הגאומטריה בלבד (התנועה ב-sim.js: park, parking):
// מפרץ — ברחוב צר, כשיש מאחורי השפה מקום למפרץ (3 מ') ולמדרכה שנשארת (1.5 מ'); חניון — רק חניון מהרשימה המאושרת (cityconf.js, BUS_LOTS).
import { Polyline, dedupe } from './graph.js';

// מפרץ: depth מ' מהשפה; החלק הישר מ-pre מ' לפני הדלת הקדמית עד post אחריה (האוטובוס 12 מ'), ושיפועים של tin / tout מ'
// (לפי הדרך שהאוטובוס עושה בכניסה וביציאה — sim.js, parkSide). walk — המדרכה שנשארת מאחוריו
export const BAY = { depth: 3, walk: 1.5, pre: 12.65, post: 2.35, tin: 9.35, tout: 7, tree: 1.2, stop: 9 };
const LANE = 1.8;
// חניון: מרווח בין מקומות (לרוחב), רדיוס סיבוב מינימלי, עד כמה רחוק מהמסוף (לאורך הנתיב) מחפשים כניסה ועד כמה ממנו הכניסה,
// זוויות המקומות למעבר, ו-over — כמה האוטובוס יכול לעבור את שפת המעבר בפנייה
export const LOT = { pitch: 4.5, minR: 5, ahead: 250, back: 60, near: 22, max: 6, ang: [30, 45, 60], over: 1.6, out: 4 };

export function inPoly(x, y, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; }
  return c;
}
function polyDist(x, y, P) {
  if (inPoly(x, y, P)) return 0;
  let d = Infinity;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, ay] = P[j], [bx, by] = P[i], L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2)); d = Math.min(d, Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y)); }
  return d;
}
export function atExt(poly, s) {
  if (s >= 0 && s <= poly.length) return poly.at(s, [0, 0]);
  const P = poly.pts, n = P.length, [a, b] = s < 0 ? [P[0], P[1]] : [P[n - 2], P[n - 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, base = s < 0 ? P[0] : P[n - 1], d = s < 0 ? s : s - poly.length;
  return [base[0] + (b[0] - a[0]) / L * d, base[1] + (b[1] - a[1]) / L * d];
}
const dirAt = (poly, s) => { const a = atExt(poly, s - 1), c = atExt(poly, s + 1), l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [(c[0] - a[0]) / l, (c[1] - a[1]) / l]; };

// בניינים ועצים (city.trees: 4 מספרים לעץ — x*10, y*10, ...), ברשת של 20 מ'
export function obstacles(city) {
  const C = 20, grid = new Map(), put = (x0, y0, x1, y1, o) => {
    for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(y0 / C); j <= Math.floor(y1 / C); j++) { const k = i * 65536 + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o); } };
  for (const b of city.buildings) { const xs = b.pts.map(p => p[0]), ys = b.pts.map(p => p[1]), o = { p: b.pts, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; put(o.x0, o.y0, o.x1, o.y1, o); }
  const T = city.trees || [];
  for (let i = 0; i + 1 < T.length; i += 4) { const x = T[i] / 10, y = T[i + 1] / 10, k = T[i + 2] / 100; put(x - 4.5, y - 4.5, x + 4.5, y + 4.5, { t: [x, y, crownAt(k)], i: i / 4 }); }
  const at = (x, y) => grid.get(Math.floor(x / C) * 65536 + Math.floor(y / C)) || [];
  const gone = new Set();          // עצים שהועברו כדי לפנות מקום למפרץ (bayAt)
  return {
    gone,
    bld: (x, y) => at(x, y).some(o => o.p && x >= o.x0 && x <= o.x1 && y >= o.y0 && y <= o.y1 && inPoly(x, y, o.p)),
    tree: (x, y, r = BAY.tree) => at(x, y).some(o => o.t && !gone.has(o.i) && Math.hypot(o.t[0] - x, o.t[1] - y) < r),
    treesAt: (x, y, r = BAY.tree) => at(x, y).filter(o => o.t && !gone.has(o.i) && Math.hypot(o.t[0] - x, o.t[1] - y) < r).map(o => o.i),
    // הנוף של עץ בגובה הגג של האוטובוס (או הגזע, אם הנוף גבוה יותר)
    crown: (x, y) => at(x, y).some(o => o.t && !gone.has(o.i) && Math.hypot(o.t[0] - x, o.t[1] - y) < o.t[2]),
  };
}
// רדיוס הנוף בגובה 3.3 מ' (world.js, trees: נוף ברדיוס 3.2 ובגובה 2.72 לכל כיוון, שמרכזו ב-5.2 מ', כפול הגודל של העץ)
function crownAt(k) { const dy = (5.2 * k - 3.3) / (2.72 * k); return Math.max(1, Math.abs(dy) >= 1 ? 0 : 3.2 * k * Math.sqrt(1 - dy * dy)); }

// עומק המפרץ במרחק x לאורך הדרך (s1 — הדלת הקדמית של האוטובוס החונה)
const bayDepth = (s1, x) => { const a = s1 - BAY.pre, b = s1 + BAY.post;
  return x < a ? BAY.depth * Math.max(0, 1 - (a - x) / BAY.tin) : x > b ? BAY.depth * Math.max(0, 1 - (x - b) / BAY.tout) : BAY.depth; };
// הנקודה במרחק x על הדרך: מרכז הכביש (c), הכיוון (u) והנורמל ימינה (n), וחצי רוחב הכביש שם (h)
function curbAt(poly, x, W) {
  const p = atExt(poly, x), [ux, uy] = dirAt(poly, x), nx = uy, ny = -ux, cx = p[0] - nx * LANE, cy = p[1] - ny * LANE;
  return { cx, cy, ux, uy, nx, ny, h: W.half(cx, cy, ux, uy) };
}
// יש מקום למפרץ למקום החניה s1 על הדרך poly (הנתיב, 1.8 מ' ימינה ממרכז הכביש)? לאורך כל המפרץ — מהשפה ועד עומק המפרץ ועוד
// המדרכה שנשארת אין בניין, עץ או כביש אחר, ואין תחנה קרובה (הממתינים). null — אין מקום.
// sd — כמה ימינה מהנתיב מרכז האוטובוס (באמצע המפרץ: השפה ועוד 1.5 מ'); kind — סוג הרחוב (לצבע האספלט)
// עץ או שניים במדרכה לא מבטלים את המפרץ: מעבירים אותם (trees ברשימה — התצוגה מסתירה אותם, ולא נחשבים יותר כמכשול)
export function bayAt(poly, s1, W, ob, stops) {
  const tr = new Set();
  for (let x = s1 - BAY.pre - BAY.tin; x <= s1 + BAY.post + BAY.tout + 1e-6; x += 0.5) {
    const { cx, cy, nx, ny, h } = curbAt(poly, x, W); if (!h) return null;
    const d = bayDepth(s1, x), need = d >= BAY.depth ? BAY.depth + BAY.walk : d + BAY.walk;
    for (let o = 0.2; o <= need + 1e-6; o += 0.25) { const qx = cx + nx * (h + o), qy = cy + ny * (h + o); if (ob.bld(qx, qy) || (o > 0.5 && W.road(qx, qy, 0))) return null;
      if (ob.treesAt) { for (const i of ob.treesAt(qx, qy)) tr.add(i); if (tr.size > 2) return null; } else if (ob.tree(qx, qy)) return null; }
    if (d > 0 && stops.some(t => Math.abs(t.x - cx) < 20 && Math.hypot(t.x - cx - nx * (h + d / 2), t.y - cy - ny * (h + d / 2)) < BAY.stop)) return null;
  }
  const c = curbAt(poly, s1 - 5, W);
  return { sd: c.h - LANE + BAY.walk, kind: W.kind(c.cx, c.cy, c.ux, c.uy), trees: [...tr] };
}
// צורת המפרצים של מסוף: לכל מקום עם מפרץ (s1) — העומק לאורך הדרך; מקומות סמוכים שהמפרצים שלהם נוגעים — מפרץ אחד.
// כל נקודה: [x, y של השפה, נורמל החוצה, עומק]
export function bayShapes(poly, s1s, W, kind) {
  const out = []; let cur = null;
  const lo = Math.min(...s1s) - BAY.pre - BAY.tin, hi = Math.max(...s1s) + BAY.post + BAY.tout;
  for (let x = lo; x <= hi + 1e-6; x += 0.5) {
    const d = Math.max(...s1s.map(s => bayDepth(s, x)));
    if (d <= 0 && cur && cur.pts.length > 1) { cur.pts.push(edge(x, 0)); cur = null; continue; }
    if (d <= 0) continue;
    if (!cur) { cur = { pts: [edge(x - 0.5, 0)], kind }; out.push(cur); }
    cur.pts.push(edge(x, d));
  }
  if (cur) cur.pts.push(edge(hi, 0));
  return out;
  function edge(x, d) { const c = curbAt(poly, x, W); return [c.cx + c.nx * c.h, c.cy + c.ny * c.h, c.nx, c.ny, d]; }
}

// האוטובוס על דרך: הסרנים 1.8 ו-7.75 מ' מאחורי הדלת הקדמית (s), החזית 2.65 לפני הסרן הקדמי והאחור 3.4 מאחורי האחורי
export function bodyAt(poly, s) {
  const f = atExt(poly, s - 1.8), r = atExt(poly, s - 7.75), L = Math.hypot(f[0] - r[0], f[1] - r[1]) || 1, ux = (f[0] - r[0]) / L, uy = (f[1] - r[1]) / L;
  return { x: (f[0] + ux * 2.65 + r[0] - ux * 3.4) / 2, y: (f[1] + uy * 2.65 + r[1] - uy * 3.4) / 2, ux, uy };
}
// שני מלבנים (מרכז, כיוון, חצי אורך a וחצי רוחב b) נחתכים? (SAT)
export function boxHit(A, B, m = 0) {
  const ax = [[A.ux, A.uy], [-A.uy, A.ux]], bx = [[B.ux, B.uy], [-B.uy, B.ux]], dx = B.x - A.x, dy = B.y - A.y, ha = [A.a + m, A.b + m], hb = [B.a, B.b];
  for (const [vx, vy] of [...ax, ...bx]) {
    const ra = ha[0] * Math.abs(ax[0][0] * vx + ax[0][1] * vy) + ha[1] * Math.abs(ax[1][0] * vx + ax[1][1] * vy);
    const rb = hb[0] * Math.abs(bx[0][0] * vx + bx[0][1] * vy) + hb[1] * Math.abs(bx[1][0] * vx + bx[1][1] * vy);
    if (Math.abs(dx * vx + dy * vy) > ra + rb) return false;
  }
  return true;
}
const BUS_A = 6, BUS_B = 1.28;
export const busBox = (poly, s) => ({ ...bodyAt(poly, s), a: BUS_A, b: BUS_B });
// ---------- חניון: שורת מקומות באלכסון (30°–60°) לאורך אחד ממעברי הנסיעה של החניון (דרכי השירות הצרות שבתוכו), בתוך גוש החניה
// שליד המעבר: כל המקום בתוך הפוליגון, לא על מעבר או דרך, בלי בניינים ועצים. האוטובוס נכנס ברוורס, כמו במסופים: מהתחנה האחרונה
// (sS על הנתיב lp) לאחור לאורך הנתיב, לשביל הכניסה, לאורך המעברים ולתוך המקום — ויוצא קדימה באותה דרך.
// הדרך (Q) מכוונת כמו האוטובוס ביציאה: מהמקום, במעברים, לנתיב (בצומת sJ) — ומשם הנתיב עד סופו.
// אם הצומת לפני האוטובוס (לא כולו מאחוריו) — הוא נוסע קודם קדימה בנתיב עד שהוא עובר אותו (fwd)
export function lotPlan(A, lp, sS, ob, W, roads) {
  const N = aisleNet(A, roads); if (!N.segs.length) return null;
  // צומת אפשרי: הנתיב ישר מהצומת עד האוטובוס (לא נוסעים לאחור מסביב לפינה)
  const h0 = dirAt(lp, sS - 2), okJ = x => { for (let y = Math.min(x - 2, sS - 11); y <= Math.max(x + (x > sS - 11.5 ? 13 : 0), sS); y += 2) { const [ux, uy] = dirAt(lp, y); if (ux * h0[0] + uy * h0[1] < 0.97) return false; } return true; };
  // הכניסה: צומת של המעברים קרוב לנתיב, ושביל ישר אליו בלי בניין ועץ
  const ents = [];
  N.P.forEach((p, i) => { const x = lp.project(p[0], p[1]), q = lp.at(x, [0, 0]), d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d > LOT.near || x < sS - LOT.back || x > sS + LOT.ahead) return;
    for (let k = 0; k <= 1; k += 0.05) { const a = p[0] + (q[0] - p[0]) * k, b = p[1] + (q[1] - p[1]) * k; if (ob.bld(a, b) || ob.crown(a, b)) return; }
    ents.push({ i, x, d }); });
  ents.sort((a, b) => a.d - b.d);
  let best = null; const cand = lotRows(N, A, ob, W);
  for (const e of ents.slice(0, 3)) {
    const { dist, prev } = dijkstra(N, e.i);
    for (const row of cand) {
      if (best && row.length <= best.length) continue;
      const boxes = row.map(c => ({ x: c.x, y: c.y, ux: c.fx, uy: c.fy, a: 6.2, b: 1.45 }));
      const ok = [];
      for (let i = 0; i < row.length && ok.length < LOT.max; i++) {
        const p = stallPath(row[i], N, dist, prev, e, lp, sS, okJ, ob, W, boxes.filter((_, j) => j !== i));
        if (p) ok.push(Object.assign(p, { c: row[i] }));
      }
      if (ok.length >= 3 && (!best || ok.length > best.length)) best = ok;
    }
    if (best) break;
  }
  if (!best) return null;
  // כל מקום — הולכי רגל עוקפים אותו מלפנים (graph.aroundBays); והשביל מהכביש עד החניון — אספלט (world.js, bayMesh)
  const rows = best.map(({ c }) => ({ x: c.x, y: c.y, fx: c.fx, fy: c.fy, hr: 1.6, hf: 6.4 }));
  const drive = [];
  for (const p of best) { let run = [];
    for (let s = p.s1; s <= p.qJ + 1; s += 1) { const q = p.Q.at(s, [0, 0]); if (polyDist(q[0], q[1], A) > 0.5 && !W.road(q[0], q[1], 0.3)) run.push(q); else { if (run.length > 1) drive.push(run); run = []; } }
    if (run.length > 1) drive.push(run); }
  return { stalls: best.sort((a, b) => a.cost - b.cost), lp, sS, A, rows, drive };
}
// המעברים: דרכים צרות (עד 5 מ') שעוברות בחניון ← צמתים (נקודות שמתאחדות עד 1 מ') וקטעים
function aisleNet(A, roads) {
  const P = [], segs = [], nb = [], id = p => { let i = P.findIndex(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1); if (i < 0) { i = P.length; P.push([p[0], p[1]]); nb.push([]); } return i; };
  for (const r of roads) { if (r.cls === 'f' || r.w > 5 || !r.pts.some(p => polyDist(p[0], p[1], A) < 2)) continue;
    for (let k = 0; k + 1 < r.pts.length; k++) { const a = id(r.pts[k]), b = id(r.pts[k + 1]); if (a === b) continue; segs.push({ a, b, h: r.w / 2 }); nb[a].push(b); nb[b].push(a); } }
  return { P, segs, nb, A };
}
function dijkstra(N, s) {
  const n = N.P.length, dist = Array(n).fill(Infinity), prev = Array(n).fill(-1), done = Array(n).fill(false); dist[s] = 0;
  for (;;) { let u = -1; for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i; if (u < 0) break; done[u] = true;
    for (const v of N.nb[u]) { const d = dist[u] + Math.hypot(N.P[u][0] - N.P[v][0], N.P[u][1] - N.P[v][1]); if (d < dist[v]) { dist[v] = d; prev[v] = u; } } }
  return { dist, prev };
}
// שורות מקומות לאורך כל קטע של מעבר, בכל צד ובכל זווית: f — כיוון החזית (החוצה, אל המעבר ובכיוון הנסיעה ביציאה), a — הנקודה במרכז המעבר
// שעליה ציר האוטובוס. מקומות רצופים (במרווח LOT.pitch זה מזה, לרוחב) — שורה; רק שורות של 3 ומעלה
function lotRows(N, A, ob, W) {
  const fits = c => { for (let u = -6.2; u <= 6.21; u += 1.24) for (let v = -1.45; v <= 1.46; v += 0.725) { const x = c.x + c.fx * u - c.fy * v, y = c.y + c.fy * u + c.fx * v; if (!inPoly(x, y, A) || W.road(x, y, 0.3) || ob.bld(x, y) || ob.crown(x, y)) return false; } return true; };
  const rows = [];
  for (const sg of N.segs) {
    const [ax, ay] = N.P[sg.a], [bx, by] = N.P[sg.b], L = Math.hypot(bx - ax, by - ay), tx = (bx - ax) / L, ty = (by - ay) / L;
    for (const side of [1, -1]) for (const dir of [1, -1]) for (const deg of LOT.ang) {
      const al = deg * Math.PI / 180, nx = -ty * side, ny = tx * side, fx = -nx * Math.sin(al) + tx * dir * Math.cos(al), fy = -ny * Math.sin(al) + ty * dir * Math.cos(al);
      const Lf = ((12.4 * Math.sin(al) + 2.9 * Math.cos(al)) / 2 + sg.h + 0.4) / Math.sin(al), step = LOT.pitch / Math.sin(al);
      let run = [];
      const flush = () => { if (run.length >= 3) rows.push(run); run = []; };
      for (let u = 0; u <= L; u += 0.5) {
        const a = [ax + tx * u, ay + ty * u], c = { x: a[0] - fx * Lf, y: a[1] - fy * Lf, fx, fy, a, Lf, seg: sg, dir };
        if (run.length && u - run[run.length - 1].u < step - 1e-6) continue;
        if (!fits(c)) { if (run.length && u - run[run.length - 1].u > step + 0.6) flush(); continue; }
        if (run.length && u - run[run.length - 1].u > step + 0.6) flush();
        c.u = u; run.push(c);
      }
      flush();
    }
  }
  // הכי הרבה מקומות קודם; שורה ארוכה — רק LOT.max הראשונים
  return rows.map(r => r.slice(0, LOT.max)).sort((a, b) => b.length - a.length);
}
// הדרך למקום אחד: מהמקום ישר החוצה אל המעבר, לאורך המעברים (הקצר ביותר) עד הכניסה, בשביל אל הנתיב ובנתיב — ומחליקים (Chaikin).
// הדרך חלקה (רדיוס LOT.minR לפחות), והאוטובוס כולו לאורכה על המעברים (עד LOT.over מ' מעבר לשפה), בשביל או במקום שלו —
// לא על מקומות החניה של המכוניות, בניין, עץ או מקום אחר בשורה. הנבחרת — עם הכי מעט נסיעה לאחור
function stallPath(c, N, dist, prev, e, lp, sS, okJ, ob, W, others) {
  const end = c.dir > 0 ? c.seg.b : c.seg.a; if (dist[end] === Infinity) return null;
  const chain = []; for (let v = end; v >= 0; v = prev[v]) chain.push(N.P[v]);
  if (chain.length > 1) { const [p, q] = chain, k = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, back = (q[0] - p[0]) / k * c.fx + (q[1] - p[1]) / k * c.fy; if (back < -0.2) return null; }
  const E = N.P[e.i], raw0 = [[c.x - c.fx * 7, c.y - c.fy * 7], c.a, ...chain];
  let best = null;
  for (const rm of [12, 9, 7]) for (const Lj of [8, 12, 16, 22]) {
    const sJ = e.x + Lj + 6; if (sJ > lp.length - 30 || !okJ(sJ)) continue;
    const K = lp.at(sJ - 6, [0, 0]), sp = fillet(dedupe([...raw0, K, lp.at(sJ, [0, 0])]), rm, 10.6), tail = [];
    for (let i = 0; i < lp.pts.length; i++) if (lp.cum[i] > sJ + 0.05) tail.push(lp.pts[i]);
    const Q = new Polyline(dedupe([...sp, ...tail])), qJ = Q.length - (lp.length - sJ), s1 = 12.15;
    if (!smoothPath(Q, 9, qJ + 3)) continue;
    const fwd = sJ > sS - 11.5, q0 = qJ + (fwd ? 12.5 : sS - sJ), cost = (q0 - s1) + (fwd ? 2 * (sJ + 12.5 - sS) : 0);
    if (best && cost >= best.cost) continue;
    if (!clearPath(Q, s1, qJ + 12, c, E, K, ob, W, others, N.A)) continue;
    best = { Q, s1, qJ, sJ, fwd, cost };
  }
  return best;
}
// פינות מעוגלות: בכל פינה קשת ברדיוס הגדול ביותר (עד rmax) שנכנס בקטעים משני צדיה; keep — מטרים ישרים בתחילת הקו (האוטובוס במקום)
function fillet(P, rmax, keep) {
  P = P.filter((p, i) => !i || Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) > 0.05);
  const n = P.length, L = [], U = [], tn = Array(n).fill(0);
  for (let i = 0; i + 1 < n; i++) { const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], l = Math.hypot(dx, dy); L.push(l); U.push([dx / l, dy / l]); }
  for (let i = 1; i + 1 < n; i++) { const [a, b] = [U[i - 1], U[i]]; tn[i] = Math.tan(Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) / 2); }
  const out = [P[0]];
  for (let i = 1; i + 1 < n; i++) {
    if (tn[i] < 0.02) { out.push(P[i]); continue; }
    const R = Math.min(rmax, (L[i - 1] - (i === 1 ? keep : 0)) / (tn[i - 1] + tn[i]), L[i] / (tn[i] + tn[i + 1])), T = R * tn[i], [a, b] = [U[i - 1], U[i]];
    const p0 = [P[i][0] - a[0] * T, P[i][1] - a[1] * T], sg = Math.sign(a[0] * b[1] - a[1] * b[0]), cx = p0[0] - a[1] * sg * R, cy = p0[1] + a[0] * sg * R;
    const th = 2 * Math.atan(tn[i]), m = Math.max(2, Math.ceil(R * th / 0.5)), a0 = Math.atan2(p0[1] - cy, p0[0] - cx);
    for (let k = 0; k <= m; k++) { const t = a0 + sg * th * k / m; out.push([cx + Math.cos(t) * R, cy + Math.sin(t) * R]); }
  }
  out.push(P[n - 1]);
  return out;
}
function smoothPath(Q, a, b) {
  for (let s = a; s + 2 <= b; s += 1) { const [x0, y0] = dirAt(Q, s), [x1, y1] = dirAt(Q, s + 2), da = Math.abs(Math.atan2(x0 * y1 - y0 * x1, x0 * x1 + y0 * y1)); if (da > 2 / LOT.minR) return false; }
  return true;
}
function clearPath(Q, s1, s2, c, E, K, ob, W, others, A) {
  const own = (x, y) => { const dx = x - c.x, dy = y - c.y; return Math.abs(dx * c.fx + dy * c.fy) < 7.5 && Math.abs(-dx * c.fy + dy * c.fx) < 3; };
  const L = Math.hypot(K[0] - E[0], K[1] - E[1]) || 1, path = (x, y) => { const k = Math.max(0, Math.min(1, ((x - E[0]) * (K[0] - E[0]) + (y - E[1]) * (K[1] - E[1])) / L / L)); return Math.hypot(E[0] + (K[0] - E[0]) * k - x, E[1] + (K[1] - E[1]) * k - y) < 3.5; };
  for (let s = s1; s <= s2; s += 1) {
    const B = busBox(Q, s), nx = -B.uy, ny = B.ux;
    for (let a = -6; a <= 6; a += 1.5) for (const b of [-1.28, 0, 1.28]) { const x = B.x + B.ux * a + nx * b, y = B.y + B.uy * a + ny * b; if (ob.bld(x, y) || ob.crown(x, y) || !(W.road(x, y, LOT.over) || own(x, y) || path(x, y) || (!inPoly(x, y, A) && polyDist(x, y, A) < LOT.out))) return false; }
    if (others.some(o => boxHit(B, o, 0.15))) return false;
  }
  return true;
}
// רחוק כמה מהנתיב (lp) כל נקודה של הדרך Q לפני הצומת — כדי לדעת מתי האוטובוס כבר לא בנתיב (sim.js: side)
export function offLane(Q, qJ, lp) {
  const off = [];
  for (let s = 0; s <= qJ + 1; s += 1) { const p = Q.at(s, [0, 0]), x = lp.project(p[0], p[1]), q = lp.at(x, [0, 0]); off.push(Math.hypot(p[0] - q[0], p[1] - q[1])); }
  return s => s >= qJ ? 0 : s <= 0 ? off[0] : off[Math.min(off.length - 1, Math.round(s))];
}
// החניונים המאושרים של העיר (cityconf.js) ← הפוליגון מ-city.areas: זה שמכיל את הנקודה, או שהמרכז שלו הכי קרוב (עד 80 מ')
export function resolveLots(city, list) {
  const m = city?.meta; if (!m?.origin || !list?.length) return [];
  const [la0, lo0] = m.origin, KX = 111320 * Math.cos(la0 * Math.PI / 180), KY = 110574;      // כמו P() ב-tools/build_city.py
  const areas = city.areas.filter(a => a.kind === 'parking' && a.pts.length > 2);
  return list.map(e => {
    const x = (e.lon - lo0) * KX, y = (e.lat - la0) * KY;
    let a = areas.find(a => inPoly(x, y, a.pts));
    if (!a) { let bd = 80; for (const b of areas) { const cx = b.pts.reduce((s, p) => s + p[0], 0) / b.pts.length, cy = b.pts.reduce((s, p) => s + p[1], 0) / b.pts.length, d = Math.hypot(cx - x, cy - y); if (d < bd) { bd = d; a = b; } } }
    return a && { ...e, A: a.pts, plans: new Map(), taken: new Map(), busy: null };
  }).filter(Boolean);
}
