// תחנת אוטובוס ישראלית, לפי תחנה אמיתית בקריית מלאכי (יגאל הורוביץ/שמעון פרס, 12571):
// סככה בפלדה כהה עם גג דק (לבן מלמטה), קיר אחורי של רפפות, דופן זכוכית כהה בכל צד, ספסל נירוסטה מחורר,
// לוח מידע לבן על הרפפות ושלטי מספרי קווים צהובים על העמוד; עמוד עם שלט התחנה (כותרת לבנה, שורות צהובות לכל קו);
// אבן שפה צבועה אדום-צהוב ומרצפות. בלי מדבקות ובלי פרסומות.
// שלושה סוגים, כמו בתחנות החדשות בארץ: עמוד בלבד (מדרכה צרה), סככה שהשלט מותקן על העמוד הקדמי שלה (בלי עמוד נפרד),
// וסככה "חכמה" — כמו הקודמת, ועוד עמוד מסך דיגיטלי עם הקווים והדקות עד שהם מגיעים. הסוג קבוע לכל תחנה (לפי המספר שלה).
//
// ביצועים: החלקים הקבועים — InstancedMesh אחד לכל חומר לכל 85 התחנות (4 קריאות ציור), המרצפות והשפה — רשת אחת כל אחת.
// השלטים עם הטקסט (שם התחנה, הקווים) — רק לתחנות הקרובות למצלמה: קנבס אחד לכל תחנה (נבנה מחדש רק כשהקווים שלה משתנים).
// רחוק — אותם שלטים בצבעים בלבד.
import * as THREE from 'three';
import { keep } from './texkeep.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// מערכת הצירים של תחנה: a — לאורך הכביש בכיוון הנסיעה (0 = הדלת הקדמית של אוטובוס שעוצר), d — מהשפה פנימה (הרחק מהכביש)
export const KERB = 3.35;                 // שפת המדרכה בתחנה, מטרים ממרכז הכביש (האוטובוס נוסע 1.8 מהמרכז, רוחבו 2.55)
const A0 = -5.35, A1 = -0.95, AC = (A0 + A1) / 2, LEN = A1 - A0;   // הסככה: 4.4 מ', מאחורי הדלת הקדמית
const DB = 3.5, DF = 1.7, H = 2.62;       // הקיר האחורי, קצה הגג מקדימה, גובה הגג
const DP = 2.0;                           // קצה דופן הזכוכית מקדימה
export const POLE = { a: 1.9, d: 0.9 };   // עמוד השלט — בראש התחנה, לפני חזית האוטובוס (בתחנה בלי סככה)
const PAD = { a0: -12.5, a1: 3.4, d1: 4.3, y: 0.12 };
// תחנה חכמה: הקיר האחורי מחולק לשלושה — באמצע לוח שחור עם מסך לאורך (פונה לכביש), ומשני צדיו ספסל
const PANEL = { w: 0.68, t: 0.12, d: DB - 0.02 };
const SCR = { w: 0.5, h: 0.89, y: PAD.y + 1.38 };
const SMART_BENCH = [[AC - 1.72, AC - PANEL.w / 2 - 0.02], [AC + PANEL.w / 2 + 0.02, AC + 1.72]];
const SMART_SEATS = [AC - 0.66, AC + 0.66, AC - 1.32];
// הספסל בסככה: המושב (גובה עליון y, מ-d0 מקדימה עד d1 ליד הקיר), חזית הרפפות (wall), ושלושה מקומות ישיבה לאורכו (seats, לפי a)
export const BENCH = { h: 0.43, y: PAD.y + 0.43, d0: 2.95, d1: DB - 0.05, wall: DB - 0.03, seats: [AC - 0.64, AC + 0.64, AC] };
const BOARD = { a: -1.62, y: 1.55, w: 1.0, h: 1.25 };
const SIGN = { w: 0.56, h: 0.665, y: 2.3 + 0.665 / 2 };   // שלט התחנה: 56×66 ס"מ, התחתית 2.3 מ' מעל הקרקע
// בסככה: העמוד האחורי (קיר הרפפות) בקצה שממנו האוטובוס מגיע ממשיך למעלה דרך הגג, והשלט תלוי עליו ממש מעל הגג
const POST = { a: A0 + 0.075, d: DB, y: H + 0.14 + SIGN.h / 2, gap: 0.06 };
const PLATE = { w: 0.25, h: 0.125, y0: 1.66, step: 0.137 };

// ---------- מסגרת התחנה
let ROADS = null, BLDG = [];
// רוחב הכביש ליד כל תחנה (הרחוב הקרוב ב-city.roads) — כדי לדעת איפה האספלט נגמר
export function assignRoadWidths(city, graph) {
  ROADS = city.roads.filter(r => r.cls !== 'f');
  BLDG = city.buildings.map(b => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of b.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { pts: b.pts, x0, y0, x1, y1 }; });
  for (const s of city.stops) {
    const [rx, ry] = graph.stopPoint(s);
    let best = 1e9, w = 9;
    for (const r of ROADS) for (let i = 0; i + 1 < r.pts.length; i++) {
      const [x0, y0] = r.pts[i], [x1, y1] = r.pts[i + 1];
      const L2 = (x1 - x0) ** 2 + (y1 - y0) ** 2 || 1;
      const k = Math.max(0, Math.min(1, ((rx - x0) * (x1 - x0) + (ry - y0) * (y1 - y0)) / L2));
      const dd = Math.hypot(x0 + k * (x1 - x0) - rx, y0 + k * (y1 - y0) - ry);
      if (dd < best) { best = dd; w = r.w; }
    }
    s.hw = w / 2;
  }
}
export function stopFrame(stop, graph) {
  if (stop._frame) return stop._frame;
  const [rx, ry] = graph.stopPoint(stop);
  const [a, b] = graph.edge(stop.e), [ax, ay] = graph.xy(a), [bx, by] = graph.xy(b);
  const tl = Math.hypot(bx - ax, by - ay) || 1, tx = (bx - ax) / tl, ty = (by - ay) / tl;
  const ux = ty, uy = -tx;                 // המדרכה בצד ימין של כיוון הנסיעה
  const kx = rx + ux * KERB, ky = ry + uy * KERB;
  const f = { rx, ry, tx, ty, ux, uy, kx, ky, hw: stop.hw ?? 4.5 };
  f.px = kx + tx * POLE.a + ux * POLE.d; f.py = ky + ty * POLE.a + uy * POLE.d;
  // כמה מקום יש מאחורי השפה עד בניין. מדרכה צרה מדי — רק עמוד, בלי סככה (כמו בהרבה תחנות אמיתיות)
  const near = BLDG.filter(b => b.x1 > kx - 20 && b.x0 < kx + 20 && b.y1 > ky - 20 && b.y0 < ky + 20);
  let free = PAD.d1 + 0.2;
  if (near.length) for (let a = PAD.a0 - 1; a <= PAD.a1 + 0.01; a += 0.5) for (let d = 0.3; d < free; d += 0.1) {
    const x = kx + tx * a + ux * d, y = ky + ty * a + uy * d;
    if (near.some(b => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && inPoly(x, y, b.pts))) { free = d; break; }
  }
  f.free = free; f.shelter = free >= 3.95; f.depth = Math.min(PAD.d1, free);
  // סוג התחנה: 'pole' — עמוד בלבד, 'shelter' — סככה עם השלט על הפינה, 'smart' — ועוד מסך באמצע הקיר האחורי (כ-40% מהסככות)
  f.kind = !f.shelter ? 'pole' : idHash(stop.id) < 0.4 ? 'smart' : 'shelter';
  f.seats = f.kind === 'smart' ? SMART_SEATS : BENCH.seats;     // מקומות הישיבה על הספסל (לפי a)
  f.slots = (f.shelter ? SLOTS : SLOTS.filter(([, d]) => d < free - 0.35)).filter(([a, d]) => slotClear(f.kind, a, d));
  return (stop._frame = f);
}
function idHash(id) { let h = 2166136261; for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return ((h >>> 0) % 10007) / 10007; }
// בתחנה חכמה — אף אחד לא עומד ממש מול המסך (שיראו אותו)
function slotClear(kind, a, d) {
  if (kind === 'smart' && Math.abs(a - AC) < PANEL.w / 2 && d > DP) return false;
  return true;
}
function inPoly(x, y, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; }
  return c;
}
// (a, d) בתחנה ← נקודה במפה / וקטור של three
export const frameXY = (f, a, d) => [f.kx + f.tx * a + f.ux * d, f.ky + f.ty * a + f.uy * d];
export const frameV = (f, a, d, y = 0, out = new THREE.Vector3()) => out.set(f.kx + f.tx * a + f.ux * d, y, -(f.ky + f.ty * a + f.uy * d));
export const frameAD = (f, x, y) => [(x - f.kx) * f.tx + (y - f.ky) * f.ty, (x - f.kx) * f.ux + (y - f.ky) * f.uy];

