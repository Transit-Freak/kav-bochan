// העולם: קרקע, שטחים, רחובות עם מדרכות, בניינים מוחלצים, דודי שמש ועצים — מתוך world/city.json
// (נבנה ב-tools/build_city.py; העצים, דודי השמש והאספלט הנוסף בפניות כבר מחושבים שם).
//
// ביצועים: כל מה שעל הקרקע (קרקע, שטחים, שבילים, מדרכות, אבני שפה, אספלט, סימון) — רשת אחת, קריאת ציור אחת.
// השכבות מצוירות לפי הסדר בתוך הרשת, בלי כתיבה לעומק (depthWrite: false) ולפני כל השאר (renderOrder שלילי),
// כך שאין הבהוב בין שכבות קרובות. הבניינים — רשת אחת, קווי הגג — אחת, דודי השמש — InstancedMesh אחד,
// העצים — InstancedMesh לגזע ולנוף בכל משבצת של 800 מ' (כדי שמה שמחוץ למסך לא יצויר).
// מסילת הרכבת (מצע חצץ ושתי מסילות) — שכבות בתוך רשת הקרקע, לפני הרחובות (כך שכביש שחוצה אותה, או גשר מעליה, מצויר מעליה);
// הרציפים — רשת אחת נמוכה; שם התחנה — שלט קטן אחד.
import * as THREE from 'three';
import { keep } from './texkeep.js';
import { labelSprite } from './lines.js';

// נקודה בעולם (x מזרחה, y צפונה, במטרים) ← וקטור של three (Y למעלה, ‎-Z צפונה)
export const V = (x, y, h = 0) => new THREE.Vector3(x, h, -y);

export async function loadCity(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('city.json ' + r.status);
  return parseCity(await r.json());
}
export function parseCity(c) {
  const d = v => v / 10;
  const city = { meta: c.meta, stops: c.stops || [] };
  city.buildings = c.buildings.map((b, i) => ({ h: d(b[0]), pts: pairs(b, 1, d), st: c.bstyle?.[i] ?? 0, hp: c.bpop ? d(c.bpop[i]) : d(b[0]), res: c.bres?.[i] ?? 2 }));   // res: 1 מגורים, 2 לא ידוע, 0 לא מגורים
  city.roads = c.roads.map((r, i) => {
    const inf = c.rinfo?.[i];
    const o = { cls: r[0], w: d(r[1]), pts: pairs(r, 2, d), kind: inf ? inf[0] : (r[0] === 'm' ? 3 : r[0] === 'f' ? 4 : 1), bus: inf ? inf[1] : 0, w0: inf ? d(inf[2]) : d(r[1]), name: c.rname && c.rname[i] >= 0 ? c.rnames[c.rname[i]] : '' };
    if (c.rdash) o.dash = d(c.rdash[i]) % 8;       // משבצת (tools/build_tiles.py): קווי ההפרדה ממשיכים מהחלק הקודם של הרחוב
    return o;
  });
  city.places = c.places || [];          // מרכזים מסחריים (mall) ואזורי תעשייה (ind): שם, מרכז ורדיוס — tools/build_city.py
  city.areas = c.areas.map(a => ({ kind: a[0], pts: pairs(a, 1, d) }));
  city.patches = (c.patches || []).map(p => pairs(p, 0, d));
  city.trees = c.trees || [];
  city.solar = c.solar || [];
  city.rail = (c.rail || []).map(r => pairs(r, 0, d));
  city.platforms = (c.platforms || []).map(p => pairs(p, 0, d));
  city.railStations = c.rail_stations || [];
  if (c.tree_ids) city.treeIds = c.tree_ids;
  if (!c.graph) return city;                  // משבצת ציור — בלי הגרף
  const n = c.graph.nodes;
  city.nodes = new Float32Array(n.length);
  for (let i = 0; i < n.length; i++) city.nodes[i] = n[i] / 10;
  city.edges = Uint32Array.from(c.graph.edges);
  const L = c.graph.lane;
  city.lane = new Float32Array(city.edges.length / 2).fill(1.8);
  if (L) for (let i = 0; i < L.length; i++) city.lane[i] = L[i] / 10;
  return city;
}
function pairs(a, from, d) {
  const out = [];
  for (let i = from; i + 1 < a.length; i += 2) out.push([d(a[i]), d(a[i + 1])]);
  return out;
}

// ---------- צבעים (כמו בתצוגה מ-OpenStreetMap שאושרה: חול, טיח בהיר, גגות אפורים ומעט רעפים)
const GROUND = 0xd8cfba;
// שטחים: [צבע, סדר] — סדר גבוה מצויר מעל
const AREA_STYLE = {
  farm: [0xdcd4a8, 2], meadow: [0xd2d8a4, 3], orchard: [0xb7c98a, 3], res: [0xe2dac8, 2], ind: [0xdcd6cc, 2], com: [0xe2d8cc, 2],
  constr: [0xddd0b4, 3], cemetery: [0xc9d3b0, 3], school: [0xe4dac2, 3], sport: [0xd2dcae, 4], sand: [0xe6dbbd, 3], scrub: [0xcfd3a4, 4],
  parking: [0xcfccc5, 5], wood: [0x9fbf7d, 5], grass: [0xbad49a, 5], park: [0xaed08b, 6], play: [0xe4cfa3, 7],
  pitch: [0x8fc47a, 7], water: [0x7fc4dd, 8], busst: [0xd6d1c8, 8],
};
// רחובות לפי סוג (rinfo ב-city.json): 0 שירות, 1 מקומי, 2 עורק (tertiary), 3 ראשי, 4 שביל, 5 דרך עפר
const ASPH = [0xaeaba7, 0xa29f9b, 0x989591, 0x8b8987];
const RAIL_BED = 0x857e74, RAIL_STEEL = 0x4f5054, PLATFORM = 0xd9d6cf, PLATFORM_SIDE = 0xa9a59c;
const CASING = 0xe2ddd1, CASING_M = 0xd9d3c6, KERB = 0xc0bbb0, FOOT = 0xf3eee2, TRACK = 0xd3c4a0, MARK = 0xf4f4f0;
// קירות: טיח ואבן בגוונים חמים מעט שונים; גגות: אפור (0-4), רעפים (5-7), פח בהיר (8)
const WALLS = [0xfbf8f1, 0xf7f0e2, 0xfdfbf6, 0xf3e7d0, 0xf8eedb, 0xeeebe4, 0xf9ecd8, 0xe8e2d6];
const ROOFS = [0xd2d0cb, 0xc8c5be, 0xdcd9d2, 0xbfbcb5, 0xd0ccc3, 0xb5654a, 0xa85a43, 0xc0775a, 0xd0cfca];
const GREENS = [0x6f9a4c, 0x7fa856, 0x5e8a45, 0x8bae5c, 0x6c9150, 0x97b56a];

