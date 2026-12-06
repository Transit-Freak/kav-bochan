// כיסא גלגלים ידני, ונוסע שיושב בו. הכל נבנה כאן בקוד (בלי דגם מוכן), במידות של כיסא אמיתי:
// רוחב 66 ס"מ, אורך כ-105, מושב בגובה 51, גלגלים אחוריים 61 ס"מ עם חישוק דחיפה, וגלגלי קסטר קטנים מלפנים.
// מערכת הצירים של הכיסא: ‎+Z קדימה, ‎+Y למעלה, הראשית על הקרקע מתחת לציר הגלגלים האחוריים (באמצע הרוחב).
// שתי רשתות לכל הכיסא (מתכת, וחומרים מט: בד, גומי, פלסטיק) עם צבע לכל קודקוד — כך כל הכיסאות מצוירים ב-InstancedMesh.
// הנוסע: אותו אדם ואותה תנוחת ישיבה של הספסל (sitting.js), עם הרגליים על מדרכי הרגליים, והידיים על חישוקי הדחיפה
// או על משענות היד. השכבה (WheelLayer) מציבה אותם בתחנות ובמקום לכיסא גלגלים באוטובוס — מתוך PeopleLayer (actors.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildSitter } from './sitting.js';
import { aim, turn, twoBone, DRIVER_RIG } from './driver.js';
import { handInfo, FINGERS } from './fingers.js';
import { SIT_PRESETS } from './sitpresets.js';
import { Boarding } from './wcboard.js';

// המידות (מ'). fx — חצי הרוחב של השלדה, wx — מישור הגלגל האחורי, rimX — חישוק הדחיפה
export const WC = {
  seatH: 0.51, seatD: 0.42, footH: 0.125, footZ: 0.6,
  fx: 0.225, wx: 0.293, rimX: 0.322, R: 0.305, rimR: 0.262, rimT: 0.0085, camber: 2,
  tube: 0.011, backTop: 0.9, backLean: 7, armH: 0.7,
  casterR: 0.075, casterZ: 0.435, trail: 0.036,
};
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const COL = {
  frame: 0x8e939a, chrome: 0xd2d5da, spoke: 0xa4a8ad, rim: 0x6f747c, hub: 0x62666d, bolt: 0x4a4d53,
  tyre: 0x4d5056, casterTyre: 0x5d6067, casterHub: 0xa9adb3, fabric: 0x232732, seam: 0x343a48, cushion: 0x2c303a,
  grip: 0x18191c, pad: 0x1d1f24, guard: 0x25282e, plate: 0x222327, brake: 0x1a1b1e,
};

// ---------- עזרי גאומטריה: לכל חלק מיקום, נורמל וצבע (בלי uv), עם אינדקס — כדי שאפשר יהיה למזג
function paint(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); geo.deleteAttribute('uv');
  return geo;
}
// צינור לאורך קו שבור, עם כיפוף מעוגל בכל פינה (bend — רדיוס הכיפוף). מסגרת נעה לאורך הצינור — בלי פיתול
function pipe(pts, r, hex, { bend = 0.045, sides = 6, caps = true } = {}) {
  const path = [pts[0].clone()];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1].clone().sub(p), b = pts[i + 1].clone().sub(p), la = a.length(), lb = b.length();
    const ang = a.angleTo(b), d = Math.min(bend / Math.tan(ang / 2), la * 0.48, lb * 0.48);
    if (!(d > 1e-4) || ang > Math.PI - 0.02) { path.push(p.clone()); continue; }
    const A = p.clone().addScaledVector(a, d / la), B = p.clone().addScaledVector(b, d / lb), n = Math.max(2, Math.ceil((Math.PI - ang) / 0.42));
    for (let k = 0; k <= n; k++) { const t = k / n, u = 1 - t; path.push(A.clone().multiplyScalar(u * u).addScaledVector(p, 2 * u * t).addScaledVector(B, t * t)); }
  }
  path.push(pts[pts.length - 1].clone());
  const P = [], N = [], I = [], T = V3(), U = V3(), W = V3(), prev = V3();
  for (let i = 0; i < path.length; i++) {
    T.copy(path[Math.min(i + 1, path.length - 1)]).sub(path[Math.max(i - 1, 0)]).normalize();
    if (i === 0) { U.set(1, 0, 0); if (Math.abs(T.x) > 0.9) U.set(0, 1, 0); U.addScaledVector(T, -U.dot(T)).normalize(); }
    else { U.copy(prev).addScaledVector(T, -prev.dot(T)).normalize(); }
    prev.copy(U); W.crossVectors(T, U);
    // בכיפוף: החתך ניצב לחוצה-הזווית, ולכן מרחיבים אותו מעט כדי שהצינור לא ייראה דק בפינה
    for (let s = 0; s < sides; s++) { const t = s / sides * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
      const nx = U.x * c + W.x * sn, ny = U.y * c + W.y * sn, nz = U.z * c + W.z * sn;
      P.push(path[i].x + nx * r, path[i].y + ny * r, path[i].z + nz * r); N.push(nx, ny, nz); }
    if (i) for (let s = 0; s < sides; s++) { const a = (i - 1) * sides + s, b = (i - 1) * sides + (s + 1) % sides, c = i * sides + s, d = i * sides + (s + 1) % sides; I.push(a, b, c, b, d, c); }
  }
  if (caps) for (const [i, sg] of [[0, -1], [path.length - 1, 1]]) {
    T.copy(path[Math.min(i + 1, path.length - 1)]).sub(path[Math.max(i - 1, 0)]).normalize().multiplyScalar(sg);
    const base = P.length / 3;
    for (let s = 0; s < sides; s++) { const k = (i * sides + s) * 3; P.push(P[k], P[k + 1], P[k + 2]); N.push(T.x, T.y, T.z); }
    for (let s = 1; s + 1 < sides; s++) sg > 0 ? I.push(base, base + s, base + s + 1) : I.push(base, base + s + 1, base + s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I);
  return paint(g, hex);
}
const rod = (a, b, r, hex, sides = 6) => pipe([a, b], r, hex, { sides });
// גליל שהציר שלו לאורך x (גלגלים, טבורים)
const disc = (r, w, hex, seg = 20) => paint(new THREE.CylinderGeometry(r, r, w, seg).rotateZ(Math.PI / 2), hex);
// טבעת סביב ציר x
const ring = (R, t, hex, seg = 36, sides = 8) => paint(new THREE.TorusGeometry(R, t, sides, seg).rotateY(Math.PI / 2), hex);
function box(w, h, d, hex, pos, rot) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rot) g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])));
  return paint(g.translate(pos.x, pos.y, pos.z), hex);
}
// קופסה עם פינות מעוגלות במבט מלמעלה (כרית, משענת יד): חתך מעוגל שנמשך לגובה
function slab(w, h, d, r, hex, pos, rot) {
  const s = new THREE.Shape(), x = w / 2, z = d / 2;
  s.moveTo(-x + r, -z); s.lineTo(x - r, -z); s.quadraticCurveTo(x, -z, x, -z + r); s.lineTo(x, z - r); s.quadraticCurveTo(x, z, x - r, z);
  s.lineTo(-x + r, z); s.quadraticCurveTo(-x, z, -x, z - r); s.lineTo(-x, -z + r); s.quadraticCurveTo(-x, -z, -x + r, -z);
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: h * 0.22, bevelThickness: h * 0.22, bevelSegments: 2, curveSegments: 4 }).rotateX(Math.PI / 2).translate(0, h / 2, 0);
  const gi = g.index ? g : (() => { const n = g.attributes.position.count, ix = new Array(n); for (let i = 0; i < n; i++) ix[i] = i; g.setIndex(ix); return g; })();
  if (rot) gi.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])));
  return paint(gi.translate(pos.x, pos.y, pos.z), hex);
}
// יריעת בד בין שני צינורות: רשת nu×nv, כל נקודה מ-f(u, v) (u — לרוחב, 0..1)
function sheet(f, nu, nv, hex) {
  const P = [], I = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); P.push(p.x, p.y, p.z); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; I.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  return paint(g, hex);
}

