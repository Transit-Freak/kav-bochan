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
import {shopfronts} from './shopfronts.js';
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
  const city = { meta: c.meta, stops: c.stops };
  city.buildings = c.buildings.map((b, i) => ({ h: d(b[0]), pts: pairs(b, 1, d), st: c.bstyle?.[i] ?? 0, hp: c.bpop ? d(c.bpop[i]) : d(b[0]), res: c.bres?.[i] ?? 2 }));   // res: 1 מגורים, 2 לא ידוע, 0 לא מגורים
  city.roads = c.roads.map((r, i) => {
    const inf = c.rinfo?.[i];
    return { cls: r[0], w: d(r[1]), pts: pairs(r, 2, d), kind: inf ? inf[0] : (r[0] === 'm' ? 3 : r[0] === 'f' ? 4 : 1), bus: inf ? inf[1] : 0, w0: inf ? d(inf[2]) : d(r[1]), name: c.rname && c.rname[i] >= 0 ? c.rnames[c.rname[i]] : '' };
  });
  city.places = c.places || [];          // מרכזים מסחריים (mall) ואזורי תעשייה (ind): שם, מרכז ורדיוס — tools/build_city.py
  city.areas = c.areas.map(a => ({ kind: a[0], pts: pairs(a, 1, d) }));
  city.patches = (c.patches || []).map(p => pairs(p, 0, d));
  city.trees = c.trees || [];
  city.solar = c.solar || [];
  city.rail = (c.rail || []).map(r => pairs(r, 0, d));
  city.platforms = (c.platforms || []).map(p => pairs(p, 0, d));
  city.railStations = c.rail_stations || [];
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
const ASPH = [0x969799, 0x868789, 0x797d80, 0x6a7076];
const RAIL_BED = 0x857e74, RAIL_STEEL = 0x4f5054, PLATFORM = 0xd9d6cf, PLATFORM_SIDE = 0xa9a59c;
const CASING = 0xe2ddd1, CASING_M = 0xd9d3c6, KERB = 0xb4b1a8, FOOT = 0xf3eee2, TRACK = 0xd3c4a0, MARK = 0xf4f4f0;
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
  group.add(groundMesh(city));
  const detail = opts.streetDetail !== false;
  group.add(...buildingMeshes(city, detail));
  if (detail) streamStreets(group,city,opts);
  else if (city.solar.length) group.add(solarMesh(city.solar));
  if (opts.trees !== false) group.add(trees(city));
  if (city.platforms.length) group.add(platformMesh(city));
  for (const st of city.railStations) group.add(stationSign(st));
  return group;
}