// רעש עדין ומשותף (טקסטורה קטנה אחת שחוזרת) — מוריד את המראה ה"פלסטיקי" של משטחים גדולים חלקים
function noiseTexture(seed, lo, hi, blotch) {
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N);
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const G = 8, grid = Array.from({ length: G * G }, rnd);
  const at = (i, j) => grid[((j + G) % G) * G + ((i + G) % G)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const fx = x / N * G, fy = y / N * G, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const sm = t => t * t * (3 - 2 * t), su = sm(u), sv = sm(v);
    const b = (at(i, j) * (1 - su) + at(i + 1, j) * su) * (1 - sv) + (at(i, j + 1) * (1 - su) + at(i + 1, j + 1) * su) * sv;
    const k = lo + (hi - lo) * ((1 - blotch) * rnd() + blotch * b);
    const o = (y * N + x) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = k; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return keep(t);
}

function windowTexture() {
  // תא אחד = קומה אחת × חלון אחד; הפינה (0,0) לבנה — משמשת לגגות
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#a9b8c4'; g.fillRect(18, 16, 28, 26);
  g.fillStyle = '#ccd8e2'; g.fillRect(18, 16, 28, 5);
  g.fillStyle = '#e8e8e6'; g.fillRect(14, 42, 36, 4);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return keep(t);
}

function hash(i) { let x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

export function buildWorld(scene, city, opts = {}) {
  const group = new THREE.Group(); group.name = 'world';
  scene.add(group);
  if (city.tileIndex) group.userData.tiles = new TileWorld(group, city, opts);      // עיר במשבצות (t/index.json): נבנות לפי המרחק מהמצלמה
  else {
    group.add(groundMesh(city));
    group.add(...buildingMeshes(city));
    if (city.solar.length) group.add(solarMesh(city));
    if (opts.trees !== false) group.add(trees(city));
  }
  if (city.platforms.length) group.add(platformMesh(city));
  for (const st of city.railStations) group.add(stationSign(st));
  return group;
}

// ---------- הקרקע: כל השכבות השטוחות ברשת אחת, לפי הסדר
// layers: רשימה של { pos: [], col: THREE.Color } — מצוירות בסדר הזה
function groundMesh(city) {
  const layers = run(groundLayers(city, { base: true }));
  const m = flatMesh(layers);
  m.name = 'ground'; m.receiveShadow = true; m.renderOrder = -10; m.frustumCulled = false;
  return m;
}
// השכבות עצמן (גם למשבצת — TileWorld): src — עיר שלמה או משבצת (parseCity). lite: רמת פירוט 1 — בלי אבני שפה,
// בלי סימון, ועיגולים של 5 צלעות בפניות. מחולל: עוצר (yield) מדי פעם, כדי שמשבצת תיבנה בכמה פריימים
function* groundLayers(src, { base = false, lite = false } = {}) {
  const layers = [];
  const layer = hex => { const L = { pos: [], col: new THREE.Color(hex) }; layers.push(L); return L; };
  const dn = lite ? 5 : 10;
  // קרקע: ריבוע גדול
  if (base) {
    const [HX, HY] = src.meta.half;
    const L = layer(GROUND), X = HX + 1600, Y = HY + 1600;
    L.pos.push(-X, 0, -Y, -X, 0, Y, X, 0, Y, -X, 0, -Y, X, 0, Y, X, 0, -Y);
  }
  // שטחים לפי הסדר, ובכל סדר — לפי הסוג
  const kinds = Object.keys(AREA_STYLE).sort((a, b) => AREA_STYLE[a][1] - AREA_STYLE[b][1]);
  let n = 0;
  for (const k of kinds) {
    const L = layer(AREA_STYLE[k][0]);
    for (const a of src.areas) {
      if (a.kind !== k || a.pts.length < 3) continue;
      if (++n % 20 === 0) yield 'areas';
      let tris; try { tris = THREE.ShapeUtils.triangulateShape(a.pts.map(([x, y]) => new THREE.Vector2(x, y)), []); } catch { continue; }
      for (const t of tris) {
        const [p, q, r] = t.map(i => a.pts[i]);
        const ccw = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) > 0;
        for (const v of ccw ? [p, q, r] : [p, r, q]) L.pos.push(v[0], 0, -v[1]);
      }
    }
  }
  yield 'areas-end';
  // מסילת הרכבת: מצע חצץ כהה ושתי מסילות אפורות (רוחב 1.435 מ'), מתחת לשבילים ולרחובות
  if (src.rail.length) {
    const bed = layer(RAIL_BED), steel = layer(RAIL_STEEL);
    for (const r of src.rail) ribbon(bed.pos, r, 3.4, 0, dn);
    for (const r of src.rail) { const N = miterNormals(r); for (const s of [-0.72, 0.72]) ribbon(steel.pos, r.map((p, i) => [p[0] + N[i][0] * s, p[1] + N[i][1] * s]), 0.16, 0, dn); }
  }
  const track = layer(TRACK), foot = layer(FOOT), casM = layer(CASING_M), cas = layer(CASING), kerb = lite ? null : layer(KERB);
  const asph = ASPH.map(c => layer(c)), mark = lite ? null : layer(MARK);
  const drive = src.roads.filter(r => r.cls !== 'f');
  n = 0;
  for (const r of src.roads) if (r.cls === 'f') { ribbon((r.kind === 5 ? track : foot).pos, r.pts, r.w, 0, dn); if (++n % 60 === 0) yield 'foot'; }
  for (const r of drive) {
    const major = r.kind === 3;
    ribbon((major ? casM : cas).pos, r.pts, r.w + (major ? 4.4 : r.kind === 0 && r.w < 6 ? 1.6 : 3.6), 0, dn);
    if (kerb) ribbon(kerb.pos, r.pts, r.w + 0.7, 0, dn);
    if (++n % 60 === 0) yield 'casing';
  }
  // האספלט הנוסף בפניות — בגוון של רחוב מקומי, לפני שאר האספלט (כך שהראשיים מעליו)
  for (const p of src.patches) { polyTris(asph[1].pos, p); if (++n % 120 === 0) yield 'patches'; }
  yield 'patches';
  for (const r of drive) { ribbon(asph[Math.min(3, r.kind)].pos, r.pts, r.w, 0, dn); if (++n % 60 === 0) yield 'asphalt'; }
  if (mark) for (const r of drive) if (r.kind === 3 || r.w >= 9) dashes(mark.pos, r.pts, 0.15, r.dash || 0);
  return layers;
}
// מריץ מחולל עד הסוף
function run(gen) { for (;;) { const r = gen.next(); if (r.done) return r.value; } }
// שכבות שטוחות ← רשת אחת (צבע לכל קודקוד), בחומר המשותף של הקרקע
let groundMat = null;
// compact (משבצות): צבע ב-8 ביט והנורמל (תמיד למעלה) ב-8 ביט — 26 בתים לקודקוד במקום 44
function flatMesh(layers, compact = false) { return run(flatMeshGen(layers, compact)); }
function* flatMeshGen(layers, compact) {
  let n = 0; for (const L of layers) n += L.pos.length;
  const pos = new Float32Array(n), col = compact ? new Uint8Array(n) : new Float32Array(n), uv = new Float32Array(n / 3 * 2), K = compact ? 255 : 1;
  let o = 0;
  for (const L of layers) {
    pos.set(L.pos, o);
    const r = compact ? Math.round(L.col.r * K) : L.col.r, gg = compact ? Math.round(L.col.g * K) : L.col.g, b = compact ? Math.round(L.col.b * K) : L.col.b;
    for (let i = 0; i < L.pos.length; i += 3) { col[o + i] = r; col[o + i + 1] = gg; col[o + i + 2] = b; }
    o += L.pos.length;
    if (compact) yield 'mesh';
  }
  for (let i = 0, j = 0; i < n; i += 3, j += 2) { uv[j] = pos[i] / 14; uv[j + 1] = pos[i + 2] / 14; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3, compact));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const nor = compact ? new Int8Array(n) : new Float32Array(n); for (let i = 1; i < n; i += 3) nor[i] = compact ? 127 : 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, compact));
  groundMat = groundMat || new THREE.MeshLambertMaterial({ vertexColors: true, map: noiseTexture(3, 226, 255, 0.35), depthWrite: false });
  return new THREE.Mesh(g, groundMat);
}