// מקומות ההמתנה (a, d): שתי שורות בין השפה לסככה, בתוך הסככה מול הספסל, ובצדדים — אף אחד לא בתוך הספסל, הקירות או העמוד
const sh = i => { const x = Math.sin(i * 78.233 + 12.9898) * 43758.5453; return x - Math.floor(x); };
export const SLOTS = (() => {
  const r0 = [-0.6, -1.25, -1.9, -2.55, -3.2, -3.85, -4.5, 0.05, -5.15, 0.7, -5.8, 1.3];
  const inside = [-1.6, -2.3, -3.0, -3.7, -4.45].map(a => [a, 2.35]);
  const row0 = r0.map(a => [a, 1.05]), row1 = r0.map(a => [a + 0.32, 1.65]);
  const ahead = [], behind = [];
  for (const d of [2.25, 2.85, 3.45]) { for (const a of [-0.3, 0.35, 1.0]) ahead.push([a, d]); for (const a of [-6.1, -6.7, -7.3]) behind.push([a, d]); }
  const all = [...row0.slice(0, 7), ...inside, ...row0.slice(7), ...row1, ...ahead, ...behind];
  return all.map(([a, d], i) => [a + (sh(i) - 0.5) * 0.16, d + (sh(i + 7) - 0.5) * 0.12]);
})();