// ---------- הגלגל האחורי (במערכת שלו: המרכז בראשית, הציר לאורך x, ‎+x — החוצה מהכיסא)
function rearWheel() {
  const M = [], K = [], R = WC.R, t = 0.0165, rimR = R - 2 * t - 0.004;
  K.push(ring(R - t, t, COL.tyre, 48, 8));
  // חישוק האלומיניום: חתך בצורת U רדוד
  const prof = [[rimR + 0.016, -0.0125], [rimR + 0.004, -0.0115], [rimR, -0.006], [rimR, 0.006], [rimR + 0.004, 0.0115], [rimR + 0.016, 0.0125]].map(([r, x]) => new THREE.Vector2(r, x));
  M.push(paint(new THREE.LatheGeometry(prof, 40).rotateZ(-Math.PI / 2), COL.rim));
  // טבור ושתי אוגנות
  M.push(disc(0.017, 0.07, COL.hub, 12), disc(0.03, 0.004, COL.rim, 16).translate(-0.024, 0, 0), disc(0.03, 0.004, COL.rim, 16).translate(0.024, 0, 0));
  M.push(disc(0.009, 0.03, COL.bolt, 8).translate(0.045, 0, 0));
  // חישורים מוצלבים: כל חישור יוצא מהאוגן בזווית ונכנס לחישוק — לסירוגין מכל אוגן ולכל כיוון
  const NS = 24;
  for (let i = 0; i < NS; i++) {
    const a = i / NS * Math.PI * 2, side = i % 2 ? 1 : -1, lead = (i % 4 < 2 ? 1 : -1) * 1.15, h = a + lead;
    M.push(pipe([V3(side * 0.024, Math.cos(h) * 0.029, Math.sin(h) * 0.029), V3(0, Math.cos(a) * (rimR + 0.002), Math.sin(a) * (rimR + 0.002))], 0.0021, COL.spoke, { sides: 4, caps: false }));
  }
  // חישוק הדחיפה: טבעת מבריקה מחוץ לגלגל, על שש זיזים מהחישוק
  const dx = WC.rimX - WC.wx;
  M.push(ring(WC.rimR, WC.rimT, COL.chrome, 40, 6).translate(dx, 0, 0));
  for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    M.push(rod(V3(0.008, c * (rimR + 0.004), s * (rimR + 0.004)), V3(dx, c * WC.rimR, s * WC.rimR), 0.0042, COL.rim, 5)); }
  return { metal: mergeGeometries(M), matte: mergeGeometries(K) };
}
// גלגל קסטר עם מזלג מסתובב (המרכז של הגלגל בראשית; ציר הסיבוב trail לפניו)
function caster() {
  const M = [], K = [], r = WC.casterR, w = 0.03, top = 0.118;
  // צמיג מלא עם שוליים מעוגלים, וחישוק פלסטיק בהיר
  const prof = [[0.047, -w / 2], [r - 0.008, -w / 2], [r - 0.002, -w / 2 + 0.005], [r, 0], [r - 0.002, w / 2 - 0.005], [r - 0.008, w / 2], [0.047, w / 2]].map(([a, b]) => new THREE.Vector2(a, b));
  K.push(paint(new THREE.LatheGeometry(prof, 22).rotateZ(-Math.PI / 2), COL.casterTyre));
  K.push(disc(0.048, w - 0.004, COL.casterHub, 18), disc(0.016, w + 0.004, COL.hub, 10));
  // המזלג: שתי לשוניות נטויות, גשר מעל הגלגל, וציר הסיבוב שנכנס לשרוול של השלדה
  for (const s of [-1, 1]) M.push(pipe([V3(s * (w / 2 + 0.006), 0, 0), V3(s * (w / 2 + 0.006), top - 0.03, WC.trail * 0.7), V3(s * (w / 2 + 0.006), top, WC.trail)], 0.0055, COL.frame, { sides: 5, bend: 0.03 }));
  M.push(rod(V3(-(w / 2 + 0.011), top, WC.trail), V3(w / 2 + 0.011, top, WC.trail), 0.0075, COL.frame, 6));
  M.push(rod(V3(-(w / 2 + 0.012), 0, 0), V3(w / 2 + 0.012, 0, 0), 0.005, COL.bolt, 5));
  M.push(rod(V3(0, top, WC.trail), V3(0, top + 0.045, WC.trail), 0.009, COL.hub, 6));
  return { metal: mergeGeometries(M), matte: mergeGeometries(K), top: top + 0.045 };
}