// ---------- מפרצי חניה במסופים (sim.js, layPath — parkplan.js, bayShapes), והחניון המאושר (parkplan.js, lotPlan).
// נבנים רק אחרי שהקווים נטענו, ולכן ברשת נפרדת שמצוירת מיד אחרי הקרקע (renderOrder ‎-9), באותה שיטה.
// מפרץ: מדרכה (casing) עד 1.5 מ' מאחוריו, אבן שפה לאורך הקצה החדש, ואספלט בגוון של הרחוב (גם מעל אבן השפה הישנה)
// בחניון: קווים לבנים בין המקומות, ודרך גישה (אספלט של דרך שירות) מהכביש עד החניון — drive: קווים שבורים, 4.5 מ' רוחב
export function bayMesh(bays, stalls = [], drive = []) {
  const cas = { pos: [], col: new THREE.Color(CASING) }, kerb = { pos: [], col: new THREE.Color(KERB) }, mark = { pos: [], col: new THREE.Color(MARK) };
  const asph = ASPH.map(c => ({ pos: [], col: new THREE.Color(c) }));
  const tri = (out, a, b, c) => { const ccw = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0; for (const v of ccw ? [a, b, c] : [a, c, b]) out.push(v[0], 0, -v[1]); };
  const strip = (out, P, inn, outer) => { for (let i = 0; i + 1 < P.length; i++) {
    const at = (p, o) => [p[0] + p[2] * o, p[1] + p[3] * o], a = at(P[i], inn(P[i])), b = at(P[i], outer(P[i])), c = at(P[i + 1], outer(P[i + 1])), d = at(P[i + 1], inn(P[i + 1]));
    tri(out, a, b, c); tri(out, a, c, d); } };
  for (const B of bays) {
    strip(cas.pos, B.pts, () => 0.3, p => 1.8 + p[4] * (1 + 0.05 / 3));
    strip(kerb.pos, B.pts, () => 0, p => p[4] + 0.35);
    strip(asph[Math.max(0, Math.min(3, B.kind ?? 1))].pos, B.pts, () => -0.1, p => p[4]);
  }
  // קווים לבנים בין המקומות: בשני הצדדים של כל מקום, לאורכו
  for (const c of stalls) for (const sd of [-2.25, 2.25]) {
    const nx = -c.fy, ny = c.fx, p = (a, b) => [c.x + c.fx * a + nx * (sd + b), c.y + c.fy * a + ny * (sd + b)];
    tri(mark.pos, p(-6.3, -0.06), p(6.3, -0.06), p(6.3, 0.06)); tri(mark.pos, p(-6.3, -0.06), p(6.3, 0.06), p(-6.3, 0.06));
  }
  for (const d of drive) ribbon(asph[0].pos, d, 4.5);
  const m = flatMesh([cas, kerb, ...asph, mark]);
  m.name = 'bays'; m.receiveShadow = true; m.renderOrder = -9; m.frustumCulled = false;
  return m;
}
// מעברי חציה (graph.js, crossings): פסים לבנים של 50 ס"מ, באורך 3 מ' לאורך הרחוב, לכל רוחב הכביש
export function zebraMesh(list) {
  const mark = { pos: [], col: new THREE.Color(MARK) }, asph = ASPH.map(c => ({ pos: [], col: new THREE.Color(c) }));
  const quad = (out, A, B, C, D) => { const ccw = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0; for (const v of ccw ? [A, B, C, A, C, D] : [A, C, B, A, D, C]) out.push(v[0], 0, -v[1]); };
  for (const c of list) {
    const nx = -c.uy, ny = c.ux, p = (a, b) => [c.x + c.ux * a + nx * b, c.y + c.uy * a + ny * b];
    // מתחת לפסים — אספלט בגוון של הרחוב, כדי שקו ההפרדה של הנתיבים לא יעבור דרך המעבר
    const w = (c.w ?? 3) / 2;          // רוחב המעבר (אורך הפסים)
    quad(asph[Math.max(0, Math.min(3, c.k ?? 1))].pos, p(-w - 0.2, -c.h + 0.1), p(w + 0.2, -c.h + 0.1), p(w + 0.2, c.h - 0.1), p(-w - 0.2, c.h - 0.1));
    for (let b = -c.h + 0.5; b + 0.5 <= c.h - 0.4; b += 1) quad(mark.pos, p(-w, b), p(w, b), p(w, b + 0.5), p(-w, b + 0.5));
  }
  const m = flatMesh([...asph, mark]);
  m.name = 'zebras'; m.receiveShadow = true; m.renderOrder = -8; m.frustumCulled = false;
  return m;
}
function polyTris(out, pts, h = 0) {
  let tris; try { tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, y]) => new THREE.Vector2(x, y)), []); } catch { return; }
  for (const t of tris) {
    const [p, q, r] = t.map(i => pts[i]);
    const ccw = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) > 0;
    for (const v of ccw ? [p, q, r] : [p, r, q]) out.push(v[0], h, -v[1]);
  }
}