// ---------- חומרים וטקסטורות
function canvasTex(c, repeat, live = false) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; }
  return live ? t : keep(t);
}
// מרצפות: 4 מ' לאורך × 4.4 מ' לעומק. רצועה בהירה ליד השפה, ואחריה אבן אפורה-חמה
function pavingTexture() {
  const W = 512, Hh = 512, c = document.createElement('canvas'); c.width = W; c.height = Hh;
  const g = c.getContext('2d'), pxA = W / 4, pxD = Hh / PAD.d1;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#5d5853'; g.fillRect(0, 0, W, Hh);          // הפוגות
  const strip = 1.35;
  for (let d = 0, row = 0; d < PAD.d1; d += 0.1, row++) {
    const light = d < strip, lw = light ? 0.2 : 0.2, off = row % 2 ? lw / 2 : 0;
    for (let a = -off; a < 4; a += lw) {
      const v = (rnd() - 0.5) * (light ? 14 : 18);
      const base = light ? [222, 217, 210] : [178, 170, 167];
      g.fillStyle = `rgb(${base[0] + v | 0},${base[1] + v | 0},${base[2] + v * 0.9 | 0})`;
      g.fillRect(Math.round(a * pxA) + 1, Math.round(d * pxD) + 1, Math.round(lw * pxA) - 2, Math.round(0.1 * pxD) - 2);
    }
  }
  // חספוס עדין
  for (let k = 0; k < 9000; k++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${0.05 + rnd() * 0.06})`; g.fillRect(rnd() * W, rnd() * Hh, 1.5, 1.5); }
  return canvasTex(c, true);
}
// נירוסטה מחוררת
function perforatedTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = '#c9ced3'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#3b4046';
  for (let y = 4; y < 128; y += 8) for (let x = (y / 8) % 2 ? 8 : 4; x < 128; x += 8) { g.beginPath(); g.arc(x, y, 2.1, 0, 7); g.fill(); }
  const t = canvasTex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// ---------- גאומטריה מקומית של סככה אחת (x = a, z = d, y למעלה)
const parts = () => ({ steel: [], paint: [], glass: [], bench: [] });
const WHITE = new THREE.Color(1, 1, 1);
function colorize(geo, col, k = 1) {
  const n = geo.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(col ?? 0xffffff).multiplyScalar(k);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo;
}
const prep = g => (g.index ? g.toNonIndexed() : g);
function box(list, w, h, d, x, y, z, col) { list.push(prep(colorize(new THREE.BoxGeometry(w, h, d).translate(x, y, z), col))); }
// קופסה עם פינות קטומות (שיפוע קטן בכל הקצוות) — מראה של פלדה מכופפת, לא של קוביית צעצוע
function bevelBox(list, w, h, d, x, y, z, b = 0.012, col) {
  const s = new THREE.Shape(), hw = w / 2 - b, hh = h / 2 - b, c = b;
  s.moveTo(-hw + c, -hh); s.lineTo(hw - c, -hh); s.lineTo(hw, -hh + c); s.lineTo(hw, hh - c); s.lineTo(hw - c, hh);
  s.lineTo(-hw + c, hh); s.lineTo(-hw, hh - c); s.lineTo(-hw, -hh + c); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, d - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, -(d - 2 * b) / 2); g.translate(x, y, z); g.clearGroups();
  list.push(prep(colorize(g, col)));
}
// מוט מנקודה לנקודה (חתך מרובע t)
function bar(list, p, q, t) {
  const P = new THREE.Vector3(...p), Q = new THREE.Vector3(...q), dir = Q.clone().sub(P), L = dir.length();
  const g = new THREE.BoxGeometry(L + t * 0.6, t, t);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.normalize()));
  g.translate((P.x + Q.x) / 2, (P.y + Q.y) / 2, (P.z + Q.z) / 2);
  list.push(prep(colorize(g)));
}
// לוח שטוח בכיוון מסוים: n = '+x' | '-x' | '-z' | '-y'
function quad(list, w, h, x, y, z, n, col, k) {
  const g = new THREE.PlaneGeometry(w, h);
  if (n === '-x') g.rotateY(-Math.PI / 2); else if (n === '+x') g.rotateY(Math.PI / 2); else if (n === '-z') g.rotateY(Math.PI); else if (n === '-y') g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  list.push(prep(colorize(g, col, k)));
}

// ספסל בטון: פרופיל של מושב שזורם למשענת מעוגלת, באורך 0.6 מ', המושב פונה לכביש
function concreteBench(list, a, d) {
  const s = new THREE.Shape();      // x = -d (מקדימה ← אחורה), y למעלה
  s.moveTo(0.26, 0); s.lineTo(0.26, 0.4); s.quadraticCurveTo(0.26, 0.46, 0.2, 0.46);
  s.lineTo(-0.08, 0.46); s.quadraticCurveTo(-0.2, 0.46, -0.24, 0.62); s.quadraticCurveTo(-0.27, 0.8, -0.34, 0.8);
  s.quadraticCurveTo(-0.42, 0.8, -0.42, 0.68); s.quadraticCurveTo(-0.42, 0.35, -0.3, 0.18); s.lineTo(-0.3, 0);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.52, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 2, curveSegments: 5 });
  g.clearGroups(); g.translate(0, 0, -0.26); g.rotateY(Math.PI / 2); g.translate(a, 0.12, d);
  list.push(prep(colorize(g, 0xe2e0db)));
}

function shelterParts(smart = false) {
  const P = { ...parts(), screen: [] }, { steel, paint, glass, bench } = P;
  // הגג (קורה עליונה, הגג עצמו, הצד התחתון, הצלעות והשפה) — בנפרד: הוא דוהה כשמסתכלים מלמעלה (roofFade)
  const R = { steel: [], paint: [] };
  // שני עמודים מרובעים בפינות האחוריות
  for (const a of [A0 + 0.075, A1 - 0.075]) bevelBox(steel, 0.15, H, 0.15, a, H / 2, DB, 0.014);
  // קורה עליונה, גג דק: פלדה כהה מלמעלה, לבן מלמטה עם כמה צלעות, ושפה מקופלת מקדימה
  bevelBox(R.steel, LEN, 0.26, 0.12, AC, H - 0.13, DB, 0.01);
  const RD0 = DF, RD1 = DB + 0.16;
  bevelBox(R.steel, LEN + 0.22, 0.085, RD1 - RD0, AC, H + 0.042, (RD0 + RD1) / 2, 0.012);
  quad(R.paint, LEN + 0.16, RD1 - RD0 - 0.05, AC, H - 0.004, (RD0 + RD1) / 2, '-y', 0xe6eefc, 1.9);   // מוארת רק מלמטה (אור הקרקע העמום) — מבהירים
  for (const d of [2.15, 2.6, 3.05]) box(R.steel, LEN + 0.12, 0.03, 0.035, AC, H - 0.02, d);
  box(R.steel, LEN + 0.22, 0.055, 0.03, AC, H - 0.02, RD0 + 0.015);
  // קיר הרפפות: מסגרת, שתי חלוקות אנכיות ופסים אופקיים מוטים
  const wa0 = A0 + 0.15, wa1 = A1 - 0.15, wl = wa1 - wa0, wc = (wa0 + wa1) / 2;
  box(steel, wl, 0.05, 0.06, wc, 0.24, DB); box(steel, wl, 0.05, 0.06, wc, 2.3, DB);
  // בתחנה חכמה: הרפפות רק בשני הצדדים, ובאמצע לוח המסך
  const pa0 = AC - PANEL.w / 2, pa1 = AC + PANEL.w / 2, runs = smart ? [[wa0, pa0], [pa1, wa1]] : [[wa0, wa1]];
  if (!smart) for (const k of [1, 2]) box(steel, 0.05, 2.06, 0.06, wa0 + wl * k / 3, 1.27, DB);
  for (const [r0, r1] of runs) for (let y = 0.32; y < 2.27; y += 0.098) {
    const g = new THREE.BoxGeometry(r1 - r0, 0.078, 0.016).rotateX(0.62).translate((r0 + r1) / 2, y, DB);
    steel.push(prep(colorize(g)));
  }
  if (smart) {
    const pz = PANEL.d, fz = pz - PANEL.t / 2, top = 2.3;
    bevelBox(steel, PANEL.w, top - PAD.y, PANEL.t, AC, (top + PAD.y) / 2, pz, 0.015);
    quad(paint, SCR.w + 0.05, SCR.h + 0.05, AC, SCR.y, fz - 0.002, '-z', 0x08090b);
    quad(P.screen, SCR.w, SCR.h, AC, SCR.y, fz - 0.004, '-z');
    quad(paint, 0.17, 0.08, AC, SCR.y + SCR.h / 2 + 0.16, fz - 0.002, '-z', 0x1d5ea8);
    quad(paint, 0.12, 0.035, AC, SCR.y + SCR.h / 2 + 0.16, fz - 0.003, '-z', 0xffffff);
    quad(paint, PANEL.w - 0.14, 0.02, AC, PAD.y + 0.5, fz - 0.002, '-z', 0x3a3f46);
  }
  // דופן זכוכית כהה בשני הקצוות, במסגרת פלדה, עם תיבה סגורה למעלה
  for (const a of [A0 + 0.075, A1 - 0.075]) {
    const d0 = DB - 0.075, span = d0 - DP, dc = (d0 + DP) / 2;
    box(steel, 0.055, 2.2, 0.055, a, 1.1, DP + 0.027);
    box(steel, 0.055, 0.055, span, a, 0.1, dc);
    bevelBox(steel, 0.1, 0.3, span + 0.055, a, 2.32, dc - 0.027, 0.01);
    box(glass, 0.014, 2.0, span - 0.02, a, 1.15, dc);
  }
  // ספסל נירוסטה מחורר, תלוי על הקיר, עם מסגרות צד משופעות. המושב 0.43 מ' מעל המרצפות (PAD.y)
  // בתחנה חכמה — שני ספסלים קצרים, משני צדי המסך
  const sd0 = BENCH.d0, sd1 = BENCH.d1, sy = BENCH.y - 0.009;
  for (const [b0, b1] of smart ? SMART_BENCH : [[AC - 1.0, AC + 1.0]]) {
    const bc = (b0 + b1) / 2;
    box(bench, b1 - b0, 0.018, sd1 - sd0, bc, sy, (sd0 + sd1) / 2);
    box(bench, b1 - b0, 0.05, 0.018, bc, sy - 0.02, sd0);
    for (const a of [b0, b1]) {
      const pts = [[sd1, sy - 0.04], [sd0 - 0.02, sy - 0.04], [sd0 - 0.12, sy + 0.13], [sd0 - 0.02, sy + 0.28], [sd1, sy + 0.28]];
      for (let k = 0; k + 1 < pts.length; k++) bar(bench, [a, pts[k][1], pts[k][0]], [a, pts[k + 1][1], pts[k + 1][0]], 0.034);
    }
    box(bench, 0.04, sy - PAD.y, 0.03, bc, (sy + PAD.y) / 2, DB - 0.04);
  }
  // לוח המידע על הרפפות: מסגרת ופנים לבנים (הטקסט — בשלט הקרוב)
  bevelBox(steel, BOARD.w + 0.07, BOARD.h + 0.07, 0.035, BOARD.a, BOARD.y, DB - 0.062, 0.008);
  quad(paint, BOARD.w, BOARD.h, BOARD.a, BOARD.y, DB - 0.0805, '-z', 0xf2f3f4);
  // שני ספסלי בטון לבנים בצורת גל, מאחורי הסככה (כמו בתמונה)
  for (const a of [-8.85, -9.95]) concreteBench(paint, a, 3.45);
  P.roof = R;
  return P;
}
// השלט (דו-צדדי, פונה לאורך הכביש), תלוי על עמוד ב-(a, d) ונמשך ממנו לכיוון הכביש
const signD = at => at.d - (at.gap ?? 0.03) - SIGN.w / 2;
function signFrame(P, at) {
  const { steel, paint } = P, sd = signD(at), hh = SIGN.h * 88 / 304, y = at.y ?? SIGN.y;
  // לוח פנימי בין שני הצדדים, קצת קטן מהשלט — בלי מסגרת בצדדים (רק המוטות למעלה ולמטה)
  box(steel, 0.04, SIGN.h - 0.006, SIGN.w - 0.006, at.a, y, sd);
  for (const [x, n] of [[at.a - 0.0205, '-x'], [at.a + 0.0205, '+x']]) {
    quad(paint, SIGN.w, hh, x, y + SIGN.h / 2 - hh / 2, sd, n, 0xffffff);
    quad(paint, SIGN.w, SIGN.h - hh, x, y - hh / 2, sd, n, 0xf2cd16);
  }
  // שני מוטות מהעמוד לאורך השלט — אחד מעל הקצה העליון ואחד מתחת לתחתון (כמו בשלטים בארץ), לא על פני השלט
  const d0 = at.d, d1 = sd - SIGN.w / 2, bar = 0.032;
  for (const k of [1, -1]) box(steel, bar, bar, d0 - d1, at.a, y + k * (SIGN.h / 2 + 0.02 + bar / 2), (d0 + d1) / 2);
}
// עמוד ושלט התחנה — בתחנה בלי סככה
function poleParts() {
  const P = parts();
  const top = SIGN.y + SIGN.h / 2 + 0.06;
  P.steel.push(prep(colorize(new THREE.CylinderGeometry(0.042, 0.048, top, 10).translate(POLE.a, top / 2, POLE.d))));
  signFrame(P, POLE);
  return P;
}
// בסככה: ההמשך של העמוד האחורי מעל הגג, והשלט עליו
function postParts() {
  const P = parts(), y0 = H - 0.2, top = POST.y + SIGN.h / 2 + 0.05;
  box(P.steel, 0.1, top - y0, 0.1, POST.a, (top + y0) / 2, POST.d);
  box(P.steel, 0.12, 0.03, 0.12, POST.a, top + 0.015, POST.d);
  signFrame(P, POST);
  return P;
}

// ---------- השלטים עם הטקסט (קנבס לכל תחנה קרובה)
const CS = 512, CW = 768;   // הקנבס: 768×512 — בצד ימין השלט השני (יותר מ-6 קווים) ומשטח אפור למסגרת שלו
const R_SIGN = [0, 0, 256, 304], R_BOARD = [256, 0, 256, 320], R_PLATES = [0, 320, 256, 192], R_SIGN2 = [512, 0, 256, 304], R_STEEL = [520, 320, 16, 16];
const FONT = 'Heebo, "IBM Plex Sans Hebrew", Arial, sans-serif';
function uvRegion(geo, [x, y, w, h]) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * w) / CW, 1 - (y + (1 - uv.getY(i)) * h) / CS);
  return geo;
}
function fitFont(g, text, weight, size, maxW, min = 9) {
  let s = size; g.font = `${weight} ${s}px ${FONT}`;
  while (s > min && g.measureText(text).width > maxW) { s -= 1; g.font = `${weight} ${s}px ${FONT}`; }
  return s;
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function busIcon(g, x, y, w, h) {
  g.fillStyle = '#1d5ea8'; rr(g, x, y, w, h, 4); g.fill();
  const bx = x + w * 0.12, by = y + h * 0.24, bw = w * 0.76, bh = h * 0.46;
  g.fillStyle = '#fff'; rr(g, bx, by, bw, bh, 5); g.fill();
  g.fillStyle = '#1d5ea8';
  for (let k = 0; k < 4; k++) g.fillRect(bx + 4 + k * (bw - 8) / 4, by + 4, (bw - 8) / 4 - 3, bh * 0.38);
  g.fillStyle = '#fff';
  for (const fx of [0.25, 0.75]) { g.beginPath(); g.arc(bx + bw * fx, by + bh + 1, h * 0.09, 0, 7); g.fill(); }
}
function splitName(name) {
  const i = name.indexOf('/');
  return i > 0 && i < name.length - 1 ? [name.slice(0, i + 1), name.slice(i + 1)] : [name];
}
function drawSign(g, stop, rows) {
  const [x0, y0, W, Hh] = R_SIGN;
  g.fillStyle = '#ffffff'; g.fillRect(x0, y0, W, Hh);
  // כותרת: סמל אוטובוס, שם התחנה, מספר התחנה
  busIcon(g, x0 + 8, y0 + 9, 62, 50);
  g.direction = 'rtl'; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillStyle = '#1b1d20';
  const lines = splitName(stop.name);
  const fs = Math.min(...lines.map(t => fitFont(g, t, 700, lines.length > 1 ? 23 : 26, W - 92)));
  g.font = `700 ${fs}px ${FONT}`;
  lines.forEach((t, k) => g.fillText(t, x0 + W - 9, y0 + (lines.length > 1 ? 30 + k * 25 : 44)));
  g.direction = 'ltr'; g.textAlign = 'left'; g.font = `700 17px ${FONT}`; g.fillText(stop.code || stop.id, x0 + 10, y0 + 80);
  g.direction = 'rtl'; g.textAlign = 'right'; g.font = `500 10px ${FONT}`; g.fillStyle = '#555'; g.fillText('מספר תחנה', x0 + 112, y0 + 80);
  // שורות צהובות: מספר קו ויעד
  const top = y0 + 88, rh = (Hh - 92) / 6;
  g.fillStyle = '#f2cd16'; g.fillRect(x0, top, W, Hh - 88);
  for (let k = 0; k < 6; k++) {
    const y = top + k * rh;
    g.fillStyle = '#2b2b2b'; g.fillRect(x0, y, W, 2);
    const r = rows[k]; if (!r) continue;
    g.direction = 'ltr'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#141414';
    g.font = `800 ${fitFont(g, r.num, 800, 24, 74)}px ${FONT}`; g.fillText(r.num, x0 + 9, y + rh / 2 + 2);
    g.direction = 'rtl'; g.textAlign = 'right';
    g.font = `700 ${fitFont(g, r.dest, 700, 17, W - 100)}px ${FONT}`; g.fillText(r.dest, x0 + W - 9, y + rh / 2 + 2);
  }
  g.fillStyle = '#2b2b2b'; g.fillRect(x0, y0 + 86, W, 2);
  g.strokeStyle = '#3a3d41'; g.lineWidth = 4; g.strokeRect(x0 + 2, y0 + 2, W - 4, Hh - 4);
  g.textBaseline = 'alphabetic';
}
// השלט השני, מעבר לעמוד (כמו בתחנות עם הרבה קווים): פס לבן עם סמל האוטובוס, ושש שורות לקווים 7–12. ומשטח אפור למסגרת שלו
function drawSign2(g, rows) {
  const [x0, y0, W, Hh] = R_SIGN2;
  g.fillStyle = '#3a3d41'; g.fillRect(...R_STEEL);
  if (rows.length <= 6) return;
  g.fillStyle = '#ffffff'; g.fillRect(x0, y0, W, 88); busIcon(g, x0 + 8, y0 + 9, 62, 50);
  const top = y0 + 88, rh = (Hh - 92) / 6;
  g.fillStyle = '#f2cd16'; g.fillRect(x0, top, W, Hh - 88);
  for (let k = 0; k < 6; k++) {
    const y = top + k * rh;
    g.fillStyle = '#2b2b2b'; g.fillRect(x0, y, W, 2);
    const r = rows[6 + k]; if (!r) continue;
    g.direction = 'ltr'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = '#141414';
    g.font = `800 ${fitFont(g, r.num, 800, 24, 74)}px ${FONT}`; g.fillText(r.num, x0 + 9, y + rh / 2 + 2);
    g.direction = 'rtl'; g.textAlign = 'right';
    g.font = `700 ${fitFont(g, r.dest, 700, 17, W - 100)}px ${FONT}`; g.fillText(r.dest, x0 + W - 9, y + rh / 2 + 2);
  }
  g.fillStyle = '#2b2b2b'; g.fillRect(x0, y0 + 86, W, 2);
  g.strokeStyle = '#3a3d41'; g.lineWidth = 4; g.strokeRect(x0 + 2, y0 + 2, W - 4, Hh - 4);
  g.textBaseline = 'alphabetic';
}
function drawBoard(g, stop, rows) {
  const [x0, y0, W, Hh] = R_BOARD;
  g.fillStyle = '#eef0f2'; g.fillRect(x0, y0, W, Hh);
  // פס כותרת: שם התחנה, ומימין "תחנה מספר"
  g.fillStyle = '#5f6872'; g.fillRect(x0 + 6, y0 + 6, W - 12, 44);
  g.fillStyle = '#fff'; g.direction = 'rtl'; g.textAlign = 'right';
  g.font = `500 9px ${FONT}`; g.fillText('תחנה מספר', x0 + W - 12, y0 + 20);
  g.font = `700 16px ${FONT}`; g.fillText(stop.code || stop.id, x0 + W - 12, y0 + 40);
  const nm = stop.name.replace('/', ' / ');
  g.font = `700 ${fitFont(g, nm, 700, 17, W - 100)}px ${FONT}`; g.fillText(nm, x0 + W - 66, y0 + 34);
  // אין עישון
  g.strokeStyle = '#d33'; g.lineWidth = 3; g.beginPath(); g.arc(x0 + 26, y0 + 28, 13, 0, 7); g.stroke();
  g.beginPath(); g.moveTo(x0 + 17, y0 + 37); g.lineTo(x0 + 35, y0 + 19); g.stroke();
  // עמודות הקווים (מימין לשמאל)
  const N = 7, cw = (W - 12) / N, ct = y0 + 56, ch = 150;
  for (let k = 0; k < N; k++) {
    const x = x0 + W - 6 - (k + 1) * cw;
    g.fillStyle = '#fff'; g.fillRect(x + 1.5, ct, cw - 3, ch);
    const r = rows[k]; if (!r) continue;
    g.fillStyle = '#5f6872'; g.fillRect(x + 3, ct + 2, cw - 6, 18);
    g.fillStyle = '#fff'; g.direction = 'ltr'; g.textAlign = 'center';
    g.font = `800 ${fitFont(g, r.num, 800, 14, cw - 8)}px ${FONT}`; g.fillText(r.num, x + cw / 2, ct + 16);
    g.fillStyle = '#9aa1a8'; const n = 10 + (r.n % 6);
    for (let j = 0; j < n; j++) { g.fillRect(x + 5, ct + 26 + j * 7, cw - 15 - (j * 7 % 5), 2); }
    g.fillStyle = '#6b7279'; g.fillRect(x + cw - 8, ct + 25, 2, n * 7);
    if (r.here) { g.fillStyle = '#f4d23a'; g.fillRect(x + 4, ct + 24 + r.here * 7, cw - 10, 6); }
  }
  // החלק התחתון: מידע ומפה משמאל, טבלאות זמנים מימין
  const bt = ct + ch + 8;
  g.fillStyle = '#fff'; g.fillRect(x0 + 6, bt, 74, Hh - bt - 6); g.fillRect(x0 + 84, bt, W - 90, Hh - bt - 6);
  g.fillStyle = '#c9383c'; g.fillRect(x0 + 10, bt + 4, 66, 30);
  g.fillStyle = '#dfe5ea'; g.fillRect(x0 + 10, bt + 40, 66, Hh - bt - 54);
  g.strokeStyle = '#fff'; g.lineWidth = 2;
  for (const [a, b, c, d] of [[12, 60, 74, 48], [30, 42, 40, 100], [10, 82, 74, 92]]) { g.beginPath(); g.moveTo(x0 + a, bt + b); g.lineTo(x0 + c, bt + d); g.stroke(); }
  g.fillStyle = '#5f6872'; g.fillRect(x0 + 88, bt + 4, W - 98, 14);
  const tn = Math.max(1, Math.min(4, rows.length));
  const tw = (W - 102) / Math.min(4, Math.max(2, tn));
  for (let k = 0; k < tn && rows.length; k++) {
    const x = x0 + W - 10 - (k + 1) * tw;
    g.strokeStyle = '#aab1b8'; g.lineWidth = 1; g.strokeRect(x + 2, bt + 24, tw - 4, Hh - bt - 36);
    for (let j = 0; j < 9; j++) { g.fillStyle = '#c3c8cd'; g.fillRect(x + 5, bt + 30 + j * 8, tw - 10, 1); }
  }
  g.strokeStyle = '#b8bec4'; g.lineWidth = 3; g.strokeRect(x0 + 1.5, y0 + 1.5, W - 3, Hh - 3);
  g.textAlign = 'left'; g.direction = 'ltr';
}
function drawPlates(g, rows) {
  const [x0, y0] = R_PLATES;
  g.clearRect(x0, y0, 256, 192);
  rows.slice(0, 6).forEach((r, k) => {
    const x = x0 + (k % 2) * 128 + 4, y = y0 + Math.floor(k / 2) * 64 + 3;
    g.fillStyle = '#1d1d1d'; rr(g, x, y, 120, 58, 6); g.fill();
    g.fillStyle = '#f2c414'; rr(g, x + 3, y + 3, 114, 52, 4); g.fill();
    g.fillStyle = '#121212'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'ltr';
    g.font = `600 ${fitFont(g, r.num, 600, 44, 104)}px ${FONT}`; g.fillText(r.num, x + 60, y + 32);
  });
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
}
function signGeometry(nPlates, shelter) {
  const L = [], at = shelter ? POST : POLE, sd = signD(at), y = at.y ?? SIGN.y;
  L.push(uvRegion(new THREE.PlaneGeometry(SIGN.w, SIGN.h).rotateY(-Math.PI / 2).translate(at.a - 0.0215, y, sd), R_SIGN));
  L.push(uvRegion(new THREE.PlaneGeometry(SIGN.w, SIGN.h).rotateY(Math.PI / 2).translate(at.a + 0.0215, y, sd), R_SIGN));
  if (shelter) L.push(uvRegion(new THREE.PlaneGeometry(BOARD.w, BOARD.h).rotateY(Math.PI).translate(BOARD.a, BOARD.y, DB - 0.0815), R_BOARD));
  // יותר מ-6 קווים: שלט שני מעבר לעמוד (בצד הרחוק מהכביש), עם מסגרת, ושני המוטות ממשיכים עד הקצה שלו
  if (nPlates > 6) {
    const sd2 = at.d + (at.gap ?? 0.03) + SIGN.w / 2, bar = 0.032;
    L.push(uvRegion(new THREE.PlaneGeometry(SIGN.w, SIGN.h).rotateY(-Math.PI / 2).translate(at.a - 0.0215, y, sd2), R_SIGN2));
    L.push(uvRegion(new THREE.PlaneGeometry(SIGN.w, SIGN.h).rotateY(Math.PI / 2).translate(at.a + 0.0215, y, sd2), R_SIGN2));
    L.push(uvRegion(new THREE.BoxGeometry(0.04, SIGN.h - 0.006, SIGN.w - 0.006).translate(at.a, y, sd2), R_STEEL));
    const d1 = sd2 + SIGN.w / 2;
    for (const k of [1, -1]) L.push(uvRegion(new THREE.BoxGeometry(bar, bar, d1 - at.d).translate(at.a, y + k * (SIGN.h / 2 + 0.02 + bar / 2), (d1 + at.d) / 2), R_STEEL));
  }
  for (let k = 0; k < (shelter ? Math.min(6, nPlates) : 0); k++) {
    const r = [(k % 2) * 128 + 4, 320 + Math.floor(k / 2) * 64 + 3, 120, 58];
    L.push(uvRegion(new THREE.PlaneGeometry(PLATE.w, PLATE.h).rotateY(-Math.PI / 2).translate(A0 - 0.004, PLATE.y0 - k * PLATE.step, DB), r));
  }
  return mergeGeometries(L.map(g => g.toNonIndexed()));
}

// המסך בתחנה חכמה (קנבס לאורך): כותרת עם שם ומספר התחנה, ושורה לכל נסיעה קרובה — מספר הקו, יעד ובעוד כמה דקות, לפי הקרוב.
// כשיש מעט קווים — גם הנסיעה שאחריה (עד 45 דק')
const SW = 360, SH = 640, SROWS = 7;
function screenRows(stop, rows, min) {
  const out = [];
  for (const r of rows) {
    const per = Math.max(4, Math.min(30, r.hw || 15)), m = per - ((min + Math.floor(idHash(stop.id + '/' + r.num) * per)) % per);
    for (let k = 0; k < 3 && m + k * per <= 45; k++) out.push({ ...r, min: m + k * per, k });
  }
  out.sort((x, y) => x.k - y.k || x.min - y.min);
  return out.slice(0, SROWS).sort((x, y) => x.min - y.min);
}
function drawScreen(g, stop, rows) {
  const bg = g.createLinearGradient(0, 0, 0, SH); bg.addColorStop(0, '#0d2257'); bg.addColorStop(1, '#081538');
  g.fillStyle = bg; g.fillRect(0, 0, SW, SH);
  // כותרת: שם התחנה ומספרה
  g.fillStyle = '#1b4fb4'; g.fillRect(0, 0, SW, 104);
  busIcon(g, 14, 22, 58, 48);
  g.direction = 'rtl'; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
  const nm = splitName(stop.name), fs = Math.min(...nm.map(t => fitFont(g, t, 700, nm.length > 1 ? 27 : 31, SW - 104, 14)));
  g.font = `700 ${fs}px ${FONT}`;
  nm.forEach((t, k) => g.fillText(t, SW - 14, nm.length > 1 ? 36 + k * 29 : 52));
  g.font = `500 19px ${FONT}`; g.fillStyle = '#bcd3ff'; g.fillText('תחנה ' + (stop.code || stop.id), SW - 14, 94);
  // כותרות העמודות
  g.fillStyle = '#9fb6e6'; g.font = `500 20px ${FONT}`; g.fillText('קו', SW - 36, 136); g.fillText('יעד', SW - 102, 136);
  g.textAlign = 'center'; g.fillText("דק'", 46, 136);
  g.fillStyle = '#2d4a8c'; g.fillRect(12, 146, SW - 24, 2);
  const top = 152, rh = 64, N = Math.min(SROWS, rows.length);
  if (!N) { g.direction = 'rtl'; g.textAlign = 'center'; g.fillStyle = '#cfdcf7'; g.font = `500 24px ${FONT}`; g.fillText('אין נסיעות קרובות', SW / 2, top + 80); }
  for (let k = 0; k < N; k++) {
    const r = rows[k], y = top + k * rh, cy = y + rh / 2;
    if (k % 2) { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(6, y, SW - 12, rh); }
    // מספר הקו בתיבה צהובה, מימין
    g.fillStyle = '#f2cd16'; rr(g, SW - 86, cy - 22, 74, 44, 7); g.fill();
    g.fillStyle = '#111'; g.textAlign = 'center'; g.direction = 'ltr'; g.textBaseline = 'middle';
    g.font = `800 ${fitFont(g, r.num, 800, 30, 66)}px ${FONT}`; g.fillText(r.num, SW - 49, cy + 2);
    // היעד
    g.fillStyle = '#fff'; g.textAlign = 'right'; g.direction = 'rtl';
    g.font = `700 ${fitFont(g, r.dest, 700, 25, SW - 200, 13)}px ${FONT}`; g.fillText(r.dest, SW - 100, cy + 2);
    // הדקות, משמאל: "מגיע" כשנשארה דקה
    g.textAlign = 'center'; g.direction = 'ltr';
    if (r.min <= 1) { g.fillStyle = '#7ee08a'; g.font = `700 22px ${FONT}`; g.direction = 'rtl'; g.fillText('מגיע', 46, cy + 2); }
    else { g.fillStyle = '#fff'; g.font = `800 34px ${FONT}`; g.fillText(String(r.min), 46, cy + 2); }
    g.fillStyle = '#23407e'; g.fillRect(12, y + rh - 1, SW - 24, 1);
  }
  g.textBaseline = 'alphabetic'; g.direction = 'rtl'; g.textAlign = 'center'; g.fillStyle = '#7f95c4'; g.font = `400 16px ${FONT}`;
  g.fillText('זמני ההגעה משוערים', SW / 2, SH - 16);
  g.direction = 'ltr'; g.textAlign = 'left';
}

// ---------- המרצפות והשפה (בקואורדינטות העולם, רשת אחת לכל התחנות)
function padAndKerb(frames) {
  const P = { pos: [], uv: [] }, K = { pos: [], col: [] };
  const RED = new THREE.Color(0xc9243a), YEL = new THREE.Color(0xf0c419), GREY = new THREE.Color(0xb9b6b1);
  const w = (f, a, d, y) => { const [x, z] = frameXY(f, a, d); return [x, y, -z]; };
  for (const f of frames) {
    // כשהכביש רחב (האוטובוס נוסע רחוק מהשפה) — המדרכה בולטת אל הכביש עד האוטובוס, עם קצוות משופעים
    const bulge = Math.max(0, f.hw - KERB), T = bulge > 0.25 ? bulge * 1.6 : 0, Dd = T ? bulge : 0;
    const D1 = Math.max(f.depth, Dd + 0.5), poly = [[PAD.a0 - T, D1], [PAD.a0 - T, Dd], [PAD.a0, 0], [PAD.a1, 0], [PAD.a1 + T, Dd], [PAD.a1 + T, D1]];
    const c = [(PAD.a0 + PAD.a1) / 2, D1 * 0.6];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      for (const [a, d] of [c, q, p]) { P.pos.push(...w(f, a, d, PAD.y)); P.uv.push(a / 4, 1 - d / PAD.d1); }
    }
    // אבן שפה: למעלה, החזית לכביש והצד הפנימי. אדום-צהוב לסירוגין, כל מטר
    const edge = T ? [[PAD.a0 - T, Dd], [PAD.a0, 0], [PAD.a1, 0], [PAD.a1 + T, Dd]] : [[PAD.a0, 0], [PAD.a1, 0]];
    let run = 0;
    for (let i = 0; i + 1 < edge.length; i++) {
      const [a0, d0] = edge[i], [a1, d1] = edge[i + 1], L = Math.hypot(a1 - a0, d1 - d0);
      const ua = (a1 - a0) / L, ud = (d1 - d0) / L, na = -ud, nd = ua;     // na,nd — פנימה (d גדל)
      for (let s = 0; s < L - 1e-3; s += 1) {
        const e = Math.min(L, s + 1), col = Math.floor(run + s + 1e-3) % 2 ? YEL : RED;
        const A = [a0 + ua * s, d0 + ud * s], B = [a0 + ua * e, d0 + ud * e];
        const Ai = [A[0] + na * 0.2, A[1] + nd * 0.2], Bi = [B[0] + na * 0.2, B[1] + nd * 0.2];
        const yT = 0.165, yB = 0.085;
        const q4 = (p1, p2, p3, p4, cc) => { for (const p of [p1, p2, p3, p1, p3, p4]) { K.pos.push(...p); K.col.push(cc.r, cc.g, cc.b); } };
        q4(w(f, ...A, yT), w(f, ...Ai, yT), w(f, ...Bi, yT), w(f, ...B, yT), col);
        q4(w(f, ...A, yB), w(f, ...A, yT), w(f, ...B, yT), w(f, ...B, yB), col);
        q4(w(f, ...Ai, yT), w(f, ...Ai, PAD.y), w(f, ...Bi, PAD.y), w(f, ...Bi, yT), GREY);
      }
      run += L;
    }
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(P.pos, 3));
  pg.setAttribute('uv', new THREE.Float32BufferAttribute(P.uv, 2));
  pg.computeVertexNormals();
  if (pg.attributes.normal.count && pg.attributes.normal.getY(0) < 0) {      // סדר הקודקודים הפוך — הופכים כדי שהנורמל יפנה למעלה
    const a = pg.attributes.position.array, u = pg.attributes.uv.array;
    for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; }
    for (let i = 0; i < u.length; i += 6) for (let k = 0; k < 2; k++) { const t = u[i + 2 + k]; u[i + 2 + k] = u[i + 4 + k]; u[i + 4 + k] = t; }
    pg.computeVertexNormals();
  }
  const kg = new THREE.BufferGeometry();
  kg.setAttribute('position', new THREE.Float32BufferAttribute(K.pos, 3));
  kg.setAttribute('color', new THREE.Float32BufferAttribute(K.col, 3));
  kg.computeVertexNormals();
  return [pg, kg];
}

// חומר של הגג עם שקיפות לכל מופע (aFade)
function fadeMaterial(base) {
  const m = base.clone(); m.name = base.name + '-roof'; m.transparent = true;
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float aFade;\nvarying float vFade;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFade = aFade;');
    sh.fragmentShader = 'varying float vFade;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.a *= vFade;');
  };
  m.customProgramCacheKey = () => 'roofFade-' + base.name;
  return m;
}
// הצל של הגג: גג שקוף מטיל צל חלש יותר — פיקסלים של הצל נזרקים באקראי לפי השקיפות (הצל הרך מחליק את זה)
function fadeDepthMaterial() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float aFade;\nvarying float vFade;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFade = aFade;');
    sh.fragmentShader = 'varying float vFade;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n  if (vFade < 0.999 && vFade * 0.8 < fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453)) discard;');
  };
  m.customProgramCacheKey = () => 'roofFadeDepth';
  return m;
}

export class StopLayer {
  constructor(scene, stops, frameOf) {
    this.scene = scene; this.stops = stops; this.frameOf = frameOf;
    const env = scene.userData.envMap || null;
    this.group = new THREE.Group(); this.group.name = 'stops'; scene.add(this.group);
    const frames = stops.map(frameOf);
    // החומרים: פלדה צבועה אפור-פחם, צבע (לבן/צהוב, לפי צבע הקודקוד), זכוכית כהה מבריקה, נירוסטה מחוררת
    const mats = {
      steel: new THREE.MeshStandardMaterial({ name: 'stop-steel', color: 0x2b2e32, metalness: 0.5, roughness: 0.55, envMap: env, envMapIntensity: 0.4 }),
      paint: new THREE.MeshStandardMaterial({ name: 'stop-paint', vertexColors: true, metalness: 0, roughness: 0.75, envMap: env, envMapIntensity: 0.25, emissive: 0x111111 }),
      glass: new THREE.MeshStandardMaterial({ name: 'stop-glass', color: 0x0b0e12, metalness: 0.1, roughness: 0.06, envMap: env, envMapIntensity: 0.9, transparent: true, opacity: 0.92 }),
      bench: new THREE.MeshStandardMaterial({ name: 'stop-bench', color: 0xe4e8ec, map: perforatedTexture(), metalness: 0.75, roughness: 0.38, envMap: env, envMapIntensity: 0.9 }),
      screen: new THREE.MeshBasicMaterial({ name: 'stop-screen', color: 0x14306e }),      // מסך דולק: לא תלוי באור, זוהר גם בחושך
    };
    mats.bench.map.repeat.set(6, 6);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    this.matrices = frames.map(f => m.clone().compose(new THREE.Vector3(f.kx, 0, -f.ky), q.setFromAxisAngle(up, Math.atan2(f.ty, f.tx)), one));
    const withShelter = this.matrices.filter((M, i) => frames[i].shelter);
    const SP = shelterParts();
    // הגג: חומרים משלו עם שקיפות לכל סככה (aFade), כדי שאפשר יהיה לראות מלמעלה את מי שמתחת לגג
    this.shelterIdx = frames.map((f, i) => f.shelter ? i : -1).filter(i => i >= 0);
    this.roofFade = new Float32Array(this.shelterIdx.length).fill(1);
    this.roofMeshes = [];
    if (withShelter.length) for (const k of ['steel', 'paint']) {
      const geo = mergeGeometries(SP.roof[k]);
      if (k !== 'paint') geo.deleteAttribute('color');
      const fade = new THREE.InstancedBufferAttribute(this.roofFade, 1); fade.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aFade', fade);
      const im = new THREE.InstancedMesh(geo, fadeMaterial(mats[k]), withShelter.length);
      withShelter.forEach((M, i) => im.setMatrixAt(i, M));
      im.customDepthMaterial = fadeDepthMaterial();
      im.name = `stop-roof-${k}`; im.computeBoundingSphere(); im.castShadow = true; im.renderOrder = 2;
      this.group.add(im); this.roofMeshes.push(im);
    }
    const ofKind = k => this.matrices.filter((M, i) => frames[i].kind === k);
    for (const [name, P, list] of [['shelter', SP, ofKind('shelter')], ['smart', shelterParts(true), ofKind('smart')], ['pole', poleParts(), ofKind('pole')], ['post', postParts(), withShelter]]) {
      for (const k of Object.keys(P)) {
        if (k === 'roof' || !P[k].length || !list.length) continue;
        const geo = mergeGeometries(P[k]);
        if (k !== 'paint') geo.deleteAttribute('color');
        const im = new THREE.InstancedMesh(geo, mats[k], list.length);
        list.forEach((M, i) => im.setMatrixAt(i, M));
        im.name = `stop-${name}-${k}`; im.computeBoundingSphere();
        if (k === 'glass') im.renderOrder = 1; else im.castShadow = true;   // הסככה מטילה צל (הזכוכית לא)
        this.group.add(im);
      }
    }
    const [pg, kg] = padAndKerb(frames);
    const pad = new THREE.Mesh(pg, new THREE.MeshLambertMaterial({ map: pavingTexture(), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    pad.name = 'stop-paving'; pad.renderOrder = 3;
    const kerb = new THREE.Mesh(kg, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    kerb.name = 'stop-kerb'; pad.receiveShadow = kerb.receiveShadow = true;
    this.group.add(pad, kerb);
    // שלטים קרובים
    this.near = new Map();      // stopId -> {mesh, tex, canvas, key, n}
    this.t = 0; this.fontsOk = false;
    if (document.fonts) document.fonts.load(`700 20px Heebo`).then(() => { this.fontsOk = true; for (const e of this.near.values()) { e.key = ''; if (e.scr) e.scr.key = ''; } }).catch(() => { this.fontsOk = true; });
    this.v = new THREE.Vector3();
  }
  // הקווים שעוצרים בתחנה: מספר ויעד (התחנה האחרונה), לפי מספר הקו
  rowsOf(stop, lines) {
    const out = [];
    for (const L of lines) {
      if (L.visible === false) continue;
      const k = L.stops.indexOf(stop); if (k < 0) continue;
      const last = L.stops[L.stops.length - 1];
      out.push({ num: String(L.def.number), dest: (last === stop ? L.stops[0] : last).name, n: L.stops.length, here: Math.min(18, k + 1), hw: L.def.headway });
    }
    return out.sort((a, b) => (parseInt(a.num) || 0) - (parseInt(b.num) || 0) || a.num.localeCompare(b.num));
  }
  // הגג דוהה כשמסתכלים עליו מלמעלה ומקרוב (עד 25%): לכל סככה לפי זווית הגובה של המצלמה מעליה ולפי המרחק.
  // מתחת ל-30° מעל האופק רואים מתחת לגג — הגג מלא; מעל 42° הגג מסתיר את היושבים — שקוף. רחוק (300 מ'+) לא רואים אנשים — מלא
  fadeRoofs(camera, dt) {
    if (!this.roofMeshes.length) return;
    const cam = camera.position, ss = THREE.MathUtils.smoothstep, k = dt > 0 ? Math.min(1, dt * 6) : 1;
    let changed = false;
    this.shelterIdx.forEach((si, j) => {
      const f = this.frameOf(this.stops[si]), [x, y] = frameXY(f, AC, 2.6);
      const dx = cam.x - x, dz = cam.z + y, hd = Math.hypot(dx, dz), up = cam.y - H, dist = Math.hypot(hd, up);
      const elev = Math.atan2(up, hd);
      const want = 1 - 0.75 * ss(elev, 0.52, 0.73) * (1 - ss(dist, 220, 320));
      const cur = this.roofFade[j], nxt = Math.abs(want - cur) < 0.003 ? want : cur + (want - cur) * k;
      if (nxt !== cur) { this.roofFade[j] = nxt; changed = true; }
    });
    if (changed) for (const im of this.roofMeshes) im.geometry.attributes.aFade.needsUpdate = true;
  }
  // הקנבסים של השלטים עלולים להימחק כשהדף ברקע — מציירים אותם מחדש
  refreshSigns() { for (const e of this.near.values()) { e.key = null; if (e.scr) e.scr.key = null; } }
  update(camera, lines, dt = 0) {
    this.fadeRoofs(camera, dt);
    this.t -= dt;
    // הקווים השתנו (קו חדש, מסלול שנערך, קו שנמחק או הוסתר) — כל השלטים הקרובים מתעדכנים מיד, לא אחרי חצי שנייה
    const sig = lines.map(L => L.id + ':' + L.def.number + ':' + (L.visible !== false) + ':' + L.stops.map(s => s.id).join(',')).join('|');
    if (sig !== this.sig) { this.sig = sig; this.t = 0; for (const e of this.near.values()) { e.key = null; if (e.scr) e.scr.key = null; } }
    const cam = camera.position, far = 85, maxN = 8;
    // קרובות: לפי מרחק מהמצלמה, עד 8
    const cand = [];
    this.stops.forEach((s, i) => {
      const f = this.frameOf(s); const dx = f.px - cam.x, dz = -f.py - cam.z, d = Math.hypot(dx, dz, cam.y);
      if (d < far) cand.push([d, s, i]);
    });
    cand.sort((a, b) => a[0] - b[0]); cand.length = Math.min(cand.length, maxN);
    const want = new Set(cand.map(c => c[1].id));
    for (const [id, e] of this.near) if (!want.has(id)) { e.mesh.visible = false; if (e.scr) e.scr.mesh.visible = false; e.idle = (e.idle || 0) + 1; }
    const min = Math.floor(Date.now() / 60000);     // הדקות במסכים מתעדכנות פעם בדקה
    for (const [, s, i] of cand) {
      let e = this.near.get(s.id);
      if (!e) {
        if (this.near.size >= 14) {      // מפנים את השלט שלא נראה הכי הרבה זמן
          let worst = null; for (const [id, x] of this.near) if (!want.has(id) && (!worst || x.idle > worst[1].idle)) worst = [id, x];
          if (worst) {
            const [id, x] = worst;
            for (const o of [x, x.scr]) if (o) { o.mesh.geometry.dispose(); o.tex.dispose(); o.mesh.material.dispose(); this.group.remove(o.mesh); }
            this.near.delete(id);
          }
        }
        const c = document.createElement('canvas'); c.width = CW; c.height = CS;
        const tex = canvasTex(c, false, true);      // שלט שמצויר מחדש — נשאר על הקנבס (ומצויר מחדש בחזרה לדף, refreshSigns)
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.22, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
        mesh.matrixAutoUpdate = false; mesh.matrix.copy(this.matrices[i]); mesh.name = 'stop-signs-' + s.id;
        this.group.add(mesh);
        e = { mesh, tex, canvas: c, key: null, n: -1, idle: 0, scr: null };
        if (this.frameOf(s).kind === 'smart') {
          const sc = document.createElement('canvas'); sc.width = SW; sc.height = SH;
          const st = canvasTex(sc, false, true);
          const sg = new THREE.PlaneGeometry(SCR.w, SCR.h).rotateY(Math.PI).translate(AC, SCR.y, PANEL.d - PANEL.t / 2 - 0.006);
          const sm = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: st, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
          sm.matrixAutoUpdate = false; sm.matrix.copy(this.matrices[i]); sm.name = 'stop-screen-' + s.id;
          this.group.add(sm);
          e.scr = { mesh: sm, tex: st, canvas: sc, key: null };
        }
        this.near.set(s.id, e);
      }
      // שלט שחוזר לתמונה אחרי שלא נראה — נבדק מיד (אולי הקווים שלו השתנו בינתיים)
      const back = e.idle > 0;
      e.mesh.visible = true; e.idle = 0;
      if (e.scr) e.scr.mesh.visible = true;
      if (e.key === null || this.t <= 0 || back || (e.scr && e.scr.key === null)) {
        const rows = this.rowsOf(s, lines);
        if (e.scr) {
          const sr = screenRows(s, rows, min), sk = (this.fontsOk ? 'f' : 'x') + min + sr.map(r => r.num + '>' + r.dest + '>' + r.min).join('|');
          if (sk !== e.scr.key) { e.scr.key = sk; drawScreen(e.scr.canvas.getContext('2d'), s, sr); e.scr.tex.needsUpdate = true; }
        }
        const key = (this.fontsOk ? 'f' : 'x') + rows.map(r => r.num + '>' + r.dest).join('|');
        if (key !== e.key) {
          e.key = key;
          const g = e.canvas.getContext('2d');
          g.clearRect(0, 0, CW, CS);
          drawSign(g, s, rows); drawSign2(g, rows); drawBoard(g, s, rows); drawPlates(g, rows);
          e.tex.needsUpdate = true;
          const n = Math.min(12, rows.length);
          if (n !== e.n) { e.mesh.geometry.dispose(); e.mesh.geometry = signGeometry(n, this.frameOf(s).shelter); e.n = n; }
        }
      }
    }
    if (this.t <= 0) this.t = 0.5;
  }
}