// ---------- הקרקע: כל השכבות השטוחות ברשת אחת, לפי הסדר
// layers: רשימה של { pos: [], col: THREE.Color } — מצוירות בסדר הזה
function groundMesh(city) {
  const [HX, HY] = city.meta.half;
  const layers = [];
  const layer = hex => { const L = { pos: [], col: new THREE.Color(hex) }; layers.push(L); return L; };
  // קרקע: ריבוע גדול
  {
    const L = layer(GROUND), X = HX + 1600, Y = HY + 1600;
    L.pos.push(-X, 0, -Y, -X, 0, Y, X, 0, Y, -X, 0, -Y, X, 0, Y, X, 0, -Y);
  }
  // שטחים לפי הסדר, ובכל סדר — לפי הסוג
  const kinds = Object.keys(AREA_STYLE).sort((a, b) => AREA_STYLE[a][1] - AREA_STYLE[b][1]);
  for (const k of kinds) {
    const L = layer(AREA_STYLE[k][0]);
    for (const a of city.areas) {
      if (a.kind !== k || a.pts.length < 3) continue;
      let tris; try { tris = THREE.ShapeUtils.triangulateShape(a.pts.map(([x, y]) => new THREE.Vector2(x, y)), []); } catch { continue; }
      for (const t of tris) {
        const [p, q, r] = t.map(i => a.pts[i]);
        const ccw = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) > 0;
        for (const v of ccw ? [p, q, r] : [p, r, q]) L.pos.push(v[0], 0, -v[1]);
      }
    }
  }
  // מסילת הרכבת: מצע חצץ כהה ושתי מסילות אפורות (רוחב 1.435 מ'), מתחת לשבילים ולרחובות
  if (city.rail.length) {
    const bed = layer(RAIL_BED), steel = layer(RAIL_STEEL);
    for (const r of city.rail) ribbon(bed.pos, r, 3.4);
    for (const r of city.rail) { const N = miterNormals(r); for (const s of [-0.72, 0.72]) ribbon(steel.pos, r.map((p, i) => [p[0] + N[i][0] * s, p[1] + N[i][1] * s]), 0.16); }
  }
  // Lot aprons sit below paths and road markings. Use the mapped footprint.
  const garden = [layer(0xafb47d),layer(0xbac18c),layer(0xa7b481)], paving=layer(0xc7beaa), base=layer(0xb0a697);
  for (const b of city.buildings) {
    if (b.pts.length < 3) continue;
    const outline=b.pts.concat([b.pts[0]]);
    if (b.res!==0) ribbon(garden[(b.st>>>0)%3].pos,outline,9.2);
    ribbon(paving.pos,outline,b.res===0?6.5:2.6);
    ribbon(base.pos,outline,.64);
  }
  const track = layer(TRACK), foot = layer(FOOT), casM = layer(CASING_M), cas = layer(CASING), kerb = layer(KERB);
  const asph = ASPH.map(c => layer(c)), repairs = ASPH.map(hex => {
    // Use the same aggregate and lighting as the lane. The older, worn
    // perimeter blends into the original asphalt even under a tree shadow.
    const tint = scale => layer(new THREE.Color(hex).multiplyScalar(scale));
    return { edge: tint(.93), fill: [tint(.76), tint(.83)], joint: tint(.63) };
  }), mark = layer(MARK);
  const drive = city.roads.filter(r => r.cls !== 'f');
  for (const r of city.roads) if (r.cls === 'f') ribbon((r.kind === 5 ? track : foot).pos, r.pts, r.w);
  for (const r of drive) {
    const major = r.kind === 3;
    ribbon((major ? casM : cas).pos, r.pts, r.w + (major ? 4.4 : r.kind === 0 && r.w < 6 ? 1.6 : 3.6));
    ribbon(kerb.pos, r.pts, r.w + 0.7);
  }
  // האספלט הנוסף בפניות — בגוון של רחוב מקומי, לפני שאר האספלט (כך שהראשיים מעליו)
  for (const p of city.patches) polyTris(asph[1].pos, p);
  for (const r of drive) ribbon(asph[Math.min(3, r.kind)].pos, r.pts, r.w);
  for (const r of drive) if (r.kind === 3 || r.w >= 9) dashes(mark.pos, r.pts, 0.15);

  // Keep repairs inside the carriageway and away from segment ends.
  for(const r of drive) for(let i=1;i<r.pts.length;i++){
    const [x,y]=r.pts[i-1], [X,Y]=r.pts[i], len=Math.hypot(X-x,Y-y);
    const seed=hash(x-y*3);
    if(len<29 || seed>.32 || r.w<5) continue;
    const u=(X-x)/len,v=(Y-y)/len;
    const pt=(a,d)=>[x+u*a-v*d,y+v*a+u*d];
    const p=len*.46,d=r.w*(seed>.16?.24:-.24);
    const material=repairs[Math.min(3,r.kind)];
    const rand=i=>hash(x+7*y+13*i);
    const length=1.45+rand(1)*2.7, half=.34+rand(2)*.26;
    // Two uneven longitudinal cuts with worn corners. The bitumen joint
    // follows a short section of a real edge rather than a repeated tail.
    const left=[],right=[];
    for(let j=0;j<=6;j++){
      const end=(j===0||j===6),s=p+length*j/6;
      const width=half*(end ? .73 : 1);
      left.push([s+rand(3+j)*.13,d+width-rand(11+j)*.085]);
      right.push([s+rand(20+j)*.13,d-width+rand(29+j)*.085]);
    }
    const outline=left.concat(right.slice().reverse());
    const inner=outline.map(([s,t])=>pt(s,t));
    const worn=outline.map(([s,t],k)=>pt(s+(s-p-length/2)*.056, t+(t-d)*(.1+.16*rand(k+38))));
    polyTris(material.edge.pos,worn);
    polyTris(material.fill[Number(rand(55)>.45)].pos,inner);
    if(rand(56)>.46)ribbon(material.joint.pos,inner.slice(1,5),.024);
  }
  const m = flatMesh(layers);
  m.name = 'ground'; m.receiveShadow = true; m.renderOrder = -10; m.frustumCulled = false;
  return m;
}
// שכבות שטוחות ← רשת אחת (צבע לכל קודקוד), בחומר המשותף של הקרקע
let groundMat = null;
function flatMesh(layers) {
  let n = 0; for (const L of layers) n += L.pos.length;
  const pos = new Float32Array(n), col = new Float32Array(n), uv = new Float32Array(n / 3 * 2);
  let o = 0;
  for (const L of layers) {
    pos.set(L.pos, o);
    for (let i = 0; i < L.pos.length; i += 3) { col[o + i] = L.col.r; col[o + i + 1] = L.col.g; col[o + i + 2] = L.col.b; }
    o += L.pos.length;
  }
  for (let i = 0, j = 0; i < n; i += 3, j += 2) { uv[j] = pos[i] / 14; uv[j + 1] = pos[i + 2] / 14; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const nor = new Float32Array(n); for (let i = 1; i < n; i += 3) nor[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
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
    const span=2*c.h-.44, count=Math.max(2,Math.round(span+.5)), pitch=(span-.5)/(count-1);
    for(let i=0;i<count;i++){
      const b=-c.h+.22+i*pitch;
      quad(mark.pos,p(-w,b),p(w,b),p(w,b+.5),p(-w,b+.5));
    }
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
export function ribbon(out, pts, w, h = 0) {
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
    if (need) disc(out, pts[i][0], pts[i][1], hw, h);
  }
}
function disc(out, x, y, r, h) {
  const N = 10;
  for (let k = 0; k < N; k++) {
    const a0 = k / N * Math.PI * 2, a1 = (k + 1) / N * Math.PI * 2;
    out.push(x, h, -y, x + Math.cos(a1) * r, h, -(y + Math.sin(a1) * r), x + Math.cos(a0) * r, h, -(y + Math.sin(a0) * r));
  }
}
function dashes(out, pts, w) {
  const DASH = 3, GAP = 5;
  let acc = 0;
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
function buildingMeshes(city, detail) {
  const pos = [], uv = [], col = [], lines = [], c = new THREE.Color(), cb = new THREE.Color(), rc = new THREE.Color();
  for (const b of city.buildings) {
    let area2 = 0;
    for (let i = 0, j = b.pts.length - 1; i < b.pts.length; j = i++) area2 += b.pts[j][0] * b.pts[i][1] - b.pts[i][0] * b.pts[j][1];
    const pts = area2 < 0 ? b.pts.slice().reverse() : b.pts, n = pts.length, h = b.h;
    c.setHex(WALLS[(b.st >> 4) % WALLS.length]);
    cb.copy(c).multiplyScalar(0.72);
    const floors = Math.max(1, Math.round(h / 3)), fh = h / floors;
    const align = detail && detailBuilding(b);
    let run = 0;
    for (let i = 0; i < n; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % n];
      const L = Math.hypot(x1 - x0, y1 - y0);
      // Keep the distant window texture behind the corresponding frames.
      const u0 = align ? 0 : run / 3.6, u1 = align ? Math.floor(L / 3.35) : (run + L) / 3.6; run += L;
      const v1 = h / fh;
      const A = [x0, 0, -y0], B = [x1, 0, -y1], C = [x1, h, -y1], D = [x0, h, -y0];
      pos.push(...A, ...B, ...C, ...A, ...C, ...D);
      uv.push(u0, 0, u1, 0, u1, v1, u0, 0, u1, v1, u0, v1);
      for (const k of [0, 0, 1, 0, 1, 1]) { const cc = k ? c : cb; col.push(cc.r, cc.g, cc.b); }
      lines.push(x0, h + 0.03, -y0, x1, h + 0.03, -y1);
    }
    const contour = pts.map(([x, y]) => new THREE.Vector2(x, y));
    let tris = [];
    try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch { }
    rc.setHex(ROOFS[(b.st & 15) % ROOFS.length]);
    for (const t of tris) for (const k of ((pts[t[1]][0] - pts[t[0]][0]) * (pts[t[2]][1] - pts[t[0]][1]) - (pts[t[1]][1] - pts[t[0]][1]) * (pts[t[2]][0] - pts[t[0]][0]) > 0 ? t : [t[0], t[2], t[1]])) {
      const [x, y] = pts[k]; pos.push(x, h, -y); uv.push(0.05, 0.05); col.push(rc.r, rc.g, rc.b);
    }
  }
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
function solarMesh(S, detailed = false) {
  const parts = [], add = (geo, hex) => {
    geo = geo.index ? geo.toNonIndexed() : geo; geo.deleteAttribute('uv');
    const n = geo.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(hex);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); parts.push(geo);
  };
  if (detailed) {
    const steel = 0x596571, silver = 0xbdc4c7;
    const bar = (x,y,z,w,h,d,c) => add(new THREE.BoxGeometry(w,h,d).translate(x,y,z),c);
    const drum = (x,r,len,c) => add(new THREE.CylinderGeometry(r,r,len,24)
      .rotateZ(Math.PI/2).translate(x,1.26,-.56),c);
    drum(0,.455,1.76,0xfaf8ef);
    for (const side of [-1,1]) {
      drum(.88*side,.46,.052,silver);
      drum(.91*side,.412,.025,0xe7e6dd);
      drum(.61*side,.466,.042,steel);
      bar(.61*side,.44,-.56,.07,.88,.075,steel);
      bar(.61*side,.05,-.56,.14,.1,.79,steel);
      bar(.82*side,.49,.12,.06,.98,.06,steel);
      bar(.82*side,.11,1.46,.06,.22,.06,steel);
      bar(.95*side,1.26,-.56,.1,.07,.07,0xa85d39);
      bar(.99*side,.7,-.56,.04,1.1,.04,0xaf693e);
      bar(.99*side,.15,-.18,.04,.04,.79,0xaf693e);
    }
    // Two glazed absorber panels in a single inclined aluminium frame.
    const panel = (x,y,z,w,h,d,c) => add(new THREE.BoxGeometry(w,h,d)
      .translate(x,y,z).rotateX(.55).translate(0,.57,.8),c);
    panel(0,0,0,2,.09,1.64,silver);
    for (const side of [-1,1]) {
      panel(side*.49,.055,0,.91,.025,1.54,0x183544);
      for (let j=-3;j<=3;j++) panel(side*.49+j*.11,.073,0,.018,.012,1.48,0x416576);
    }
  } else {
    add(new THREE.CylinderGeometry(0.55, 0.55, 1.8, 6).rotateZ(Math.PI / 2).translate(0, 1.2, -0.45), 0xf7f7f4);
    add(new THREE.BoxGeometry(1.9, 0.1, 1.6).rotateX(0.55).translate(0, 0.48, 0.7), 0x5d6f88);
    add(new THREE.BoxGeometry(1.5, 0.68, 0.06).translate(0, 0.34, -0.45), 0x8f9296);     // מעמד המכל
    add(new THREE.BoxGeometry(1.8, 0.9, 0.05).translate(0, 0.45, 0.05), 0x8f9296);      // מעמד הקולט (הצד הגבוה)
  }
  const geo = mergeAll(parts);
  const n = S.length / 4;
  const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }), n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    q.setFromAxisAngle(up, S[i * 4 + 3] / 1000);
    m.compose(p.set(S[i * 4] / 10, S[i * 4 + 2] / 10, -S[i * 4 + 1] / 10), q, one);
    im.setMatrixAt(i, m);
  }
  im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = true; im.name = 'solar';
  return im;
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