// מיקום משענת הגב בגובה y (המוט נוטה אחורה)
const tanB = Math.tan(THREE.MathUtils.degToRad(WC.backLean));
export const caneZ = y => -0.03 - (y - 0.46) * tanB;

// ---------- הכיסא כולו: { metal, matte } — שתי גאומטריות ממוזגות
const PARTS = {};
// wheels = false — בלי הגלגלים האחוריים (לכיסא שנוסע: שם הם מסתובבים בנפרד, wheelchairLive)
export function wheelchairParts(wheels = true) {
  if (PARTS[wheels]) return PARTS[wheels];
  const M = [], K = [], { fx, tube: T } = WC, railY = 0.468, lowY = 0.3, frontZ = WC.casterZ + WC.trail;
  const wheel = rearWheel(), cast = caster();
  const put = (part, m) => { M.push(part.metal.clone().applyMatrix4(m)); K.push(part.matte.clone().applyMatrix4(m)); };
  for (const s of [-1, 1]) {
    const x = s * fx;
    // הגלגל האחורי (נטוי מעט פנימה למעלה) והציר שלו
    const mw = new THREE.Matrix4().makeRotationZ(THREE.MathUtils.degToRad(s * WC.camber)).setPosition(s * WC.wx, WC.R, 0);
    if (s < 0) mw.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
    if (wheels) put(wheel, mw);
    M.push(rod(V3(x, WC.R, 0), V3(s * (WC.wx - 0.03), WC.R, 0), 0.008, COL.hub, 6));
    // לוחית הציר על המוט האחורי
    M.push(box(0.006, 0.11, 0.05, COL.hub, V3(x + s * 0.012, WC.R + 0.005, -0.005)));
    // המוט האחורי: מלוחית הציר, לאורך משענת הגב, ומתכופף אחורה לידית הדחיפה
    const hy = WC.backTop + 0.035, hz = caneZ(WC.backTop) - 0.004;
    M.push(pipe([V3(x, lowY - 0.05, -0.012), V3(x, 0.46, caneZ(0.46)), V3(x, hy, hz), V3(x, hy + 0.012, hz - 0.085)], T, COL.frame));
    K.push(pipe([V3(x, hy + 0.012, hz - 0.075), V3(x, hy + 0.024, hz - 0.185)], 0.0165, COL.grip, { sides: 8 }));
    K.push(disc(0.019, 0.006, COL.grip, 8).rotateY(Math.PI / 2).rotateX(-0.11).translate(x, hy + 0.0125, hz - 0.079));
    // מוט המושב, ובהמשכו מוט מדרך הרגל שיורד קדימה
    const fy = WC.footH + 0.03;
    M.push(pipe([V3(x, railY - 0.008, caneZ(0.46)), V3(x, railY, frontZ), V3(x, fy + 0.02, WC.footZ - 0.015), V3(x, fy, WC.footZ - 0.01), V3(s * (fx - 0.1), fy - 0.012, WC.footZ)], T, COL.frame, { bend: 0.05 }));
    // המוט התחתון והמוט הקדמי (עד השרוול של הקסטר)
    M.push(pipe([V3(x, lowY, -0.016), V3(x, lowY, frontZ), V3(x, railY, frontZ)], T, COL.frame, { bend: 0.04 }));
    M.push(rod(V3(x, WC.casterR + cast.top - 0.035, frontZ), V3(x, lowY + 0.01, frontZ), 0.0155, COL.frame, 8));
    put(cast, new THREE.Matrix4().makeTranslation(x, WC.casterR, WC.casterZ));
    // מדרך הרגל: לוח פלסטיק שחור, נטוי מעט למעלה מלפנים
    K.push(slab(0.155, 0.014, 0.19, 0.025, COL.plate, V3(s * 0.112, WC.footH - 0.008, WC.footZ - 0.005), [-0.1, 0, 0]));
    // משענת יד: מוט בצורת ח' הפוכה, כרית מעליו, ומגן בגדים שחור בין המושב לגלגל
    const a0 = 0.03, a1 = 0.3, ax = x + s * 0.004;
    M.push(pipe([V3(ax, railY, a0), V3(ax, WC.armH - 0.012, a0 - 0.012), V3(ax, WC.armH - 0.012, a1), V3(ax, railY, a1 + 0.012)], 0.0095, COL.frame, { bend: 0.035 }));
    K.push(slab(0.044, 0.022, 0.25, 0.018, COL.pad, V3(ax, WC.armH + 0.008, (a0 + a1) / 2 + 0.002)));
    K.push(box(0.005, WC.armH - railY - 0.05, a1 - a0 - 0.03, COL.guard, V3(ax + s * 0.012, (WC.armH + railY) / 2 - 0.005, (a0 + a1) / 2)));
    // בלם: ידית קטנה לפני הגלגל
    K.push(box(0.012, 0.02, 0.07, COL.brake, V3(x + s * 0.03, railY - 0.055, 0.345), [0.5, 0, 0]));
    K.push(pipe([V3(x + s * 0.03, railY - 0.04, 0.37), V3(x + s * 0.034, railY + 0.035, 0.405)], 0.007, COL.brake, { sides: 5 }));
    M.push(rod(V3(x, railY - 0.06, 0.34), V3(x + s * 0.036, railY - 0.06, 0.34), 0.006, COL.hub, 5));
    // צינור הצלב שמתחת למושב (מנגנון הקיפול): מהמוט התחתון בצד אחד אל מוט המושב בצד השני
    M.push(rod(V3(x * 0.96, lowY + 0.005, 0.19 + s * 0.014), V3(-x * 0.9, railY - 0.02, 0.19 + s * 0.014), 0.0095, COL.frame, 6));
  }
  M.push(rod(V3(0, (lowY + railY) / 2 - 0.006, 0.17), V3(0, (lowY + railY) / 2 - 0.006, 0.21), 0.007, COL.bolt, 6));
  // בד המושב (שקוע מעט באמצע), ומעליו כרית
  const sx = fx + 0.004;
  K.push(sheet((u, v) => V3((u - 0.5) * 2 * sx, railY + T + 0.001 - Math.sin(u * Math.PI) * 0.012 - v * 0.004, -0.045 + (1 - v) * (frontZ - 0.035 + 0.045)), 6, 1, COL.fabric));
  K.push(slab(2 * fx - 0.03, WC.seatH - railY - T + 0.004, WC.seatD, 0.035, COL.cushion, V3(0, (WC.seatH + railY + T) / 2 - 0.002, -0.035 + WC.seatD / 2 + 0.005)));
  // בד משענת הגב: עוטף את שני המוטות ושוקע אחורה באמצע; פס תפר למעלה
  const y0 = 0.555, y1 = WC.backTop + 0.012, sag = 0.028;
  const back = (u, v, off = 0) => { const y = y0 + (y1 - y0) * v, e = Math.pow(Math.abs(u - 0.5) * 2, 2.2); return V3((u - 0.5) * 2 * (fx + 0.013), y, caneZ(y) + (T + 0.002) * e - sag * (1 - e) + off * (1 - e * 0.9)); };
  K.push(sheet((u, v) => back(u, v, 0.001), 8, 2, COL.fabric), sheet((u, v) => back(1 - u, v, -0.0125 - 0.012 * Math.pow(Math.abs(u - 0.5) * 2, 6)), 8, 2, COL.fabric));
  K.push(sheet((u, v) => back(1 - u, 0.86 + v * 0.14, -0.0155 - 0.012 * Math.pow(Math.abs(u - 0.5) * 2, 6)), 8, 1, COL.seam));
  K.push(sheet((u, v) => { const a = back(u, 1, 0.001), b = back(u, 1, -0.0125 - 0.012 * Math.pow(Math.abs(u - 0.5) * 2, 6)); return a.lerp(b, v); }, 8, 1, COL.seam));
  const P = PARTS[wheels] = { metal: mergeGeometries(M), matte: mergeGeometries(K) };
  for (const g of Object.values(P)) { g.computeBoundingSphere(); g.computeBoundingBox(); }
  return P;
}
let MATS = null;
export function wheelchairMaterials(envMap = null) {
  if (!MATS) MATS = {
    metal: new THREE.MeshStandardMaterial({ name: 'M_WheelchairMetal', vertexColors: true, metalness: 0.8, roughness: 0.36 }),
    matte: new THREE.MeshStandardMaterial({ name: 'M_WheelchairMatte', vertexColors: true, metalness: 0, roughness: 0.82, side: THREE.DoubleSide }),
  };
  // מתכת בלי סביבה להחזרות נראית שחורה — אותה סביבה של האוטובוס (scene.userData.envMap)
  if (envMap && MATS.metal.envMap !== envMap) { MATS.metal.envMap = envMap; MATS.metal.envMapIntensity = 0.75; MATS.metal.needsUpdate = true; }
  return MATS;
}
// כיסא אחד כאובייקט רגיל (לבדיקות ולתצוגה מקרוב)
export function wheelchairObject(envMap = null) {
  const P = wheelchairParts(), m = wheelchairMaterials(envMap), g = new THREE.Group(); g.name = 'Wheelchair';
  for (const k of ['metal', 'matte']) { const o = new THREE.Mesh(P[k], m[k]); o.castShadow = true; o.receiveShadow = k === 'matte'; g.add(o); }
  return g;
}