// ---------- רצועה שטוחה לאורך קו שבור: חיבור משופע (miter) בכל נקודה, ועיגול (10 צלעות) בקצוות ובפניות.
// אותה צורה בדיוק כמו ribbon_polys ב-tools/build_city.py (שם נבדק שהאוטובוס נשאר על האספלט)
export function miterNormals(pts) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], p = pts[i], b = pts[Math.min(n - 1, i + 1)];
    let d1x = p[0] - a[0], d1y = p[1] - a[1], d2x = b[0] - p[0], d2y = b[1] - p[1];
    let l1 = Math.hypot(d1x, d1y), l2 = Math.hypot(d2x, d2y);
    if (l1 < 1e-6) { d1x = d2x; d1y = d2y; l1 = l2; }
    if (l2 < 1e-6) { d2x = d1x; d2y = d1y; l2 = l1; }
    l1 = l1 || 1; l2 = l2 || 1;
    d1x /= l1; d1y /= l1; d2x /= l2; d2y /= l2;
    let nx = -(d1y + d2y), ny = d1x + d2x; const nl = Math.hypot(nx, ny);
    if (nl < 1e-3) { out.push([-d1y, d1x]); continue; }
    nx /= nl; ny /= nl;
    const k = Math.min(2, 1 / Math.max(0.5, nx * -d1y + ny * d1x));
    out.push([nx * k, ny * k]);
  }
  return out;
}
export function ribbon(out, pts, w, h = 0, dn = 10) {
  const hw = w / 2, N = miterNormals(pts);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    if (Math.hypot(x1 - x0, y1 - y0) < 0.01) continue;
    const [ax, ay] = N[i], [bx, by] = N[i + 1];
    const A = [x0 + ax * hw, h, -(y0 + ay * hw)], B = [x0 - ax * hw, h, -(y0 - ay * hw)], C = [x1 - bx * hw, h, -(y1 - by * hw)], D = [x1 + bx * hw, h, -(y1 + by * hw)];
    out.push(...A, ...B, ...C, ...A, ...C, ...D);
  }
  for (let i = 0; i < pts.length; i++) {
    let need = i === 0 || i === pts.length - 1;
    if (!need) {
      const [xa, ya] = pts[i - 1], [xb, yb] = pts[i], [xc, yc] = pts[i + 1];
      const a1 = Math.atan2(yb - ya, xb - xa), a2 = Math.atan2(yc - yb, xc - xb);
      let da = Math.abs(a2 - a1); if (da > Math.PI) da = 2 * Math.PI - da;
      need = da > 0.12;
    }
    if (need) disc(out, pts[i][0], pts[i][1], hw, h, dn);
  }
}
function disc(out, x, y, r, h, N = 10) {
  for (let k = 0; k < N; k++) {
    const a0 = k / N * Math.PI * 2, a1 = (k + 1) / N * Math.PI * 2;
    out.push(x, h, -y, x + Math.cos(a1) * r, h, -(y + Math.sin(a1) * r), x + Math.cos(a0) * r, h, -(y + Math.sin(a0) * r));
  }
}
function dashes(out, pts, w, acc = 0) {
  const DASH = 3, GAP = 5;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const L = Math.hypot(x1 - x0, y1 - y0); if (L < 0.01) continue;
    const ux = (x1 - x0) / L, uy = (y1 - y0) / L, nx = -uy * w, ny = ux * w;
    for (let s = (DASH + GAP - acc) % (DASH + GAP); s < L; s += DASH + GAP) {
      const e = Math.min(L, s + DASH);
      const ax = x0 + ux * s, ay = y0 + uy * s, bx = x0 + ux * e, by = y0 + uy * e;
      out.push(ax + nx, 0, -(ay + ny), ax - nx, 0, -(ay - ny), bx - nx, 0, -(by - ny), ax + nx, 0, -(ay + ny), bx - nx, 0, -(by - ny), bx + nx, 0, -(by + ny));
    }
    acc = (acc + L) % (DASH + GAP);
  }
}

// ---------- בניינים: קירות (כהים מעט למטה — "צל מגע"), חלונות לפי קומות, גג בגוון שנקבע בבנייה; קווי שפת הגג
function buildingMeshes(city) {
  const { pos, uv, col, lines } = run(buildingParts(city.buildings, true));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: windowTexture() });   // הפאות מכוונות כלפי חוץ — צד אחד מספיק
  const m = new THREE.Mesh(g, mat); m.name = 'buildings'; m.castShadow = true; m.receiveShadow = true;
  mat.shadowSide = THREE.BackSide;   // רק הפאות האחוריות נכנסות למפת הצל — בלי פסים ("אקנה") על הגגות
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  const ln = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x9d968a, transparent: true, opacity: 0.5 }));
  ln.name = 'roof-edges';
  return [m, ln];
}
// הקירות והגגות של רשימת בניינים (מחולל — עוצר מדי פעם); edges: גם קווי שפת הגג
function* buildingParts(list, edges) {
  const pos = [], uv = [], col = [], lines = [], c = new THREE.Color(), cb = new THREE.Color(), rc = new THREE.Color();
  let nb = 0;
  for (const b of list) {
    if (++nb % 60 === 0) yield 'bld';
    let area2 = 0;
    for (let i = 0, j = b.pts.length - 1; i < b.pts.length; j = i++) area2 += b.pts[j][0] * b.pts[i][1] - b.pts[i][0] * b.pts[j][1];
    const pts = area2 < 0 ? b.pts.slice().reverse() : b.pts, n = pts.length, h = b.h;
    c.setHex(WALLS[(b.st >> 4) % WALLS.length]);
    cb.copy(c).multiplyScalar(0.72);
    const floors = Math.max(1, Math.round(h / 3)), fh = h / floors;
    let run = 0;
    for (let i = 0; i < n; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % n];
      const L = Math.hypot(x1 - x0, y1 - y0);
      const u0 = run / 3.6, u1 = (run + L) / 3.6; run += L;
      const v1 = h / fh;
      const A = [x0, 0, -y0], B = [x1, 0, -y1], C = [x1, h, -y1], D = [x0, h, -y0];
      pos.push(...A, ...B, ...C, ...A, ...C, ...D);
      uv.push(u0, 0, u1, 0, u1, v1, u0, 0, u1, v1, u0, v1);
      for (const k of [0, 0, 1, 0, 1, 1]) { const cc = k ? c : cb; col.push(cc.r, cc.g, cc.b); }
      if (edges) lines.push(x0, h + 0.03, -y0, x1, h + 0.03, -y1);
    }
    const contour = pts.map(([x, y]) => new THREE.Vector2(x, y));
    let tris = [];
    try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch { }
    rc.setHex(ROOFS[(b.st & 15) % ROOFS.length]);
    for (const t of tris) for (const k of ((pts[t[1]][0] - pts[t[0]][0]) * (pts[t[2]][1] - pts[t[0]][1]) - (pts[t[1]][1] - pts[t[0]][1]) * (pts[t[2]][0] - pts[t[0]][0]) > 0 ? t : [t[0], t[2], t[1]])) {
      const [x, y] = pts[k]; pos.push(x, h, -y); uv.push(0.05, 0.05); col.push(rc.r, rc.g, rc.b);
    }
  }
  return { pos, uv, col, lines };
}