// A spatial index keeps unopened streets cheap. Build one block per frame.
// The original distant solar mesh stays batched; only nearby entries are hidden.
function streamStreets(group, city, opts) {
  const size=72, tiles=new Map(), active=new Map(), pool=new Map();
  const mobile=!!opts.touch, limit=mobile?6:12, capacity=mobile?15:28;
  const key=(i,j)=>i+','+j;
  function tile(x,y) {
    const i=Math.floor(x/size), j=Math.floor(y/size), id=key(i,j);
    if(!tiles.has(id)) tiles.set(id,{id,x:(i+.5)*size,y:(j+.5)*size,buildings:[],trees:[],solar:[],ids:[]});
    return tiles.get(id);
  }
  for(const b of city.buildings) if(detailBuilding(b)) {
    const p=b.pts;
    tile(p[0][0],p[0][1]).buildings.push(b);
  }
  const free=indexStreetLots(city,tile), pads=[];
  const clear=(x,y,r=0)=>free(x,y,r)&&clear.treeFree(x,y,r);
  clear.treeFree=(x,y,r)=>!pads.some(f=>{
    const a=(x-f.kx)*f.tx+(y-f.ky)*f.ty,d=(x-f.kx)*f.ux+(y-f.ky)*f.uy;
    return a>=-12.5-r&&a<=3.4+r&&d>=-r&&d<=f.depth+r;
  });
  const T=city.trees, S=city.solar;
  if(opts.trees!==false) for(let i=0;i<T.length;i+=4)
    tile(T[i]/10,T[i+1]/10).trees.push(T[i],T[i+1],T[i+2],T[i+3]);
  for(let i=0;i<S.length;i+=4) {
    const t=tile(S[i]/10,S[i+1]/10);
    t.ids.push(i/4); t.solar.push(S[i],S[i+1],S[i+2],S[i+3]);
  }
  const far=S.length?solarMesh(S):null;
  if(far) group.add(far);
  const zero=new THREE.Matrix4().makeScale(0,0,0), matrix=new THREE.Matrix4();
  function show(t,on) {
    const node=pool.get(t.id);
    if(on) { group.add(node); active.set(t.id,t); }
    else { group.remove(node); active.delete(t.id); }
    for(let k=0;k<t.ids.length;k++) {
      if(!on) node.userData.roof.getMatrixAt(k,matrix);
      far.setMatrixAt(t.ids[k],on?zero:matrix);
    }
    if(t.ids.length) far.instanceMatrix.needsUpdate=true;
  }
  if(far) far.computeBoundingSphere();
  let lastX=Infinity,lastY=Infinity,lastH=Infinity,queue=[];
  group.reserveStop=f=>{
    pads.push(f);
    for(const [id,old] of pool){
      const t=tiles.get(id);
      if(Math.abs(t.x-f.kx)>size/2+26||Math.abs(t.y-f.ky)>size/2+26)continue;
      if(active.has(id))show(t,false);
      old.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();o.dispose?.();}});
      pool.delete(id); lastX=Infinity;
    }
  };
  group.updateStreetDetail=(camera,target,darkness=0)=>{
    for (const t of active.values()) {
      const bulbs=pool.get(t.id).userData.bulbs;
      if(bulbs) bulbs.emissiveIntensity=darkness;
      const spill=pool.get(t.id).userData.spill;
      if(spill){spill.visible=darkness>.05;spill.material.opacity=.25*darkness;}
    }
    const h=group.simplify?10000:camera.position.y;
    const focus=h<25?camera.position:target;
    const x=focus.x,y=-focus.z;
    if(Math.abs(lastX-x)+Math.abs(lastY-y)+Math.abs(lastH-h)>8) {
      lastX=x;lastY=y;lastH=h;
      const candidates=[];
      if(h<(mobile?175:265)) {
        for(let i=Math.floor(x/size)-2;i<=Math.floor(x/size)+2;i++)
          for(let j=Math.floor(y/size)-2;j<=Math.floor(y/size)+2;j++) {
            const t=tiles.get(key(i,j));
            if(t) candidates.push(t);
          }
      }
      const distance=t=>Math.hypot(t.x-x,t.y-y)-(active.has(t.id)?10:0);
      const next=candidates.filter(t=>distance(t)<(mobile?110:154)).sort((a,b)=>distance(a)-distance(b)).slice(0,limit);
      for(const t of active.values()) if(!next.includes(t)) show(t,false);
      queue=next.filter(t=>!active.has(t.id));
    }
    if(!queue.length) return;
    const t=queue.shift();
    let node=pool.get(t.id);
    if(node) pool.delete(t.id);
    else {
      node=streetBlock(t,mobile,clear);
      if(t.ids.length) {
        const roof=solarMesh(t.solar,true);
        roof.position.set(-t.x,0,t.y);
        node.userData.roof=roof;
        node.add(roof);
      }
    }
    pool.set(t.id,node);
    show(t,true);
    if(pool.size>capacity) for(const [id,old] of pool) {
      if(active.has(id)) continue;
      old.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();o.dispose?.();}});
      pool.delete(id); break;
    }
  };
}
function detailBuilding(b) {
  return b.pts.length>=3 && b.h>=4 && b.h<=90;
}
function streetBlock(city,mobile,clear) {
  const cx=city.x,cy=city.y;
  const boxes = [], leaves = [], lit = [], lamps = [], signs=[];
  const stone = 0xeee4cf, frame = 0xfaf7eb, metal = 0x475864;
  for (const b of city.buildings) {
    const P = b.pts;
    if (boxes.length > (mobile ? 1700 : 4800)) break;
    let area = 0;
    for (let i=0; i<P.length; i++) {
      const a=P[i], z=P[(i+1)%P.length];
      area += a[0]*z[1]-a[1]*z[0];
    }
    const ring = area < 0 ? P.slice().reverse() : P;
    const floors = Math.max(1, Math.round(b.h/3)), floor = b.h/floors;
    const tint = [0xc6b393,0xb3b5ac,0xd4b18c,0xbab1a7][b.st & 3];
    for (let i=0; i<ring.length; i++) {
      const [x,y]=ring[i], [X,Y]=ring[(i+1)%ring.length];
      const len=Math.hypot(X-x,Y-y);
      if (len < 1) continue;
      const u=(X-x)/len, v=(Y-y)/len, angle=Math.atan2(v,u);
      // Positive depth projects out of the counterclockwise footprint.
      function box(s,h,d,w,a,t,color,list=boxes) {
        list.push([x+u*s+v*d,h,-y-v*s+u*d,w,a,t,angle,color]);
      }
      box(len/2,b.h+.16,-.075,len,.32,.18,stone);
      box(len/2,b.h-.12,.04,len,.19,.17,tint);
      box(len/2,.28,.04,len,.56,.12,tint);
      const bays=Math.floor(len/3.35);
      if(len>80) continue;
      if (!bays) continue;
      for (let j=0; j<bays; j++) {
        const s=(j+.5)*len/bays;
        // A shallow panel masks the old painted sill at close range.
        box(s,b.h/2,.015,len/bays-.015,b.h,.04, WALLS[(b.st >> 4) % WALLS.length]);
        const balcony=b.res!==0 && bays>=3 && j%3===1 && floors>=3;
        for (let f=0; f<floors; f++) {
          const base=f*floor, seed=hash(x*17+y*31+j*7+f);
          if (b.res===0 && !f && bays>=2) {
            const width=len/bays;
            box(s,1.28,.1,width-.1,2.5,.18,metal);
            box(s,1.32,.21,width-.29,2.14,.06,0x435f6c,seed>.44?lit:boxes);
            box(s,1.8,.27,width-.29,.065,.04,frame);
            box(s,1.32,.27,.07,2.14,.04,metal);
            box(s,2.56,.34,width-.04,.16,.81,[0x347779,0x97513e,0x324868][b.st%3]);
            if(j%3===0&&floor>=2.7&&signs.length<(mobile?12:28)){
              const span=Math.min(3.28,width-.15);
              box(s,2.31,.754,span+.06,.64,.103,metal);
              signs.push([x+u*s+v*.81-cx,2.31,-y-v*s+u*.81+cy,span,angle,Math.floor(seed*8)]);
            }
            continue;
          }
          const door=(!f && j===0 && bays>=2) || (balcony && f>0);
          const h=door?2.21:1.33, mid=base+2.32-h/2;
          const w=door?1.94:1.57;
          box(s,mid,.075,w+.18,h+.17,.16,frame);
          const panes=seed>.31 && seed<.69 && f>0 ? lit : boxes;
          box(s,mid,.17,w,h,.045,seed<.38?0x354853:0x557483,panes);
          box(s,mid+h*.32,.195,w-.06,h*.33,.012,seed<.38?0x617882:0x8ca7ad,panes);
          box(s,mid-h/2-.055,.17,w+.24,.085,.39,stone);
          box(s,mid,.21,.06,h,.045,frame);
          box(s,base+2.42,.19,w+.28,.14,.4,tint);
          if (!door && seed>.48) {
            const drop=.25+seed*.68;
            box(s,base+2.32-drop/2,.245,w,drop,.075,0xdad8cc);
            if(!mobile) for (let k=.12;k<drop;k+=.12) box(s,base+2.32-k,.286,w,.019,.014,0x968f83);
          }
          if (balcony && f>0) {
            box(s,base,.56,2.96,.19,1.26,stone);
            box(s,base+.51,1.15,2.94,.83,.08,0x879fa0);
            box(s,base+.99,1.15,3,.075,.085,metal);
            for (const side of [-1,1]) {
              box(s+side*1.43,base+.51,.59,.09,.95,1.14,stone);
              box(s+side*1.43,base+.99,.59,.11,.075,1.2,metal);
            }
            if(seed>.4) {
              box(s-.7,base+1.08,1.1,.77,.17,.24,0xb36a49);
              box(s-.7,base+1.24,1.1,.84,.21,.32,0x578348,leaves);
              if(!mobile) box(s-.58,base+1.36,1.1,.28,.09,.12,0xce5279,leaves);
            } else if(seed<.18) {
              box(s,base+1.74,.93,2.83,.02,.02,metal);
              for(let n=0;n<4;n++) box(s-.99+n*.63,base+1.43,.93,.51,.62,.035,
                [0xeee9db,0x6882a4,0xbb665d,0xd8c4ae][(n+f)%4]);
            }
            if(!mobile && f===floors-1 && seed>.62) {
              for(let k=-3;k<=3;k++) box(s+.44*k,base+2.52,.69,.14,.1,1.34,0x89634b);
              box(s,base+2.43,1.24,2.96,.12,.1,0x75513e);
            }
          } else if (!door && seed<.31) {
            box(s+.43,base+.55,.25,.85,.49,.39,0xe1ded3);
            for(let k=0;k<4;k++) box(s+.43,base+.42+k*.085,.46,.62,.035,.04,0x839092);
          }
        }
      }
    }
  }
  for (let i=0; i<city.trees.length; i+=4) {
    const x=city.trees[i]/10, y=city.trees[i+1]/10, k=city.trees[i+2]/100;
    if (leaves.length >= (mobile?140:480)) break;
    if (!clear.treeFree(x,y,3.8*k)) continue;
    for (let j=0;j<(mobile?3:6);j++) {
      const a=j*2.4+i, r=k*(1.4+hash(a)*.6);
      leaves.push([x+Math.cos(a)*r,k*(4.6+hash(a+1)*2),-y+Math.sin(a)*r,
        1.75*k,1.65*k,1.8*k,a,[0x557e45,0x72984c,0x87a75c][j%3]]);
    }
  }
  dressStreet(city.lots||[],clear,boxes,leaves,lit,lamps,mobile);
  const near=new THREE.Group();
  near.name='street-block';
  shopfronts(near,signs);
  near.position.set(cx,0,-cy);
  const transform=new THREE.Object3D(), color=new THREE.Color();
  function batch(data,geometry) {
    if (!data.length) return;
    const mesh=new THREE.InstancedMesh(geometry,new THREE.MeshLambertMaterial(),data.length);
    if (data===lit) {
      mesh.material.emissive.setHex(0xffc775);
      mesh.material.emissiveIntensity=0;
      near.userData.bulbs=mesh.material;
    }
    data.forEach(([x,y,z,w,h,d,a,c],i)=>{
      transform.position.set(x-cx,y,z+cy);
      transform.rotation.y=a;
      transform.scale.set(w,h,d);
      transform.updateMatrix();
      mesh.setMatrixAt(i,transform.matrix);
      mesh.setColorAt(i,color.setHex(c));
    });
    mesh.castShadow=!mobile && data!==lit;
    mesh.receiveShadow=true;
    mesh.computeBoundingSphere();
    near.add(mesh);
  }
  batch(boxes,new THREE.BoxGeometry());
  batch(lit,new THREE.BoxGeometry());
  batch(leaves,new THREE.IcosahedronGeometry(1,mobile?0:1));
  if(lamps.length && !mobile) {
    // Soft baked light cones on pavement, no extra shadow maps.
    const geo=new THREE.CircleGeometry(4.35,20).rotateX(-Math.PI/2);
    const colors=new Float32Array(geo.attributes.position.count*3);
    colors.set([1,.77,.38]);
    geo.setAttribute('color',new THREE.BufferAttribute(colors,3));
    const spill=new THREE.InstancedMesh(geo,new THREE.MeshBasicMaterial({
      transparent:true,depthWrite:false,vertexColors:true,blending:THREE.AdditiveBlending
    }),lamps.length);
    lamps.forEach(([x,y],i)=>spill.setMatrixAt(i,new THREE.Matrix4().makeTranslation(x-cx,.028,cy-y)));
    spill.visible=false;
    near.userData.spill=spill;
    near.add(spill);
  }
  return near;
}