// כיסא שנוסע: הגוף כרשת אחת, ושני הגלגלים האחוריים בנפרד — spin(i, זווית) מסובב גלגל (0 — הצד של ‎+x, השמאלי של היושב)
let WHEEL = null;
export function wheelchairLive(envMap = null) {
  const P = wheelchairParts(false), m = wheelchairMaterials(envMap), g = new THREE.Group(); g.name = 'WheelchairLive';
  WHEEL = WHEEL || rearWheel();
  const mesh = (geo, k) => { const o = new THREE.Mesh(geo, m[k]); o.castShadow = true; o.frustumCulled = false; return o; };
  for (const k of ['metal', 'matte']) g.add(mesh(P[k], k));
  const spins = [1, -1].map(s => {
    const hub = new THREE.Group(), spin = new THREE.Group();
    hub.position.set(s * WC.wx, WC.R, 0); hub.rotation.set(0, s < 0 ? Math.PI : 0, THREE.MathUtils.degToRad(s * WC.camber), 'ZYX');
    for (const k of ['metal', 'matte']) spin.add(mesh(WHEEL[k], k));
    hub.add(spin); g.add(hub); return [spin, s];
  });
  g.userData.spin = (i, a) => { spins[i][0].rotation.x = a * spins[i][1]; };
  return g;
}

// ---------- הרמפה הידנית בדלת האמצעית: לוח אלומיניום על ציר בסף הדלת, מונח על הרצפה, והנהג הופך אותו החוצה אל המדרכה.
// במערכת של הרמפה: הציר לאורך z בראשית, הלוח לאורך ‎+x (מקופל — שוכב על הרצפה). הידית האדומה — בשפת הלוח שליד הנהג
export const RAMP = { len: 1.2, w: 0.86, t: 0.012, x: -1.2, z: 0.17, grip: 0.3 };     // grip — ידית האחיזה בשפת הרמפה, המרחק מהציר
let RAMP_GEO = null;
export function rampObject(envMap = null) {
  const { len: L, w: W, t: T } = RAMP, m = wheelchairMaterials(envMap);
  if (!RAMP_GEO) {
    const M = [], K = [];
    M.push(box(L, T, W, 0xaeb2b7, V3(L / 2, -T / 2, 0)));
    M.push(disc(0.013, W, 0x6f747c, 10).rotateY(Math.PI / 2));                                   // הציר
    for (const sz of [-1, 1]) K.push(box(L, T + 0.002, 0.045, 0xe0b21a, V3(L / 2, -T / 2, sz * (W / 2 - 0.0225))));      // פסי אזהרה צהובים בשוליים
    K.push(box(0.055, T + 0.002, W - 0.09, 0xe0b21a, V3(L - 0.0275, -T / 2, 0)));
    for (let x = 0.09; x < L - 0.1; x += 0.075) K.push(box(0.012, T + 0.0016, W - 0.12, 0x7c8087, V3(x, -T / 2, 0)));  // פסים נגד החלקה
    K.push(box(0.11, T + 0.003, 0.03, 0x2a2c30, V3(L - 0.14, -T / 2, 0)));                         // חור אחיזה בקצה
    RAMP_GEO = { metal: mergeGeometries(M), matte: mergeGeometries(K), grip: box(0.2, 0.045, 0.05, 0xd42a1c, V3(RAMP.grip, -T / 2, W / 2 + 0.025)) };      // ידית אדומה בשפה שליד הנהג
  }
  const g = new THREE.Group(); g.name = 'WheelchairRamp'; g.position.set(RAMP.x, WC_BUS.y + T, RAMP.z);
  for (const k of ['metal', 'matte', 'grip']) { const o = new THREE.Mesh(RAMP_GEO[k], k === 'metal' ? m.metal : m.matte); o.name = 'Ramp_' + k; g.add(o); }
  return g;
}