// ---------- רציפי רכבת: לוח נמוך (0.9 מ') בהיר, דפנות כהות יותר — רשת אחת לכל הרציפים
function platformMesh(city) {
  const pos = [], col = [], top = new THREE.Color(PLATFORM), side = new THREE.Color(PLATFORM_SIDE), H = 0.9;
  for (const p0 of city.platforms) {
    let a2 = 0;
    for (let i = 0, j = p0.length - 1; i < p0.length; j = i++) a2 += p0[j][0] * p0[i][1] - p0[i][0] * p0[j][1];
    const pts = a2 < 0 ? p0.slice().reverse() : p0, n = pts.length;
    for (let i = 0; i < n; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % n];
      pos.push(x0, 0, -y0, x1, 0, -y1, x1, H, -y1, x0, 0, -y0, x1, H, -y1, x0, H, -y0);
      for (let k = 0; k < 6; k++) col.push(side.r, side.g, side.b);
    }
    polyTris(pos, pts, H);
    while (col.length < pos.length) col.push(top.r, top.g, top.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.name = 'platforms'; m.receiveShadow = true;
  return m;
}
// שם תחנת הרכבת: שלט בסגנון התוויות של הקווים, בכחול; מוסתר מאחורי בניינים (depthTest)
function stationSign(st) {
  const sp = labelSprite(st.name, '#1f4e8c', 0.8);
  sp.material.depthTest = true; sp.renderOrder = 5;
  sp.position.set(st.x, 16, -st.y); sp.name = 'rail-station';
  return sp;
}

// ---------- דודי שמש: מכל לבן על רגליים וקולט כחול נטוי לדרום, על הגג עצמו
function solarMesh(city) {
  const parts = [], add = (geo, hex) => {
    geo = geo.index ? geo.toNonIndexed() : geo; geo.deleteAttribute('uv');
    const n = geo.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(hex);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(geo);
  };
  add(new THREE.CylinderGeometry(0.55, 0.55, 1.8, 6).rotateZ(Math.PI / 2).translate(0, 1.2, -0.45), 0xf7f7f4);
  add(new THREE.BoxGeometry(1.9, 0.1, 1.6).rotateX(0.55).translate(0, 0.48, 0.7), 0x5d6f88);
  add(new THREE.BoxGeometry(1.5, 0.68, 0.06).translate(0, 0.34, -0.45), 0x8f9296);     // מעמד המכל
  add(new THREE.BoxGeometry(1.8, 0.9, 0.05).translate(0, 0.45, 0.05), 0x8f9296);      // מעמד הקולט (הצד הגבוה)
  const geo = mergeAll(parts);
  // במשבצות של 800 מ', כמו העצים: משבצת שמחוץ למסך לא מצוירת (בעיר גדולה יש יותר מ-10,000 דודים)
  const S = city.solar, n = S.length / 4, mat = new THREE.MeshLambertMaterial({ vertexColors: true }), tiles = new Map();
  for (let i = 0; i < n; i++) { const k = Math.floor(S[i * 4] / 10 / TILE) + ',' + Math.floor(S[i * 4 + 1] / 10 / TILE); if (!tiles.has(k)) tiles.set(k, []); tiles.get(k).push(i); }
  const g = new THREE.Group(); g.name = 'solar';
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  for (const ids of tiles.values()) {
    const im = new THREE.InstancedMesh(geo, mat, ids.length);
    ids.forEach((i, j) => {
      q.setFromAxisAngle(up, S[i * 4 + 3] / 1000);
      m.compose(p.set(S[i * 4] / 10, S[i * 4 + 2] / 10, -S[i * 4 + 1] / 10), q, one);
      im.setMatrixAt(j, m);
    });
    im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = true; im.name = 'solar';
    g.add(im);
  }
  return g;
}
function mergeAll(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) {
    const a = new Float32Array(n * 3); let o = 0;
    for (const g of list) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new THREE.BufferAttribute(a, 3));
  }
  return out;
}