// Decorative streetscape. Geometry is visual only and never enters RoadGraph.
// Broad phase: index nearby obstructions once. Narrow phase runs on tile load.
function indexStreetLots(city,tile) {
  const cells=new Map(), stride=24;
  function mark(x,y,X,Y,r,item) {
    for(let i=Math.floor((Math.min(x,X)-r)/stride);i<=Math.floor((Math.max(x,X)+r)/stride);i++)
      for(let j=Math.floor((Math.min(y,Y)-r)/stride);j<=Math.floor((Math.max(y,Y)+r)/stride);j++){
        const k=i+','+j;
        if(!cells.has(k)) cells.set(k,[]);
        cells.get(k).push(item);
      }
  }
  function obstacle(pts) {
    if(!pts.length) return;
    let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity;
    for(const [a,b] of pts){x=Math.min(x,a);y=Math.min(y,b);X=Math.max(X,a);Y=Math.max(Y,b);}
    mark(x,y,X,Y,4,{pts});
  }
  for(const b of city.buildings) obstacle(b.pts);
  for(const a of city.areas) if(['water','pitch','busst','play','cemetery'].includes(a.kind)) obstacle(a.pts);
  for(const s of city.stops) mark(s.x,s.y,s.x,s.y,18,{x:s.x,y:s.y,r:14});
  for(let i=0;i<city.trees.length;i+=4) {
    const x=city.trees[i]/10,y=city.trees[i+1]/10;
    mark(x,y,x,y,5,{x,y,r:.8});
  }
  for(const rail of city.rail) for(let i=1;i<rail.length;i++) {
    const [x,y]=rail[i-1], [X,Y]=rail[i], len=Math.hypot(X-x,Y-y);
    if(len>.1) mark(x,y,X,Y,6,{x,y,len,u:(X-x)/len,v:(Y-y)/len,r:3});
  }
  const reservations=new Map();
  for(const road of city.roads) {
    for(let i=1;i<road.pts.length;i++){
      const [x,y]=road.pts[i-1],[X,Y]=road.pts[i];
      const len=Math.hypot(X-x,Y-y);
      if(len<.1) continue;
      const u=(X-x)/len,v=(Y-y)/len,r=road.w/2;
      mark(x,y,X,Y,r+6,{x,y,u,v,len,r:r+(road.cls==='f' ? .25 : 1.6)});
      if(road.cls==='f'||road.kind<1||len<11||r<2.6) continue;
      for(let d=5.5,j=0;d<=len-5.5;d+=7.2,j++) for(const side of [-1,1]){
        const a=x+d*u-side*v*(r+3.45),b=y+d*v+side*u*(r+3.45);
        // Reserve across block boundaries as well as within a single block.
        const ix=Math.floor(a/8),iy=Math.floor(b/8);
        let conflict=false;
        for(let k=ix-1;k<=ix+1;k++) for(let l=iy-1;l<=iy+1;l++) {
          const list=reservations.get(k+','+l);
          if(list?.some(([p,q])=>(a-p)**2+(b-q)**2<50)) conflict=true;
        }
        if(conflict) continue;
        const zone=ix+','+iy;
        if(!reservations.has(zone)) reservations.set(zone,[]);
        reservations.get(zone).push([a,b]);
        const block=tile(a,b);
        (block.lots??=[]).push({x:a,y:b,u:side*u,v:side*v,j,seed:hash(a*13+b*7)});
      }
    }
  }
  return (x,y,margin)=>{
    const nearby=cells.get(Math.floor(x/stride)+','+Math.floor(y/stride))||[];
    for(const item of nearby) {
      if(item.pts) {
        let inside=false;
        const P=item.pts;
        for(let i=0,j=P.length-1;i<P.length;j=i++){
          const [a,b]=P[i],[c,d]=P[j];
          if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a) inside=!inside;
          const dx=c-a,dy=d-b;
          const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
          if((x-a-t*dx)**2+(y-b-t*dy)**2<margin*margin) return false;
        }
        if(inside) return false;
      } else {
        let dx=x-item.x,dy=y-item.y;
        if(item.len){
          const d=Math.max(0,Math.min(item.len,dx*item.u+dy*item.v));
          dx-=d*item.u;dy-=d*item.v;
        }
        if(dx*dx+dy*dy<(item.r+margin)**2) return false;
      }
    }
    return true;
  };
}