// ---------- הנוסע
const SIDES = ['Left', 'Right'];
const BUS_SEAT = 0.477;                    // גובה מושב האוטובוס מעל הרצפה (SEAT_H ב-inspfp.js) — לו מתאימות התנוחות השמורות
// אחיזה רפויה בחישוק: האצבעות יורדות מחוץ לחישוק ומתקפלות מתחתיו
const RIM_GRIP = { curl: [[22, 84, 44], [24, 86, 46], [26, 88, 48], [28, 90, 50]], add: 1, thumb: 14 };
// בונה את היושב לדגם אחד, במערכת הצירים של הכיסא. arms: 'rims' — הידיים על חישוקי הדחיפה, 'rest' — האמות על משענות היד.
// הישיבה עצמה (אגן, גב, רגליים) — buildSitter של הספסל, עם גובה המושב מעל מדרכי הרגליים; כאן רק מכוונים את כפות הרגליים
// אל המדרכים ואת הידיים אל הכיסא. מחזיר { root, origin } לאפייה (כמו buildSitter), או null
export function buildRider(gltf, skinVerts, arms = 'rims') {
  // התנוחה השמורה של אותו דגם במושב האוטובוס (sitpresets.js) חוסכת את החיפוש (שנייה ויותר לכל דגם): גובה האגן מותאם
  // לגובה המושב כאן, והידיים והרגליים מכוונות מחדש בהמשך ממילא
  const seat = WC.seatH - WC.footH, pk = Object.keys(SIT_PRESETS).find(k => k.startsWith(`bus|${gltf.userData.file}|thighs|`));
  let preset = null, side = 'Left', push = false;
  if (pk) { const p = SIT_PRESETS[pk], [, , , sd, pf] = pk.split('|'); side = sd; push = pf === '1'; preset = { legs: { ...p.legs, hipY: p.legs.hipY + seat - BUS_SEAT }, arms: p.arms }; }
  const S = buildSitter(gltf, skinVerts, seat, WC.seatD - 0.03, 'thighs', side, push, preset);
  if (!S) return null;
  const root = S.root, B = n => root.getObjectByName(n), W = n => B(n).getWorldPosition(V3());
  // הגב נשען אחורה כמו המשענת (הראש נשאר זקוף)
  turn(B('LowerBack'), V3(1, 0, 0), -(WC.backLean - 1)); turn(B('Head'), V3(1, 0, 0), WC.backLean - 3);
  root.updateMatrixWorld(true);
  // איפה הגב: הנקודה האחורית של הגו בכל גובה צמודה לבד המשענת (ששוקע 2.8 ס"מ באמצע)
  const o = S.origin, hipX = W('Hips').x; let zOff = -Infinity;
  for (const { P, kind } of skinVerts(root)) { if (kind !== 'cloth' && kind !== 'skin') continue;
    for (let i = 0; i < P.length; i += 3) { const y = P[i + 1] - o.y + WC.footH; if (y < 0.58 || y > WC.backTop || Math.abs(P[i] - hipX) > 0.13) continue; zOff = Math.max(zOff, caneZ(y) - 0.022 - (P[i + 2] - o.z)); } }
  if (!isFinite(zOff)) zOff = -0.06;
  const off = V3(0, WC.footH, zOff);
  const toW = c => c.clone().sub(off).add(o), toC = w => w.clone().sub(o).add(off);
  const info = { zOff: +zOff.toFixed(3), lean: +S.lean.toFixed(1) };
  // כפות הרגליים: כל אחת על המדרך שלה (הקרסול נשאר בגובה שלו, רק זז לרוחב ולאורך), הבהונות מעט החוצה
  for (const s of SIDES) {
    const ft = B(s + 'Foot'), toe = B(s + 'ToeBase'), F = W(s + 'Foot'), T = W(s + 'ToeBase'), c = toC(F), sx = Math.sign(W(s + 'UpLeg').x - hipX) || 1;
    const len = Math.hypot(T.x - F.x, T.z - F.z), dy = T.y - F.y;
    const tgt = toW(V3(sx * 0.108, c.y - S.err.shoe, THREE.MathUtils.clamp(c.z, WC.footZ - 0.09, WC.footZ - 0.03)));
    twoBone(B(s + 'UpLeg'), B(s + 'Leg'), ft, tgt, V3(sx * 0.18, 0.5, 1));
    const f2 = W(s + 'Foot'); aim(ft, toe, f2.clone().add(V3(sx * 0.03, dy, len)));
    info[s + 'Foot'] = toC(f2).toArray().map(v => +v.toFixed(3));
  }
  root.updateMatrixWorld(true);
  // הידיים
  const pose = {};
  for (const s of SIDES) {
    const hd = B(s + 'Hand'), fb = B(s + 'FingerBase'), f1 = B(s + 'HandFinger1'), th = B(s === 'Left' ? 'LThumb' : 'RThumb'), arm = B(s + 'Arm'), fore = B(s + 'ForeArm');
    const sx = Math.sign(W(s + 'Arm').x - hipX) || 1, sh = W(s + 'Arm');
    // כף היד של הדגם (הצד שאליו האצבעות מתכופפות — fingers.js), במערכת של עצם היד
    const palmL = () => { const hi = f1 ? handInfo(root, s) : null, wq = hd.getWorldQuaternion(new THREE.Quaternion());
      return hi ? hi.palm.clone().transformDirection(f1.matrixWorld).applyQuaternion(wq.invert()).normalize() : V3(0, 0, sx); };
    const setHand = (wrist, hh, n, elbow) => {
      twoBone(arm, fore, hd, wrist, elbow);
      aim(hd, f1 || fb, W(s + 'Hand').add(hh));
      const pw = palmL().applyQuaternion(hd.getWorldQuaternion(new THREE.Quaternion())); pw.addScaledVector(hh, -pw.dot(hh)).normalize();
      turn(hd, hh, THREE.MathUtils.radToDeg(Math.atan2(V3().crossVectors(pw, n).dot(hh), pw.dot(n))));
      root.updateMatrixWorld(true);
    };
    const Lw = W(s + 'Hand').distanceTo(f1 ? f1.getWorldPosition(V3()) : fb.getWorldPosition(V3()));
    if (arms === 'rims') {
      // נקודת האחיזה: על חישוק הדחיפה, מעט לפני הנקודה העליונה. היד באה מלמעלה ומבחוץ: כף היד אל הגלגל, האצבעות למטה
      const phi = THREE.MathUtils.degToRad(8), cam = THREE.MathUtils.degToRad(WC.camber), ry = WC.rimR * Math.cos(phi);
      const grip = toW(V3(sx * (WC.rimX - Math.sin(cam) * ry), WC.R + ry, WC.rimR * Math.sin(phi)));
      const tan = V3(0, -Math.sin(phi), Math.cos(phi));
      const hh = V3(sx * 0.3, -1, 0); hh.addScaledVector(tan, -hh.dot(tan)).normalize();
      const n = V3().crossVectors(tan, hh).normalize(); if (n.x * sx > 0) n.negate();           // כף היד פונה פנימה, אל הגלגל
      const wrist = grip.clone().addScaledVector(hh, -(Lw + 0.012)).addScaledVector(n, -(WC.rimT + 0.013));
      setHand(wrist, hh, n, V3(sx * 0.9, 0.1, -1));
      const P = palmL().applyQuaternion(hd.getWorldQuaternion(new THREE.Quaternion()));
      const curl = (bone, deg) => { if (!bone) return; const d = V3(0, 1, 0).applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion())); turn(bone, V3().crossVectors(d, P), deg); };
      curl(f1, 8);
      // האגודל: מעל החישוק, לאורכו קדימה
      if (th) { root.updateMatrixWorld(true); const tb = th.getWorldPosition(V3()), cur = V3(0, 1, 0).applyQuaternion(th.getWorldQuaternion(new THREE.Quaternion())), tg = grip.clone().addScaledVector(tan, 0.05).add(V3(0, WC.rimT + 0.012, 0));
        const q = new THREE.Quaternion().setFromUnitVectors(cur, tg.sub(tb).normalize()), wq = th.getWorldQuaternion(new THREE.Quaternion()), pq = th.parent.getWorldQuaternion(new THREE.Quaternion()); th.quaternion.copy(pq.invert().multiply(q.multiply(wq))); }
      pose[s] = RIM_GRIP;
    } else {
      // האמה מונחת על כרית משענת היד, כף היד למטה בקצה הקדמי שלה
      // (זרוע קצרה — כף היד נשארת יותר מאחור על הכרית, כדי שהמרפק יישאר כפוף)
      const padY = WC.armH + 0.019, len = sh.distanceTo(W(s + 'ForeArm')) + W(s + 'ForeArm').distanceTo(W(s + 'Hand'));
      let wrist, wz = 0.2; do { wrist = toW(V3(sx * (WC.fx + 0.004), padY + 0.03, wz)); wz -= 0.02; } while (wz > 0.06 && sh.distanceTo(wrist) > len * 0.9);
      const hh = V3(-sx * 0.1, -0.16, 1).normalize(), n = V3(0, -1, -0.16).normalize();
      setHand(wrist, hh, n, V3(sx * 0.25, -0.2, -1));
      pose[s] = FINGERS.relaxed;
    }
    info[s + 'Hand'] = toC(W(s + 'Hand')).toArray().map(v => +v.toFixed(3));
    info[s + 'Reach'] = +(sh.distanceTo(W(s + 'Hand')) / (sh.distanceTo(W(s + 'ForeArm')) + W(s + 'ForeArm').distanceTo(W(s + 'Hand')))).toFixed(3);
  }
  root.userData.fingerPose = pose;
  // הראש מורם: מסתכל קדימה, לא אל הברכיים
  { const nk = B('Neck') || B('Head'), hd = B('Head'), X = V3(1, 0, 0); if (nk) turn(nk, X, -5); if (hd && hd !== nk) turn(hd, X, -5); }
  root.updateMatrixWorld(true);
  return { root, origin: o.clone().sub(off), info, head: toC(W('Head')), hip: toC(W('Hips')) };
}

