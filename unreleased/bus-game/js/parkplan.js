// חניה במסוף מחוץ לנתיב — הגאומטריה בלבד (התנועה ב-sim.js: park, parking):
// מפרץ — ברחוב צר, כשיש מאחורי השפה מקום למפרץ (3 מ') ולמדרכה שנשארת (1.5 מ'); חניון — רק חניון מהרשימה המאושרת (cityconf.js, BUS_LOTS).
import { Polyline, dedupe } from './graph.js';

// מפרץ: depth מ' מהשפה; החלק הישר מ-pre מ' לפני הדלת הקדמית עד post אחריה (האוטובוס 12 מ'), ושיפועים של tin / tout מ'
// (לפי הדרך שהאוטובוס עושה בכניסה וביציאה — sim.js, parkSide). walk — המדרכה שנשארת מאחוריו
export const BAY = { depth: 3, walk: 1.5, pre: 12.65, post: 2.35, tin: 9.35, tout: 7, tree: 1.2, stop: 9 };
const LANE = 1.8;
// חניון: מרווח בין מקומות (זה לצד זה), רדיוס סיבוב מינימלי של הדרך, ועד כמה רחוק מהמסוף (לאורך הנתיב) מחפשים כניסה
// yard — כמה מחוץ לפוליגון מותר לעבור (בין הכביש לחניון: מדרכה ושטח פתוח, בלי בניינים ועצים)
export const LOT = { pitch: 4.5, minR: 8, ahead: 250, back: 60, near: 30, max: 8, yard: 14 };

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
  for (let i = 0; i + 1 < T.length; i += 4) { const x = T[i] / 10, y = T[i + 1] / 10, k = T[i + 2] / 100; put(x - 4.5, y - 4.5, x + 4.5, y + 4.5, { t: [x, y, crownAt(k)] }); }
  const at = (x, y) => grid.get(Math.floor(x / C) * 65536 + Math.floor(y / C)) || [];
  return {
    bld: (x, y) => at(x, y).some(o => o.p && x >= o.x0 && x <= o.x1 && y >= o.y0 && y <= o.y1 && inPoly(x, y, o.p)),
    tree: (x, y, r = BAY.tree) => at(x, y).some(o => o.t && Math.hypot(o.t[0] - x, o.t[1] - y) < r),
    // הנוף של עץ בגובה הגג של האוטובוס (או הגזע, אם הנוף גבוה יותר)
    crown: (x, y) => at(x, y).some(o => o.t && Math.hypot(o.t[0] - x, o.t[1] - y) < o.t[2]),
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
export function bayAt(poly, s1, W, ob, stops) {
  for (let x = s1 - BAY.pre - BAY.tin; x <= s1 + BAY.post + BAY.tout + 1e-6; x += 0.5) {
    const { cx, cy, nx, ny, h } = curbAt(poly, x, W); if (!h) return null;
    const d = bayDepth(s1, x), need = d >= BAY.depth ? BAY.depth + BAY.walk : d + BAY.walk;
    for (let o = 0.2; o <= need + 1e-6; o += 0.25) { const qx = cx + nx * (h + o), qy = cy + ny * (h + o); if (ob.bld(qx, qy) || ob.tree(qx, qy) || (o > 0.5 && W.road(qx, qy, 0))) return null; }
    if (d > 0 && stops.some(t => Math.abs(t.x - cx) < 20 && Math.hypot(t.x - cx - nx * (h + d / 2), t.y - cy - ny * (h + d / 2)) < BAY.stop)) return null;
  }
  const c = curbAt(poly, s1 - 5, W);
  return { sd: c.h - LANE + BAY.walk, kind: W.kind(c.cx, c.cy, c.ux, c.uy) };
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

// ---------- חניון: שורת מקומות זה לצד זה בתוך הפוליגון (כל המקום בפנים, בלי בניינים ועצים), ולכל מקום — הדרך מהנתיב.
// האוטובוס נכנס ברוורס, כמו במסופים: מהתחנה האחרונה (sS על הנתיב lp) הוא נוסע לאחור לאורך הנתיב ופונה לתוך החניון עד המקום,
// ויוצא קדימה. הדרך (Q) מכוונת כמו האוטובוס: מאחורי המקום, ישר החוצה, קשת חלקה אל הנתיב (בצומת sJ) — ומשם הנתיב עד סופו.
// אם הצומת לפני האוטובוס (לא כולו מאחוריו) — הוא נוסע קודם קדימה בנתיב עד שהוא עובר אותו (fwd)
export function lotPlan(A, lp, sS, ob, W) {
  // צומת אפשרי: הנתיב ישר מהצומת עד האוטובוס (לא נוסעים לאחור מסביב לפינה)
  const h0 = dirAt(lp, sS - 2), okJ = x => { for (let y = Math.min(x - 2, sS - 11); y <= Math.max(x + (x > sS - 11.5 ? 13 : 0), sS); y += 2) { const [ux, uy] = dirAt(lp, y); if (ux * h0[0] + uy * h0[1] < 0.97) return false; } return true; };
  let xe = -1, de = Infinity;
  for (let x = Math.max(2, sS - LOT.back); x <= Math.min(lp.length - 30, sS + LOT.ahead); x += 1) { if (!okJ(x)) continue; const p = lp.at(x, [0, 0]), d = polyDist(p[0], p[1], A); if (d < de) { de = d; xe = x; } }
  if (xe < 0 || de > LOT.near) return null;
  const E = lp.at(xe, [0, 0]);
  // מקום חוקי: מלבן של 12.8×3.2 מ' בתוך החניון, בלי בניין ועץ
  const fits = (cx, cy, fx, fy) => { for (const a of [-6.4, -3.2, 0, 3.2, 6.4]) for (const b of [-1.6, 0, 1.6]) { const x = cx + fx * a - fy * b, y = cy + fy * a + fx * b; if (!inPoly(x, y, A) || ob.bld(x, y) || ob.crown(x, y)) return false; } return true; };
  const angs = [];
  for (let i = 0, j = A.length - 1; i < A.length; j = i++) { const dx = A[i][0] - A[j][0], dy = A[i][1] - A[j][1]; if (Math.hypot(dx, dy) < 8) continue;
    for (let k = 0; k < 4; k++) { const t = Math.atan2(dy, dx) + k * Math.PI / 2; if (!angs.some(u => Math.abs(Math.atan2(Math.sin(u - t), Math.cos(u - t))) < 0.08)) angs.push(t); } }
  const rows = [];
  for (const t of angs) {
    const fx = Math.cos(t), fy = Math.sin(t), rx = -fy, ry = fx;
    for (let u = -90; u <= 90; u += 1) {
      const vs = [];
      for (let v = -90; v <= 90; v += 0.5) { const cx = E[0] + fx * u + rx * v, cy = E[1] + fy * u + ry * v; if (fits(cx, cy, fx, fy)) vs.push(v); }
      const pick = []; for (const v of vs) if (!pick.length || v - pick[pick.length - 1] >= LOT.pitch - 1e-6) pick.push(v);
      if (pick.length >= 3) rows.push({ t, u, st: pick.map(v => ({ x: E[0] + fx * u + rx * v, y: E[1] + fy * u + ry * v, fx, fy })) });
    }
  }
  const dE = r => Math.min(...r.st.map(s => Math.hypot(s.x - E[0], s.y - E[1])));
  const score = r => Math.min(r.st.length, LOT.max) * 6 - dE(r);      // כל מקום שווה 6 מ' של דרך
  rows.sort((a, b) => score(b) - score(a));
  let best = null;
  for (const r of rows.slice(0, 24)) {
    const st = r.st.slice().sort((a, b) => Math.hypot(a.x - E[0], a.y - E[1]) - Math.hypot(b.x - E[0], b.y - E[1])).slice(0, LOT.max);
    const boxes = st.map(s => ({ x: s.x, y: s.y, ux: s.fx, uy: s.fy, a: 6.2, b: 1.45 }));
    const ok = st.map((s, i) => stallPath(s, lp, sS, xe, okJ, A, ob, W, boxes.filter((_, j) => j !== i))).map((p, i) => p && Object.assign(p, { c: st[i] })).filter(Boolean);
    if (ok.length >= 3 && (!best || ok.length > best.length || (ok.length === best.length && sum(ok) < sum(best)))) best = ok;
    if (best && best.length >= Math.min(LOT.max, r.st.length) && rows.indexOf(r) > 4) break;
  }
  if (!best) return null;
  // השורה כולה (עם הרווחים) — הולכי רגל עוקפים אותה מלפנים (graph.aroundBays); והדרך מחוץ לחניון — אספלט (world.js, bayMesh)
  const f = [best[0].c.fx, best[0].c.fy], r = [-f[1], f[0]], vs = best.map(p => (p.c.x - best[0].c.x) * r[0] + (p.c.y - best[0].c.y) * r[1]), v0 = Math.min(...vs), v1 = Math.max(...vs);
  const row = { x: best[0].c.x + r[0] * (v0 + v1) / 2, y: best[0].c.y + r[1] * (v0 + v1) / 2, fx: f[0], fy: f[1], hr: (v1 - v0) / 2 + LOT.pitch / 2, hf: 6.6 };
  const drive = [];
  for (const p of best) { let run = [];
    for (let s = p.s1; s <= p.qJ + 1; s += 1) { const q = p.Q.at(s, [0, 0]); if (polyDist(q[0], q[1], A) > 0.5 && !W.road(q[0], q[1], 0.3)) run.push(q); else { if (run.length > 1) drive.push(run); run = []; } }
    if (run.length > 1) drive.push(run); }
  return { stalls: best.sort((a, b) => a.cost - b.cost), lp, sS, A, row, drive };
}
const sum = l => l.reduce((a, p) => a + p.cost, 0);
// הדרך למקום אחד: מנסים כמה צמתים על הנתיב וכמה צורות קשת; הקשת חלקה (רדיוס LOT.minR לפחות), והאוטובוס כולו לאורכה —
// בחניון או על הכביש והמדרכה, לא על בניין, עץ או מקום חניה אחר. הנבחרת — עם הכי מעט נסיעה לאחור
function stallPath(c, lp, sS, xe, okJ, A, ob, W, others) {
  let best = null;
  for (let sJ = Math.max(2, xe - 40); sJ <= Math.min(lp.length - 30, xe + 40); sJ += 2) {
    if (!okJ(sJ)) continue;
    const J = lp.at(sJ, [0, 0]), [tx, ty] = dirAt(lp, sJ);
    for (const out of [3, 6, 10]) for (const k of [0.3, 0.42, 0.55, 0.7]) {
      const B0 = [c.x + c.fx * (6 + out), c.y + c.fy * (6 + out)], D = Math.hypot(J[0] - B0[0], J[1] - B0[1]); if (D < 4) continue;
      const P1 = [B0[0] + c.fx * D * k, B0[1] + c.fy * D * k], P2 = [J[0] - tx * D * k, J[1] - ty * D * k], n = Math.max(4, Math.ceil(D * 1.2)), curve = [];
      for (let i = 1; i < n; i++) { const t = i / n, a = (1 - t) ** 3, b = 3 * (1 - t) ** 2 * t, e = 3 * (1 - t) * t * t, f = t ** 3; curve.push([a * B0[0] + b * P1[0] + e * P2[0] + f * J[0], a * B0[1] + b * P1[1] + e * P2[1] + f * J[1]]); }
      const tail = [J]; for (let i = 0; i < lp.pts.length; i++) if (lp.cum[i] > sJ + 0.05) tail.push(lp.pts[i]);
      const Q = new Polyline(dedupe([[c.x - c.fx * 7, c.y - c.fy * 7], B0, ...curve, ...tail])), qJ = Q.length - (lp.length - sJ), s1 = 12.15;
      if (!smoothPath(Q, 6 + 7 + out - 2, qJ + 3)) continue;
      const fwd = sJ > sS - 11.5, q0 = qJ + (fwd ? 12.5 : sS - sJ), cost = (q0 - s1) + (fwd ? 2 * (sJ + 12.5 - sS) : 0);
      if (best && cost >= best.cost) continue;
      if (!clearPath(Q, s1, qJ + 12, A, ob, W, others)) continue;
      best = { Q, s1, qJ, sJ, fwd, cost };
    }
  }
  return best;
}
function smoothPath(Q, a, b) {
  for (let s = a; s + 2 <= b; s += 1) { const [x0, y0] = dirAt(Q, s), [x1, y1] = dirAt(Q, s + 2), da = Math.abs(Math.atan2(x0 * y1 - y0 * x1, x0 * x1 + y0 * y1)); if (da > 2 / LOT.minR) return false; }
  return true;
}
function clearPath(Q, s1, s2, A, ob, W, others) {
  for (let s = s1; s <= s2; s += 1) {
    const B = busBox(Q, s), nx = -B.uy, ny = B.ux;
    for (let a = -6; a <= 6; a += 1.5) for (const b of [-1.28, 0, 1.28]) { const x = B.x + B.ux * a + nx * b, y = B.y + B.uy * a + ny * b; if (ob.bld(x, y) || ob.crown(x, y) || !(W.road(x, y, 3) || polyDist(x, y, A) < LOT.yard)) return false; }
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