function dressStreet(lots,clear,boxes,leaves,lit,lamps,mobile) {
  const steel=0x53616a, ivory=0xf2efe2, glass=0x263b46;
  const paint=[0xe6e5db,0xb7babe,0x425268,0x963e36,0xedece7,0x426379,0x383d42];

  for(const {x,y,u,v,j,seed} of lots) {
    if(![-2.8,-1.4,0,1.4,2.8].every(s=>clear(x+u*s,y+v*s,1.26))) continue;

    const a=Math.atan2(v,u);
    function part(s,d,h,w,depth,height,color,batch=boxes) {
      batch.push([x+u*s-v*d,h,-y-v*s-u*d,w,height,depth,a,color]);
    }
    if(j%4===1 && clear(x-2.5*u+1.12*v,y-2.5*v-1.12*u,.24)) {
      part(-2.5,-1.12,.4,.31,.31,.8,steel);
      part(-2.5,-1.12,3.36,.135,.135,6.72,steel);
      part(-2.5,-2.05,6.7,.11,1.95,.115,steel);
      part(-2.5,-3,6.68,.42,.97,.14,steel);
      part(-2.5,-3,6.59,.35,.86,.06,ivory,lit);
      lamps.push([x-2.5*u+3.1*v,y-2.5*v-3.1*u]);
    }
    if(seed<.09) {
      part(0,0,.06,6.4,2.36,.12,0xc4bdab);
      for(const k of [-1,0,1]){
        part(k*1.32,0,.66,1.11,.94,1.08,[0x30745c,0x3976a2,0xd38132][k+1]);
        part(k*1.32,0,1.24,1.18,1.02,.12,steel);
        part(k*1.32,-.48,.96,.68,.03,.14,0x232829);
        part(k*1.32,-.48,.61,.34,.03,.25,ivory);
      }
    } else if(seed<.46) {
      // Parallel off-road parking pad with a static compact saloon.
      part(0,0,.025,6.65,2.66,.05,0x999895);
      for(const s of [-3,3]) part(s,0,.06,.1,2.52,.024,ivory);
      const color=paint[Math.floor(seed*100)%paint.length];
      part(0,0,.26,3.97,1.64,.29,0x34393b);
      part(0,0,.64,4.27,1.8,.58,color);
      part(-.18,0,1.09,2.64,1.67,.42,glass);
      part(-.2,0,1.32,2.03,1.56,.18,color);
      part(-.2,0,1.14,.13,1.71,.44,steel);
      for(const sign of [-1,1]) {
        part(2.15,sign*.62,.72,.045,.44,.16,ivory);
        part(-2.15,sign*.62,.72,.045,.44,.18,0xb7281c);
        for(const side of [-1,1]){
          part(side*1.36,sign*.82,.34,.61,.24,.61,0x25282c);
          if(!mobile) part(side*1.36,sign*.95,.34,.36,.05,.36,0xa7adb0);
        }
        part(sign*2.15,0,.52,.05,.5,.12,0xf6bf22);
      }
    } else {
      part(0,0,.07,6.75,2.55,.14,0xc6bca8);
      part(0,0,.16,6.53,2.34,.08,seed>.72?0x879963:0x9fa967);
      for(let k=0;k<5;k++) {
        const n=hash(x+y+k);
        part(k*1.2-2.4,.32,.55+n*.14,.83,.74,.58+n*.22,
          [0x496d3c,0x658549,0x708e52][k%3],leaves);
      }
      if(seed>.71){
        part(0,0,1.87,.25,.25,3.55,0x75604a);
        for(let k=0;k<5;k++) part(1.1*Math.sin(k*1.26),Math.cos(k*1.26),3.8+hash(x+k),
          1.44,1.4,1.68,[0x567734,0x728c44,0x89a350][k%3],leaves);
      }
    }
  }
}