// היושב "החי" (לעלייה לאוטובוס): אותו שלד של buildRider, שהידיים שלו זזות בכל פריים — דוחפות את חישוקי הדחיפה.
// root כבר במערכת הכיסא (אחרי שהוזז ב-origin). arms — התנוחה שבה נבנה ('rims' / 'rest'); restRoot — השלד של תנוחת 'rest'.
// pose({ phi: [שמאל, ימין] — הזווית של כף היד על החישוק (מעלות, 0 למעלה, חיובי קדימה), lift: 0..1 — היד מורמת מהחישוק,
//        lean — הגו קדימה (מעלות), rest: 0..1 — הידיים אל משענות היד })
export function riderRig(root, arms, restRoot) {
  const B = n => root.getObjectByName(n), W = n => B(n).getWorldPosition(V3()), base = [], rest = new Map(), X = V3(1, 0, 0);
  root.updateMatrixWorld(true);
  root.traverse(b => { if (b.isBone) base.push([b, b.quaternion.clone()]); });
  restRoot.traverse(b => { if (b.isBone) rest.set(b.name, b.quaternion.clone()); });
  const hipX = W('Hips').x, cam = THREE.MathUtils.degToRad(WC.camber);
  // נקודת האחיזה וכיוון כף היד בזווית phi (כמו ב-buildRider)
  const grip = (sx, deg) => { const phi = THREE.MathUtils.degToRad(deg), ry = WC.rimR * Math.cos(phi), tan = V3(0, -Math.sin(phi), Math.cos(phi));
    const hh = V3(sx * 0.3, -1, 0); hh.addScaledVector(tan, -hh.dot(tan)).normalize();
    const n = V3().crossVectors(tan, hh).normalize(); if (n.x * sx > 0) n.negate();
    return { p: V3(sx * (WC.rimX - Math.sin(cam) * ry), WC.R + ry, WC.rimR * Math.sin(phi)), hh, n }; };
  const frame = (hh, n) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(hh, n, V3().crossVectors(hh, n)));
  const A = SIDES.map(s => {
    const hd = B(s + 'Hand'), fb = B(s + 'FingerBase'), f1 = B(s + 'HandFinger1'), sx = Math.sign(W(s + 'Arm').x - hipX) || 1;
    // הכיוונים של האצבעות ושל כף היד במערכת של עצם היד — לפי התנוחה שבה היד נבנתה
    const g0 = arms === 'rims' ? grip(sx, 8) : { hh: V3(-sx * 0.1, -0.16, 1).normalize(), n: V3(0, -1, -0.16).normalize() };
    g0.n.addScaledVector(g0.hh, -g0.n.dot(g0.hh)).normalize();
    const local = hd.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(frame(g0.hh, g0.n));
    return { s, sx, hd, fb, f1, arm: B(s + 'Arm'), fore: B(s + 'ForeArm'), local: local.invert(), Lw: W(s + 'Hand').distanceTo((f1 || fb).getWorldPosition(V3())),
      chain: base.filter(([b]) => b.name.startsWith(s) && /Shoulder|Arm|Hand|Finger/.test(b.name) || b.name === (s === 'Left' ? 'LThumb' : 'RThumb')).map(([b]) => b) };
  });
  const lb = B('LowerBack'), nk = B('Neck') || B('Head'), Q = new THREE.Quaternion();
  return { root, pose({ phi = [8, 8], lift = [0, 0], lean = 0, rest: rw = 0 } = {}) {
    for (const [b, q] of base) b.quaternion.copy(q);
    if (lean && lb) { turn(lb, X, lean); if (nk) turn(nk, X, -lean * 0.7); }
    root.updateMatrixWorld(true);
    A.forEach((a, i) => {
      if (rw >= 1) return;
      const g = grip(a.sx, phi[i]), up = lift[i] || 0;
      const wrist = g.p.clone().addScaledVector(g.hh, -(a.Lw + 0.012)).addScaledVector(g.n, -(WC.rimT + 0.013)).add(V3(a.sx * 0.03 * up, 0.045 * up, 0));
      twoBone(a.arm, a.fore, a.hd, wrist, V3(a.sx * 0.9, 0.1, -1));
      a.hd.quaternion.copy(a.hd.parent.getWorldQuaternion(Q).invert()).multiply(frame(g.hh, g.n)).multiply(a.local); a.hd.updateWorldMatrix(false, true);
      // האצבעות נסגרות מתחת לחישוק (נפתחות כשהיד מורמת)
      const ax = V3().crossVectors(g.hh, g.n), c = arms === 'rims' ? 1 - up : 1 - up * 0.5;
      if (a.fb) turn(a.fb, ax, (arms === 'rims' ? 10 : 22) * c); if (a.f1) turn(a.f1, ax, (arms === 'rims' ? 34 : 52) * c);
    });
    if (rw > 0) for (const a of A) for (const b of a.chain) { const q = rest.get(b.name); if (q) b.quaternion.slerp(q, rw); }
    root.updateMatrixWorld(true);
  } };
}