// ---------- עצים: גזע ונוף, InstancedMesh בכל משבצת של 800 מ'. גודל, סיבוב וגוון — קבועים לכל עץ
const TILE = 800;
function trees(city) {
  const T = city.trees, n = T.length / 4;
  const g = new THREE.Group(); g.name = 'trees';
  const crownGeo = new THREE.IcosahedronGeometry(3.2, 0).scale(1, 0.85, 1).translate(0, 5.2, 0);   // 20 משולשים לנוף (קודם דודקהדרון, 36): יש כ-15,000 עצים
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.38, 3.2, 4, 1, true).translate(0, 1.6, 0);
  const crownMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x7a5a3f });
  const tiles = new Map(), at = new Map();
  for (let i = 0; i < n; i++) {
    const x = T[i * 4] / 10, y = T[i * 4 + 1] / 10, k = Math.floor(x / TILE) + ',' + Math.floor(y / TILE);
    if (!tiles.has(k)) tiles.set(k, []); tiles.get(k).push(i);
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  for (const list of tiles.values()) {
    const crown = new THREE.InstancedMesh(crownGeo, crownMat, list.length);
    const trunk = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
    list.forEach((i, j) => {
      const k = T[i * 4 + 2] / 100;
      q.setFromAxisAngle(up, hash(i) * 6.28);
      s.set(k, k * (0.9 + hash(i + 0.37) * 0.25), k); p.set(T[i * 4] / 10, 0, -T[i * 4 + 1] / 10);
      m.compose(p, q, s); crown.setMatrixAt(j, m); trunk.setMatrixAt(j, m);
      crown.setColorAt(j, c.setHex(GREENS[Math.floor(hash(i + 0.71) * GREENS.length)]));
    });
    crown.computeBoundingSphere(); trunk.computeBoundingSphere();
    crown.castShadow = true; crown.receiveShadow = true; trunk.receiveShadow = true;
    crown.name = 'tree-crowns'; trunk.name = 'tree-trunks';
    g.add(trunk, crown);
    list.forEach((i, j) => at.set(i, [crown, trunk, j]));
  }
  // עץ שהועבר כדי לפנות מקום למפרץ חניה (sim.js, layPath) — לא מצויר
  const Z = new THREE.Matrix4().makeScale(0, 0, 0);
  g.userData.hide = i => { const a = at.get(i); if (!a) return; for (const M of [a[0], a[1]]) { M.setMatrixAt(a[2], Z); M.instanceMatrix.needsUpdate = true; } };
  return g;
}

// ---------- משבצות (עיר גדולה): world/<עיר>/t/<x>_<y>.json — tools/build_tiles.py. במקום רשת אחת לכל העיר —
// עד 6 רשתות לכל משבצת של 800 מ' (קרקע, בניינים, קווי גג, גזעים, נוף, דודי שמש), שנבנות לפי המרחק מהמצלמה:
//   רמה 0 (עד 800 מ'): הכול, כמו בעיר בלי משבצות.
//   רמה 1 (עד 3 ק"מ, ובמבט מלמעלה — עד פי 2.2 מהגובה): בלי חלונות, קווי גג, אבני שפה, סימון ודודי שמש; 40% מהעצים, בלי גזע; בלי צל.
//   רמה 2: כלום — רק ריבוע הקרקע הגדול שמתחת לכל המשבצות.
// משבצת נבנית בכמה פריימים (מחולל, עד budget מילישניות בפריים), הקרובה קודם (ומה שבמסך לפני מה שמאחור).
// משבצת מורדת רמה רק כשהיא רחוקה משבצת אחת יותר מהגבול (כדי שלא תיבנה שוב ושוב), והרשתות שלה משוחררות (dispose).
// השכבות השטוחות של כל משבצת נחתכות בדיוק בגבול שלה — כל נקודה בקרקע מצוירת ממשבצת אחת, בסדר השכבות הרגיל.
const LOD0 = 800, LOD2 = 3000;
const hash2 = (x, y, k) => hash(((x * 7919 + y * 104729) % 1000003) + k);      // לפי המקום (דצימטרים), לא לפי המספר ברשימה
const shared = {};
function sharedParts() {
  if (shared.crownGeo) return shared;
  shared.crownGeo = new THREE.IcosahedronGeometry(3.2, 0).scale(1, 0.85, 1).translate(0, 5.2, 0);
  shared.trunkGeo = new THREE.CylinderGeometry(0.28, 0.38, 3.2, 4, 1, true).translate(0, 1.6, 0);
  shared.crownMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  shared.trunkMat = new THREE.MeshLambertMaterial({ color: 0x7a5a3f });
  shared.bMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: windowTexture() }); shared.bMat.shadowSide = THREE.BackSide;
  shared.bMat1 = new THREE.MeshLambertMaterial({ vertexColors: true });
  shared.lineMat = new THREE.LineBasicMaterial({ color: 0x9d968a, transparent: true, opacity: 0.5 });
  shared.solarMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  return shared;
}
function baseGround(city) {
  const [HX, HY] = city.meta.half, X = HX + 1600, Y = HY + 1600;
  const L = { pos: [-X, 0, -Y, -X, 0, Y, X, 0, Y, -X, 0, -Y, X, 0, Y, X, 0, -Y], col: new THREE.Color(GROUND) };
  const m = flatMesh([L]); m.name = 'ground'; m.receiveShadow = true; m.renderOrder = -11; m.frustumCulled = false;
  return m;
}
// משולשים שטוחים (x,h,z) ← רק מה שבתוך המלבן [X0,X1]×[Z0,Z1]. נקודת חיתוך מחושבת תמיד מהקצה ה"קטן" של הצלע,
// כך ששתי משבצות שכנות מקבלות בדיוק אותה נקודה על הגבול
function* clipTris(src, X0, X1, Z0, Z1) {
  const out = [];
  const cut = (p, q, ax, c) => { const [a, b] = p[ax] < q[ax] || (p[ax] === q[ax] && p[1 - ax] < q[1 - ax]) ? [p, q] : [q, p], t = (c - a[ax]) / (b[ax] - a[ax]), o = [0, 0]; o[ax] = c; o[1 - ax] = a[1 - ax] + (b[1 - ax] - a[1 - ax]) * t; return o; };
  const side = (P, ax, c, sg) => { const o = []; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], ip = sg * (p[ax] - c) >= 0, iq = sg * (q[ax] - c) >= 0; if (ip) o.push(p); if (ip !== iq) o.push(cut(p, q, ax, c)); } return o; };
  for (let i = 0; i + 8 < src.length; i += 9) {
    if (i % 36000 === 35991) yield 'clip';
    const ax = src[i], az = src[i + 2], bx = src[i + 3], bz = src[i + 5], cx = src[i + 6], cz = src[i + 8], h = src[i + 1];
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
    if (x1 <= X0 || x0 >= X1 || z1 <= Z0 || z0 >= Z1) continue;
    if (x0 >= X0 && x1 <= X1 && z0 >= Z0 && z1 <= Z1) { for (let k = 0; k < 9; k++) out.push(src[i + k]); continue; }
    let P = [[ax, az], [bx, bz], [cx, cz]];
    P = side(P, 0, X0, 1); if (P.length > 2) P = side(P, 0, X1, -1); if (P.length > 2) P = side(P, 1, Z0, 1); if (P.length > 2) P = side(P, 1, Z1, -1);
    for (let k = 1; k + 1 < P.length; k++) out.push(P[0][0], h, P[0][1], P[k][0], h, P[k][1], P[k + 1][0], h, P[k + 1][1]);
  }
  return out;
}
// משבצת אחת ברמה level ← קבוצה של רשתות. מחולל
function* buildTile(T, level, hidden) {
  const S = sharedParts(), lite = level > 0, g = new THREE.Group(), own = [];
  const X0 = T.x * TILE, X1 = X0 + TILE, Z0 = -(T.y + 1) * TILE, Z1 = -T.y * TILE, D = T.data;
  g.name = 'tile ' + T.x + '_' + T.y;
  // קרקע
  const layers = yield* groundLayers(D, { lite });
  for (const L of layers) L.pos = yield* clipTris(L.pos, X0, X1, Z0, Z1);
  if (layers.some(L => L.pos.length)) {
    const m = yield* flatMeshGen(layers.filter(L => L.pos.length), true); m.name = 'ground'; m.receiveShadow = true; m.renderOrder = -10; own.push(m.geometry); g.add(m);
    yield 'ground-mesh';
  }
  // בניינים (ברמה 1: בלי חלונות, קווי גג וצל)
  if (D.buildings.length) {
    const { pos, uv, col, lines } = yield* buildingParts(D.buildings, !lite);
    yield 'bld-parts';
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (!lite) bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    bg.computeVertexNormals();
    yield 'normals';
    // צבע ונורמל ב-8 ביט (כמו בקרקע של המשבצת)
    const nf = bg.attributes.normal.array, ni = new Int8Array(nf.length), ci = new Uint8Array(col.length);
    for (let i = 0; i < nf.length; i++) ni[i] = Math.round(nf[i] * 127);
    for (let i = 0; i < col.length; i++) ci[i] = Math.round(col[i] * 255);
    bg.setAttribute('normal', new THREE.BufferAttribute(ni, 3, true)); bg.setAttribute('color', new THREE.BufferAttribute(ci, 3, true));
    const m = new THREE.Mesh(bg, lite ? S.bMat1 : S.bMat); m.name = 'buildings'; m.castShadow = !lite; m.receiveShadow = true; own.push(bg); g.add(m);
    if (!lite && lines.length) {
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
      const ln = new THREE.LineSegments(lg, S.lineMat); ln.name = 'roof-edges'; own.push(lg); g.add(ln);
    }
    yield 'bld-mesh';
  }
  // עצים: גודל, סיבוב וגוון — לפי המקום של העץ. עץ שהוסתר (מפרץ חניה) — מטריצה אפס
  const Tr = D.trees, ids = D.treeIds || [], at = new Map();
  const pick = []; for (let j = 0; j < ids.length; j++) if (!lite || hash2(Tr[j * 4], Tr[j * 4 + 1], 0.13) < 0.4) pick.push(j);
  if (pick.length) {
    const crown = new THREE.InstancedMesh(S.crownGeo, S.crownMat, pick.length), trunk = lite ? null : new THREE.InstancedMesh(S.trunkGeo, S.trunkMat, pick.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), Z = new THREE.Matrix4().makeScale(0, 0, 0);
    pick.forEach((j, n) => {
      const x = Tr[j * 4], y = Tr[j * 4 + 1], k = Tr[j * 4 + 2] / 100;
      q.setFromAxisAngle(up, hash2(x, y, 0) * 6.28);
      s.set(k, k * (0.9 + hash2(x, y, 0.37) * 0.25), k); p.set(x / 10, 0, -y / 10);
      m.compose(p, q, s); if (hidden.has(ids[j])) m.copy(Z);
      crown.setMatrixAt(n, m); trunk?.setMatrixAt(n, m);
      crown.setColorAt(n, c.setHex(GREENS[Math.floor(hash2(x, y, 0.71) * GREENS.length)]));
      at.set(ids[j], n);
    });
    crown.computeBoundingSphere(); crown.castShadow = !lite; crown.receiveShadow = true; crown.name = 'tree-crowns'; g.add(crown);
    if (trunk) { trunk.computeBoundingSphere(); trunk.receiveShadow = true; trunk.name = 'tree-trunks'; g.add(trunk); }
    g.userData.trees = { at, crown, trunk };
    yield 'trees';
  }
  // דודי שמש — רק ברמה 0
  const So = D.solar, ns = So.length / 4;
  if (!lite && ns) {
    if (!S.solarGeo) S.solarGeo = solarGeo();
    const im = new THREE.InstancedMesh(S.solarGeo, S.solarMat, ns), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    for (let i = 0; i < ns; i++) { q.setFromAxisAngle(up, So[i * 4 + 3] / 1000); m.compose(p.set(So[i * 4] / 10, So[i * 4 + 2] / 10, -So[i * 4 + 1] / 10), q, one); im.setMatrixAt(i, m); }
    im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = true; im.name = 'solar'; g.add(im);
  }
  g.userData.own = own;
  return g;
}
function solarGeo() {
  const parts = [], add = (geo, hex) => {
    geo = geo.index ? geo.toNonIndexed() : geo; geo.deleteAttribute('uv');
    const n = geo.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(hex);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(geo);
  };
  add(new THREE.CylinderGeometry(0.55, 0.55, 1.8, 6).rotateZ(Math.PI / 2).translate(0, 1.2, -0.45), 0xf7f7f4);
  add(new THREE.BoxGeometry(1.9, 0.1, 1.6).rotateX(0.55).translate(0, 0.48, 0.7), 0x5d6f88);
  add(new THREE.BoxGeometry(1.5, 0.68, 0.06).translate(0, 0.34, -0.45), 0x8f9296);
  add(new THREE.BoxGeometry(1.8, 0.9, 0.05).translate(0, 0.45, 0.05), 0x8f9296);
  return mergeAll(parts);
}