// ---------- השכבה: הכיסאות והיושבים בהם, בתחנות ובאוטובוסים
// עדיין בלי עלייה וירידה: נוסע בכיסא מחכה בחלק מהתחנות (stopShare), ויושב במקום לכיסא גלגלים בחלק מהאוטובוסים (busShare).
// tools — מ-actors.js: { skinVerts, bake } (אפיית התנוחה לרשת, כמו שאר היושבים)
const hs = v => { let h = 2166136261; for (const ch of String(v)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return ((h >>> 0) % 100003) / 100003; };
const MAXC = 48, MAXR = 12;
// המקום בתחנה (a — לאורך השפה, d — מהשפה): על המדרכה מאחורי הסככה, מול הדלת האמצעית. המקום באוטובוס: מול הדלת האמצעית,
// בין העמודים לדופן, הגב אל המשענת הכחולה (x, z של ציר הגלגלים; הרצפה 0.675)
export const WC_STOP = { a: -7.5, d: 1.3, turn: -0.35 }, WC_BUS = { x: 0.77, y: 0.675, z: 0 };
export class WheelLayer {
  constructor(people, tools) {
    this.people = people; this.tools = tools; this.stopShare = 0.1; this.busShare = 0.3;
    const P = wheelchairParts(), m = wheelchairMaterials(people.scene.userData.envMap);
    this.chairs = ['metal', 'matte'].map(k => { const im = new THREE.InstancedMesh(P[k], m[k], MAXC); im.count = 0; im.frustumCulled = false; im.castShadow = true; im.name = 'wheelchairs-' + k; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); people.group.add(im); return im; });
    // צל רך מתחת לכיסא (כמו מתחת לאנשים): אותו חומר, מוארך לאורך הכיסא
    this.blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.98, 1.3).rotateX(-Math.PI / 2).translate(0, 0.012, 0.2), people.blobMat, MAXC);
    this.blobs.count = 0; this.blobs.frustumCulled = false; this.blobs.renderOrder = 1; this.blobs.name = 'wheelchair-shadows'; people.group.add(this.blobs);
    this.riders = new Map(); this.M = new THREE.Matrix4(); this.C = new THREE.Color(); this.Q = new THREE.Quaternion(); this.P = V3();
    // העלייה לאוטובוס (wcboard.js). aboard: אוטובוס ← הנוסע שעלה אליו; taken: תחנה ← עד מתי אין בה כיסא (אחרי שהנוסע עלה); gen: כמה כבר עלו ממנה
    this.aboard = new Map(); this.taken = new Map(); this.gen = new Map(); this.now = 0; this.board = new Boarding(this);
  }
  // היושב של דגם vi בתנוחה arms — נבנה ונאפה בפעם הראשונה שצריך אותו
  rider(vi, arms) {
    const key = vi + arms; if (this.riders.has(key)) return this.riders.get(key);
    const pl = this.people, V = pl.variants[vi]; let R = null;
    if (V?.gltf && V.cache) try {
      const S = buildRider(V.gltf, this.tools.skinVerts, arms);
      // זרוע קצרה שלא מגיעה לחישוק בלי להתיישר לגמרי — האמות על משענות היד
      if (S && arms === 'rims' && Math.max(S.info.LeftReach, S.info.RightReach) > 0.965) { R = this.rider(vi, 'rest'); this.riders.set(key, R); return R; }
      if (S) { const groups = this.tools.bake(V.gltf, S, V.cache);
        const meshes = groups.map(gr => { const im = new THREE.InstancedMesh(gr.geo, gr.mat, MAXR); im.count = 0; im.frustumCulled = false; im.name = `crowd-${vi}-wheel-${arms}-${gr.kind}`; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); pl.group.add(im); return im; });
        R = { S, arms, groups, meshes, n: 0, acc: pl.accPose(V, 'wheel-' + arms, S.root, S.origin) }; }
    } catch (e) { console.warn('wheelchair rider failed', e); }
    this.riders.set(key, R); return R;
  }
  // יש כיסא באוטובוס הזה? (מבט הפקח: שם לא עומדים)
  inBus(b) { return !!this.people.fromGlb && (hs('b' + b.id) < this.busShare || this.aboard.has(b.id)); }
  // הכיסא שמחכה בתחנה: { id, M — המטריצה שלו בעולם, f }, או null. פונה אל הכביש, מעט אל הכיוון שממנו האוטובוס מגיע
  stopChair(s) {
    if (hs('s' + s.id) >= this.stopShare || this.taken.get(s.id) > this.now) return null;
    const f = this.people.stopFrame(s); if (f.depth < WC_STOP.d + 0.75) return null;
    const M = new THREE.Matrix4().compose(frameP(f, WC_STOP.a, WC_STOP.d, V3()), new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), Math.atan2(-f.ux, f.uy) + WC_STOP.turn), V3(1, 1, 1));
    return { id: this.notDriver(-5000 - Math.floor(hs('p' + s.id + '/' + (this.gen.get(s.id) || 0)) * 4000)), M, f };
  }
  // הנוסע בכיסא אף פעם לא אותו דגם של הנהג: אם יצא אותו דגם — "מספר הנוסע" הבא
  notDriver(id) { const pl = this.people; for (let i = 0; i < 12 && DRIVER_RIG && pl.variants[pl.variantOf(id)]?.gltf === DRIVER_RIG.gltf; i++) id--; return id; }
  // בזמן העלייה (עד שהכיסא בפנים): האזור בתחנה שצריך להישאר פנוי — מול הדלת האמצעית ובדרך של הכיסא אליה ([a, d] במסגרת התחנה)
  clearZone() { const q = this.board.seq; if (!q || q.t >= q.tIn) return null; if (q.zone) return q.zone;
    const pts = []; for (let t = 0; t <= q.tIn; t += 0.25) { const c = q.chair(t); pts.push([c.x, c.z]); }
    const inv = new THREE.Matrix4().copy(q.obj.matrixWorld).invert(), v = new THREE.Vector3();
    return q.zone = { stop: q.stop, in: (x, z) => { v.set(x, 0, z).applyMatrix4(inv); if (v.x > q.tipX - 0.45 && v.x < -1.1 && v.z > -0.85 && v.z < 1.15) return true; return pts.some(p => Math.hypot(p[0] - v.x, p[1] - v.z) < 1.0); } }; }
  // אפשר לעלות מהתחנה הזאת? צריך מדרכה עמוקה מספיק לרמפה ולכיסא שמולה
  canBoard(s) { const c = this.stopChair(s); return !!c && c.f.depth >= 2.3; }
  // כיסא ויושב במקום M (מטריצת הכיסא בעולם). id — "מספר נוסע" קבוע (שלילי, לא מתנגש בנוסעים של הסימולציה): קובע דגם ובגדים
  put(M, id, arms) {
    const pl = this.people, R = this.rider(pl.variantOf(id), arms);
    if (!R || R.n >= MAXR || this.n >= MAXC) return;
    for (const im of this.chairs) im.setMatrixAt(this.n, M);
    this.blobs.setMatrixAt(this.n, M);
    this.n++;
    R.meshes.forEach((im, g) => { im.setMatrixAt(R.n, pl.hairM(id, R.groups[g].kind, M)); im.setColorAt(R.n, pl.tint(id, R.groups[g].kind, false, this.C, true)); });
    R.n++; pl.emitAcc(id, R.acc, M, true);
  }
  // כל פריים, מתוך PeopleLayer.update (אחרי הממתינים, לפני שסוגרים את ספירת האביזרים)
  update(sim, busLayer, simDt = 0) {
    const pl = this.people; this.n = 0; this.now = sim.time;
    try { this.board.update(sim, busLayer, simDt); } catch (e) { if (!this.boardErr) console.warn('wheelchair boarding failed', this.boardErr = e); } for (const R of this.riders.values()) if (R) R.n = 0;
    if (pl.fromGlb) {
      const seen = new Set(), up = V3(0, 1, 0), one = V3(1, 1, 1);
      for (const L of sim.lines) {
        if (L.visible === false) continue;
        // בתחנה (מי שעולה עכשיו לאוטובוס מצויר ב-wcboard.js)
        for (const s of L.stops) { if (seen.has(s)) continue; seen.add(s); if (this.board.seq?.stop === s) continue;
          const c = this.stopChair(s); if (c) this.put(c.M, c.id, 'rims'); }
        // באוטובוס: במקום לכיסא גלגלים, פונה קדימה
        for (const b of L.buses) { if (!this.inBus(b)) continue; const o = busLayer?.objectOf(b); if (!o || !o.visible) continue;
          o.updateMatrixWorld(true); this.put(this.M.makeTranslation(WC_BUS.x, WC_BUS.y, WC_BUS.z).premultiply(o.matrixWorld), this.aboard.get(b.id) ?? this.notDriver(-9000 - b.id * 16), 'rest'); }
      }
    }
    for (const im of [...this.chairs, this.blobs]) { im.count = this.n; im.visible = this.n > 0; im.instanceMatrix.needsUpdate = true; }
    for (const R of this.riders.values()) if (R) for (const im of R.meshes) { im.count = R.n; im.visible = R.n > 0; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  }
}
// נקודה במסגרת התחנה (כמו frameV ב-stops.js), על המרצפות
const frameP = (f, a, d, out) => out.set(f.kx + f.tx * a + f.ux * d, 0.12, -(f.ky + f.ty * a + f.uy * d));