export class TileWorld {
  constructor(group, city, opts = {}) {
    this.group = group; this.city = city; this.dir = city.tileDir; this.opts = opts;
    this.hidden = new Set(); this.job = null; this.inflight = 0; this.budget = 6;
    this.stats = { built: 0, dropped: 0, fetched: 0, maxStepMs: 0 };
    this.tiles = city.tileIndex.tiles.map(t => ({ x: t.x, y: t.y, key: t.x + '_' + t.y, level: 2, want: 2, obj: null, data: null, loading: false, d: 0, vis: false }));
    this.byKey = new Map(this.tiles.map(t => [t.key, t]));
    group.add(baseGround(city));
    // main.js מסתיר עצים לפי המספר שלהם ב-city.json (מפרץ חניה) — scene.getObjectByName('trees').userData.hide
    const tg = new THREE.Group(); tg.name = 'trees'; tg.userData.hide = i => this.hideTree(i); group.add(tg);
    this.frustum = new THREE.Frustum(); this.pv = new THREE.Matrix4(); this.box = new THREE.Box3();
  }
  hideTree(i) {
    this.hidden.add(i);
    const T = this.city.trees, t = this.byKey.get(Math.floor(T[i * 4] / 10 / TILE) + '_' + Math.floor(T[i * 4 + 1] / 10 / TILE)), tr = t?.obj?.userData.trees;
    const n = tr?.at.get(i); if (n == null) return;
    const Z = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const M of [tr.crown, tr.trunk]) if (M) { M.setMatrixAt(n, Z); M.instanceMatrix.needsUpdate = true; }
  }
  // הרמה הרצויה לכל משבצת, לפי המרחק מהמצלמה (עם השהיה בירידת רמה)
  // target: נקודת המבט (controls.target). המרחק של משבצת — הקטן מבין המרחק מהמצלמה והמרחק (על הקרקע) מנקודת המבט,
  // כך שבמבט רחוק ומוטה מה שסביב נקודת המבט נבנה, וגרירה של המפה מרחוק טוענת את מה שנכנס.
  // רמה 0: עד 800 מ' מהמצלמה, וגם — כשהמצלמה קרובה (עד 1,500 מ' מנקודת המבט) — עד 0.8 מהמרחק הזה מנקודת המבט.
  // רמה 1: עד max(3 ק"מ, פי 2.2 מהגובה, פי 1.5 מהמרחק לנקודת המבט). ירידת רמה — רק משבצת אחת אחרי הגבול
  levels(cam, target = this.target) {
    const cx = cam.position.x, h = Math.max(0, cam.position.y), cy = -cam.position.z;
    const tx = target ? target.x : cx, ty = target ? -target.z : cy, D = target ? cam.position.distanceTo(target) : h;
    const far = Math.max(LOD2, 2.2 * h, 1.5 * D), near0 = D < 1500 ? 0.8 * D : 0;
    cam.updateMatrixWorld(); this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.pv);
    for (const t of this.tiles) {
      const x0 = t.x * TILE, y0 = t.y * TILE, rect = (px, py) => Math.hypot(Math.max(x0 - px, 0, px - x0 - TILE), Math.max(y0 - py, 0, py - y0 - TILE));
      const dc = Math.hypot(rect(cx, cy), h), dt = rect(tx, ty);
      const in0 = m => dc < LOD0 + m || dt < near0 + (near0 ? m : 0), in1 = m => dc < far + m || dt < far + m;
      t.d = Math.min(dc, dt);
      let w = in0(0) ? 0 : in1(0) ? 1 : 2;
      const cur = this.job?.t === t ? this.job.level : t.level;
      if (w > cur) w = cur === 0 && in0(TILE) ? 0 : in1(TILE) ? 1 : 2;
      t.want = w;
      this.box.min.set(x0, -5, -(y0 + TILE)); this.box.max.set(x0 + TILE, 60, -y0);
      t.vis = this.frustum.intersectsBox(this.box);
    }
  }
  drop(t) {
    if (t.obj) { this.group.remove(t.obj); for (const g of t.obj.userData.own) g.dispose(); t.obj.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); t.obj = null; this.stats.dropped++; }
    t.level = 2;
  }
  fetchTile(t) {
    t.loading = true; this.inflight++;
    fetch(this.dir + 't/' + t.key + '.json').then(r => { if (!r.ok) throw new Error('tile ' + t.key + ' ' + r.status); return r.json(); })
      .then(j => { t.data = parseCity(j); t.fails = 0; this.stats.fetched++; })
      // תקלה ברשת: מנסים שוב אחרי 2, 4, 8… שניות (עד דקה)
      .catch(e => { console.warn(e); t.fails = (t.fails || 0) + 1; t.retryAt = performance.now() + Math.min(60000, 1000 * 2 ** t.fails); })
      .finally(() => { t.loading = false; this.inflight--; });
  }
  // מה שעוד צריך לעשות (לטעינה: האם הכול מוכן)
  pending() { return this.tiles.some(t => t.want !== t.level && !t.fails) || !!this.job; }
  update(cam, budget = this.budget) {
    this.levels(cam);
    const t0 = performance.now();
    for (const t of this.tiles) if (t.want === 2) { if (t.level !== 2) this.drop(t); if (!t.loading) t.data = null; if (this.job?.t === t) this.job = null; }
    // הורדה: הקרובות קודם, ומה שבמסך לפני מה שמאחור
    const now = performance.now(), need = this.tiles.filter(t => t.want < 2 && t.want !== t.level && !(t.fails && now < t.retryAt)).sort((a, b) => (a.d * (a.vis ? 1 : 3) + a.want * 1e5) - (b.d * (b.vis ? 1 : 3) + b.want * 1e5));
    for (const t of need) { if (this.inflight >= 6) break; if (!t.data && !t.loading) this.fetchTile(t); }
    while (performance.now() - t0 < budget) {
      if (!this.job) {
        const t = need.find(t => t.data && t.want !== t.level);
        if (!t) break;
        this.job = { t, level: t.want, gen: buildTile(t, t.want, this.hidden) };
      }
      const a = performance.now(), r = this.job.gen.next(), ms = performance.now() - a;
      if (ms > this.stats.maxStepMs) this.stats.maxStepMs = ms;
      if (r.done) {
        const { t, level } = this.job; this.job = null;
        this.drop(t); t.obj = r.value; t.level = level; this.group.add(t.obj); this.stats.built++;
        if (t.want === level) t.data = null;          // הנתונים כבר בעיר (city.json); בשינוי רמה — נטענים שוב (ממטמון הדפדפן)
        const i = need.indexOf(t); if (i >= 0) need.splice(i, 1);
      }
    }
  }
  // במסך הטעינה: בונים את כל מה שצריך למבט הראשון, ומשאירים לדפדפן לנשום בין לבין
  async prime(cam, onProgress) {
    for (let k = 0; k < 100000; k++) {
      this.update(cam, 40);
      if (!this.pending() && !this.inflight) return;
      onProgress?.(this.tiles.filter(t => t.level === t.want).length / this.tiles.length);
      await new Promise(r => setTimeout(r, this.inflight && !this.job ? 8 : 0));
    }
  }
  // משולשים בערך (למדידה)
  info() { const lv = [0, 0, 0]; for (const t of this.tiles) lv[t.level]++; return { tiles: this.tiles.length, levels: lv, ...this.stats }; }
}
