// התצוגה של האוטובוסים והאנשים. נכסים מ-assets/*.glb (ייצוא מ-Blender); אם חסרים — דגמים פשוטים (placeholder)
import * as THREE from 'three';
import {poseEyes,eyeAnimation} from './crowdEyes.js';
import {fabricFunctions,fabricFinish} from './fabric.js';
import {shapeHead,varyPortrait,fibreField,loadFibres} from './groom.js';
import {scarfGeo,accessoryMaterial,fitKippah,kippahGeo,fitHeadgear,headphonesGeo,visorGeo} from './headwrap.js';
import {levelWalk,preparePortrait,updatePortrait,faceUV,fitCheeks} from './portraits.js';
import { REAR_Z, DOOR_Z, PIVOT, chairStart, chairPose, hasBay } from './access.js';
import { installRamp, hingePose } from './manualRamp.js';
import {bodyOffset,seatMaterial} from './seatMotion.js';
import { cabinMotion,glance,cabinPassengers } from './passengerView.js';
import { chairCandidate, wheelchairEnabled } from './access.js';
import { walkSample } from './walkround.js';
import { makeHelper, poseHelper } from './assist.js';
import { BAY, installBay } from './bay.js';
import { finishCabin, deckUV, deckTexture } from './cabin.js';
import { keep } from './texkeep.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { labelSprite } from './lines.js';
import { ROLE } from './ops.js';
import { BUS, parkAxles } from './sim.js';
import { TYPES } from './fleet.js';
import { useBitmapTextures } from './texfix.js';
import { addCab, turn } from './driver.js';
import { stopFrame, frameV, frameAD, BENCH, CURB_HEIGHT, KERB_TOP, platformHeight } from './stops.js';
import { buildSitter, PHONE } from './sitting.js';
import { SIT_PRESETS } from './sitpresets.js';
import { addStraps, swayStraps } from './straps.js';
import { buildCoach, coachClone, coachTick, monitorDisplay, monitorData, coachSeating } from './coach.js';
import { buildEMini, eminiClone } from './emini.js';
import { addCitySigns, cityClone, cityDisplays, cityData, EMINI_SIGNS } from './citysigns.js';
import { applyFingers, poseFingers, legacyBone, fingerPoint, thumbPoint, fingerDirs, handInfo, FINGERS } from './fingers.js';
// The unfinished rider is a development-only asset. A regular driver
// walkround and the installed bay do not depend on the rider model.
const { FOOT, newChair, placeChair, chairFrame, lapHeight } =
  wheelchairEnabled ? await import('./wheelchair.js') : {};

// כריעה: הצד של הדלתות יורד (סיבוב קטן סביב הציר האורכי, הצד השני ‎x = far‏ נשאר). bus.kneel — 0..1 (כפתור במבט נהג)
export const KNEEL = { th: 0.0304, far: 1.25 };
// Ease just the visible travel. Opening times and passenger release
// remain tied to the simulation, with independent front and middle doors.
const travel = x => THREE.MathUtils.smoothstep(x,0,1);
export const kneelDrop = (k, x) => travel(k) * KNEEL.th * (KNEEL.far - x);

// גובה אמיתי לכל דמות (13.11): [הגובה של הדגם כמו שיוצא מ-Blender, הגובה הרצוי], במטרים, מכף הרגל עד קודקוד הראש.
// הדגמים יצאו בגבהים לא אמיתיים (צעיר של 1.97 מ', אישה של 1.50) — מתקנים במקום אחד, בטעינה: קנה המידה של השלד.
// (גבר כ-1.76, אישה כ-1.62, נער כ-1.57, מבוגרת כ-1.58; גיוון של כמה ס"מ). תנוחות הישיבה שחושבו מראש (sitpresets.js)
// חושבו עם הגבהים האלה — אחרי שינוי כאן צריך לחשב אותן מחדש (‎?nopresets, וההוראות ב-sitpresets.js)
const HEIGHT = { person_0: [1.808, 1.76], person_1: [1.595, 1.62], person_2: [1.966, 1.80], person_3: [1.548, 1.58], person_4: [1.731, 1.74], person_5: [1.505, 1.58], person_6: [1.505, 1.57], person_7: [1.705, 1.65], person_8: [1.708, 1.72] };
const NO_PRESETS = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nopresets');   // ?nopresets — לחשב את תנוחות הישיבה מחדש (לעדכון sitpresets.js)
const passengerSeconds={value:0};
function fitHeight(g) {
  levelWalk(g);
  preparePortrait(g.scene,g.userData.file);
  shapeHead(g.scene,g.userData.file);
  if(/person_[0-8]$/.test(g.userData.file||''))g.scene.traverse(o=>{
    if(o.isMesh && /brow/i.test(o.material.name))o.material.userData.atlasBrow=true;
  });
  // Adjust the bind pose once, so animated walkers also have relaxed brows.
  g.scene.traverse(o=>{
    if(!o.isSkinnedMesh || !/brow/i.test(o.material.name))return;
    const geo=o.geometry, p=geo.attributes.position;
    if(geo.userData.browFit)return;
    geo.computeBoundingBox();
    const span=geo.boundingBox.max.x-geo.boundingBox.min.x;
    if(span<.065||span>.16)return;
    for(let i=0;i<p.count;i++){
      const inner=1-THREE.MathUtils.smoothstep(Math.abs(p.getX(i))/span,.09,.46);
      p.setY(i,p.getY(i)+.005*inner);
      p.setZ(i,p.getZ(i)+.0009);
    }
    p.needsUpdate=true;
    geo.computeBoundingBox();geo.computeBoundingSphere();
    geo.userData.browFit=true;
  });
  const h = HEIGHT[(g.userData.file || '').replace(/^.*\//, '')]; if (!h) return;
  const k = h[1] / h[0], rig = g.scene.children.find(c => c.getObjectByName && c.getObjectByName('Hips')) || g.scene.children[0]; if (!rig) return;
  rig.scale.multiplyScalar(k); g.scene.updateMatrixWorld(true); g.userData.fit = k;
}
const VARIANT_TYPES = ['mini', 'artic', 'elec'];
export async function loadAssets(base) {
  const loader = useBitmapTextures(new GLTFLoader());
  const get = url => new Promise(res => loader.load(url, g => res(g), undefined, () => res(null)));
  // .glb, ואם אין — אותו דגם כקובץ JSON (.gltf.json), למקומות שלא מגישים קבצי glb
  // דגם בתוך קובץ JSON (base64) — מפענחים כאן, בלי כתובות data: שנחסמות בתצוגה הפרטית בטלפון
  const parse = buf => new Promise(res => loader.parse(buf, base, g => res(g), () => res(null)));
  const fromJson = async n => { try { const r = await fetch(base + n + '.glb64.json'); if (!r.ok) return null;
    const b = atob((await r.json()).glb), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return await parse(u.buffer); } catch (e) { return null; } };
  const one = async n => (await get(base + n + '.glb')) || fromJson(n);
  // האנשים: כמה דגמים שונים (assets/people/people.json), ואם אין — האדם היחיד הישן
  const loadPeople = async () => {
    let names = [];
    try { const r = await fetch(base + 'people/people.json'); if (r.ok) names = (await r.json()).map(n => 'people/' + n.replace(/\.glb$/, '')); } catch (e) { }
    const list = (await Promise.all(names.map(async n => { const g = await one(n); if (g) { g.userData.file = n; fitHeight(g); } return g; }))).filter(Boolean);
    if (!list.length) { const p = await one('person'); if (p) list.push(p); }
    return list;
  };
  // דגם לכל סוג רכב (assets/bus_variants.md). סוג שהדגם שלו לא נטען — מוצג בדגם הרגיל עם גג צבוע
  const [bus, people, ...vs] = await Promise.all([one('bus'), loadPeople(), ...VARIANT_TYPES.map(t => one('bus_' + t))]);
  const busVariants = {}; VARIANT_TYPES.forEach((t, i) => { if (vs[i]) busVariants[t] = vs[i]; });
  return { bus, busVariants, people, person: people[0] || null };
}

// ---------- מיקום האוטובוס על הקו: s = מקום הדלת הקדמית; סרן קדמי 1.8 מ' מאחוריה, סרן אחורי 7.75 מ'
const FRONT_AXLE = 1.8, REAR_AXLE = 7.75, REAR_TO_CENTER = 2.6;
// מיניבוס: הסרן האחורי ב-z = -0.015. מפרקי: המפרק ב-z = -4.1 והסרן השלישי ב-z = -8.38 (מרחק מחזית המסלול, כמו REAR_AXLE)
const MINI_REAR = 0.015, ARTIC_JOINT = 5.15 + 4.1, ARTIC_REAR = 5.15 + 8.38;
function atExt(poly, s, out) {
  if (s >= 0 && s <= poly.length) return poly.at(s, out);
  const P = poly.pts, n = P.length;
  const [a, b] = s < 0 ? [P[0], P[1]] : [P[n - 2], P[n - 1]];
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  const base = s < 0 ? P[0] : P[n - 1], d = s < 0 ? s : s - poly.length;
  out[0] = base[0] + dx / L * d; out[1] = base[1] + dy / L * d; return out;
}
// rear — כמה הסרן האחורי מאחורי מרכז הדגם (מיניבוס: הסרן כמעט במרכז הדגם, כי החזית של כל הדגמים באותו מקום)
export function busPose(poly, s, rear = REAR_TO_CENTER) {
  const f = atExt(poly, s - FRONT_AXLE, [0, 0]), r = atExt(poly, s - REAR_AXLE + REAR_TO_CENTER - rear, [0, 0]);
  const dx = f[0] - r[0], dy = f[1] - r[1], L = Math.hypot(dx, dy) || 1;
  return { x: r[0] + dx / L * rear, y: r[1] + dy / L * rear, yaw: Math.atan2(dx / L, -dy / L), dir: [dx / L, dy / L] };
}

// חונה במסוף (sim.js, park): כמו busPose, מהסרנים שמוזזים לצד (parkAxles)
export function parkPose(P) {
  const [fx, fy, rx, ry] = parkAxles(P), dx = fx - rx, dy = fy - ry, L = Math.hypot(dx, dy) || 1;
  return { x: rx + dx / L * REAR_TO_CENTER, y: ry + dy / L * REAR_TO_CENTER, yaw: Math.atan2(dx / L, -dy / L), dir: [dx / L, dy / L] };
}

// עקיפה של אוטובוס חונה: אם הוא קרוב מדי לצד (פחות מ-2.9 מ' בין המרכזים), זזים הצידה ממנו בהדרגה —
// מלא לאורך האוטובוס החונה, ומתחילים 14 מ' לפניו. רק בתצוגה (הסימולציה לא משתנה)
export function passShift(p, parked) {
  let sh = 0;
  for (const { q } of parked) {
    if (p.dir[0] * q.dir[0] + p.dir[1] * q.dir[1] < 0.5) continue;              // נוסע בכיוון השני — בנתיב השני
    const dx = q.x - p.x, dy = q.y - p.y, al = dx * p.dir[0] + dy * p.dir[1], lat = dx * -p.dir[1] + dy * p.dir[0];   // lat > 0 — משמאל
    if (Math.abs(al) > 14 || Math.abs(lat) > 2.9) continue;
    const need = (2.9 - Math.abs(lat)) * Math.min(1, (14 - Math.abs(al)) / 8) * -Math.sign(lat || -1);
    if (Math.abs(need) > Math.abs(sh)) sh = need;
  }
  if (sh) { p.x += -p.dir[1] * sh; p.y += p.dir[0] * sh; }
}

// ---------- אוטובוס פשוט (אם bus.glb לא נטען)
function placeholderBus() {
  const g = new THREE.Group();
  const white = new THREE.MeshLambertMaterial({ color: 0xf2f4f6 }), dark = new THREE.MeshLambertMaterial({ color: 0x1f2937 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.55, 2.85, 12), white); body.position.y = 0.3 + 1.425; g.add(body);
  const win = new THREE.Mesh(new THREE.BoxGeometry(2.58, 1.2, 10.6), dark); win.position.set(0, 1.9, -0.3); g.add(win);
  const wind = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.5, 0.05), dark); wind.position.set(0, 1.8, 6.01); g.add(wind);
  for (const z of [3.35, -2.6]) for (const x of [-1.15, 1.15]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 14).rotateZ(Math.PI / 2), dark); w.position.set(x, 0.5, z); g.add(w);
  }
  const glass = new THREE.MeshLambertMaterial({ color: 0x334155 });
  for (const [nm, zc] of [['Front', 5.15], ['Mid', 0.025]]) for (const k of [0, 1]) {
    const e = new THREE.Group(); e.name = `Door_${nm}${k}`; e.position.set(-1.245, 1.54, zc + (k ? -0.31 : 0.31));
    e.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.38, 0.58), glass)); g.add(e);
  }
  for (const [nm, zc] of [['Front', 5.15], ['Mid', 0.025]]) { const a = new THREE.Object3D(); a.name = `Anchor_Door${nm}`; a.position.set(-1.875, 0, zc); g.add(a); }
  return g;
}

// החומרים של האוטובוס כמו ב-Blender (פח כסוף מתכתי, זכוכית כהה מבריקה). ההחזרות באות ממפת סביבה
// (RoomEnvironment, ב-main.js) — בהירה יותר מהרחוב של הרינדור, לכן בזכוכית ובשחור המבריק ההחזרה חלשה יותר,
// אחרת החלונות נראים אפורים
const BUS_ENV = { M_Glass: 0.38, M_GlossBlack: 0.44, M_Plexi: 0.44, M_Silver: 1.15, M_RoofWhite: 0.8 };
// Each replacement pane and each exported mesh has its own local origin.
// Convert a single cabin envelope into that mesh's frame before comparing
// the camera with it. A material-wide union of local bounds mixes frames.
function glassInside(root) {
  root.updateMatrixWorld(true);
  const panes=[], cabin=new THREE.Box3();
  root.traverse(o=>{
    if(!o.isMesh||o.material?.name!=='M_Glass')return;
    o.geometry.computeBoundingBox();
    cabin.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
    panes.push(o);
  });
  if(!panes.length)return;
  cabin.min.y=Math.min(cabin.min.y,.35);
  for(const o of panes){
    const m=o.material=o.material.clone();
    const box=cabin.clone().applyMatrix4(o.matrixWorld.clone().invert());
    const lo=box.min,hi=box.max;
    m.transparent=true;m.depthWrite=false;
    // Two transparent surfaces per pane. Keep the street visible under
    // both daylight and night lighting without brightening the outside.
    m.onBeforeCompile=sh=>{
      sh.uniforms.gLo={value:lo};sh.uniforms.gHi={value:hi};
      sh.vertexShader='uniform vec3 gLo; uniform vec3 gHi; varying float vIn;\n'+sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 cl = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
          vec3 inset = min(cl-gLo,gHi-cl);
          vIn = smoothstep(-0.08,0.09,min(inset.x,min(inset.y,inset.z))); }`);
      sh.fragmentShader='varying float vIn;\n'+sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.41,0.50,0.58), 0.38*vIn);
        gl_FragColor.a = mix(gl_FragColor.a,0.065,vIn);`);
    };
    m.customProgramCacheKey=()=>'cabinGlass2';
  }
}
function tuneBusMaterials(root, env,lit) {
  glassInside(root);
  root.traverse(o => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if(m?.name==='M_CeilPerf'&&m.emissiveMap)lit.add(m);
      if (!m || m.userData.tuned || !m.isMeshStandardMaterial) continue; m.userData.tuned = true;
      if (env) { m.envMap = env; m.envMapIntensity = BUS_ENV[m.name] ?? 0.7; }
      if (m.name === 'M_Glass' && m.clearcoat !== undefined) m.clearcoat = 0.3;
      m.needsUpdate = true;
    }
  });
}

// Map the vinyl and riser trim in bus coordinates. Stripes are [x, z0, z1].
const AISLE_HALF = .36;
function busFloor(root,stripes=[]){
  root.updateMatrixWorld(true);
  const inv=root.matrixWorld.clone().invert(),M=new THREE.Matrix4();
  let top=-Infinity;
  root.traverse(o=>{
    const m=o.material;
    if(!o.isMesh||m?.name!=='M_Vinyl'||!m.isMeshStandardMaterial)return;
    top=Math.max(top,deckUV(o.geometry,M.multiplyMatrices(inv,o.matrixWorld)));
    if(m.userData.vinyl)return;
    m.userData.vinyl=true;
    m.map=deckTexture();m.color.setHex(0xffffff);m.roughness=.82;m.metalness=0;
    m.needsUpdate=true;
  });
  if (!isFinite(top) || !stripes.length) return;
  const al = new THREE.MeshStandardMaterial({ name: 'M_FloorNosing', color: 0xb9bdc3, metalness: 0.7, roughness: 0.35 }), ye = new THREE.MeshStandardMaterial({ name: 'M_FloorStripe', color: 0xf0c000, roughness: 0.6 });
  const ga = [], gy = [];
  for (const [x, z0, z1] of stripes) { const s = Math.sign(x), L = z1 - z0, zc = (z0 + z1) / 2;
    ga.push(new THREE.BoxGeometry(0.025, 0.006, L).translate(x + s * 0.0125, top + 0.003, zc));
    gy.push(new THREE.BoxGeometry(0.018, 0.0065, L).translate(x - s * 0.009, top + 0.003, zc)); }
  const a = new THREE.Mesh(mergeGeometries(ga), al), y = new THREE.Mesh(mergeGeometries(gy), ye); a.name = 'FloorNosing'; y.name = 'FloorStripe'; root.add(a, y);
}
// כפתורי "עצור" בעמוד שיש עליו מכשיר תיקוף (M_Val*) — בדגם הם בתוך המכשיר. מורידים אותם מתחת למכשיר
function stopBelowValidators(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), q = new THREE.Vector3(), vals = [], btns = [];
  root.traverse(o => { const m = o.isMesh && [].concat(o.material)[0]; if (!m) return;
    if (/^M_Val/.test(m.name)) vals.push(o); else if (m.name === 'M_StopBtn' || m.name === 'M_StopFace') btns.push(o); });
  const boxes = [];
  for (const o of vals) { const P = o.geometry.attributes.position, M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < P.count; i++) { q.fromBufferAttribute(P, i).applyMatrix4(M);
      let b = boxes.find(b => Math.abs(b.z0 - q.z) < 0.4 && Math.abs(b.x0 - q.x) < 0.4);
      if (!b) boxes.push(b = { x0: q.x, z0: q.z, box: new THREE.Box3() }); b.box.expandByPoint(q); } }
  if (!boxes.length) return;
  for (const b of boxes) b.box.expandByScalar(0.04);
  // A housing and its insert are batched separately. Move the whole
  // assembly if any part intersects the validator, including the rear section.
  const units = [];
  for (const o of btns) {
    const P = o.geometry.attributes.position, M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const Mi = M.clone().invert();
    for (let i = 0; i < P.count; i++) {
      q.fromBufferAttribute(P, i).applyMatrix4(M);
      let unit = units.find(u => u.box.distanceToPoint(q) < .16);
      if (!unit) units.push(unit = { box: new THREE.Box3(), points: [] });
      unit.box.expandByPoint(q);
      unit.points.push({ P, i, Mi, pos: q.clone() });
    }
  }
  for (const unit of units) {
    const b = boxes.find(b => b.box.intersectsBox(unit.box));
    if (!b) continue;
    const drop = b.box.max.y - b.box.min.y + .06;
    for (const { P, i, Mi, pos } of unit.points) {
      pos.y -= drop;
      pos.applyMatrix4(Mi);
      P.setXYZ(i, pos.x, pos.y, pos.z);
    }
  }
  for (const o of btns) {
    o.geometry.attributes.position.needsUpdate = true;
    o.geometry.computeBoundingBox();
    o.geometry.computeBoundingSphere();
  }
}
// מדבקת התיקוף בסלולרי (M_Sign1) בגובה מטר על החיפוי התחתון — כשיש לידה אחת בגובה העיניים מסתירים אותה, ואם אין — מרימים אותה לחלון
function raiseLowQr(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), q = new THREE.Vector3();
  root.traverse(o => { const m = o.isMesh && [].concat(o.material)[0]; if (!m || m.name !== 'M_Sign1') return;
    const P = o.geometry.attributes.position, M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), Mi = M.clone().invert(), pts = [];
    for (let i = 0; i < P.count; i++) pts.push(q.fromBufferAttribute(P, i).applyMatrix4(M).clone());
    const high = pts.filter(p => p.y > 1.5 && p.x < -1);
    let moved = false, hide = null;
    pts.forEach((p, i) => { if (p.y > 1.3 || p.x > -1) return;
      if (high.some(h => Math.abs(h.z - p.z) < 0.4)) p.copy(hide = hide || p.clone());
      else { p.y += 0.67; p.x = -1.27; }
      q.copy(p).applyMatrix4(Mi); P.setXYZ(i, q.x, q.y, q.z); moved = true; });
    if (moved) { P.needsUpdate = true; o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); } });
}
// מחיצה בין הדלת לנוסעים שיושבים מולה: קיר תחתון לבן ומעליו פרספקס (בדגם אין כלום מאחורי הדלת הקדמית, ובדלת האמצעית רק החלק התחתון)
// [z, קיר תחתון, תחתית הפרספקס] — בדלת הקדמית בלי קיר ועם רווח מתחת לפרספקס: הרגליים של מי שיושב בשורה הראשונה מגיעות עד z‏ 4.7
const DOOR_SCREENS = [[4.53, false, 1.05], [0.67, true, 1.32], [-0.62, true, 1.32]];
function doorScreens(root) {
  let wall = null, frame = null;
  root.traverse(o => { const m = o.isMesh && [].concat(o.material)[0]; if (!m) return; if (m.name === 'M_Silver') wall = wall || m; if (m.name === 'M_Trim') frame = frame || m; });
  if (!wall) return;
  // פרספקס מעט כחלחל ומבריק, עם מסגרת — כדי שרואים שיש שם מחיצה
  const plexi = new THREE.MeshStandardMaterial({ name: 'M_DoorScreen', color: 0xcfe3ee, transparent: true, opacity: 0.32, roughness: 0.08, metalness: 0, depthWrite: false, side: THREE.DoubleSide });
  const gp = [], gw = [], gf = [], x0 = -1.2, x1 = -0.56, w = x1 - x0, xc = (x0 + x1) / 2, y1 = 2.02, f = 0.03;
  for (const [z, low, y0] of DOOR_SCREENS) {
    if (low) gw.push(new THREE.BoxGeometry(w, 0.65, 0.025).translate(xc, 0.67 + 0.325, z));
    gp.push(new THREE.BoxGeometry(w, y1 - y0, 0.01).translate(xc, (y0 + y1) / 2, z));
    gf.push(new THREE.BoxGeometry(w + f, f, f).translate(xc, y1, z), new THREE.BoxGeometry(f, y1 - y0, f).translate(x1, (y0 + y1) / 2, z), new THREE.BoxGeometry(w + f, f, f).translate(xc, y0, z));
  }
  const p = new THREE.Mesh(mergeGeometries(gp), plexi); p.name = 'DoorScreenPlexi'; p.renderOrder = 2; root.add(p);
  const fr = new THREE.Mesh(mergeGeometries(gf), frame || wall); fr.name = 'DoorScreenFrame'; root.add(fr);
  if (gw.length) { const q = new THREE.Mesh(mergeGeometries(gw), wall); q.name = 'DoorScreenWall'; root.add(q); }
}
// A few sole samples per shoe, shared across walkers. A heel can dip
// below the step even when the animated ankle reaches the exact target.
const soles = new WeakMap();
function soleSamples(geometry) {
  if (soles.has(geometry)) return soles.get(geometry);
  const pos=geometry.attributes.position, samples=new Map();
  let min=Infinity;
  for (let i=0;i<pos.count;i++) min=Math.min(min,pos.getY(i));
  for (let i=0;i<pos.count;i++) {
    if (pos.getY(i)>min+.022) continue;
    const cell=32*Math.floor(pos.getX(i)/.032)+Math.floor(pos.getZ(i)/.032);
    const prev=samples.get(cell);
    if (prev===undefined || pos.getY(i)<pos.getY(prev)) samples.set(cell,i);
  }
  const indices=[...samples.values()];
  soles.set(geometry,indices);
  return indices;
}

// The city aisle runs at the height of the door sill. The original
// full-width vinyl sheet is retained as raised plinths under the seats.
// The coach is cloned from the city bus, so replace (never mutate) shared
// geometry. All coordinates are local to the bus, in metres.
export const CITY_DECK = .36, COACH_DECK = .675, COACH_TREAD = .385;
// Cap only the 10 cm of exposed rubber above the original .957 m ledge.
// Each shell follows the tyre profile and moves with its own bus section.
function finishArches(root){
  const rear=root.getObjectByName('Section_Rear');
  root.updateMatrixWorld(true);
  for(const section of [root,rear]){
    if(!section)continue;
    const inv=section.matrixWorld.clone().invert(),parts=[],v=new THREE.Vector3();
    section.traverse(o=>{
      if(!o.isMesh||o.material?.name!=='M_Rubber'||!o.name.startsWith('Bus_Body'))return;
      if(section!==rear&&rear)for(let p=o;p;p=p.parent)if(p===rear)return;
      const m=inv.clone().multiply(o.matrixWorld),corners=[];
      const a=o.geometry.attributes.position;
      for(let i=0;i<a.count;i++){
        v.fromBufferAttribute(a,i).applyMatrix4(m);
        if(v.y<.94||v.y>1.08||Math.abs(v.x)<.7||Math.abs(v.x)>1.235)continue;
        // On a minibus the rear axle straddles the model origin.
        let box=corners.find(b=>b.min.x*v.x>0&&v.z>=b.min.z-1&&v.z<=b.max.z+1);
        if(!box)corners.push(box=new THREE.Box3());
        box.expandByPoint(v);
      }
      for(const {min:lo,max:hi} of corners){
        if(hi.y<.99||hi.z-lo.z<.08)continue;
        const side=Math.sign(lo.x),inset=Math.min(Math.abs(lo.x),Math.abs(hi.x))-.014;
        const width=1.199-inset;
        if(width<.06)continue;
        const r=hi.y*.5,outer=r+.014,z=(hi.z+lo.z)/2;
        const a=Math.asin((.944-r)/outer),shape=new THREE.Shape();
        shape.absarc(0,r,outer,a,Math.PI-a,false);shape.closePath();
        parts.push(new THREE.ExtrudeGeometry(shape,{depth:width,bevelEnabled:false,curveSegments:12})
          .rotateY(Math.PI/2).translate(side<0?-1.199:inset,0,z));
      }
    });
    if(!parts.length)continue;
    const mesh=new THREE.Mesh(mergeGeometries(parts),new THREE.MeshStandardMaterial({color:0xd0d2d4,roughness:.83}));
    mesh.name='Interior_WheelCovers';section.add(mesh);
  }
}
function passengerDeck(root, mini, coach = false) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), p = new THREE.Vector3();
  const deck = coach ? COACH_DECK : CITY_DECK;
  const openings = mini ? DOORWAYS.slice(0, 1) : DOORWAYS;
  root.traverse(o => {
    if (!o.isMesh) return;
    for (let q = o; q; q = q.parent) if (q.name === 'Section_Rear') return;
    const mat = o.material.name;
    if (mat !== 'M_Vinyl' && mat !== 'M_Pole') return;
    const world = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), local = world.clone().invert();
    if (mat === 'M_Pole') {
      if (o.name.startsWith('SM_Pole')) {
        // The exported stanchions stop at the old seat platform.
        // Extend only the foot of a pole that stands on the low floor.
        if (coach) return;
        const g = o.geometry, v = g.attributes.position;
        let extended;
        for (let i=0;i<v.count;i++) {
          p.fromBufferAttribute(v,i).applyMatrix4(world);
          if (p.y > .68 || p.x > -.35 || !openings.some(([a,b])=>p.z>=a && p.z<=b)) continue;
          extended ||= g.clone();
          p.y = CITY_DECK;
          p.applyMatrix4(local);
          extended.attributes.position.setXYZ(i,p.x,p.y,p.z);
        }
        if(extended){extended.computeBoundingBox();extended.computeBoundingSphere();o.geometry=extended;}
        return;
      }
      if (o.name.startsWith('SM_')) return;
      // The old yellow threshold was at the height of the seat deck.
      let g;
      const a = o.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) {
        p.fromBufferAttribute(a, i).applyMatrix4(world);
        if (p.x > -.74 || !openings.some(([lo,hi]) => p.z >= lo-.03 && p.z <= hi+.03)) continue;
        if (Math.abs(p.y - (coach ? CITY_DECK : COACH_DECK)) > .009) continue;
        g ||= o.geometry.clone();
        p.x = (coach ? -.898 : -1.239) + (p.x > (coach ? -1.21 : -.825) ? .048 : 0);
        p.y += coach ? COACH_DECK - CITY_DECK : CITY_DECK - COACH_DECK;
        p.z = Math.min(p.z, 5.65);
        p.applyMatrix4(local);
        g.attributes.position.setXYZ(i, p.x, p.y, p.z);
      }
      if (g) { g.computeBoundingBox(); g.computeBoundingSphere(); o.geometry = g; }
      return;
    }
    const box = new THREE.Box3().setFromBufferAttribute(o.geometry.attributes.position).applyMatrix4(world);
    if (box.max.x - box.min.x < 2 || box.max.z < 5.5) return;
    const pieces = [], {min, max} = box;
    const slab = (a, b, z0, z1, y0, y1) => {
      if (b <= a || z1 <= z0) return;
      pieces.push(new THREE.BoxGeometry(b-a, y1-y0, z1-z0).translate((a+b)/2, (y0+y1)/2, (z0+z1)/2));
    };
    if (coach) {
      slab(-.9, max.x, min.z, max.z, .645, deck);
    } else {
      slab(-.875, max.x, min.z, max.z, .33, deck);
      if(mini)slab(AISLE_HALF, max.x, min.z, max.z, deck, COACH_DECK);
      else {
        slab(AISLE_HALF, max.x, min.z, BAY.rear, deck, COACH_DECK);
        slab(AISLE_HALF, max.x, BAY.front, max.z, deck, COACH_DECK);
      }
      // Driver's pedestal, out of the passenger path.
      slab(mini ? .005 : .167, AISLE_HALF, 4.46, max.z, deck, COACH_DECK);
    }
    const end = coach ? -.9 : -AISLE_HALF;
    const side = (a,b) => slab(min.x, end, a, b, .35, COACH_DECK);
    if (mini) side(min.z, 4.55);
    else { side(min.z, -.6); side(.65, 4.55); }
    if (coach) for (const [a,b] of openings) slab(-.92,-.9,a,b,.35,deck);
    o.geometry = mergeGeometries(pieces).applyMatrix4(local);
  });
}

const FLOOR_STRIPES = [[-AISLE_HALF, 1.2, 4.3], [AISLE_HALF, 1.2, 2.7], [-AISLE_HALF, -5.3, -1.35], [AISLE_HALF, -5.3, -1.35]];
const COACH_FLOOR_STRIPES = [[-AISLE_HALF, 1.2, 4.3], [AISLE_HALF, -5.3, 4.2], [-AISLE_HALF, -5.3, -1.35]];   // בין-עירוני (coach.js)

// חיפוי הקיר התחתון בצד הדלתות (M_Panel, גובה 0.66–1.32) הוא קופסה אחת לכל אורך האוטובוס, גם לרוחב פתחי הדלתות —
// והנוסעים "נכנסים" בו. מחליפים אותו בקטעים שבין הדלתות
const DOORWAYS = [[4.565, 5.735], [-0.585, 0.635]];
// One shared mesh per bus template. Keep the threshold below the step
// and the reflectors outside the sweep of the two moving door leaves.
function doorTrim(root, mini) {
  const parts = [];
  function strip(x, y, z, w, h, d, color) {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const c = new THREE.Color(color), a = new THREE.BufferAttribute(new Float32Array(3 * g.attributes.position.count), 3);
    for (let i = 0; i < a.count; i++) a.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute('color', a);
    parts.push(g);
  }
  for (const [lo, hi] of mini ? DOORWAYS.slice(0, 1) : DOORWAYS) {
    const z = (lo + hi) * .5;
    strip(-1.274, .326, z, .024, .054, hi-lo, 0x292e32);
    strip(-1.282, .347, z, .018, .019, hi-lo-.03, 0xfac136);
    for (const edge of [lo-.031, hi+.031]) {
      strip(-1.276, 1.472, edge, .021, 2.24, .038, 0x23282e);
      strip(-1.289, 1.104, edge, .009, .182, .025, 0xf4d477);
    }
  }
  for (const side of [-1,1]) for (const z of mini ? [-2.14,1.68,4.33] : [-4.55,-1.72,1.68,4.33]) {
    strip(1.28*side, .518, z, .024, .074, .174, 0x222830);
    strip(1.294*side, .518, z, .012, .047, .138, 0xff9323);
    strip(1.301*side, .529, z, .004, .009, .115, 0xffdc86);
  }
  const mat = new THREE.MeshLambertMaterial({vertexColors:true});
  mat.name = 'M_LampDoorDetail';
  const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
  mesh.name = 'DoorTrim';
  root.add(mesh);
}

function cutDoorPanels(root,panels,rear=false) {
  if(!root)return;
  const openings=rear?[[REAR_Z-.61,REAR_Z+.61]]:DOORWAYS;
  root.updateMatrixWorld(true);
  const add = [],inv=root.matrixWorld.clone().invert();
  root.traverse(o => {
    const m = o.isMesh && [].concat(o.material)[0];
    if(!m||!o.geometry.index)return;
    for (let q=o; q&&q!==root; q=q.parent) if(q.name==='Section_Rear')return;
    const glass=m.name==='M_Glass';
    if(!glass&&(!panels||m.name!=='M_Panel'))return;
    const g = o.geometry, pos = g.attributes.position, idx = g.index.array, keep = [], box = new THREE.Box3();
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let t = 0; t < idx.length; t += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, idx[t + k]).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
      // The exported side glazing and dado run across the moving leaves.
      // Drop the return face of the old panel in the front opening too.
      if(!glass&&v.every(p=>p.x< -1.1 && p.y>.6 && p.y<1.4 && p.z>4.57 && p.z<5.73))continue;
      const wall=v.every(p=>p.x< -1.1 && (glass ? p.y>1.3&&p.y<2.78 : p.y>.6&&p.y<1.4)) &&
        Math.max(...v.map(p=>p.z))-Math.min(...v.map(p=>p.z))>2;
      if (wall) v.forEach(p => box.expandByPoint(p)); else keep.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    if(keep.length===idx.length)return;
    g.setIndex(keep);
    if(box.isEmpty())return;
    let cuts = [[box.min.z, box.max.z]];
    for (const [a, b] of openings) cuts = cuts.flatMap(([z0, z1]) => [[z0, Math.min(z1, a)], [Math.max(z0, b), z1]]).filter(([z0, z1]) => z1 - z0 > 0.02);
    const sx = Math.max(0.02, box.max.x - box.min.x), sy = box.max.y - box.min.y;
    for (const [z0, z1] of cuts) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, z1 - z0), m);
      mesh.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (z0 + z1) / 2); mesh.name = glass ? 'SidePane' : 'DadoPanel';
      add.push(mesh);
    }
  });
  for (const m of add) root.add(m);
}

// העלאה לכרטיס המסך של מה שבשימוש בלבד: קודם כל InstancedMesh העלה בכל פריים את כל הקיבולת שלו (13MB לפריים בסך הכול),
// גם כשהוא ריק. עכשיו — רק n המופעים הראשונים, וכלום כשאין מופעים (three.js: addUpdateRange)
export function flushIM(im, n) {
  im.count = n; if (!n) return;
  for (const [a, k] of [[im.instanceMatrix, 16], [im.instanceColor, 3]]) { if (!a) continue; a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true; }
}

// ---------- אוטובוס רחוק: מעט קריאות ציור
// בדגם של האוטובוס כ-150 חלקים (כל מושב, עמוד ושלט בנפרד), וכל אוטובוס צויר ב-150 קריאות ציור. לאוטובוס שרחוק מהמצלמה
// מציירים במקומם גרסה ממוזגת: כל החלקים הקבועים של אותו חומר — חלק אחד, ובלי הפרטים הקטנים שבפנים (שלטים, מתקפים).
// הדלתות, הרצועות והמפוח (שזזים) נשארים כמו שהם. החלקים המקוריים לא נמחקים — עוברים לשכבה 1, שהמצלמה לא מציירת.
const LITE_SKIP = /^M_(Sign|Val|USB|QRSticker|StopBtn|StopFace|Plate|RedHammer|Screen|LCD|Vent|Plexi|Lamp|CeilPerf|CoachDet|CityDet)/;
const LITE_SHADOW = /^M_(Silver|BodyWhite|RoofWhite|Glass|GlossBlack|Rubber|EVAccent)/;
const LITE_KEEP = /^(Door_|Leaf_|Mirror_|Wiper|Steer)|^(Straps|Cab_Windshield|CabSwitchPlate|Joint_Bellows)$/;
const _camP = new THREE.Vector3();
const LITE_FAR = 60, LITE_NEAR = 48;      // מטרים מהמצלמה: מעבר ל-60 — הגרסה הממוזגת; חוזרים למלאה מתחת ל-48
function liteStatic(o, animated) {
  if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || Array.isArray(o.material) || o.material.vertexColors || !o.geometry.attributes.position) return false;
  for (let q = o; q; q = q.parent) if (LITE_KEEP.test(q.name) || animated.has(q.name)) return false;
  return true;
}
function buildLite(scene, animated) {
  scene.updateMatrixWorld(true);
  const rear = scene.getObjectByName('Section_Rear'), inv = rear ? rear.matrixWorld.clone().invert() : null, sets = { root: new Map(), rear: new Map() }, M = new THREE.Matrix4();
  scene.traverse(o => {
    if (!liteStatic(o, animated) || LITE_SKIP.test(o.material.name)) return;
    for (let q = o; q && q !== scene; q = q.parent) if (!q.visible) return;      // מה שהוסתר בדגם (הבין-עירוני: המושבים העירוניים)
    let inRear = false; for (let q = o; q; q = q.parent) if (q === rear) inRear = true;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    g.morphAttributes = {};
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(inRear ? M.multiplyMatrices(inv, o.matrixWorld) : o.matrixWorld);
    const S = inRear ? sets.rear : sets.root; if (!S.has(o.material)) S.set(o.material, []); S.get(o.material).push(g);
  });
  const out = {};
  for (const k of ['root', 'rear']) out[k] = [...sets[k]].map(([mat, gs]) => { const geo = gs.length > 1 ? mergeGeometries(gs, false) : gs[0]; return geo ? { geo, mat } : null; }).filter(Boolean);
  return out;
}

export class BusLayer {
  cabLight(dark,wet){
    const level=.32+.51*dark+(wet ? .09:0);
    if(this.ceilingLevel===level)return;
    this.ceilingLevel=level;
    for(const light of this.ceilings)light.emissiveIntensity=level;
  }
  constructor(scene, asset, people, variants) {
    this.ceilings=new Set();
    this.scene = scene; this.asset = asset; this.people = people || []; this.map = new Map();
    this.variants = variants || {}; this.tunedSet = new Set(); this.clipsOf = new Map(); this.stdOnly = new Set(); this.liteOf = new Map(); this.animOf = new Map(); this.camera = null;
    this.group = new THREE.Group(); this.group.name = 'buses'; scene.add(this.group);
    this.isPlaceholder = !asset;
    this.tints = new Map();
  }
  // סוגי הרכבים: לכל סוג דגם משלו (bus_mini / bus_artic / bus_elec) ושם הסוג בשלט מעל האוטובוס. אם הדגם לא נטען —
  // הדגם הרגיל עם גג בצבע אחר. במבט מבפנים (פקח) המיניבוס והמפרקי מוצגים בדגם הרגיל (useStd): המושבים, מקומות
  // העמידה והמסלול של הפקח מחושבים לפנים הרגיל
  tinted(m, color) {
    const key = m.uuid + ':' + color;
    let t = this.tints.get(key);
    if (!t) { t = m.clone(); t.color = new THREE.Color(color); this.tints.set(key, t); }
    return t;
  }
  // מיניבוס חשמלי (emini.js): עותק של המיניבוס אחרי ההכנה שלו (תא הנהג, הרצפה), עם חוץ ופנים משלו. נבנה בפעם הראשונה שצריך
  eminiAsset() {
    if (this.variants.emini || !this.variants.mini) return this.variants.emini;
    this.tune('mini', this.variants.mini);
    const src = this.variants.mini, scene = src.scene.clone(true);
    try { buildEMini(scene); addCitySigns(scene, EMINI_SIGNS); } catch (e) { console.warn('emini failed', e); }
    this.tunedSet.add('emini');
    try { const an = this.animOf.get('mini'); if (an) { this.animOf.set('emini', an); this.liteOf.set('emini', buildLite(scene, an)); } } catch (e) { console.warn('lite emini failed', e); }
    return (this.variants.emini = { scene, animations: src.animations, userData: src.userData || {} });
  }
  // בין-עירוני (coach.js): עותק של הדגם הרגיל אחרי ההכנה שלו (תא הנהג, החיפוי), עם פנים וחוץ משלו. נבנה בפעם הראשונה שצריך
  coachAsset() {
    if (this.variants.coach || !this.asset) return this.variants.coach;
    this.tune('std', this.asset);
    const scene = this.asset.scene.clone(true);
    // הפסים בשפת המעבר: בבין-עירוני יש מושבים לכל האורך גם בצד הנהג (מול הדלת האמצעית)
    scene.getObjectByName('Interior_AccessibleBay')?.removeFromParent();
    passengerDeck(scene, false, true);
    try { for (const n of ['FloorNosing', 'FloorStripe']) { const o = scene.getObjectByName(n); if (o) o.parent.remove(o); } busFloor(scene, COACH_FLOOR_STRIPES); } catch (e) { console.warn('coach floor failed', e); }
    try { buildCoach(scene, TYPES.coach?.tint ?? 0x8fb3d9); } catch (e) { console.warn('coach failed', e); }
    return (this.variants.coach = { scene, animations: this.asset.animations, userData: {} });
  }
  tune(kind, asset) {
    if (this.tunedSet.has(kind)) return;
    if (kind !== 'coach') {   // הבין-עירוני — עותק של הרגיל אחרי ההכנה הזו (coachAsset)
      // תא הנהג והנהג היושב (js/driver.js) — פעם אחת לדגם, וכל השכפולים חולקים אותם
      try { addCab(asset.scene, this.people, driverPortrait); } catch (e) { console.warn('cab failed', e); }
      // רצועות האחיזה (js/straps.js) — בדגם הרגיל ובחשמלי (אותו פנים). במפרקי הרצועות מותקנות בחלק הקדמי בלבד
      if (kind === 'std' || kind === 'elec' || kind === 'artic') try { doorScreens(asset.scene); } catch (e) { console.warn('door screens failed', e); }
      if (kind === 'std' || kind === 'elec' || kind === 'artic') try { addStraps(asset.scene); } catch (e) { console.warn('straps failed', e); }
      if(kind==='std'||kind==='elec'||kind==='artic')cutDoorPanels(asset.scene,kind==='std');
      if(kind==='artic')cutDoorPanels(asset.scene.getObjectByName('Section_Rear'),false,true);
      passengerDeck(asset.scene, kind === 'mini');
      if(kind==='std'||kind==='elec'||kind==='artic')installBay(asset.scene,CITY_DECK,COACH_DECK-CITY_DECK);
      doorTrim(asset.scene, kind === 'mini');
      try { stopBelowValidators(asset.scene); raiseLowQr(asset.scene); } catch (e) { console.warn('stop buttons failed', e); }
      finishCabin(asset.scene, kind);
      finishArches(asset.scene);
      try { busFloor(asset.scene, kind === 'std' || kind === 'elec' ? FLOOR_STRIPES : []); } catch (e) { console.warn('floor failed', e); }
      // השלטים האלקטרוניים בפנים העירוני (citysigns.js): מסכי מידע בקיר מעל החלונות ופס לד מקדימה, במקום המסך התלוי
      if (kind === 'std' || kind === 'elec') try { addCitySigns(asset.scene); } catch (e) { console.warn('city signs failed', e); }
    }
    tuneBusMaterials(asset.scene, this.scene.userData.envMap,this.ceilings);this.ceilingLevel=null; this.tunedSet.add(kind);
    // הגרסה הממוזגת לאוטובוס רחוק (buildLite) — פעם אחת לדגם
    try { const an = new Set(); for (const c of asset.animations) for (const t of c.tracks) an.add(t.name.replace(/\.[^.]*$/, '')); this.animOf.set(kind, an); this.liteOf.set(kind, buildLite(asset.scene, an)); } catch (e) { console.warn('lite bus failed', e); }
  }
  make(bus) {
    let obj, mixer = null, action = null;
    if (bus.type === 'coach') this.coachAsset();
    if (bus.type === 'emini') this.eminiAsset();
    const kind = !this.stdOnly.has(bus.id) && this.variants[bus.type] ? bus.type : 'std', asset = kind === 'std' ? this.asset : this.variants[kind];
    if (asset) {
      if (!this.tunedSet.has(kind)) this.tune(kind, asset);
      // המפוח של המפרקי הוא SkinnedMesh — שכפול רגיל היה מכופף את אותו מפוח בכל האוטובוסים
      obj = kind === 'artic' ? SkeletonUtils.clone(asset.scene) : asset.scene.clone(true);
      const clip = asset.animations.find(a => /DoorsOpen/i.test(a.name)) || asset.animations[0];
      if (clip) {
        // הדלתות לחוד (במבט נהג פותחים כל אחת בנפרד): הקליפ מתפצל לדלת הקדמית ולאחרות (אמצעית, ובמפרקי גם השלישית)
        mixer = new THREE.AnimationMixer(obj);
        let sp = this.clipsOf.get(kind);
        const has = t => !!asset.scene.getObjectByName(t.name.split('.')[0]);   // בבין-עירוני — בלי הכנפיים שמאחורי הלוחות הסגורים
        if (!sp) this.clipsOf.set(kind, sp = [t => t.name.includes('Front'), t => !t.name.includes('Front')].map((f, i) => new THREE.AnimationClip('Doors' + i, clip.duration, clip.tracks.filter(t => f(t) && has(t)))));
        action = sp.map(c => { const a = mixer.clipAction(c); a.play(); a.paused = true; return a; });
      }
    } else obj = placeholderBus();
    // האוטובוס מטיל צל על הכביש (בלי הפנים: תא הנהג, הנהג והמושבים לא נראים בצל מבחוץ)
    obj.traverse(o => { if (o.isMesh && !/Driver|Cab|Seat|Interior/i.test(o.name)) o.castShadow = true; });
    const doors = obj.children.length ? [] : [];
    obj.traverse(o => { if (/^Door_/.test(o.name)) doors.push({ o, z0: o.position.z, x0: o.position.x, k: /0$/.test(o.name) ? 1 : -1 }); });
    const anchors = {};
    obj.traverse(o => { if (o.name === 'Anchor_DoorFront') anchors.front = o; if (o.name === 'Anchor_DoorMid') anchors.mid = o; if (o.name === 'Anchor_DoorRear') anchors.rear = o; });
    if (!anchors.mid) anchors.mid = anchors.front;          // מיניבוס: דלת אחת — יורדים ממנה
    const T = TYPES[bus.type];
    if (T?.tint && kind === 'std') obj.traverse(o => {
      if (!o.isMesh) return;
      if (Array.isArray(o.material)) o.material = o.material.map(m => /RoofWhite|Roof/.test(m.name) ? this.tinted(m, T.tint) : m);
      else if (/RoofWhite|Roof/.test(o.material?.name)) o.material = this.tinted(o.material, T.tint);
    });
    const label = labelSprite('קו ' + bus.line.def.number + (T && bus.type !== 'std' ? ' · ' + T.name : ''), bus.line.color, 1.05);
    // התגית בגודל קבוע על המסך: מעוגנת בתחתית שלה, קצת מעל הגג (לפי הגובה של הדגם) — כך היא תמיד מעל האוטובוס, בכל זום
    const roof = this.roofOf || (this.roofOf = new Map());
    if (!roof.has(kind)) roof.set(kind, Math.max(3.2, Math.min(5, new THREE.Box3().setFromObject(obj).max.y)) + 0.4);
    label.center.set(0.5, 0); label.position.set(0, roof.get(kind), 0); obj.add(label);
    // תקלה (ops.js): סימן אזהרה מעל התגית
    const warn = labelSprite('⚠ תקלה', '#d03b3b', 1.05); warn.center.set(0.5, -1.15); warn.position.set(0, roof.get(kind), 0); warn.visible = false; obj.add(warn);
    obj.userData.bus = bus;
    this.group.add(obj);
    const v = { obj, mixer, action, doors, anchors, label, warn, kind, rear: kind === 'artic' ? obj.getObjectByName('Section_Rear') : null, lite: null, isLite: false };
    if (kind === 'coach') v.coach = coachClone(obj, bus);
    else if (kind === 'std' || kind === 'elec' || kind === 'emini') v.city = cityClone(obj);
    if (kind === 'emini') eminiClone(obj, bus);
    // הגרסה הממוזגת (לא לדגם הרגיל עם גג צבוע — שם החומרים שונים לכל אוטובוס)
    const LT = asset && !(T?.tint && kind === 'std') ? this.liteOf.get(kind) : null;
    if (LT) { const an = this.animOf.get(kind), statics = []; obj.traverse(o => { if (liteStatic(o, an) || o.name === 'Interior_AccessibleBay') statics.push(o); });
      const mk = (list, parent) => list.map(({ geo, mat }) => { const m = new THREE.Mesh(geo, mat); m.name = 'Lite'; m.visible = false; m.castShadow = LITE_SHADOW.test(mat.name); m.receiveShadow = false; parent.add(m); return m; });
      v.lite = { statics, meshes: [...mk(LT.root, obj), ...(v.rear ? mk(LT.rear, v.rear) : [])] }; }
    if (hasBay(kind) && asset) {
      installRamp(v,CITY_DECK);
      v.gate=obj.getObjectByName('CabDoor');
      v.column=obj.getObjectByName('SteeringPivot');
      v.driverSeat=obj.getObjectByName('DriverSeatPivot');
      v.cabDrv=obj.getObjectByName('Driver');
    }
    this.map.set(bus.id, v); return v;
  }
  // simDt — זמן המשחק שעבר, dt — זמן אמיתי (לנדנוד הרצועות)
  update(lines, simDt = 0, dt = 0) {
    const alive = new Set(); let monBus = null, monD = 0, monB = null;
    // אוטובוסים שחונים בצד (sim.js, park): ברחוב צר הם לא יוצאים כולם מהנתיב — מי שעובר לידם עוקף אותם (לא במפרץ ולא בחניון)
    const parked = []; for (const L of lines) for (const b of L.buses) if (b.park && b.park.side > 0.4 && !b.park.bay && !b.park.lot) parked.push({ b, q: parkPose(b.park) });
    for (const L of lines) for (const b of L.buses) {
      alive.add(b.id);
      const v = this.map.get(b.id) || this.make(b);
      const p = b.park ? parkPose(b.park) : busPose(L.poly, b.s, v.kind === 'mini' || v.kind === 'emini' ? MINI_REAR : REAR_TO_CENTER);
      if ((!b.park || b.park.side < 0.4) && parked.length) passShift(p, parked);
      // מפרקי: הקטע האחורי מסתובב סביב המפרק לפי הכיוון של הסרן השלישי על המסלול (בחניה — ישר)
      if (v.rear && b.park) v.rear.rotation.y = 0;
      else if (v.rear) { const j = atExt(L.poly, b.s - ARTIC_JOINT, [0, 0]), r = atExt(L.poly, b.s - ARTIC_REAR, [0, 0]), yr = Math.atan2(j[0] - r[0], -(j[1] - r[1]));
        let d = yr - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); v.rear.rotation.y = Math.max(-0.9, Math.min(0.9, d)); }
      // כריעה: הצד של הדלתות יורד, הצד השני נשאר
      const kn = travel(b.kneel || 0) * KNEEL.th;
      v.obj.position.set(p.x, -kn * KNEEL.far, -p.y); v.obj.rotation.set(0, p.yaw, kn);
      v.obj.visible = b.state !== 'done' || !!b.park || b.t < 1.2;
      // רחוק מהמצלמה — הגרסה הממוזגת (עם מרווח בין הספים, כדי שלא יתחלף הלוך ושוב)
      if (v.lite && this.camera && v.obj.visible) { const d = this.camera.getWorldPosition(_camP).distanceTo(v.obj.position), want = v.isLite ? d > LITE_NEAR : d > LITE_FAR;
        if (want !== v.isLite) { v.isLite = want; for (const m of v.lite.statics) m.layers.set(want ? 1 : 0); for (const m of v.lite.meshes) m.visible = want; } }
      if(v.action){
        const [front,mid]=v.action;
        front.time=travel(b.dF??b.door??0)*front.getClip().duration*.999;
        mid.time=travel(b.dM??b.door??0)*mid.getClip().duration*.999;
        v.mixer.update(0);
      }
      else for (const d of v.doors) { // placeholder: יציאה החוצה והחלקה
        d.o.position.x = d.x0 - 0.1 * travel(b.door * 3);
        d.o.position.z = d.z0 + d.k * 0.55 * travel(b.door * 1.2 - 0.2);
      }
      v.label.visible = L.visible !== false && !this.hideLabels;
      v.warn.visible = !!b.broken && L.visible !== false;
      // החלפת נהג (crew.js): בזמן שהנהג יורד והחדש עולה — הכיסא בתא ריק
      if (v.cabDrv === undefined) v.cabDrv = v.obj.getObjectByName('Driver') || null;
      if(v.ramp)v.ramp.visible=!v.isLite;
      if(v.cabDrv)v.cabDrv.visible=!(b.noDrv||v.assisting);
      if (dt && v.obj.visible && (v.kind === 'std' || v.kind === 'elec' || v.kind === 'artic')) swayStraps(v, b, p.yaw, simDt, dt);
      if (v.coach) coachTick(v.coach, b);
      if ((v.coach || v.city) && v.obj.visible && this.camera) { const d = this.camera.getWorldPosition(_camP).distanceTo(v.obj.position); if (d < 9 && (!monBus || d < monD)) { monBus = v; monD = d; monB = b; } }
    }
    for (const [id, v] of this.map) if (!alive.has(id)) { this.group.remove(v.obj); this.map.delete(id); }
    // המסך התלוי בבין-עירוני שהמצלמה בתוכו (מבט נהג או פקח): מספר הקו, השעה והתחנות. האחרים — מסך כללי
    // עירוני (citysigns.js): שני מסכי הקיר ופס הלד — אותו דבר, רק באוטובוס שהמצלמה בתוכו
    if (this.monOn && this.monOn !== monBus) { const c = this.monOn.coach, u = this.monOn.city; if (c?.mon) c.mon.material = c.idle;
      if (u) { for (const m of u.scr) m.material = u.idle.scr; if (u.led) u.led.material = u.idle.led; } this.monOn = null; }
    if (monBus) { const c = monBus.coach, u = monBus.city; this.monOn = monBus;
      if (c) { this.mon = this.mon || monitorDisplay(); if (c.mon && c.mon.material !== this.mon.mat) c.mon.material = this.mon.mat; }
      if (u) { this.cityMon = this.cityMon || cityDisplays(); for (const m of u.scr) m.material = this.cityMon.scr.mat; if (u.led) u.led.material = this.cityMon.led.mat; }
      if ((this.monT = (this.monT || 0) - (dt || 0.016)) <= 0) { this.monT = c ? 0.5 : 1; try {   // העירוני — פעם בשנייה (קנבס גדול)
        if (c) this.mon.draw(monitorData(monB, this.clock?.() || ''));
        if (u) { const d = cityData(monB, lines, this.clock?.() || ''); this.cityMon.scr.draw(d); this.cityMon.led.draw({ next: d.stops[0]?.name || '' }); } } catch (e) { console.warn(e); } } }
  }
  doorWorld(bus, which) {
    const v = this.map.get(bus.id); if (!v) return null;
    const a = v.anchors[which]; if (!a) return null;
    v.obj.updateMatrixWorld(true);
    return a.getWorldPosition(new THREE.Vector3());
  }
  objectOf(bus) { return this.map.get(bus.id)?.obj; }
  // מבט מבפנים: מיניבוס ומפרקי מוצגים בדגם הרגיל כל עוד נמצאים בתוכם (on), וחוזרים לדגם שלהם ביציאה
  useStd(bus, on) {
    const v = this.map.get(bus.id), want = on && (bus.type === 'mini' || bus.type === 'emini' || bus.type === 'artic');
    if (want === this.stdOnly.has(bus.id)) return;
    if (want) this.stdOnly.add(bus.id); else this.stdOnly.delete(bus.id);
    if (v) { this.group.remove(v.obj); this.map.delete(bus.id); }
  }
}

// IK של שני עצמות (ירך-שוק): הברך לכיוון pole
function aimBone(bone, child, target) {
  bone.updateWorldMatrix(true, true);
  const p = bone.getWorldPosition(new THREE.Vector3()), c = child.getWorldPosition(new THREE.Vector3());
  const q = new THREE.Quaternion().setFromUnitVectors(c.sub(p).normalize(), target.clone().sub(p).normalize());
  const wq = bone.getWorldQuaternion(new THREE.Quaternion()), pq = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(pq.invert().multiply(q.multiply(wq)));
  bone.updateWorldMatrix(false, true);
}
function twoBone(a, b, c, target, pole) {
  a.updateWorldMatrix(true, true);
  const A = a.getWorldPosition(new THREE.Vector3()), B = b.getWorldPosition(new THREE.Vector3()), C = c.getWorldPosition(new THREE.Vector3());
  const l1 = A.distanceTo(B), l2 = B.distanceTo(C);
  const dir = target.clone().sub(A); let d = dir.length(); dir.normalize();
  d = THREE.MathUtils.clamp(d, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const pn = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  aimBone(a, b, A.clone().addScaledVector(dir, x).addScaledVector(pn, h));
  aimBone(b, c, A.clone().addScaledVector(dir, d));
}

// עומד באוטובוס ומחזיק בעמוד אנכי: היד hand ('Left'/'Right') סוגרת על העמוד שלפניו ובצד (dx, dz מהאגן, בגובה האחיזה מעל הרצפה).
// אגרוף סביב עמוד: האמה קדימה, האגודל למעלה, כף היד אל העמוד והאצבעות מקיפות אותו. origin — הרצפה מתחת לאגן
// ידית תלויה (טבעת צהובה מהמוט שבתקרה): axis — כיוון המוט שהיד סוגרת עליו (הצלע התחתונה של הטבעת, לאורך x), palm — לאן פונה כף היד (קדימה);
// maxReach — אם הכתף רחוקה מדי מהידית (נוסע נמוך) מחזירים null, והוא מחזיק בעמוד
const GRIP_NEW = !(typeof location !== 'undefined' && new URLSearchParams(location.search).has('oldgrip'));   // ?oldgrip — האחיזה הקודמת (להשוואה)
function buildStander(gltf, hand, dx, dz, gripH, poleR = 0.036, axis = null, palmHint = null, maxReach = 0, rail = false) {   // rail: מוט אופקי עבה — האצבעות עוטפות אותו כמו עמוד   // רדיוס העמוד 2 ס"מ + עובי האצבעות
  const root = SkeletonUtils.clone(gltf.scene);
  const idle = gltf.animations.find(a => /idle/i.test(a.name));
  if (idle) { const mx = new THREE.AnimationMixer(root); mx.clipAction(idle).play(); mx.update(0); }
  root.updateMatrixWorld(true);
  const B = n => root.getObjectByName(n), W = o => o.getWorldPosition(new THREE.Vector3());
  const hips = B('Hips'), hd = B(hand + 'Hand'), fb = B(hand + 'FingerBase'), f1 = B(hand + 'HandFinger1'), th = B(hand === 'Left' ? 'LThumb' : 'RThumb');
  if (!hips || !hd || !fb) return null;
  let ground = Infinity;
  for (const { P } of skinVerts(root)) for (let i = 1; i < P.length; i += 3) ground = Math.min(ground, P[i]);
  const origin = W(hips).setY(ground);
  // כיוון כף היד בעמידה (הכפות פונות אל הגוף)
  const inward = new THREE.Vector3(Math.sign(W(hips).x - W(hd).x), 0, 0), wq0 = hd.getWorldQuaternion(new THREE.Quaternion());
  let palm = null, bd = 0;
  for (const ax of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)]) { const d = ax.clone().applyQuaternion(wq0).dot(inward); if (Math.abs(d) > Math.abs(bd)) { bd = d; palm = ax; } }
  palm = palm.clone().multiplyScalar(Math.sign(bd));
  // כף היד האמיתית (הצד שאליו האצבעות מתכופפות — fingers.js), במערכת של עצם היד
  const hi = f1 ? handInfo(root, hand) : null; if (hi) palm = hi.palm.clone().transformDirection(f1.matrixWorld).applyQuaternion(wq0.clone().invert()).normalize();
  const pole = origin.clone().add(new THREE.Vector3(dx, gripH ?? (W(B(hand + 'Arm')).y - ground - 0.17), dz)), up = new THREE.Vector3(0, 1, 0);
  // רצועה (13.11): הזרוע כמה שיותר ישרה. העומד מתרחק מהרצועה לרוחב עד שהמרחק מהכתף לאחיזה הוא כמעט אורך הזרוע
  // (עד STRAP.side — אחריו הקיר), וכף היד ממשיכה את קו האמה (פרק היד ישר) במקום לשכב אופקית מעל הצלע
  const shift = new THREE.Vector3();
  if (axis) { const s0 = W(B(hand + 'Arm')), aL = s0.distanceTo(W(B(hand + 'ForeArm'))) + W(B(hand + 'ForeArm')).distanceTo(W(hd)), D = 0.95 * aL + W(hd).distanceTo(W(f1 || fb));
    const dy = pole.y - s0.y, lat = Math.abs(pole.x - s0.x), need = Math.sqrt(Math.max(0, D * D - dy * dy));
    shift.x = -Math.sign(dx || 1) * THREE.MathUtils.clamp(need - lat, 0, STRAP.side); pole.sub(shift); }
  const sh = W(B(hand + 'Arm')), ax = axis || up, h = pole.clone().sub(sh); h.addScaledVector(ax, -h.dot(ax)).normalize();   // האמה והיד — אל העמוד (ניצב לו)
  let n = new THREE.Vector3().crossVectors(ax, h).normalize().multiplyScalar(hand === 'Right' ? 1 : -1); // כף היד פונה אל העמוד (האגודל למעלה)
  if (palmHint && n.dot(palmHint) < 0) n.negate();
  const armLen = W(B(hand + 'Arm')).distanceTo(W(B(hand + 'ForeArm'))) + W(B(hand + 'ForeArm')).distanceTo(W(hd));
  if (maxReach && sh.distanceTo(pole) - W(hd).distanceTo(W(f1 || fb)) > armLen * maxReach) return null;
  const Lw = W(hd).distanceTo(W(f1 || fb)), X = new THREE.Vector3(1, 0, 0);
  let hh = h.clone();
  if (axis) {   // רצועה תלויה (אחיזת וו): היד עולה מהצד, פרק היד כפוף מעט (כף היד שטוחה יותר מהאמה), האצבעות עוברות דרך הלולאה
    // מעל הצלע התחתונה ונסגרות סביבה כלפי מטה; כף היד כמעט אופקית מעל הצלע (עד 17°) ופונה אליה
    const sg = Math.sign(h.x) || 1, a = Math.min(1.25, Math.atan2(h.y, Math.abs(h.x))); hh.set(sg * Math.cos(a), Math.sin(a), 0); n = new THREE.Vector3(sg * Math.sin(a), -Math.cos(a), 0); }
  // הרצועה/העמוד בקפל שבין כף היד לאצבעות: 1.4 ס"מ (רצועה) אחרי שורש האצבעות, וציר היד עובר מעליו בעובי האצבע
  const wrist = pole.clone().addScaledVector(hh, -(Lw + (axis && !rail ? 0.014 : 0.002))).addScaledVector(n, -(axis && !rail ? poleR + 0.014 : rail ? poleR + 0.012 : 0.02 + 0.012));   // עמוד (רדיוס 2 ס"מ): צמוד לכף היד, מול שורש האצבעות — האצבעות יוצאות לידו ומקיפות אותו
  // זרוע קצרה מדי בשביל להקיף את העמוד מהמקום הזה: העומד מתקרב אליו (shift — כמה, במישור; מוסיפים למקום שלו באוטובוס)
  { const d = wrist.clone().sub(sh), ex = d.length() - armLen * 0.95; if (ex > 0 && !axis) { d.y = 0; d.normalize(); shift.copy(d).multiplyScalar(ex / Math.max(0.3, Math.hypot(wrist.x - sh.x, wrist.z - sh.z) / wrist.distanceTo(sh))); wrist.sub(shift); pole.sub(shift); } }
  twoBone(B(hand + 'Arm'), B(hand + 'ForeArm'), hd, wrist, new THREE.Vector3(hand === 'Right' ? -0.6 : 0.6, -1, -0.3));
  aimBone(hd, f1 || fb, W(hd).add(hh));
  const pw = palm.clone().applyQuaternion(hd.getWorldQuaternion(new THREE.Quaternion())); pw.addScaledVector(hh, -pw.dot(hh)).normalize();
  turn(hd, hh, THREE.MathUtils.radToDeg(Math.atan2(new THREE.Vector3().crossVectors(pw, n).dot(hh), pw.dot(n))));
  const P = palm.clone().applyQuaternion(hd.getWorldQuaternion(new THREE.Quaternion()));
  const curl = (bone, deg) => { if (!bone) return; const d = new THREE.Vector3(0, 1, 0).applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion())); turn(bone, new THREE.Vector3().crossVectors(d, P), deg); };
  // האצבעות נסגרות סביב: שורש האצבעות (העצם), ואחריו הפרקים (fingers.js); האגודל נסגר מהצד השני
  if (!(hi && GRIP_NEW)) { if (axis && !rail) curl(f1, 22); else curl(f1, 32); }   // בדגם עם עצמות אצבע — האצבעות נסגרות פרק אחר פרק (למטה)
  // האגודל נסגר מהצד השני: מכוון אל מתחת לצלע של הרצועה / אל הצד הרחוק של העמוד
  if (th) { root.updateMatrixWorld(true); const tb = W(th), cur = new THREE.Vector3(0, 1, 0).applyQuaternion(th.getWorldQuaternion(new THREE.Quaternion())), tg = pole.clone().addScaledVector(n, axis ? poleR + 0.016 : 0.02 + 0.014).addScaledVector(hh, axis ? 0.0 : -0.005);
    const q = new THREE.Quaternion().setFromUnitVectors(cur, tg.sub(tb).normalize()), wq = th.getWorldQuaternion(new THREE.Quaternion()), pq = th.parent.getWorldQuaternion(new THREE.Quaternion()); th.quaternion.copy(pq.invert().multiply(q.multiply(wq))); }   // רצועה: שורש האצבעות כמעט ישר (עוברות מעל הצלע), והפרקים נסגרים למטה סביבה
  root.userData.fingerPose = { [hand]: axis && !rail ? FINGERS.hook : FINGERS.wrap, [hand === 'Left' ? 'Right' : 'Left']: FINGERS.relaxed };
  // אחיזה אמיתית (13.11): המוט / העמוד / הצלע התחתונה של הלולאה עוברים בתוך כף היד, בקו של שורשי האצבעות. נקודת האחיזה
  // מחושבת מהעצמות (האמצע בין שורש המורה לשורש הזרת, מוזז אל כף היד ברדיוס המוט ועובי האצבע), פרק היד זז עד שהיא על ציר
  // המוט, ואז כל אצבע נסגרת פרק אחר פרק עד מגע (כמו היד של הפקח על המכשיר), והאגודל נסגר מהצד הנגדי
  if (hi && GRIP_NEW) { const Rr = axis ? poleR : 0.02, S = hand + 'Hand', RAD = [0.0085, 0.009, 0.0085, 0.0075], MAX = [95, 110, 85], GAP = 0.0015, hint = new THREE.Vector3(hand === 'Right' ? -0.6 : 0.6, -1, -0.3);
    const perp = p => { const r = p.sub(pole); return r.addScaledVector(ax, -r.dot(ax)); };
    for (let it = 0; it < 4; it++) { root.updateMatrixWorld(true);
      // קו שורשי האצבעות מקביל לציר המוט (אחרת המוט חוצה את כף היד באלכסון והזרת נשארת פתוחה)
      { const acr = W(B(S + 'Pinky1')).sub(W(B(S + 'Index1'))).normalize(), tg = ax.clone().multiplyScalar(Math.sign(acr.dot(ax)) || 1), q = new THREE.Quaternion().setFromUnitVectors(acr, tg);
        hd.quaternion.copy(hd.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q.multiply(hd.getWorldQuaternion(new THREE.Quaternion())))); root.updateMatrixWorld(true); }
      const c = W(B(S + 'Index1')).add(W(B(S + 'Pinky1'))).multiplyScalar(0.5).addScaledVector(hi.palm.clone().transformDirection(f1.matrixWorld), 0.009 + Rr).addScaledVector(hi.dm.clone().transformDirection(f1.matrixWorld), 0.01 - Rr);   // מוט עבה יושב עמוק יותר בכף היד (מתחת לשורשי האצבעות), כך שגם הפרק הראשון נסגר סביבו
      const d = perp(c).negate(); if (d.length() < 0.0008) break;
      const hq = hd.getWorldQuaternion(new THREE.Quaternion()); twoBone(B(hand + 'Arm'), B(hand + 'ForeArm'), hd, W(hd).add(d), hint); root.updateMatrixWorld(true);
      hd.quaternion.copy(hd.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(hq)); }
    const FPg = root.userData.fingerPose[hand] = { curl: [0, 1, 2, 3].map(() => [0, 0, 0]), add: 0.9, thumb: 0 }, pre = (axis && !rail ? FINGERS.hook : FINGERS.wrap).curl;
    hi.fingers.forEach((Fg, f) => { const fr0 = [0, Fg.seg[0] / Fg.L, (Fg.seg[0] + Fg.seg[1]) / Fg.L], c = FPg.curl[f];
      // מגע נבדק רק על הפרק שנסגר עכשיו: כשהוא משיק למוט, הפרקים שאחריו (עדיין ישרים) מחוץ לו, והם נסגרים בתורם —
      // כך האצבע מקיפה את המוט עד הקצה ולא נעצרת כשהקצה הישר נוגע בו ראשון
      const fr1 = [fr0[1], fr0[2], 1], hit = k => { for (let j = 1; j <= 6; j++) if (perp(fingerPoint(root, hand, f, fr0[k] + (fr1[k] - fr0[k]) * j / 6)).length() < Rr + RAD[f] + GAP) return true; return false; };
      for (let k = 0; k < 3; k++) { let found = false; for (let a = 0; a < MAX[k]; a += 2) { c[k] = a + 2; if (hit(k)) { c[k] = a; found = true; break; } }
        if (!found) { c[k] = f > 0 ? FPg.curl[f - 1][k] : pre[f][k]; while (c[k] > 0 && hit(k)) c[k] -= 2; } } });
    const thit = () => { for (let j = 3; j <= 8; j++) if (perp(thumbPoint(root, hand, j / 8)).length() < Rr + 0.0095 + GAP) return true; return false; };
    // האגודל כוון לפני שכף היד הוזזה אל המוט, ואחרי ההזזה הוא נשאר בתוך המוט (ולכן לא התכופף בכלל, שלמה 15.11):
    // מסובבים אותו סביב ציר המוט, בזווית הקטנה ביותר (לכאן או לכאן) שבה הוא כולו מחוץ למוט — ואז הוא נסגר עליו עד מגע
    if (th && thit()) { const q0 = th.quaternion.clone(), pq = th.parent.getWorldQuaternion(new THREE.Quaternion()).invert(), wq0 = th.getWorldQuaternion(new THREE.Quaternion()); let ok = false;
      for (let a = 3; a <= 90 && !ok; a += 3) for (const sg of [1, -1]) { th.quaternion.copy(pq).multiply(new THREE.Quaternion().setFromAxisAngle(ax, THREE.MathUtils.degToRad(sg * a)).multiply(wq0)); root.updateMatrixWorld(true); if (!thit()) { ok = true; break; } }
      if (!ok) { th.quaternion.copy(q0); root.updateMatrixWorld(true); } }
    if (thit()) FPg.thumb = 0; else { for (let t = 0; t < 70; t += 2) { FPg.thumb = t + 2; if (thit()) { FPg.thumb = t; break; } }
      if (FPg.thumb >= 70) FPg.thumb = 30; }
    // לבדיקות: כמה כל אצבע מקיפה את המוט (מעלות סביב הציר, משורש האצבע עד הקצה) והמרחק של ציר האצבע ממרכז המוט
    // thumbGap: המרווח הקטן ביותר בין האגודל (ציר האגודל פחות העובי שלו) לפני המוט — שלילי: האגודל בתוך המוט
    const thumbGap = () => { let m = 9; for (let j = 3; j <= 8; j++) m = Math.min(m, perp(thumbPoint(root, hand, j / 8)).length() - Rr - 0.0095); return +m.toFixed(4); };
    root.userData.grip = { curl: FPg.curl.map(c => [...c]), thumb: FPg.thumb, thumbGap: thumbGap(), R: Rr, wrap: hi.fingers.map((Fg, f) => { const a = perp(fingerPoint(root, hand, f, 0)), b = perp(fingerPoint(root, hand, f, 1)); return [Math.round(Math.acos(THREE.MathUtils.clamp(a.clone().normalize().dot(b.clone().normalize()), -1, 1)) * 57.3), +a.length().toFixed(3), +b.length().toFixed(3)]; }) }; }
  root.updateMatrixWorld(true);
  if (rail) shift.z += 0.1;   // ליד המחזיק של הרצועה, לא עליו
  return { root, origin, hip: W(hips).sub(origin), hand: W(hd).sub(origin), shift, rail };
}

// ---------- אנשים
// כמה דגמים שונים של אנשים (MPFB), כל אחד עם הטקסטורות שלו. הגיוון הנוסף: גוון עדין לבגדים ושינוי קטן בגובה.
// במצב ?placeholders — דמויות פשוטות בצבעים אחידים (כמו קודם)
// הגיל של כל דגם (tools/person_variants.py): מבוגרים יושבים ראשונים, צעירים משאירים מקום
const AGE = { person_3: 'old', person_4: 'old', person_2: 'young', person_6: 'young' };
const XFER_MAX = 40;                        // הולכים למעבר בבת אחת לכל היותר (השאר — כמו יורדים רגילים)
const SIT_MAX = 256, SIT_GAP = 0.012;
// רמת פירוט לאנשים (PeopleLayer.lodPick): דמות מלאה עד near מ' מהמצלמה (מי שכבר מלא — עד far), לכל היותר max; ?nolod — כולם מלאים (להשוואה)
export const LOD = { on: !(typeof location !== 'undefined' && new URLSearchParams(location.search).has('nolod')), near: 190, far: 230, max: 60, stick: 12 };
export const STAND_POLE = { dx: 0.34, dxL: 0.24, dz: 0.12, dzL: 0.16 };   // ליד העמוד (34 ס"מ לצד החלון, 12 מאחוריו): כך הפנים והכרטיס נראים מהמעבר דרך הרווח שבין העמודים
// ידית תלויה: הטבעת (x = ±0.50, הצלע התחתונה בגובה 2.271 באוטובוס = 1.596 מעל הרצפה) — לצד המעבר של האגן ומעט לפניו
// הרצועה התלויה (straps.js): לולאה צהובה במישור y-z מתחת למוט שבתקרה (x = ±0.50), התחתית 1.83 מ' מעל הרצפה.
// העומד לצידה, מחוץ למעבר (האגן 25 ס"מ ממנה ו-4 ס"מ מאחוריה), והיד שבצד המעבר סוגרת על הצד הקרוב של הלולאה,
// 7 ס"מ מעל התחתית (side — חצי הרוחב שם), כמו על עמוד: אגרוף סביב הרצועה, האגודל למעלה
// שלבי ההגשה של כרטיס לפקח (reachPose): כמה מהדרך בכל שלב. people.audit בודק את כולם
export const REACH_FR = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1];
// בלי כרטיס: כמה כף היד עולה ויוצאת קדימה (יושב, עומד), משיכת הכתפיים ונענוע הראש (מעלות)
// יושב: המרפק נשאר ליד הגוף (הזרוע העליונה כמעט אנכית, EMPTY_ELBOW — כיוון: אל המעבר, למטה, קדימה) והאמה עולה קדימה, אל המעבר
// (EMPTY_FORE) עד גובה החזה, כף היד פתוחה כלפי מעלה — "אין לי" שרואים מעל המשענת שלפניו
export const EMPTY_UP = [0.2, 0.2], EMPTY_FWD = [0.16, 0.12], EMPTY_SHRUG = 10, EMPTY_SHAKE = 20, EMPTY_ELBOW = [0.3, -1, 0.2], EMPTY_FORE = [0.8, 1, 0.5];
// יושב: גם היד השנייה (שבצד החלון או השכן) עולה, פתוחה כלפי מעלה — שתי כפות ידיים בגובה החזה. פחות החוצה מהיד שבצד המעבר
// (לא אל הקיר או אל השכן). EMPTY_ELBOW2/EMPTY_FORE2 — כמו EMPTY_ELBOW/EMPTY_FORE, ו-x החוצה (אל הצד הרחוק מהמעבר)
export const EMPTY_ELBOW2 = [0.26, -1, 0.3], EMPTY_FORE2 = [0.5, 0.8, 1];
// יושב בלי כרטיס: כמה הגו מסתובב אל המעבר (מעלות: גב תחתון, חזה), ועוד כמה הידיים פונות אליו מעבר לזה — הכפות מוצגות לפקח
export const EMPTY_TWIST = [8, 14, 10];
// עומד שמגיש כרטיס (reachPose): כמה הגו מסתובב אל המעבר (מעלות: גב תחתון, חזה), לאן כף היד יוצאת מהכתף (כיוון: אל המעבר,
// למטה, קדימה; ואיזה חלק מאורך הזרוע), ולאן המרפק פונה (החוצה, לצד החלון, ולמטה) — הזרוע העליונה נמוכה והאמה לפני הגוף
// הכרטיס יוצא אל המעבר (ולא רק קדימה): הפקח עומד במעבר, כמעט מול הפנים — כרטיס שרחוק קדימה נשאר בצד של התמונה, והמכשיר
// לא הגיע אליו (שלמה 16.11). ליד העמוד שליד הדלת — אל הרווח שבין העמודים. strap/pole — אפשר לכוונן כל אחיזה לחוד
export const STAND_REACH = { strap: { twist: [20, 34], dir: [0.85, -0.25, 0.5], len: 0.9 }, pole: { twist: [20, 34], dir: [0.85, -0.25, 0.5], len: 0.9 }, elbow: [-0.7, -0.8, -0.2], abduct: 12 };
const standReach = grip => /Strap/.test(grip || '') ? STAND_REACH.strap : STAND_REACH.pole;
export const STRAP = { dx: 0.25, dz: 0.04, pull: 0.03, h: 1.80, r: 0.009, side: 0.14 };
export const RAIL_H = 2.0, RAIL_GRIP_R = 0.016;   // המוט האורכי שממנו תלויות הרצועות (straps.js): גבוהים מחזיקים בו, בזרוע כמעט ישרה   // h — הצלע התחתונה של הלולאה; pull — כמה היא נמשכת אל העומד (הרצועה מתוחה מעט)
export const gripHand = g => (g === 'Right' || g === 'StrapR' ? 'Right' : 'Left');
// העמוד ביחס לאגן של העומד: לצד המעבר ולפניו (בצד הדלת — קרוב יותר, כדי שהיד השנייה לא תהיה מאחורי מאחז הדלת)
// תנוחת הידיים של היושבים, לפי הדגם (people.json): טלפון ביד אחת (והיד השנייה על הירך), או שתי הידיים על הירכיים;
// הצד של היד שמחזיקה; והאם יד שהאמה שלה נוגעת בגוף זזה קדימה על הירך (נבחר לכל דגם לפי מה שיוצא בלי חפיפות)
const POSE_OF = [['phone', 'Right', true], ['thighs', 'Left', false], ['phone', 'Left', true], ['thighs', 'Left', false], ['phone', 'Left', true], ['thighs', 'Left', false], ['thighs', 'Left', false], ['thighs', 'Left', true], ['thighs', 'Left', false]];
const SKIN = [0xe9c6aa, 0xd9ab8a, 0xbf8b67, 0x8f5d3e, 0xf2d6c2, 0xc99a78];
const CLOTH = [0x0ea5e9, 0x1e3a8a, 0xef4444, 0x22c55e, 0xf8fafc, 0x334155, 0xf59e0b, 0x8b5cf6, 0x0f766e, 0xdb2777, 0x94a3b8, 0x7c2d12];
const HAIR = [0x1c1917, 0x3f2a1d, 0x6b4f2f, 0x0c0a09, 0xa8a29e];
const hash = i => { const x = Math.sin(i * 91.7 + 13.3) * 43758.5453; return x - Math.floor(x); };
// ה-m מטרים הראשונים של מסלול (נקודות three)
function cutV(pts, m) {
  const out = [pts[0]]; let s = 0;
  for (let i = 0; i + 1 < pts.length; i++) { const l = pts[i].distanceTo(pts[i + 1]); if (s + l >= m) { out.push(pts[i].clone().lerp(pts[i + 1], (m - s) / (l || 1))); break; } out.push(pts[i + 1]); s += l; }
  return out;
}
export function personColors(id) {
  return { skin: SKIN[Math.floor(hash(id) * SKIN.length)], cloth: CLOTH[Math.floor(hash(id + 3) * CLOTH.length)],
    hair: HAIR[Math.floor(hash(id + 5) * HAIR.length)], shoes: 0x27272a };
}
// גוונים עדינים לבגדים (כפל על הטקסטורה): אותו בגד בכמה צבעים, בלי צבעים צעקניים
const CLOTH_TINT = [[1, 1, 1], [1, 1, 1], [1.08, 0.94, 0.84], [0.84, 0.92, 1.06], [0.72, 0.72, 0.74], [1.1, 1.08, 1.04],
  [0.95, 1.02, 0.9], [1.06, 0.88, 0.88], [0.9, 0.86, 1.0]];
// המראות של הנוסעים — כמו באוטובוס עירוני בארץ: חיילים במדים זיתיים עם תיק גב גדול (בלי סמלים), תלמידים בחולצת
// בית ספר תכלת/לבנה עם סמל קטן ותיק גדול, סטודנטים עם תיק מחשב, מבוגרים עם שקית קניות, עובדים באפוד זוהר,
// כיפה סרוגה לחלק מהגברים (דגמים 0, 4, 6, 8) ומטפחת לחלק מהנשים (1, 2, 3), ובגדים יומיומיים. לכל דגם (vi) כמה מראות, בלי לשנות שלד או תנועה.
// shirt/pants — מהפלטות SHIRTS/PANTS_P (null — הבגד המקורי בגוון עדין); pat: 1 פסים, 2 אפוד זוהר, 3 בית ספר, 4 מדים, 5 משבצות;
// short — שרוול קצר; strap: 1 תיק גב, 2 תיק צד; acc — אביזרים (markInsp: out.acc); hair/shoes — גוון לשיער ולנעליים; w — משקל
const L_ = (vi, name, o = {}) => ({ vi, name, shirt: null, pants: 0, pat: 0, short: false, strap: 0, acc: [], hair: null, shoes: null, w: 1, ...o });
const ARMY = { shirt: 2, pants: 2, pat: 4, strap: 1, acc: ['army'], shoes: 0x5a4632 };
export const LOOKS = [
  L_(0, 'יומיומי', { w: 2 }), L_(0, 'חייל', ARMY), L_(0, 'כיפה, חולצה לבנה', { shirt: 0, pants: 1, acc: ['kippah'] }), L_(0, 'עובד באפוד זוהר', { shirt: 3, pants: 0, pat: 2 }), L_(0, 'סטודנט', { shirt: 5, pants: 0, short: true, strap: 2, acc: ['side'], hair: 0x8a6a4a }),
  L_(1, 'יומיומית', { w: 2 }), L_(1, 'תלמידה', { shirt: 1, pants: 0, pat: 3, short: true, strap: 1, acc: ['school'] }), L_(1, 'חיילת', ARMY), L_(1, 'סטודנטית', { shirt: 12, pants: 0, short: true, strap: 2, acc: ['side'], hair: 0x5a3a26 }), L_(1, 'מטפחת', { shirt: 9, pants: 6, acc: ['scarf'] }),
  L_(2, 'יומיומית', { w: 2 }), L_(2, 'עובדת', { shirt: 4, pants: 4, pat: 2 }), L_(2, 'מטפחת', { shirt: 1, pants: 5, acc: ['scarf'] }), L_(2, 'חולצה ירוקה', { shirt: 8, pants: 0, short: true }),
  L_(3, 'יומיומית', { w: 2 }), L_(3, 'מטפחת', { shirt: 6, pants: 1, acc: ['scarf'] }), L_(3, 'עם קניות', { shirt: 9, pants: 4, acc: ['shop'] }), L_(3, 'מטפחת וקניות', { shirt: 11, pants: 1, acc: ['scarf', 'shop'] }),
  L_(4, 'חליפה', { w: 2 }), L_(4, 'חליפה וכיפה', { acc: ['kippah'] }), L_(4, 'עם קניות', { shirt: 5, pants: 3, acc: ['shop'] }), L_(4, 'כיפה, חולצה לבנה', { shirt: 0, pants: 1, acc: ['kippah'] }),
  L_(5, 'יומיומית', { w: 2 }), L_(5, 'חיילת', ARMY), L_(5, 'סטודנטית', { shirt: 13, pants: 0, strap: 2, acc: ['side'] }), L_(5, 'חולצה אדומה', { shirt: 7, pants: 1, short: true, hair: 0x6a4a30 }),
  L_(6, 'יומיומי', { w: 2 }), L_(6, 'תלמיד', { shirt: 0, pants: 5, pat: 3, short: true, strap: 1, acc: ['school'] }), L_(6, 'תלמיד עם כיפה', { shirt: 1, pants: 1, pat: 3, short: true, strap: 1, acc: ['school', 'kippah'] }), L_(6, 'חולצה כתומה', { shirt: 4, pants: 0, short: true, hair: 0x3a2618 }),
  L_(7, 'יומיומית', { w: 2 }), L_(7, 'חולצה ירוקה', { shirt: 8, pants: 0, short: true }), L_(7, 'סטודנטית', { shirt: 14, pants: 1, strap: 2, acc: ['side'] }), L_(7, 'חיילת', ARMY),
  L_(8, 'יומיומי', { w: 2 }), L_(8, 'חייל', ARMY), L_(8, 'כיפה', { shirt: 0, pants: 1, acc: ['kippah'] }), L_(8, 'עובד', { shirt: 3, pants: 4, pat: 2 }), L_(8, 'משבצות', { shirt: 7, pants: 0, pat: 5 }),
  L_(0,'מטייל',{shirt:8,pants:3,short:true,strap:1,acc:['sunhat','pack']}),
  L_(1,'בדרך לרכבת',{shirt:13,pants:1,acc:['audio','side'],strap:2}),
  L_(2,'בדרך ללימודים',{shirt:6,pants:0,acc:['audio','school'],strap:1}),
  L_(3,'טיול בשמש',{shirt:14,pants:4,acc:['sunhat','shop']}),
  L_(4,'טיול בוקר',{shirt:1,pants:4,pat:1,acc:['sunhat']}),
  L_(5,'אחרי העבודה',{shirt:11,pants:0,acc:['audio'],short:true}),
  L_(6,'אימון',{shirt:13,pants:1,short:true,acc:['visor','pack'],strap:1}),
  L_(7,'עם תרמיל',{shirt:15,pants:3,short:true,acc:['pack','sunhat'],strap:1}),
  L_(8,'בדרך למשרד',{shirt:1,pants:4,pat:5,acc:['audio','side'],strap:2}),
  L_(0,'שעת ערב',{shirt:10,pants:0,shoes:0xeceae4,acc:['audio']}),
  L_(6,'אחרי הלימודים',{shirt:7,pants:5,acc:['visor','school'],strap:1}),
  L_(8,'הליכה בפארק',{shirt:0,pants:6,short:true,acc:['visor']}),
  L_(0,'מוזיקה בדרך',{acc:['audio']}),
  L_(2,'מטפחת וחולצת פסים',{acc:['scarf']}),
  L_(6,'בדרך לחוג',{acc:['pack'],strap:1}),
  L_(9,'בדרך לעבודה',{shirt:11,pants:1,pat:5,w:2}),
  L_(9,'מילואים',{...ARMY}),
  L_(9,'עם אוזניות',{shirt:6,pants:4,acc:['audio']}),
  L_(10,'בדרך לשוק',{shirt:8,pants:5,pat:1,w:2}),
  L_(10,'טיול בגליל',{shirt:7,pants:4,acc:['sunhat','pack'],strap:1}),
  L_(10,'בדרך למכללה',{shirt:15,pants:0,acc:['side'],strap:2}),
  L_(11,'בדרך לספרייה',{shirt:3,pants:6,pat:5,w:2}),
  L_(11,'אחרי אימון',{shirt:5,pants:3,short:true,acc:['audio']}),
  L_(11,'תיק גב כחול',{shirt:9,pants:1,acc:['pack'],strap:1}),
];
const ACC_COLOR = { audio:[0x414958,0xdbd8d1,0x85473f], sunhat:[0xcbb688,0x9d7956,0xe6cea4], visor:[0x7d3630,0x134c45,0x495675], kippah: [0x1d2a44, 0xf0f0f0, 0x3a3a3a, 0x7a2a2a], scarf: [0x6e2337, 0x22324f, 0x2a2a2e, 0x9a7b5a, 0x4a3d6b], pack: [0x23272e, 0x1f3a5f, 0x7a2a2a], school: [0xd23a3a, 0x2b6cb0, 0x3f8a4a, 0xe08a1e], army: [0x4f5638], side: [0x1d1e22, 0x3a3f47], shop: [0xf2f2ee, 0xcfe3f2, 0xf2d6dc] };
function partKind(name) {
  const n = name.toLowerCase();
  if (n.includes('shoe') || n.includes('boot')) return 'shoes';
  if (/brow|lash/.test(n)) return 'brow';            // גבות וריסים — נפרדים מהשיער (מטפחת מסתירה את השיער, לא את הגבות)
  if (/hair|short0|long0|bob0|ponytail|braid|afro/.test(n)) return 'hair';
  if (/eye|cornea|low-poly|high-poly/.test(n)) return 'eyes';
  if (/body|lips|nail|ears|skin|teeth|tongue/.test(n)) return 'skin';
  return 'cloth';
}
// חומר למשחק: Lambert עם הטקסטורה המקורית. שקיפות "חתוכה" (alphaTest) במקום שקיפות אמיתית —
// כך שיער וגבות נראים נכון גם בלי למיין את כל הדמויות
const complexion={value:null}, skinReady={value:0};
function loadComplexion(){
  if(complexion.value || typeof window==='undefined')return;
  const t=new THREE.TextureLoader().load(new URL('../assets/people/complexions.webp',import.meta.url).href,
    ()=>{skinReady.value=1;},undefined,()=>{skinReady.value=0;});
  t.flipY=false;t.colorSpace=THREE.SRGBColorSpace;
  complexion.value=t;
}
function addPortraitCoord(shader){
  shader.vertexShader='attribute vec3 vest; varying vec3 vDetail;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vDetail=vest;
  `);
  shader.fragmentShader='varying vec3 vDetail;\n'+shader.fragmentShader;
}
// The bus layer can be created before the pedestrian pool. Compute
// the same cached face coordinates in either initialization order.
function driverPortrait(gltf){
  markInsp(gltf);
  return gameMaterial;
}
function gameMaterial(m, kind) {
  const card = kind === 'hair' || kind === 'brow';   // שיער, גבות וריסים — שקיפות חתוכה של 0.5
  const Surface = kind==='eyes' || kind==='skin' ? THREE.MeshPhongMaterial : THREE.MeshLambertMaterial;
  const out = new Surface({
    name: m.name, map: m.map || null, normalMap: m.normalMap || null, color: m.color ? m.color.clone() : new THREE.Color(1, 1, 1),
    alphaTest: m.map ? 0.5 : 0, transparent: false, side: kind === 'skin' || kind === 'eyes' ? THREE.FrontSide : THREE.DoubleSide,
  });
  if (out.map) out.map.anisotropy = 4;
  if (!card && out.map) out.alphaTest = 0.35;
  out.userData.kind = kind;
  if (kind === 'hair') out.userData.outerHair = m.name !== 'hair_cap';
  // כיפת השיער (hair_cap, בלי טקסטורה) — בצבע של השיער של אותו דגם (כמו בקובץ): מבעד לקווצות רואים את אותו צבע, לא נקודות כהות
  if (kind === 'hair') {
    out.normalMap=null;
    loadFibres();
    const comb=new THREE.Vector3().fromArray(m.userData.comb||[0,0,0]);
    if(out.map)out.alphaTest=comb.z>.5 ? .45 : .54;
    // Use the existing two-channel fibre map for both the long strands
    // and the short curls. No separate geometry or draw per strand.
    out.onBeforeCompile=shader=>{
      addPortraitCoord(shader);
      shader.uniforms.groom=fibreField;
      shader.uniforms.hairCut={value:comb};
      shader.fragmentShader='uniform sampler2D groom; uniform vec3 hairCut;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
        vec3 hairBase=diffuseColor.rgb;
        #include <map_fragment>
        bool swept=hairCut.z<0.;
        vec3 p=swept ? vec3(0.,.06,.01) : vDetail;
        float density=hairCut.y;
        float lift=smoothstep(-.05,.09,p.y);
        float sweep=hairCut.x;
        float wave=.026*sin(46.*p.y+14.*p.x+19.*p.z);
        // Integer repeats keep the back seam continuous even for tight curls.
        float repeatCount=density>.6 ? 11. : 5.;
        float around=atan(p.x,p.z+.00001)*repeatCount*.15915494;
        float flow=around+sweep*lift*.36+wave+.17*p.x*lift;
        vec2 st=vec2(flow,(5.+10.*density)*p.y-1.2*p.z);
        if(swept)st=vDetail.xy;
        vec2 dx=dFdx(st),dy=dFdy(st);
        dx.x-=repeatCount*round(dx.x/repeatCount);
        dy.x-=repeatCount*round(dy.x/repeatCount);
        float tail=max(0.,hairCut.z)*(1.-smoothstep(-.18,-.097,p.z));
        vec2 crown=vec2(p.x*9.-sweep*5.*p.z+wave,p.z*5.5);
        vec2 cut=mix(crown,vec2(8.*p.x+wave,p.y*5.),tail)*(1.+density);
        vec2 dcx=dFdx(cut),dcy=dFdy(cut);
        // Fade to the averaged field before omitting both close-up samples.
        float proximity=1.-smoothstep(16.,64.,dot(vViewPosition,vViewPosition));
        float lock=.5;
        if(proximity>0.){
          vec2 grain=textureGrad(groom,st,dx,dy).rg;
          vec2 detail=swept ? grain : textureGrad(groom,cut,dcx,dcy).rg;
          float top=smoothstep(.027,.089,p.y)*(1.-smoothstep(.044,.098,length(p.xz)));
          grain=mix(grain,detail,max(top,tail));
          lock=mix(.5,mix(grain.r,grain.g,density),proximity);
        }
        float light=(.43+1.14*lock)*(.86+.14*lift);
        if(swept)light*=vDetail.z;
        if(hairCut.z < -1.5 && vDetail.y < .028){
          float tip=.021*proximity*clamp(1.15-1.4*lock,0.,1.);
          if(vDetail.y<tip)discard;
          light*=.8+.2*smoothstep(0.,.028,vDetail.y);
        }
        diffuseColor.rgb=mix(hairBase,diffuseColor.rgb,.17)*light;
      `).replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        // The underside of a folded card still uses the outward scalp normal.
        #ifdef DOUBLE_SIDED
          normal*=faceDirection;
        #endif
      `).replace('#include <opaque_fragment>',`
        float rim=1.-abs(dot(normal,normalize(vViewPosition)));
        // A broad highlight breaks up the flat cap on the darker cuts.
        float band=max(0.,1.-abs(normal.y-.38)*2.15);
        float sheen=(.048+.13*rim*rim+.13*band*band)*(.13+1.24*lock)*(.79+.44*lift);
        outgoingLight+=sqrt(max(outgoingLight,vec3(0.)))*sheen;
        #include <opaque_fragment>
      `);
    };
    out.customProgramCacheKey=()=> 'hair-comb-v5';
  }
  if(kind==='eyes'){
    out.specular.setHex(0x707276);
    out.shininess=66;
    out.onBeforeCompile=shader=>{
      addPortraitCoord(shader);
      eyeAnimation(shader,passengerSeconds);
      shader.uniforms.lidAtlas=complexion;
      shader.uniforms.lidReady=skinReady;
      shader.fragmentShader='uniform sampler2D lidAtlas; uniform float lidReady;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        if(vDetail.z<0.){
          if(lidReady<.5)discard;
          vec3 lidColor=texture2D(lidAtlas,vDetail.xy).rgb;
          diffuseColor.rgb=lidColor*clamp(-vDetail.z,.25,1.);
          diffuseColor.a=1.;
        }else if(vDetail.z>0.){
          vec2 xy=vDetail.xy;
          float r=length(xy);
          float blur=clamp(fwidth(r)*.45,.04,.44);
          float rays=sin(atan(xy.y,xy.x+.00001)*34.+r*3.);
          vec3 iris=mix(vec3(.038,.018,.012),vec3(.155,.084,.044),vDetail.z);
          iris*=.84-.34*xy.y+.13*rays*(1.-smoothstep(.04,.21,blur));
          iris=mix(vec3(.005,.004,.003),iris,smoothstep(.39-blur,.39+blur,r));
          iris*=1.-.68*smoothstep(.76,.97,r);
          vec3 sclera=vec3(.39,.36,.345)*(1.-.48*smoothstep(-.18,.72,xy.y));
          vec3 eye=mix(iris,sclera,smoothstep(1.-blur,1.+blur,r));
          float spark=1.-smoothstep(.04,.19+blur*.35,length(xy-vec2(-.24,.30)));
          diffuseColor.rgb=mix(eye,vec3(.67),spark*(1.-smoothstep(.1,.42,blur)));
        }
      `).replace('#include <specularmap_fragment>',`
        #include <specularmap_fragment>
        // The lids share the globe material but have a matte skin response.
        if(vDetail.z<0.)specularStrength*=.025;
        else specularStrength*=.54;
      `);
    };
    out.customProgramCacheKey=()=> 'passenger-iris-v5';
  }
  if(kind==='brow'){
    if(/brow/i.test(m.name) && m.userData?.atlasBrow){
      out.onBeforeCompile=shader=>{
        shader.uniforms.atlasBrows=skinReady;
        shader.fragmentShader='uniform float atlasBrows;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>','#include <alphatest_fragment>\n if(atlasBrows>0.5)discard;');
      };
      out.customProgramCacheKey=()=> 'atlas-brows';
    }
    out.normalMap=null;
    out.alphaTest=.29;
    out.alphaToCoverage=true;
    out.color.setRGB(.55,.42,.34);
  }
  if(kind==='skin' && out.map){
    out.specular.setHex(0x231c18);
    out.shininess=21;
    loadComplexion();
    out.onBeforeCompile=shader=>{
      shader.uniforms.complexion=complexion;
      shader.uniforms.skinReady=skinReady;
      shader.vertexShader='attribute vec3 vest; varying vec3 faceCoord;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        faceCoord=vest;
      `);
      shader.fragmentShader='uniform sampler2D complexion; uniform float skinReady; varying vec3 faceCoord;\n'+shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        vec3 skinTone=diffuseColor.rgb;
        float neckShade=clamp(-faceCoord.z,0.,.65);
        skinTone*=1.-neckShade;
        if(faceCoord.z>0.001 && skinReady>0.5){
          vec3 detail=texture2D(complexion,faceCoord.xy).rgb;
          skinTone=mix(skinTone,detail,faceCoord.z);
        }
        diffuseColor.rgb=mix(skinTone,sqrt(max(skinTone,vec3(0.0))),vec3(.085,.074,.066));
      `).replace('#include <opaque_fragment>',`
        // Soft indirect skin response in shaded sockets. Scales with the
        // scene lights, including the dim illumination on night services.
        vec3 bounce=reflectedLight.indirectDiffuse;
        float shadow=1.-smoothstep(.02,.38,dot(reflectedLight.directDiffuse,vec3(.33)));
        outgoingLight+=bounce*vec3(.49,.45,.43)*shadow;
        #include <opaque_fragment>
      `);
    };
    if(m.userData.stubble){
      const base=out.onBeforeCompile;
      out.onBeforeCompile=shader=>{
        base(shader);
        shader.fragmentShader=shader.fragmentShader.replace('skinTone=mix(skinTone,detail,faceCoord.z);', `
          skinTone=mix(skinTone,detail,faceCoord.z);
          vec2 jaw=faceCoord.xy*900.-vec2(155.,192.);
          float side=abs(jaw.x);
          float stubble=smoothstep(-4.,16.,jaw.y+side*.65-6.);
          float lip=1.-smoothstep(.73,1.44,length(jaw*vec2(.042,.108)));
          float moustache=smoothstep(-18.,-10.,jaw.y)*(1.-smoothstep(17.,24.,side));
          float cover=max(stubble,moustache)*(1.-lip)*smoothstep(.0,.84,faceCoord.z);
          float grain=fract(sin(dot(floor(jaw*2.),vec2(7.19,37.47)))*1931.47);
          float hairs=mix(.48+.23*grain,.57,smoothstep(.45,1.65,fwidth(jaw.x)));
          skinTone=mix(skinTone,skinTone*vec3(.26,.33,.4)+.014,cover*hairs);
        `);
      };
    }
    out.customProgramCacheKey=()=> m.userData.stubble?'skin-stubble-v1':'skin-atlas-v3';
  }
  if (kind === 'cloth') vestShader(out);
  return out;
}
// פקח (כמו פקחי התחבורה הציבורית בארץ): חולצה תכלת בשרוול קצר, מכנסיים ונעליים שחורים, כובע מצחייה שחור,
// רצועה שחורה באלכסון מהכתף לירך עם תיק קטן, מצלמת גוף על החזה, ולפעמים עניבה כהה; בעמידה — מכשיר בדיקה ביד.
// הבגדים — בשיידר של הבגד, רק למי שהגוון שלו מסומן (INSP_FLAG; עם עניבה — INSP_TIE), לפי האזור של כל קודקוד
// (markInsp: גו, זרוע עליונה, אמה, רגליים) ומיקומו על הגו. הכובע והמכשיר — רשתות קטנות (PeopleLayer). הפנים והידיים — כמו תמיד
export const INSP_FLAG = 4, INSP_TIE = 5;
const SHIRT = new THREE.Color(0xbcd4ee), PANTS = new THREE.Color(0x15171b), DARK = new THREE.Color(0x0c0d10), TIE = new THREE.Color(0x1f2a44);
// בגדים של נוסעים (LOOKS): צבע לחולצה ולמכנסיים מתוך הפלטות, ודוגמה. מקודדים בגוון של הבגד (ערכים מ-10 ומעלה):
// r = 10 + חולצה, g = 10 + מכנסיים (+50 — שרוול קצר), b = 10 + דוגמה (+10 — רצועות תיק גב, +20 — רצועה באלכסון)
export const SHIRTS = [0xf4f4f2, 0xa9cdec, 0x5d6440, 0xd9ff3a, 0xff8a1e, 0x8d9096, 0x22324f, 0xb3312c, 0x3f7d4a, 0xcdbb98, 0x1d1e22, 0x6e2337, 0xe39ab3, 0x2b8a8a, 0xe7d36a, 0x7a5a9e];
export const PANTS_P = [0x2f4a72, 0x16171a, 0x55593a, 0xc8b38c, 0x5c5f66, 0x1f2b44, 0x3b2f2a];
const SHIRT_U = SHIRTS.map(c => new THREE.Color(c)), PANTS_U = PANTS_P.map(c => new THREE.Color(c));
function vestShader(m) {
  loadFibres();
  const U = m.userData.insp = { skinC: { value: new THREE.Color(0.75, 0.56, 0.44) }, vTop: { value: 0.5 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { threadField:fibreField, shirtC: { value: SHIRT }, pantsC: { value: PANTS }, darkC: { value: DARK }, tieC: { value: TIE }, skinC: U.skinC, vTop: U.vTop, shirtP: { value: SHIRT_U }, pantsP: { value: PANTS_U } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 vest;\nvarying vec3 vVest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVest = vest;');
    sh.fragmentShader = fabricFunctions + sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vVest;\nuniform vec3 shirtC, pantsC, darkC, tieC, skinC;\nuniform vec3 shirtP[16];\nuniform vec3 pantsP[7];\nuniform float vTop;')
      .replace('#include <color_fragment>', `float inspF = diffuse.r; vec3 code = diffuse;
#ifdef USE_COLOR
if (vColor.r > inspF) { inspF = vColor.r; code = vColor.rgb; }
#endif
#include <color_fragment>
vec2 texelSize = fwidth(vVest.yz);
float dv = texelSize.y/max(.2, vTop);
if (inspF > 9.5) {
  // נוסע בבגדים מהפלטה (LOOKS): הצבע מהפלטה, הקפלים מהטקסטורה
  vec3 base = diffuseColor.rgb / max(code, vec3(1.0));
  float lum = clamp(dot(base, vec3(0.299, 0.587, 0.114)), 0.0, 1.0), sh = 0.61 + 0.68 * sqrt(lum);
  float si = floor(code.r + 0.01) - 10.0, gi = floor(code.g + 0.01) - 10.0, bi = floor(code.b + 0.01) - 10.0;
  float shortS = step(49.5, gi); gi -= 50.0 * shortS;
  float strap = floor(bi / 10.0 + 0.001); float pat = bi - 10.0 * strap;
  vec3 sc = shirtP[int(clamp(si, 0.0, 15.0))], pc = pantsP[int(clamp(gi, 0.0, 6.0))];
  float reg = floor(vVest.x + 0.01), front = step(0.25, vVest.x - reg);
  float u = vVest.y, v = vVest.z / max(0.2, vTop);
  if (reg > 0.5 && reg < 3.5) {
    vec3 c = sc;
    if (pat > 0.5 && pat < 1.5) c = mix(sc, vec3(0.95), .75*wovenStripe(v*9.,.42,dv*9.));                       // פסים
    if (pat > 1.5 && pat < 2.5 && reg < 2.5 && (abs(v - 0.38) < 0.035 || abs(v - 0.58) < 0.035)) c = vec3(0.86, 0.88, 0.9);   // אפוד זוהר: פסים מחזירי אור
    if (pat > 2.5 && pat < 3.5 && reg < 1.5 && front > 0.5 && length(vec2(u - 0.08, v - 0.66)) < 0.045) c = vec3(0.12, 0.28, 0.6);   // חולצת בית ספר: סמל קטן
    if (pat > 3.5 && pat < 4.5 && fract(u * 11.0 + v * 3.0) < 0.5 && fract(v * 7.0 - u * 2.0) < 0.5) c = sc * 0.82;   // מנומר עדין (מדים)
    if (pat > 4.5 && pat < 5.5) {
      float sx = wovenStripe(u*8.,.2,texelSize.x*8.);
      float sy = wovenStripe(v*8.,.2,dv*8.);
      c = sc * (1. - .23*(sx+sy));
    }                     // משבצות
    if (reg < 1.5 && strap > .5 && strap < 1.5 && v > .45) {
      float edge=abs(abs(u) - (.085 + .026*(1.-v)));
      float halfPixel=clamp(texelSize.x*.5,.0004,.013);
      float webbing=1.-smoothstep(.021-halfPixel,.021+halfPixel,edge);
      float piping=1.-smoothstep(.0005,.0018+halfPixel,abs(edge-.017));
      c=mix(c,vec3(.034,.042,.055)+.058*piping,webbing);
    }
    if (reg < 1.5 && strap > 1.5 && abs(u - (0.16 - 0.32 * clamp((v - 0.06) / 0.9, 0.0, 1.0))) < 0.02 && v > 0.04) c = vec3(0.1);   // רצועה באלכסון
    if (reg > 2.5 && shortS > 0.5) c = skinC * (0.85 + 0.25 * lum) / sh;
    diffuseColor.rgb = c * sh;
  } else {
    vec3 c = pc;
    if (pat > 3.5 && pat < 4.5 && fract(u * 11.0 + v * 3.0) < 0.5 && fract(v * 7.0 - u * 2.0) < 0.5) c = pc * 0.82;
    diffuseColor.rgb = c * (0.8 + 0.45 * lum);
  }
} else if (inspF > 2.5) {
  vec3 base = diffuseColor.rgb / inspF;
  float lum = dot(base, vec3(0.299, 0.587, 0.114)), sh = 0.8 + 0.35 * lum;
  float reg = floor(vVest.x + 0.01), front = step(0.25, vVest.x - reg);
  float u = vVest.y, v = vVest.z / max(0.2, vTop);
  if (reg > 0.5 && reg < 2.5) {
    vec3 c = shirtC * sh;
    // רצועה באלכסון: מהכתף השמאלית (‎+u) לירך הימנית, מלפנים ומאחור; תיק קטן בירך; מצלמת גוף; עניבה
    float ul = -0.16 + 0.32 * clamp((v - 0.06) / 0.9, 0.0, 1.0);
    if (reg < 1.5 && abs(u - ul) < 0.026 && v > 0.04) c = darkC;
    if (reg < 1.5 && front > 0.5 && u < -0.05 && u > -0.11 && v > 0.62 && v < 0.72) c = darkC;   // מצלמת גוף — בצד ימין של החזה (הרצועה בשמאל)
    if (reg < 1.5 && front > 0.5 && inspF > 4.5 && abs(u) < 0.028 + 0.012 * step(0.86, v) && v > 0.22 && v < 0.96) c = tieC;
    diffuseColor.rgb = c;
  } else if (reg > 2.5 && reg < 3.5) diffuseColor.rgb = skinC * (0.85 + 0.25 * lum);     // אמה חשופה (שרוול קצר)
  else diffuseColor.rgb = pantsC * (0.9 + 0.4 * lum);
} else if (inspF > 1.8) {
  // Preserve the original sports shirt underneath a backpack.
  diffuseColor.rgb *= .5;
  float edge = abs(abs(vVest.y) - (.085 + .026*(1. - vVest.z/max(.2,vTop))));
  if(vVest.x >= 1. && vVest.x < 2. && vVest.z > vTop*.45)
    diffuseColor.rgb = mix(vec3(.027,.034,.047), diffuseColor.rgb, smoothstep(.018,.023,edge));
}
${fabricFinish}`);
  };
  m.customProgramCacheKey = () => 'passenger-cloth-v4';
}
// לכל קודקוד בבגדים: האזור (0 אגן ורגליים, 1 גו, 2 זרוע עליונה, 3 אמה; +0.5 — מלפנים. הסדר חשוב: הערך עובר אינטרפולציה בין
// קודקודים, ולכן אזורים שנוגעים זה בזה צמודים במספרים — בלי פס של אזור אחר בגבול) ומיקומו ביחס לאגן
// (u — לרוחב, שמאלה של הדמות חיובי; v — גובה מעל האגן), בתנוחת העמידה. נשמר בגאומטריה המקורית (vest) — משותף לכולם
const REGION = [[/^(LowerBack|Spine|Spine1|LeftShoulder|RightShoulder|Neck|Neck1)$/, 1], [/^(LeftArm|RightArm)$/, 2], [/^(LeftForeArm|RightForeArm|LeftHand|RightHand|LThumb|RThumb|LeftFingerBase|RightFingerBase|LeftHandFinger1|RightHandFinger1)$/, 3]];
function markInsp(gltf) {
  const root = gltf.scene; if (root.userData.insp) return root.userData.insp; 
  const idle = gltf.animations.find(a => /idle/i.test(a.name));
  const R = SkeletonUtils.clone(root);
  if (idle) { const mx = new THREE.AnimationMixer(R); mx.clipAction(idle).play(); mx.update(0); }
  const verts = skinVerts(R), srcs = []; root.traverse(o => { if (o.isMesh) srcs.push(o); });
  const hips = R.getObjectByName('Hips'), c = hips ? hips.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
  let top = 0, zf = -Infinity, minY = Infinity; const skull=new THREE.Box3(), skullPoint=new THREE.Vector3();
  const torso = [], hd = { n: 0, x: 0, z: 0, top: -Infinity, pts: [] };
  verts.forEach(({ o, P, N, kind }, k) => {
    for (let i = 1; i < P.length; i += 3) minY = Math.min(minY, P[i]);
    // הראש: קודקודי עור ושיער ששייכים לעצם הראש — המרכז והגובה העליון (לכובע)
    if ((kind === 'skin' || kind === 'hair') && o.isSkinnedMesh) {
      const gg = srcs[k].geometry, si0 = gg.attributes.skinIndex, sw0 = gg.attributes.skinWeight, bs = o.skeleton.bones;
      for (let i = 0; i < gg.attributes.position.count; i++) { let h = 0; for (let j = 0; j < 4; j++) if (bs[si0.getComponent(i, j)]?.name === 'Head') h += sw0.getComponent(i, j);
        if (h < 0.6) continue; const y = P[i * 3 + 1]; if (kind === 'skin') { skull.expandByPoint(skullPoint.fromArray(P,i*3)); hd.n++; hd.x += P[i * 3]; hd.z += P[i * 3 + 2]; hd.top = Math.max(hd.top, y); }
        hd.pts.push(P[i * 3], y, P[i * 3 + 2]); }
    }
    const g = srcs[k].geometry, n = g.attributes.position.count, A = new Float32Array(n * 3);
    if(kind==='skin'||kind==='eyes')faceUV(g,gltf.userData.file,A);
    if(kind==='hair' && g.attributes.vest) A.set(g.attributes.vest.array);
    g.setAttribute('vest', new THREE.BufferAttribute(A, 3));
    if (kind !== 'cloth' || !o.isSkinnedMesh) return;
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bones = o.skeleton.bones;
    for (let i = 0; i < n; i++) {
      const w = [0, 0, 0, 0];
      for (let j = 0; j < 4; j++) { const ww = sw.getComponent(i, j); if (!ww) continue; const nm = legacyBone(bones[si.getComponent(i, j)]?.name || ''); const r = REGION.find(([re]) => re.test(nm)); w[r ? r[1] : 0] += ww; }
      let reg = 0; if (w[1] >= 0.5) reg = 1; else if (w[2] >= Math.max(w[1], w[3], w[0])) reg = 2; else if (w[3] >= 0.5) reg = 3; else if (w[1] > w[0]) reg = 1;
      const u = P[i * 3] - c.x, v = P[i * 3 + 1] - c.y, z = P[i * 3 + 2] - c.z;
      A[i * 3] = reg; A[i * 3 + 1] = u; A[i * 3 + 2] = v;
      if (reg === 1) { top = Math.max(top, v); zf = Math.max(zf, z); torso.push([A, i, z, N ? N[i * 3 + 2] : 0]); }
    }
  });
  for (const [A, i, z, nz] of torso) if (nz > 0.15 && z > zf - 0.16) A[i * 3] += 0.5;
  // הראש והיד הימנית בתנוחת העמידה (לכובע ולמכשיר), יחסית לאגן
  R.updateMatrixWorld(true);
  const bone = n => R.getObjectByName(n), head = bone('Head'), hand = bone('RightHand');
  const out = { vTop: top * 0.92 }, off = new THREE.Vector3(c.x, minY, c.z);
  if (head && hd.n) {
    // הכובע מותאם לראש ולשיער של כל דגם: הכיפה מקיפה את החלק העליון (עור ושיער) והקודקוד שלה נוגע בשיער, בלי רווח
    // המרכז: אמצע המידות של הגולגולת (עור ושיער) בחלק העליון — לא הממוצע, שנמשך קדימה בגלל הפנים
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < hd.pts.length; i += 3) if (hd.pts[i + 1] > hd.top - 0.075) { x0 = Math.min(x0, hd.pts[i]); x1 = Math.max(x1, hd.pts[i]); z0 = Math.min(z0, hd.pts[i + 2]); z1 = Math.max(z1, hd.pts[i + 2]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; let top = hd.top;
    for (let i = 0; i < hd.pts.length; i += 3) top = Math.max(top, hd.pts[i + 1]);
    // רדיוס הראש (עור) והשיער בחלק העליון; הכובע קצת רחב מהראש, ולא כמו כל השיער (שיער ארוך יוצא מתחתיו)
    let rS = 0.08, rH = 0;
    for (let i = 0; i < hd.pts.length; i += 3) { const r = Math.hypot(hd.pts[i] - cx, hd.pts[i + 2] - cz); if (hd.pts[i + 1] > top - 0.07) rH = Math.max(rH, r); }
    let sx = 0, sn = 0; for (let i = 0; i < hd.pts.length; i += 3) if (hd.pts[i + 1] > hd.top - 0.06 && hd.pts[i + 1] < hd.top - 0.02) { sx = Math.max(sx, Math.hypot(hd.pts[i] - cx, hd.pts[i + 2] - cz)); sn++; }
    if (sn) rS = sx;
    // שפת הכובע בגובה המצח (קצת מתחת לקודקוד העור), והכיפה גבוהה מספיק כדי לכסות את השיער שמעליו — בלי רווח
    // שפת הכובע בגובה המצח; הרדיוס מכסה גם את השיער בגובה השפה (תספורת קארה רחבה) — כדי שהשיער ייצא מתחת לכובע ולא מסביבו
    const base = hd.top - 0.062;
    let rRim = 0; for (let i = 0; i < hd.pts.length; i += 3) { const y = hd.pts[i + 1]; if (y > base - 0.004 && y < base + 0.035) rRim = Math.max(rRim, Math.hypot(hd.pts[i] - cx, hd.pts[i + 2] - cz)); }
    const rad = THREE.MathUtils.clamp(Math.max(rS + 0.006, rRim + 0.005), 0.092, 0.15), hCap = Math.max(rad * 0.72, top + 0.01 - base);
    out.headFit = { cx, cz, base, top, rad, hCap };
    out.capFit = { rS: +rS.toFixed(3), rH: +rH.toFixed(3), rRim: +rRim.toFixed(3), rad: +rad.toFixed(3), hCap: +hCap.toFixed(3) };
    const capW = new THREE.Matrix4().compose(new THREE.Vector3(cx, base, cz + 0.004), new THREE.Quaternion(), new THREE.Vector3(rad, hCap / 0.82, rad));
    out.capLocal = head.matrixWorld.clone().invert().multiply(capW);                       // בתוך עצם הראש (להולכים ולישיבה)
    out.capStand = capW.clone().premultiply(new THREE.Matrix4().makeTranslation(-off.x, -off.y, -off.z));
  }
  if (hand) {
    const hp = hand.getWorldPosition(new THREE.Vector3()), rW = new THREE.Matrix4().makeTranslation(hp.x - 0.01, hp.y - 0.075, hp.z + 0.045);
    out.readerLocal = hand.matrixWorld.clone().invert().multiply(rW);
    out.readerStand = rW.clone().premultiply(new THREE.Matrix4().makeTranslation(-off.x, -off.y, -off.z));
  }
  // התיק: על הירך הימנית (‎-x) — יחסית לעצם האגן
  // בפינה האחורית של הירך הימנית, צמוד לגוף ומסובב לאורכו (כמו תיק צד שנדחק אחורה): היד שמחזיקה את המכשיר
  // נשארת לפניו בצד, בלי שהמכשיר והתיק יתמזגו
  if (hips) { const bW = new THREE.Matrix4().compose(new THREE.Vector3(c.x - 0.074, c.y, c.z - 0.163), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -1.26), new THREE.Vector3(1, 1, 1));
    out.bagLocal = hips.matrixWorld.clone().invert().multiply(bW);
    // בישיבה: התיק על הספסל ליד הירך הימנית (מאחורי הירך הוא היה נכנס בקיר)
    out.bagSitLocal = hips.matrixWorld.clone().invert().multiply(new THREE.Matrix4().makeTranslation(c.x - 0.25, c.y + 0.015, c.z + 0.02)); out.bagStand = bW.clone().premultiply(new THREE.Matrix4().makeTranslation(-off.x, -off.y, -off.z)); }
  // אביזרים של נוסעים (LOOKS): לכל אחד — העצם שהוא צמוד אליו, המטריצה בתוכו, והמטריצה בעמידה (יחסית לאגן ולקרקע)
  out.acc = {};
  const put = (name, boneName, W) => { const b = bone(boneName); if (!b) return; out.acc[name] = { bone: boneName, local: b.matrixWorld.clone().invert().multiply(W), stand: W.clone().premultiply(new THREE.Matrix4().makeTranslation(-off.x, -off.y, -off.z)) }; };
  const Hf = out.headFit;
  if (Hf) {
    const hat=new THREE.Matrix4().compose(new THREE.Vector3(Hf.cx,Hf.base,Hf.cz),
      new THREE.Quaternion(),new THREE.Vector3(Hf.rad,Hf.hCap,Hf.rad));
    put('sunhat','Head',hat);
    const fitted=fitHeadgear(verts,Hf);
    put('visor','Head',fitted.visor);
    put('audio','Head',fitted.audio);
    put('kippah','Head',fitKippah(Hf,hd.pts));
    // מטפחת: מכסה את השיער מעל המצח ועד העורף (כיפה עמוקה שנוטה לאחור)
    // Hair is hidden under the wrap. Fit bare skin above the ears, excluding ponytails.
    const crown=new THREE.Box3();
    for(const {P,kind} of verts) if(kind==='skin') for(let i=0;i<P.length;i+=3)
      if(P[i+1]>skull.max.y-.082) crown.expandByPoint(skullPoint.fromArray(P,i));
    const size=crown.getSize(new THREE.Vector3()), mid=crown.getCenter(new THREE.Vector3());
    const rx=THREE.MathUtils.clamp(size.x*.5+.007,.079,.102);
    const rz=THREE.MathUtils.clamp(size.z*.5+.009,.101,.125);
    mid.y=skull.max.y-.105;
    put('scarf','Head',new THREE.Matrix4().compose(mid,new THREE.Quaternion(),new THREE.Vector3(rx,.124,rz)));
  }
  // תיקי גב: על הגב העליון, צמודים (לפי הקודקודים של הגב בגובה השכמות)
  let zBack = 0; for (const [A, i, z] of torso) { const v = A[i * 3 + 2]; if (v > top * 0.35 && v < top * 0.8) zBack = Math.min(zBack, z); }
  const sp = bone('Spine1') ? 'Spine1' : 'Spine';
  const scale=THREE.MathUtils.clamp(top/.59,.84,1.04);
  for(const [name,width,height,depth] of [['pack',.29,.37,.135],['school',.31,.4,.155],['army',.34,.47,.188]]){
    const w=width*scale,h=height*scale,d=depth*scale;
    const center=new THREE.Vector3(c.x,c.y+top*.58-(name==='army' ? .033 : 0),c.z+zBack-d*.5+.014);
    put(name,sp,new THREE.Matrix4().compose(center,new THREE.Quaternion(),new THREE.Vector3(w,h,d)));
  }
  // The messenger bag follows the rear flank and stays behind the elbow.
  const hip=new THREE.Vector3(c.x+.086*scale,c.y-.009,c.z-.157*scale);
  put('side','Hips',new THREE.Matrix4().compose(hip,new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0,1,0),1.21),new THREE.Vector3(.069,.25,.255).multiplyScalar(scale)));
  // Meet the handles at the base of the middle and ring fingers.
  const lh=bone('LeftHand');
  if(lh){
    R.userData.fingerPose={Left:FINGERS.wrap};
    const grip=fingerPoint(R,'Left',1,.29,.012),other=fingerPoint(R,'Left',2,.29,.012);
    const p=grip&&other ? grip.lerp(other,.5) : lh.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0,-.078,.014));
    put('shop','LeftHand',new THREE.Matrix4().compose(p,new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0,1,0),Math.PI/2),new THREE.Vector3(1,1,1)));
  }
  return (root.userData.insp = out);
}
// הצבע הממוצע של העור (מהטקסטורה של הגוף) — לאמה החשופה של הפקח
function skinColor(groups) {
  const m = groups.find(g => g.kind === 'skin')?.mat?.map, img = m?.image; if (!img) return null;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 32, 32);
    const d = x.getImageData(0, 0, 32, 32).data, acc = [0, 0, 0]; let n = 0;
    for (let i = 0; i < d.length; i += 4) { const l = d[i] + d[i + 1] + d[i + 2]; if (d[i + 3] < 200 || l < 90 || l > 720) continue; acc[0] += d[i]; acc[1] += d[i + 1]; acc[2] += d[i + 2]; n++; }
    return n ? new THREE.Color().setRGB(acc[0] / n / 255, acc[1] / n / 255, acc[2] / n / 255, THREE.SRGBColorSpace) : null;
  } catch { return null; }
}
// הכובע (כיפה ומצחייה, פונה ל-‎+z) ומכשיר הבדיקה: גאומטריות משותפות
// מטפחת (טישל) ביחידות של הראש (רדיוס 1, המרכז בגובה האוזניים): מכסה את הקודקוד, המצח עד קו השיער, הצדדים עד
// מתחת לאוזניים והעורף; בעורף — קשר עם נפח. השפה התחתונה נמוכה מאחור וגבוהה מלפנים (לפי הכיוון)
// שקית ניילון (במטרים, הראשית בנקודת האחיזה): גוף שמתרחב למטה, וידיות מהשקית אל היד
function shopGeo() {
  const body = new THREE.BoxGeometry(0.225, 0.26, 0.088, 6, 5, 3), P = body.attributes.position;
  for (let i = 0; i < P.count; i++) { const y = P.getY(i), k = 0.78 + 0.22 * (0.5 - y / 0.27); P.setX(i, P.getX(i) * k); P.setZ(i, P.getZ(i) * (0.55 + 0.45 * (0.5 - y / 0.27))); }
  body.translate(0, -0.075 - 0.135, 0); body.computeVertexNormals();
  const handles=[-1,1].map(sign=>new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-.061,-.094,sign*.021),new THREE.Vector3(-.036,-.018,sign*.008),
    new THREE.Vector3(0,0,sign*.003),new THREE.Vector3(.036,-.018,sign*.008),
    new THREE.Vector3(.061,-.094,sign*.021)]),12,.005,5,false));
  const [h1,h2]=handles;
  return mergeGeometries([body.toNonIndexed(), h1.toNonIndexed(), h2.toNonIndexed()].map(x => { x.deleteAttribute('uv'); return x; }), false);
}
// אביזרי הנוסעים (בגודל יחידה; הגודל והמקום — במטריצה של כל דגם, markInsp: out.acc)
function joinParts(parts) {
  return mergeGeometries(parts.map(g=>g.index?g.toNonIndexed():g),false);
}
// Rounded fabric panels. Reuse one indexed source per item type.
function padded(w,h,d,r){
  const g=new THREE.BoxGeometry(w,h,d,4,4,4),p=g.attributes.position;
  const half=new THREE.Vector3(w,h,d).multiplyScalar(.5).addScalar(-r),lo=half.clone().negate();
  const a=new THREE.Vector3(),b=a.clone();
  for(let i=0;i<p.count;i++){
    a.fromBufferAttribute(p,i);b.copy(a).clamp(lo,half);
    a.sub(b).setLength(r).add(b);p.setXYZ(i,a.x,a.y,a.z);
  }
  g.computeVertexNormals();
  return g;
}
const ACC_GEO = {
  sunhat:joinParts([
    new THREE.CylinderGeometry(.83,1.02,1.02,28).translate(0,.49,0),
    new THREE.CylinderGeometry(1.39,1.39,.052,32).scale(1,1,1.065),
    new THREE.TorusGeometry(1,.045,5,20).rotateX(Math.PI/2).translate(0,.13,0)
  ]),
  audio:headphonesGeo(),
  visor:visorGeo(),
  backpack:joinParts([
    padded(.96,1,.79,.185).translate(0,0,.105),
    padded(.8,.42,.31,.084).translate(0,-.17,-.335),
    padded(.77,.034,.043,.013).translate(0,-.054,-.49),
    new THREE.TorusGeometry(.125,.025,5,12,Math.PI).translate(0,.47,0)
  ]),
  kippah: kippahGeo(),
  scarf: scarfGeo(),
  box:joinParts([padded(.93,1,1,.103),padded(.12,.42,.99,.052).translate(.47,.27,0),
    padded(.13,.19,.11,.026).translate(.54,.04,0)]),
  shop: shopGeo(),
};
const ACC_KIND = { audio:'audio',sunhat:'sunhat',visor:'visor', kippah: 'kippah', scarf: 'scarf', pack: 'backpack', school: 'backpack', army: 'backpack', side: 'box', shop: 'shop' };
const ACC_HEAD = new Set(['kippah', 'scarf','audio','sunhat','visor']);           // נשארים גם בישיבה (את התיקים מורידים כשמתיישבים)
const capGeo = (() => {          // בגודל יחידה (רדיוס הכיפה 1): כיפה, מצחייה מעוקלת קדימה ומעט למטה, וכפתור למעלה
  const d = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.82, 1.06);
  const b = new THREE.CylinderGeometry(0.82, 0.82, 0.05, 20, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 0.95).translate(0, 0, 0.62 - 0.95).rotateX(0.16).translate(0, 0.012, 0.95);   // המצחייה יוצאת משפת הכיפה (מסתובבת סביב השפה)
  const btn = new THREE.SphereGeometry(0.09, 8, 4).translate(0, 0.8, 0);
  return mergeGeometries([d, b, btn].map(g => { const n = g.toNonIndexed(); n.deleteAttribute('uv'); return n; }), false); })()

const readerGeo = new THREE.BoxGeometry(0.075, 0.14, 0.026);
const bagGeo = new THREE.BoxGeometry(0.07, 0.18, 0.24);       // התיק הקטן בקצה הרצועה, על הירך הימנית (7×18×24 ס"מ)
const ACC_MAT = new THREE.MeshStandardMaterial({ color: 0x0b0c0f, roughness: 0.55 });
const CAP_MAT = new THREE.MeshStandardMaterial({ color: 0x1d2a44, roughness: 0.75 });   // כובע כחול כהה (לא שחור מלא — רואים את הכיפה)
// הקודקודים של כל רשת בדגם בתנוחה הנוכחית של השלד (אותו חישוב כמו בשיידר), בקואורדינטות העולם
const _full = new THREE.Matrix4();
// תיקון מרפק מכופף (אחרי חישוב הקודקודים, לכל תנוחה אפויה): (1) שום קודקוד של הזרוע לא עובר לצד של האמה ולהפך —
// המישור שחוצה את זווית המרפק הוא הקפל, ומה שחצה אותו חוזר אליו (בלי "זרוע בתוך אמה"); (2) הצד החיצוני של המרפק
// מקבל נפח: נדחף החוצה, יותר ככל שהמרפק מכופף, ודועך לאורך הזרוע — המרפק לא נשאר פינה דקה.
const ELB = new WeakMap();
function fixElbows(root, verts) {
  const W = n => { const b = root.getObjectByName(n); return b ? b.getWorldPosition(new THREE.Vector3()) : null; };
  for (const side of ['Left', 'Right']) { const S = W(side + 'Arm'), E = W(side + 'ForeArm'), H = W(side + 'Hand'); if (!S || !E || !H) continue;
    const u = S.clone().sub(E).normalize(), f = H.clone().sub(E).normalize(), bend = Math.PI - Math.acos(THREE.MathUtils.clamp(u.dot(f), -1, 1)); if (bend < 0.5) continue;   // פחות מ-30° — בלי תיקון
    const k = Math.sin(bend / 2), nP = u.clone().sub(f).normalize(), outw = u.clone().add(f).multiplyScalar(-1).normalize(), R = 0.11, p = new THREE.Vector3();
    for (const e of verts) { if (!e.o.isSkinnedMesh || (e.kind !== 'skin' && e.kind !== 'cloth')) continue;
      let L = ELB.get(e.o.geometry); if (!L) { L = {}; ELB.set(e.o.geometry, L); }
      let ws = L[side]; if (!ws) { const g = e.o.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bs = e.o.skeleton.bones, n = g.attributes.position.count; ws = L[side] = { i: [], a: [] };
        const iA = bs.findIndex(b => b.name === side + 'Arm'), fo = new Set([side + 'ForeArm', side + 'Hand']);
        for (let i = 0; i < n; i++) { let a = 0, fw = 0; for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); if (!w) continue; const bi = si.getComponent(i, j); if (bi === iA) a += w; else if (fo.has(legacyBone(bs[bi].name)) || fo.has(bs[bi].name)) fw += w; }
          if (a + fw > 0.6 && (a > 0.02 || fw > 0.02)) { ws.i.push(i); ws.a.push(a / (a + fw)); } } }
      for (let q = 0; q < ws.i.length; q++) { const i3 = ws.i[q] * 3; p.set(e.P[i3] - E.x, e.P[i3 + 1] - E.y, e.P[i3 + 2] - E.z); const d = p.length(); if (d > R) continue;
        const fall = 1 - d / R, sd = p.dot(nP), upper = ws.a[q] >= 0.5;
        if (upper ? sd < 0.001 : sd > -0.001) p.addScaledVector(nP, (upper ? 0.001 : -0.001) - sd);          // חצה את הקפל — חוזר אליו
        const o = p.dot(outw); if (o > -0.01) p.addScaledVector(outw, 0.016 * k * k * fall * fall * Math.min(1, (o + 0.01) / 0.03));   // נפח בצד החיצוני
        e.P[i3] = p.x + E.x; e.P[i3 + 1] = p.y + E.y; e.P[i3 + 2] = p.z + E.z; } } }
}
const ARM_DQ = /^(Left|Right)(Arm|ForeArm|Hand)$/, _dm = new THREE.Matrix4(), _dp = new THREE.Vector3(), _dqr = new THREE.Quaternion(), _ds = new THREE.Vector3();
export const SKIN_OPT = { dq: !(typeof location !== 'undefined' && new URLSearchParams(location.search).has('nodq')) };   // ?nodq — בלי התיקון (להשוואה)
// הקודקודים של הגאומטריה (בלי מאפיינים שזורים/מנורמלים) והמשקלים — פעם אחת לכל גאומטריה (לא getComponent לכל קודקוד)
const SKIN_GEO = new WeakMap();
function skinGeo(g) {
  const pos = g.attributes.position; let c = SKIN_GEO.get(g); if (c && c.src === pos) return c;
  const nor = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, n = pos.count;
  const flat = (a, k) => { if (!a) return null; if (!a.isInterleavedBufferAttribute && !a.normalized && a.itemSize === k && a.array instanceof Float32Array) return a.array;
    const o = new Float32Array(n * k); for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) o[i * k + j] = a.getComponent(i, j); return o; };
  c = { src: pos, n, P: flat(pos, 3), N: flat(nor, 3), I: si && sw ? flat(si, 4) : null, W: si && sw ? flat(sw, 4) : null };
  SKIN_GEO.set(g, c); return c;
}
// המשלים (cofactor) של החלק 3×3 של מטריצה (column-major) — לנורמלים: (M⁻¹)ᵀ = cof(M)/det, ו-cof(X·Y) = cof(X)·cof(Y)
function cof3(m, s, out) {
  const a00 = m[0], a10 = m[1], a20 = m[2], a01 = m[s], a11 = m[s + 1], a21 = m[s + 2], a02 = m[2 * s], a12 = m[2 * s + 1], a22 = m[2 * s + 2];
  out[0] = a11 * a22 - a12 * a21; out[1] = a12 * a20 - a10 * a22; out[2] = a10 * a21 - a11 * a20;     // שורה 0 (c00 c01 c02)
  out[3] = a02 * a21 - a01 * a22; out[4] = a00 * a22 - a02 * a20; out[5] = a01 * a20 - a00 * a21;     // שורה 1
  out[6] = a01 * a12 - a02 * a11; out[7] = a02 * a10 - a00 * a12; out[8] = a00 * a11 - a01 * a10;     // שורה 2
  return a00 * out[0] + a01 * out[1] + a02 * out[2];   // det
}
export function skinVerts(root) {
  poseFingers(root);   // תנוחת האצבעות (fingers.js) — על העצמות, לפני חישוב הקודקודים
  root.updateMatrixWorld(true);
  const out = [];
  const e = new Float64Array(16), CA = new Float64Array(9), CB = new Float64Array(9), CE = new Float64Array(9);
  root.traverse(o => {
    if (!o.isMesh) return;
    const G = skinGeo(o.geometry), cnt = G.n, X = G.P, NX = G.N;
    const P = new Float32Array(cnt * 3), N = NX ? new Float32Array(cnt * 3) : null;
    if (o.isSkinnedMesh) o.skeleton.update();
    const bm = o.isSkinnedMesh && G.I ? o.skeleton.boneMatrices : null;
    // כמו בשיידר: worldMatrix · bindMatrixInverse · Σ w·bone · bindMatrix — אבל קודקוד אחרי קודקוד, בלי לבנות מטריצות
    // (היה כ-5 שניות בכניסה למבט פקח). אותה תוצאה בדיוק, כולל החלוקה ב-w (סכום המשקלים) של applyMatrix4
    const A = (bm ? _full.multiplyMatrices(o.matrixWorld, o.bindMatrixInverse) : _full.copy(o.matrixWorld)).elements, B = bm ? o.bindMatrix.elements : null;
    const dA = cof3(A, 4, CA), dB = B ? cof3(B, 4, CB) : 1;
    // מרפק ופרק יד שלא נמעכים: המשקלים של עצמות הזרוע (זרוע, אמה, כף יד) מתמזגים כסיבוב אחד (קווטרניון כפול) ולא
    // כממוצע של מטריצות — ממוצע של שני סיבובים רחוקים מכווץ את העור במפרק ("המרפק נמעך", שלמה 12.11). שאר העצמות כרגיל
    const dq = bm && SKIN_OPT.dq ? o.skeleton.bones.map((b, k) => { if (!ARM_DQ.test(b.name)) return null; _dm.fromArray(bm, k * 16).decompose(_dp, _dqr, _ds);
      return [_dqr.x, _dqr.y, _dqr.z, _dqr.w, 0.5 * (_dp.x * _dqr.w + _dp.y * _dqr.z - _dp.z * _dqr.y), 0.5 * (-_dp.x * _dqr.z + _dp.y * _dqr.w + _dp.z * _dqr.x), 0.5 * (_dp.x * _dqr.y - _dp.y * _dqr.x + _dp.z * _dqr.w), -0.5 * (_dp.x * _dqr.x + _dp.y * _dqr.y + _dp.z * _dqr.z), (_ds.x + _ds.y + _ds.z) / 3]; }) : null;   // [8] — קנה המידה של העצם
    const D = new Float64Array(8), I = G.I, W = G.W;
    // בלי שלד: אותה מטריצה לכל הקודקודים
    if (!bm) { e.fill(0); e[0] = e[5] = e[10] = e[15] = 1; }
    const de0 = bm ? 0 : cof3(e, 4, CE);
    for (let i = 0; i < cnt; i++) {
      let x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2], w = 1, de = de0;
      if (bm) {   // bindMatrixInverse · Σ w·bone · bindMatrix
        e.fill(0); let wd = 0, first = null, dsc = 0;
        for (let j = 0; j < 4; j++) {
          const wt = W[i * 4 + j]; if (!wt) continue;
          const bi = I[i * 4 + j], b = bi * 16, q = dq && dq[bi];
          if (q) { if (!first) { first = q; D.fill(0); dsc = 0; } dsc += wt * q[8]; const sg = q[0] * first[0] + q[1] * first[1] + q[2] * first[2] + q[3] * first[3] < 0 ? -wt : wt; for (let k = 0; k < 8; k++) D[k] += sg * q[k]; wd += wt; continue; }
          for (let k = 0; k < 16; k++) e[k] += wt * bm[b + k];
        }
        if (wd) { const n = Math.hypot(D[0], D[1], D[2], D[3]) || 1; for (let k = 0; k < 8; k++) D[k] /= n;
          _dqr.set(D[0], D[1], D[2], D[3]);   // ההזזה: 2 · d · q*
          _dp.set(2 * (-D[7] * D[0] + D[4] * D[3] - D[5] * D[2] + D[6] * D[1]), 2 * (-D[7] * D[1] + D[4] * D[2] + D[5] * D[3] - D[6] * D[0]), 2 * (-D[7] * D[2] - D[4] * D[1] + D[5] * D[0] + D[6] * D[3]));
          // קנה המידה של הדמות (fitHeight מקטין או מגדיל את כל השלד) נשמר גם כאן. קודם הוא נזרק (1), ואצל דמות שהוקטנה
          // הכתפיים והזרועות נשארו בגודל המקורי ועלו למעלה — "כתפיים מורמות" (ככל שהדמות הוקטנה יותר)
          const m = _dm.compose(_dp, _dqr, _ds.setScalar(dsc / wd)).elements; for (let k = 0; k < 16; k++) e[k] += wd * m[k]; }
        // B · x
        const bx = B[0] * x + B[4] * y + B[8] * z + B[12], by = B[1] * x + B[5] * y + B[9] * z + B[13], bz = B[2] * x + B[6] * y + B[10] * z + B[14], bw = B[3] * x + B[7] * y + B[11] * z + B[15];
        x = e[0] * bx + e[4] * by + e[8] * bz + e[12] * bw; y = e[1] * bx + e[5] * by + e[9] * bz + e[13] * bw; z = e[2] * bx + e[6] * by + e[10] * bz + e[14] * bw; w = e[3] * bx + e[7] * by + e[11] * bz + e[15] * bw;
        if (N) de = cof3(e, 4, CE);
      }
      const px = A[0] * x + A[4] * y + A[8] * z + A[12] * w, py = A[1] * x + A[5] * y + A[9] * z + A[13] * w, pz = A[2] * x + A[6] * y + A[10] * z + A[14] * w, pw = 1 / (A[3] * x + A[7] * y + A[11] * z + A[15] * w);
      P[i * 3] = px * pw; P[i * 3 + 1] = py * pw; P[i * 3 + 2] = pz * pw;
      if (N) {
        const det = dA * de * dB; let ox = 0, oy = 0, oz = 0;
        if (det) { const nx = NX[i * 3], ny = NX[i * 3 + 1], nz = NX[i * 3 + 2];
          let ax = nx, ay = ny, az = nz;
          if (bm) { ax = CB[0] * nx + CB[1] * ny + CB[2] * nz; ay = CB[3] * nx + CB[4] * ny + CB[5] * nz; az = CB[6] * nx + CB[7] * ny + CB[8] * nz; }
          const cx = CE[0] * ax + CE[1] * ay + CE[2] * az, cy = CE[3] * ax + CE[4] * ay + CE[5] * az, cz = CE[6] * ax + CE[7] * ay + CE[8] * az;
          const sg = det < 0 ? -1 : 1;
          ox = sg * (CA[0] * cx + CA[1] * cy + CA[2] * cz); oy = sg * (CA[3] * cx + CA[4] * cy + CA[5] * cz); oz = sg * (CA[6] * cx + CA[7] * cy + CA[8] * cz); }
        const l = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1; N[i * 3] = ox / l; N[i * 3 + 1] = oy / l; N[i * 3 + 2] = oz / l;
      }
    }
    out.push({ o, P, N, kind: partKind(o.material.name + ' ' + o.name) });
  });
  if (SKIN_OPT.dq) fixElbows(root, out);
  applyFingers(root, out);   // נורמלים חלקים לידיים שכופפו
  relaxBrows(root, out);
  return out;
}
// הבעה רגועה: הגבות של הדגמים (כרטיס דק לכל גבה) נוטות למטה אל האף — מבט כועס. מיישרים כל גבה סביב המרכז שלה
// עד שהקצה הפנימי מעט גבוה מהחיצוני (4°). בלי עצמות פנים ובלי morph targets בדגמים — זה מה שאפשר לשנות בפנים
function relaxBrows(root, verts) {
  const head = root.getObjectByName('Head'); if (!head) return;
  const up = new THREE.Vector3(0, 1, 0).transformDirection(head.matrixWorld), v = new THREE.Vector3();
  for (const e of verts) { if (e.kind !== 'brow' || !/brow/i.test(e.o.name + e.o.material.name)) continue; const n = e.P.length / 3; if (n < 6) continue;
    const c = new THREE.Vector3(); for (let i = 0; i < n; i++) c.add(v.set(e.P[i * 3], e.P[i * 3 + 1], e.P[i * 3 + 2])); c.multiplyScalar(1 / n);
    // הציר לרוחב הפנים: הכיוון שבו הגבות הכי פרושות, ניצב ל"למעלה" של הראש
    let L = new THREE.Vector3(), best = 0; for (const t of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)]) { const a = t.transformDirection(head.matrixWorld); let s2 = 0; for (let i = 0; i < n; i++) s2 += Math.pow(v.set(e.P[i * 3], e.P[i * 3 + 1], e.P[i * 3 + 2]).sub(c).dot(a), 2); if (s2 > best) { best = s2; L = a; } }
    const F = new THREE.Vector3().crossVectors(L, up).normalize();
    for (const sd of [-1, 1]) { const ix = []; for (let i = 0; i < n; i++) if (Math.sign(v.set(e.P[i * 3], e.P[i * 3 + 1], e.P[i * 3 + 2]).sub(c).dot(L)) === sd) ix.push(i); if (ix.length < 3) continue;
      const m = new THREE.Vector3(); for (const i of ix) m.add(v.set(e.P[i * 3], e.P[i * 3 + 1], e.P[i * 3 + 2])); m.multiplyScalar(1 / ix.length);
      let sxx = 0, sxy = 0; for (const i of ix) { v.set(e.P[i * 3], e.P[i * 3 + 1], e.P[i * 3 + 2]).sub(m); const x = v.dot(L) * sd, y = v.dot(up); sxx += x * x; sxy += x * y; }
      const slope = Math.atan2(sxy, sxx), want = THREE.MathUtils.degToRad(-4); if (slope <= want) continue;   // slope > 0: הקצה החיצוני גבוה מהפנימי (כועס)
      const q = new THREE.Quaternion().setFromAxisAngle(F, (want - slope) * sd * (new THREE.Vector3().crossVectors(L, up).dot(F) > 0 ? 1 : -1));
      // הכיוון של הסיבוב: בודקים על נקודה חיצונית שהיא יורדת
      const test = L.clone().multiplyScalar(sd).applyQuaternion(q); if (test.dot(up) > 0) q.invert();
      for (const i of ix) { v.set(e.P[i * 3], e.P[i * 3 + 1], e.P[i * 3 + 2]).sub(m).applyQuaternion(q).add(m); e.P[i * 3] = v.x; e.P[i * 3 + 1] = v.y; e.P[i * 3 + 2] = v.z; } } }
}
// כפות ידיים מול הגוף של אותו אדם: קודקודי כף היד והאצבעות (העצם העיקרי שלהם — יד/אצבעות/אגודל) מול המשולשים של
// האגן, הירכיים, השוקיים והגו (עור ובגדים). מחזיר לכל צד: כמה קודקודים בתוך הגוף ועד כמה עמוק
const HAND_B = /^(Left|Right)(Hand|FingerBase|HandFinger1)$|^(L|R)Thumb$/, BODY_B = /^(Hips|LHipJoint|RHipJoint|LowerBack|Spine|Spine1|LeftUpLeg|RightUpLeg|LeftLeg|RightLeg)$/;
export function handPen(root, verts = skinVerts(root)) {
  const C = 0.03, grid = new Map(), tris = [], hands = [];
  const key = (x, y, z) => `${Math.floor(x / C)},${Math.floor(y / C)},${Math.floor(z / C)}`;
  for (const { o, P, N, kind } of verts) {
    if (!o.isSkinnedMesh || (kind !== 'skin' && kind !== 'cloth')) continue;
    const g = o.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bs = o.skeleton.bones, n = g.attributes.position.count;
    const dom = new Array(n);
    for (let i = 0; i < n; i++) { let bw = 0, bn = ''; for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); if (w > bw) { bw = w; bn = bs[si.getComponent(i, j)]?.name || ''; } } dom[i] = legacyBone(bn); }
    for (let i = 0; i < n; i++) if (kind === 'skin' && HAND_B.test(dom[i])) hands.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2], dom[i].startsWith('L') ? 'Left' : 'Right']);
    const I = g.index, m = I ? I.count : n;
    for (let t = 0; t < m; t += 3) {
      const a = I ? I.getX(t) : t, b = I ? I.getX(t + 1) : t + 1, c = I ? I.getX(t + 2) : t + 2;
      if (!BODY_B.test(dom[a]) || !BODY_B.test(dom[b]) || !BODY_B.test(dom[c])) continue;
      const tr = new THREE.Triangle(new THREE.Vector3(P[a * 3], P[a * 3 + 1], P[a * 3 + 2]), new THREE.Vector3(P[b * 3], P[b * 3 + 1], P[b * 3 + 2]), new THREE.Vector3(P[c * 3], P[c * 3 + 1], P[c * 3 + 2]));
      // הכיוון החוצה — מהנורמלים של הקודקודים (סדר הקודקודים במשולש לא תמיד אחיד)
      const nf = tr.getNormal(new THREE.Vector3());
      if (N) { const nv = new THREE.Vector3(N[a * 3] + N[b * 3] + N[c * 3], N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]); if (nv.dot(nf) < 0) nf.negate(); }
      const id = tris.push({ tr, n: nf }) - 1, M = tr.getMidpoint(new THREE.Vector3());
      const k = key(M.x, M.y, M.z); (grid.get(k) || grid.set(k, []).get(k)).push(id);
    }
  }
  const out = { Left: { n: 0, depth: 0, gap: 1 }, Right: { n: 0, depth: 0, gap: 1 } }, q = new THREE.Vector3(), cp = new THREE.Vector3();
  for (const [x, y, z, side] of hands) {
    q.set(x, y, z); let best = null, bd = 0.05;
    const gx = Math.floor(x / C), gy = Math.floor(y / C), gz = Math.floor(z / C);
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) { const ids = grid.get(`${gx + dx},${gy + dy},${gz + dz}`); if (!ids) continue;
      for (const id of ids) { tris[id].tr.closestPointToPoint(q, cp); const d = cp.distanceTo(q); if (d < bd) { bd = d; best = { id, d: q.clone().sub(cp).dot(tris[id].n) }; } } }
    if (best) out[side].gap = Math.min(out[side].gap, best.d);
    if (best && best.d < -0.001) { out[side].n++; out[side].depth = Math.max(out[side].depth, -best.d); }
  }
  out.n = out.Left.n + out.Right.n;
  return out;
}
// היד המושיטה (אמה, כף יד, אצבעות) מול הגו והרגליים ומול היד השנייה של אותה דמות — לבדיקת ההגשה לפקח (reachPose, people.audit).
// אותה שיטה של handPen: קודקודים מול משולשים, והכיוון החוצה מהנורמלים. מחזיר לכל אחד: כמה קודקודים בפנים, העומק, והמרווח הקטן ביותר
export function reachPen(root, hand, verts = skinVerts(root)) {
  const other = hand === 'Left' ? 'Right' : 'Left', C = 0.03, v3 = (P, i) => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  const PT = new RegExp(`^${hand}(ForeArm|Hand|FingerBase|HandFinger1)$|^${hand[0]}Thumb$`), SETS = { torso: /^(Hips|LHipJoint|RHipJoint|LowerBack|Spine|Spine1|Neck|Neck1|Head|LeftUpLeg|RightUpLeg|LeftLeg|RightLeg)$/, arm: new RegExp(`^${other}(Arm|ForeArm|Hand|FingerBase|HandFinger1)$|^${other[0]}Thumb$`) };
  const pts = [], G = { torso: { grid: new Map(), tris: [] }, arm: { grid: new Map(), tris: [] } };
  for (const { o, P, N, kind } of verts) {
    if (!o.isSkinnedMesh || (kind !== 'skin' && kind !== 'cloth')) continue;
    const g = o.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bs = o.skeleton.bones, n = g.attributes.position.count, dom = new Array(n), fw = new Float32Array(n);
    for (let i = 0; i < n; i++) { let bw = 0, bn = ''; for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); if (w > bw) { bw = w; bn = bs[si.getComponent(i, j)]?.name || ''; } } dom[i] = legacyBone(bn); fw[i] = bw; }
    // האמה: רק קודקודים שהאמה שולטת בהם כמעט לבד (לא המרפק, שנוגע בצד הגוף גם במנוחה)
    for (let i = 0; i < n; i++) if (PT.test(dom[i]) && (dom[i] !== hand + 'ForeArm' || fw[i] > 0.9)) { const q = v3(P, i); q.b = dom[i]; pts.push(q); }
    const I = g.index, m = I ? I.count : n;
    for (let t = 0; t < m; t += 3) { const a = I ? I.getX(t) : t, b = I ? I.getX(t + 1) : t + 1, c = I ? I.getX(t + 2) : t + 2;
      for (const k in SETS) { const R = SETS[k]; if (!R.test(dom[a]) || !R.test(dom[b]) || !R.test(dom[c])) continue;
        const tr = new THREE.Triangle(v3(P, a), v3(P, b), v3(P, c)), nf = tr.getNormal(new THREE.Vector3());
        if (N) { const nv = v3(N, a).add(v3(N, b)).add(v3(N, c)); if (nv.dot(nf) < 0) nf.negate(); }
        const id = G[k].tris.push({ tr, n: nf, b: dom[a] }) - 1, M = tr.getMidpoint(new THREE.Vector3()), key = `${Math.floor(M.x / C)},${Math.floor(M.y / C)},${Math.floor(M.z / C)}`;
        (G[k].grid.get(key) || G[k].grid.set(key, []).get(key)).push(id); } }
  }
  const out = {}, cp = new THREE.Vector3();
  for (const k in G) { const { grid, tris } = G[k], r = out[k] = { n: 0, depth: 0, gap: 1 };
    for (const q of pts) { let best = null, bd = 0.06, bt = ''; const gx = Math.floor(q.x / C), gy = Math.floor(q.y / C), gz = Math.floor(q.z / C);
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) { const ids = grid.get(`${gx + dx},${gy + dy},${gz + dz}`); if (!ids) continue;
        for (const id of ids) { tris[id].tr.closestPointToPoint(q, cp); const d = cp.distanceTo(q); if (d < bd) { bd = d; best = q.clone().sub(cp).dot(tris[id].n); bt = tris[id].b; } } }
      if (best == null) continue; r.gap = Math.min(r.gap, best); if (best < -0.001) { r.n++; if (-best > r.depth) { r.depth = -best; r.who = q.b + '>' + bt; } } }
    r.depth = +r.depth.toFixed(4); r.gap = +r.gap.toFixed(4); }
  return out;
}
// בגדים בישיבה: המכנסיים (או החצאית) לא יוצאים מעל החולצה. בכל רשת בגד מפרידים את החלקים המחוברים (כל חלק של
// בגד בדגמים האלה הוא חלקים נפרדים באותה רשת): חלק שרוב הקודקודים שלו על הירכיים והרגליים — "תחתון" (מכנסיים, חצאית),
// והשאר — "עליון" (חולצה, ז'קט). קודקוד תחתון "בולט" אם קרן ממנו פנימה (נגד הנורמל) פוגשת בגד עליון עד 4 ס"מ — כלומר הוא מעל החולצה.
// בעמידה (התנוחה שהדגם תוכנן לה) זה לפעמים בכוונה (חולצה בתוך המכנסיים), לכן נחשבים רק קודקודים שבולטים בישיבה ולא
// בעמידה (base). fix — מכניסים אותם אל מתחת לחולצה (3 מ"מ פנימה מהמקום שבו הקרן פוגשת אותה). מחזיר את מספר הקודקודים
const NO_TUCK = typeof location !== 'undefined' && new URLSearchParams(location.search).has('notuck');   // ?notuck — בלי התיקון (להשוואה)
let CLOTH_LOG = null;   // מערך בזמן people.auditClothPoses
const LEG_B = /^(LeftUpLeg|RightUpLeg|LeftLeg|RightLeg|LeftFoot|RightFoot)$/;
function clothParts(o) {
  const g = o.geometry; if (g.userData.parts) return g.userData.parts;
  const pos = g.attributes.position, n = pos.count, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bs = o.skeleton.bones;
  const par = new Int32Array(n).map((_, i) => i), find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }, uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  const I = g.index; if (I) for (let t = 0; t < I.count; t += 3) { uni(I.getX(t), I.getX(t + 1)); uni(I.getX(t), I.getX(t + 2)); }
  const cnt = new Map(); for (let i = 0; i < n; i++) { let bw = 0, bn = ''; for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); if (w > bw) { bw = w; bn = bs[si.getComponent(i, j)]?.name || ''; } }
    const r = find(i), c = cnt.get(r) || [0, 0]; c[0]++; if (LEG_B.test(legacyBone(bn))) c[1]++; cnt.set(r, c); }
  const out = new Uint8Array(n); for (let i = 0; i < n; i++) { const c = cnt.get(find(i)); out[i] = c[1] * 2 > c[0] ? 1 : 2; }
  return (g.userData.parts = out);
}
export function clothPoke(verts, base = null, fix = false, cand = null) {   // cand — רק הקודקודים האלה (near של קריאה קודמת באותה תנוחה בערך)
  const C = 0.03, grid = new Map(), tris = [], cloth = verts.filter(e => e.o.isSkinnedMesh && e.kind === 'cloth' && e.o.skeleton);
  const v3 = (P, i) => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  for (const { o, P } of cloth) { const parts = clothParts(o), I = o.geometry.index; if (!I) continue;
    for (let t = 0; t < I.count; t += 3) { const a = I.getX(t), b = I.getX(t + 1), c = I.getX(t + 2); if (parts[a] !== 2 || parts[b] !== 2 || parts[c] !== 2) continue;
      const tr = [v3(P, a), v3(P, b), v3(P, c)], M = tr[0].clone().add(tr[1]).add(tr[2]).multiplyScalar(1 / 3), id = tris.push(tr) - 1, k = `${Math.floor(M.x / C)},${Math.floor(M.y / C)},${Math.floor(M.z / C)}`;
      (grid.get(k) || grid.set(k, []).get(k)).push(id); } }
  const set = new Set(), near = new Set(), ray = new THREE.Ray(), hit = new THREE.Vector3(); let n = 0;
  if (!tris.length) return { n, set, near };
  for (const { o, P, N } of cloth) { if (!N) continue; const parts = clothParts(o);
    for (let i = 0; i < parts.length; i++) { if (parts[i] !== 1 || (cand && !cand.has(o.name + ':' + i))) continue;
      const q = v3(P, i), nn = v3(N, i).normalize(); ray.origin.copy(q).addScaledVector(nn, 0.001); ray.direction.copy(nn).negate();
      const gx = Math.floor(q.x / C), gy = Math.floor(q.y / C), gz = Math.floor(q.z / C); let best = Infinity, close = false;
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) { const ids = grid.get(`${gx + dx},${gy + dy},${gz + dz}`); if (!ids) continue; close = true;
        for (const id of ids) { const [a, b, c] = tris[id]; if (ray.intersectTriangle(a, b, c, false, hit)) { const d = hit.distanceTo(ray.origin); if (d < best) best = d; } } }
      // near: כל קודקוד שיש חולצה בסביבתו (כ-7 ס"מ), גם אם עכשיו אין חולצה מאחוריו — בהגשה הגו מסתובב והחולצה זזה אליו
      if (close) near.add(o.name + ':' + i);
      if (best > 0.04) continue;
      const key = o.name + ':' + i; set.add(key); if (base && base.has(key)) continue; n++;
      if (fix) { const k = best + 0.003; P[i * 3] -= nn.x * k; P[i * 3 + 1] -= nn.y * k; P[i * 3 + 2] -= nn.z * k; } } }
  return { n, set, near };
}
// הבסיס לבדיקה: מה שמעל החולצה כבר בעמידה (תנוחת המנוחה של הדגם) — פעם אחת לכל דגם
function pokeBase(gltf) {
  if (gltf.userData.pokeBase) return gltf.userData.pokeBase;
  const R = SkeletonUtils.clone(gltf.scene), idle = gltf.animations.find(a => /idle/i.test(a.name));
  if (idle) { const mx = new THREE.AnimationMixer(R); mx.clipAction(idle).play(); mx.update(0); }
  R.updateMatrixWorld(true); return (gltf.userData.pokeBase = clothPoke(skinVerts(R)).set);
}
// אצבעות רפויות: מקרבים את עצמות האצבעות והאגודל אל תנוחת המנוחה של הדגם (k — כמה, 0..1), כדי שכף היד תונח שטוחה
// על הירך ולא תיראה כמו טפרים
export function relaxFingers(root, gltf, k = 0.6) {
  const ref = gltf.scene, q = new THREE.Quaternion();
  for (const n of ['LeftFingerBase', 'LeftHandFinger1', 'LThumb', 'RightFingerBase', 'RightHandFinger1', 'RThumb']) {
    const b = root.getObjectByName(n), r = ref.getObjectByName(n); if (!b || !r) continue;
    b.quaternion.slerp(q.copy(r.quaternion), k);
  }
  root.updateMatrixWorld(true);
}
// מוציא כפות ידיים מתוך הגוף: מרים את פרק היד (בגובה החדירה + 1.5 ס"מ) ומעט החוצה מהגוף, באותו IK של זרוע-אמה,
// בלי לשנות את כיוון כף היד. עד 6 סבבים; מחזיר כמה קודקודים היו בפנים לפני ואחרי
export function unsinkHands(root, only = null) {   // only: 'Left'/'Right' — רק היד הזו (היד השנייה אוחזת בעמוד ונשארת במקומה)
  const B = n => root.getObjectByName(n), W = o => o.getWorldPosition(new THREE.Vector3());
  const hips = B('Hips'); if (!hips) return { before: 0, after: 0 };
  // כף יד שמונחת על הירך: לא בתוכה ולא צמודה — לפחות 6 מ"מ מעל הבד (מרימים את פרק היד 1–2 ס"מ)
  const GAP = 0.006, need = P => P.n || P.gap < GAP;
  let pen = handPen(root); const before = pen.n, gap0 = Math.min(pen.Left.gap, pen.Right.gap);
  for (let it = 0; it < 6 && ((!only || only === 'Left') && need(pen.Left) || (!only || only === 'Right') && need(pen.Right)); it++) {
    for (const side of ['Left', 'Right']) {
      if (only && side !== only) continue;
      const P = pen[side]; if (!need(P)) continue;
      const arm = B(side + 'Arm'), fore = B(side + 'ForeArm'), hd = B(side + 'Hand'); if (!arm || !fore || !hd) continue;
      root.updateMatrixWorld(true);
      const hq = hd.getWorldQuaternion(new THREE.Quaternion()), h = W(hd), sh = W(arm), el = W(fore), out = Math.sign(h.x - W(hips).x) || 1;
      const pole = el.clone().sub(sh.clone().add(h).multiplyScalar(0.5));
      twoBone(arm, fore, hd, h.clone().add(new THREE.Vector3(0, Math.min(0.04, Math.max(P.depth, -Math.min(0, P.gap)) + GAP - Math.max(0, Math.min(GAP, P.gap)) + 0.006), 0)), pole);
      const pq = hd.parent.getWorldQuaternion(new THREE.Quaternion()); hd.quaternion.copy(pq.invert().multiply(hq));
    }
    root.updateMatrixWorld(true);
    pen = handPen(root);
  }
  return { before, after: pen.n, gap0: +gap0.toFixed(4), gap: +Math.min(pen.Left.gap, pen.Right.gap).toFixed(4) };
}
// דמות אפויה (רשת רגילה, בלי שלד), מחולקת לפי חומר. בלי posed — בתנוחת העמידה, ממורכזת לפי האגן
// וכפות הרגליים על הקרקע. עם posed ({root, origin}) — שלד שכבר הוזז לתנוחה אחרת (ישיבה), יחסית ל-origin
function bakeVariant(gltf, posed, cache = new Map()) {   // cache: חומרים משותפים לעמידה ולישיבה
  let root, c0;
  if (posed) { root = posed.root; c0 = posed.origin; }
  else {
    root = SkeletonUtils.clone(gltf.scene);
    const idle = gltf.animations.find(a => /idle/i.test(a.name));
    if (idle) { const mx = new THREE.AnimationMixer(root); mx.clipAction(idle).play(); mx.update(0); }
    root.updateMatrixWorld(true);
    if(/person_[34]$/.test(gltf.userData.file))root.userData.fingerPose={Left:FINGERS.relaxed};
    try { relaxFingers(root, gltf, 0.3); (gltf.userData.unsink = gltf.userData.unsink || {}).stand = unsinkHands(root); } catch (e) { console.warn('unsink failed', e); }
    // ההקלטה זזה קדימה מהמקור — ממרכזים לפי האגן (Hips), כדי שהדמות תעמוד על הנקודה שלה
    const hips = root.getObjectByName('Hips');
    c0 = hips ? hips.getWorldPosition(new THREE.Vector3()).setY(0) : new THREE.Vector3();
  }
  const verts = skinVerts(root);
  // בישיבה: המכנסיים אל מתחת לחולצה (clothPoke)
  // (בפעם הראשונה בכל תנוחת ישיבה — כל הקודקודים; אחר כך, בתנוחות הראש והיד של אותה ישיבה — רק אלה שקרובים לחולצה)
  if (posed?.tuck && !NO_TUCK) try { const r = clothPoke(verts, posed.tuck, true, posed.tuckNear); posed.tuckNear = posed.tuckNear || r.near; posed.tuckN = posed.tuckN ?? r.n;
    for (let k = 0; k < 2 && clothPoke(verts, posed.tuck, true, posed.tuckNear).n; k++); } catch (e) { console.warn('tuck failed', e); }
  // בדיקה (people.auditClothPoses): אחרי התיקון — כל הקודקודים, לא רק הקרובים (הגו מסתובב בהגשה, ואולי קודקודים אחרים בולטים)
  if (posed?.tuck && CLOTH_LOG) CLOTH_LOG.push({ key: posed.key, before: clothPoke(skinVerts(root), posed.tuck).n, after: clothPoke(verts, posed.tuck).n });
  let minY = Infinity;
  if (!posed) for (const { P } of verts) for (let i = 1; i < P.length; i += 3) minY = Math.min(minY, P[i]);
  const byMat = new Map();
  for (const { o, P, N, kind } of verts) {
    const g = o.geometry, uv = g.attributes.uv, Q = new Float32Array(P.length);
    const dy = posed ? c0.y : minY;   // בעמידה — כפות הרגליים בדיוק על הקרקע
    for (let i = 0; i < P.length; i += 3) { Q[i] = P[i] - c0.x; Q[i + 1] = P[i + 1] - dy; Q[i + 2] = P[i + 2] - c0.z; }
    const eyeMesh=kind==='eyes'?poseEyes(o,new THREE.Vector3(c0.x,dy,c0.z)):null;
    const ng=eyeMesh||new THREE.BufferGeometry();
    if(!eyeMesh){
      ng.setAttribute('position', new THREE.BufferAttribute(Q, 3));
      if (N) ng.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      if (uv) ng.setAttribute('uv', uv.clone());
      ng.setAttribute('vest', g.attributes.vest ? g.attributes.vest.clone() : new THREE.BufferAttribute(new Float32Array(P.length), 3));
      if (g.index) ng.setIndex(g.index.clone());
      if (!N) ng.computeVertexNormals();
    }
    // חומרים עם אותה טקסטורה (עור, שפתיים, ציפורניים, אוזניים) — רשת אחת
    const m = o.material, key = (m.map?.source?.uuid || m.map?.uuid || m.uuid) + '|' + kind;
    let e = byMat.get(key);
    if (!e) byMat.set(key, e = { geos: [], mat: m, kind, key });
    e.geos.push(ng);
  }
  const groups = [];
  for (const e of byMat.values()) {
    const geo = e.geos.length > 1 ? mergeGeometries(e.geos, false) : e.geos[0];
    if (!geo) continue;
    geo.computeBoundingSphere();
    if (!cache.has(e.key)) cache.set(e.key, gameMaterial(e.mat, e.kind));
    groups.push({ geo, mat: cache.get(e.key), kind: e.kind });
  }
  return groups;
}
function proceduralPerson() {
  const leg = (x) => new THREE.CylinderGeometry(0.075, 0.065, 0.82, 6).translate(x, 0.41 + 0.06, 0);
  const g = {
    shoes: mergeGeometries([new THREE.BoxGeometry(0.11, 0.08, 0.24).translate(-0.1, 0.04, 0.03), new THREE.BoxGeometry(0.11, 0.08, 0.24).translate(0.1, 0.04, 0.03)]),
    cloth: mergeGeometries([leg(-0.1), leg(0.1), new THREE.CylinderGeometry(0.2, 0.17, 0.62, 8).translate(0, 1.18, 0),
      new THREE.CylinderGeometry(0.05, 0.045, 0.6, 5).translate(-0.25, 1.15, 0), new THREE.CylinderGeometry(0.05, 0.045, 0.6, 5).translate(0.25, 1.15, 0)]),
    skin: new THREE.SphereGeometry(0.12, 10, 8).translate(0, 1.62, 0),
    hair: new THREE.SphereGeometry(0.125, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.2).translate(0, 1.65, -0.01),
  };
  return Object.entries(g).map(([kind, geo]) => ({ geo, kind, flat: true, mat: new THREE.MeshLambertMaterial({ color: 0xffffff }) }));
}
// צל רך מתחת לכל אדם (עיגול כהה שקוף) — זול בהרבה ממפת צללים, ומחבר את הדמויות לקרקע
function blobTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(0.55, 'rgba(0,0,0,0.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return keep(t);
}

// The existing straight, half-turn and full-turn poses share topology.
// Upload only the two deltas of a gaze that is actually used. The face,
// hair and eyes use the same weights, while rigid clothing needs no targets.
function seatedBlend(base,mid,end){
  const weights={morphTargetInfluences:[0,0]};
  const offsets=new THREE.InstancedBufferAttribute(new Float32Array(3*base.meshes[0].instanceMatrix.count),3);
  offsets.setUsage(THREE.DynamicDrawUsage);
  const meshes=base.meshes.map((im,i)=>{
    const src=base.groups[i].geo,half=mid.groups[i].geo,full=end.groups[i].geo;
    const g=new THREE.BufferGeometry();
    g.setIndex(src.index);
    for(const [name,attr] of Object.entries(src.attributes))g.setAttribute(name,attr);
    if(['skin','eyes','brow','hair'].includes(base.groups[i].kind)){
      g.morphTargetsRelative=true;
      for(const name of ['position','normal']){
        const from=src.attributes[name];
        if(!from)continue;
        g.morphAttributes[name]=[half,full].map(to=>{
          const target=to.attributes[name].array,delta=new Float32Array(from.array.length);
          for(let j=0;j<delta.length;j++)delta[j]=target[j]-from.array[j];
          return new THREE.BufferAttribute(delta,3);
        });
      }
    }
    g.setAttribute('seatOffset',offsets);
    const m=new THREE.InstancedMesh(g,seatMaterial(im.material),im.instanceMatrix.count);
    if(g.morphAttributes.position)m.setMorphAt(0,weights); // allocate at capacity
    m.name=im.name+'-turn';m.frustumCulled=false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.setColorAt(0,new THREE.Color());
    m.count=0;im.parent.add(m);
    return m;
  });
  return {meshes,weights,offsets,accessories:{},n:0};
}

// The same affine blend also moves ear pads, caps and glasses with the
// animated head. Never reuse the neutral head transform on a turned pose.
function headAccessories(out,from,to,t,offset){
  for(const key of ACC_HEAD){
    if(!from[key]||!to[key]){delete out[key];continue;}
    const a=from[key].elements,b=to[key].elements;
    const e=(out[key] ||= new THREE.Matrix4()).elements;
    for(let j=0;j<16;j++)e[j]=a[j]+(b[j]-a[j])*t;
    e[12]+=offset.x;e[13]+=offset.y;e[14]+=offset.z;
  }
  return out;
}

export class PeopleLayer {
  // מבט מבפנים (inspfp.js קובע את onboard): בבין-עירוני — המושבים שלו (coach.js), בלי מקומות עמידה
  get onboard() { return this._onboard; }
  set onboard(v) { this._onboard = v && v.bus?.type === 'coach' && !v.coach ? coachSeating(v, id => this.lookOf ? this.lookOf(id) : this.variantOf(id)) : v; }
  constructor(scene, gltfs, graph, max = 1600) {
    this.scene = scene; this.graph = graph;
    if (gltfs && !Array.isArray(gltfs)) gltfs = [gltfs];
    this.gltfs = (gltfs || []).filter(Boolean);
    if(this.gltfs.length===9&&this.gltfs.every((g,i)=>g.userData.file==='people/person_'+i)){
      for(const source of [0,1,7]){
        const base=this.gltfs[source],scene=SkeletonUtils.clone(base.scene);
        delete scene.userData.insp;
        varyPortrait(scene,source);
        this.gltfs.push({...base,scene,userData:{file:base.userData.file,fit:base.userData.fit,source}});
      }
    }
    this.group = new THREE.Group(); this.group.name = 'people'; scene.add(this.group);
    this.variants = [];
    for (const g of this.gltfs) {
      const cache = new Map();
      // The bob and ponytail share a source rig. Fit the latter after cloning the former.
      if(g.userData.source==null&&g.userData.file==='people/person_1')fitCheeks(g.scene);
      let IM = null; try { IM = markInsp(g); } catch (e) { console.warn('inspector look failed', e); }
      try { this.variants.push({ gltf: g, groups: bakeVariant(g, null, cache), age: AGE[(g.userData.file || '').replace(/^.*\//, '')] || '', insp: IM, cache }); }
      catch (e) { console.warn('bake person failed', e); continue; }
      // אותו אדם יושב על הספסל: תנוחה אפויה אחת לכל דגם (sitting.js)
      try {
        const vi = this.variants.length - 1, [armPose, side, pushFore] = POSE_OF[g.userData.source ?? (vi % POSE_OF.length)];
        // התוצאות של החיפוש שמורות מראש (js/sitpresets.js) — כך הטעינה מהירה; דגם חדש או שונה — מחפשים מחדש
        const key = `${g.userData.file}|${armPose}|${side}|${pushFore ? 1 : 0}`;
        const S = buildSitter(g, skinVerts, BENCH.h, BENCH.wall - SIT_GAP - BENCH.d0 - 0.03, armPose, side, pushFore, (!NO_PRESETS && SIT_PRESETS[key]) || null);
        if (S) { S.key = key; try { S.tuck = pokeBase(g); } catch (e) { console.warn(e); } }
        if (S) { const V = this.variants[this.variants.length - 1]; V.sit = S; try { (g.userData.unsink = g.userData.unsink || {}).bench = unsinkHands(S.root); } catch (e) { console.warn(e); } V.sitGroups = bakeVariant(g, S, cache);
          const hp = S.root.getObjectByName('Hips'); if (hp && IM?.bagLocal) { S.root.updateMatrixWorld(true); V.bagSit = hp.matrixWorld.clone().multiply(IM.bagSitLocal || IM.bagLocal).premultiply(new THREE.Matrix4().makeTranslation(-S.origin.x, -S.origin.y, -S.origin.z)); }
          const hb = S.root.getObjectByName('Head'); if (hb && IM?.capLocal) { S.root.updateMatrixWorld(true); V.capSit = hb.matrixWorld.clone().multiply(IM.capLocal).premultiply(new THREE.Matrix4().makeTranslation(-S.origin.x, -S.origin.y, -S.origin.z)); }
          // הרוחב של היושב לאורך הספסל (ציר x שלו), לבדיקת השכנים
          let lo = Infinity, hi = -Infinity; for (const gr of V.sitGroups) { const p = gr.geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); if (x < lo) lo = x; if (x > hi) hi = x; } }
          V.sitExt = [lo, hi]; }
      } catch (e) { console.warn('sitting pose failed', e); }
    }
    this.fromGlb = this.variants.length > 0;
    // פקח: צבע העור של כל דגם (לאמה החשופה) וגובה הכתפיים — במשתנים של חומר הבגד
    for (const V of this.variants) { V.skin = skinColor(V.groups); for (const gr of [...V.groups, ...(V.sitGroups || [])]) { const U = gr.mat.userData.insp; if (!U) continue; if (V.skin) U.skinC.value.copy(V.skin); if (V.insp) U.vTop.value = V.insp.vTop; } }
    // הכובע ומכשיר הבדיקה של הפקחים (מעטים — עד 96)
    // רב-קו ביד של מי שמגיש לפקח (reachPose)
    this.card = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.054, 0.004), new THREE.MeshStandardMaterial({ color: 0x1e88e5, emissive: 0x0b4fa8, emissiveIntensity: 0.45, roughness: 0.45 })); this.card.visible = false; this.card.frustumCulled = false; this.card.matrixAutoUpdate = false; this.group.add(this.card);
    this.caps = new THREE.InstancedMesh(capGeo, CAP_MAT, 96); this.readers = new THREE.InstancedMesh(readerGeo, ACC_MAT, 96); this.bags = new THREE.InstancedMesh(bagGeo, ACC_MAT, 96);
    for (const im of [this.caps, this.readers, this.bags]) { im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.name = 'crowd-insp'; this.group.add(im); }
    // אביזרי הנוסעים (LOOKS) בקהל, בישיבה ובאוטובוס של הפקח — InstancedMesh לכל צורה, הצבע לכל אחד
    this.accIM = {};
    for (const k of Object.keys(ACC_GEO)) { const im = new THREE.InstancedMesh(ACC_GEO[k], accessoryMaterial(k), 512); im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.name = 'crowd-acc-' + k; this.group.add(im); this.accIM[k] = im; }
    if (!this.fromGlb) { this.gltfs = []; this.variants.push({ gltf: null, groups: proceduralPerson() }); }
    // לכל דגם ולכל חומר — InstancedMesh אחד
    for (const [vi, V] of this.variants.entries()) {
      V.meshes = V.groups.map(gr => {
        const im = new THREE.InstancedMesh(gr.geo, gr.mat, max);
        im.count = 0; im.frustumCulled = false; im.name = `crowd-${vi}-${gr.kind}`;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.setColorAt(0, new THREE.Color(1, 1, 1));
        this.group.add(im); return im;
      });
      V.n = 0;
      V.sitMeshes = (V.sitGroups || []).map(gr => {
        const im = new THREE.InstancedMesh(gr.geo, gr.mat, SIT_MAX);
        im.count = 0; im.frustumCulled = false; im.name = `crowd-${vi}-sit-${gr.kind}`;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.setColorAt(0, new THREE.Color(1, 1, 1));
        this.group.add(im); return im;
      });
      V.sn = 0;
    }
    // טלפון ביד של חלק מהיושבים: מלבן כהה, בלי מסך (קבוצה אחת לכל הדגמים)
    this.phones = new THREE.InstancedMesh(new THREE.BoxGeometry(PHONE.w, PHONE.t, PHONE.l), new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.35, metalness: 0.3 }), SIT_MAX);
    this.phones.count = 0; this.phones.frustumCulled = false; this.phones.name = 'crowd-phones'; this.phones.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.phones); this.tmpP = new THREE.Matrix4();
    this.blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.blobGeo = new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2);
    this.blobs = new THREE.InstancedMesh(this.blobGeo, this.blobMat, max);
    this.blobs.count = 0; this.blobs.frustumCulled = false; this.blobs.renderOrder = 1; this.blobs.name = 'crowd-shadows';
    this.group.add(this.blobs);
    this.max = max;
    this.walkers = []; this.pools = this.variants.map(() => []);
    this.tmpM = new THREE.Matrix4(); this.tmpQ = new THREE.Quaternion(); this.tmpC = new THREE.Color();
    this.layoutCache = new Map(); this.seats = new Map(); this.benches = new Map();
  }

  // יושבים במושב אוטובוס (מבט פקח): אותו חיפוש תנוחה של הספסל (sitting.js) — עם גובה המושב והעומק של מושב האוטובוס.
  // נבנה פעם אחת לכל דגם, כשנכנסים לאוטובוס בפעם הראשונה. הראשית: הרצפה, מתחת לגב (z=0 — הגב), הדמות פונה ל-‎+z
  // האביזרים של דגם בתנוחה מסוימת (root עם origin): העצם בתנוחה × המטריצה בתוך העצם, יחסית ל-origin. נשמר לפי key
  accPose(V, key, root, origin) {
    V.accP = V.accP || {}; if (V.accP[key]) return V.accP[key];
    const out = {}, T = new THREE.Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z); root.updateMatrixWorld(true);
    for (const [t, a] of Object.entries(V.insp?.acc || {})) { const b = root.getObjectByName(a.bone); if (b) out[t] = b.matrixWorld.clone().multiply(a.local).premultiply(T); }
    return (V.accP[key] = out);
  }
  // הרוחב של היושב באוטובוס (x מינימלי ומקסימלי של הגוף בגובה המרפקים והכתפיים, יחסית למרכז המושב)
  busExt(V) {
    if (V.busExt) return V.busExt; let lo = 0, hi = 0;
    for (const g of V.bus?.groups || []) { if (g.kind === 'hair' || g.kind === 'brow') continue; const P = g.geo.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i); if (y < 0.75 || y > 1.3) continue; const x = P.getX(i); if (x < lo) lo = x; if (x > hi) hi = x; } }
    return (V.busExt = [lo, hi]);
  }
  // מי שלובשת מטפחת: השיער מוסתר (מטריצה אפס) — המטפחת מכסה את הראש עד המצח והאוזניים
  // Keep the short hair layer under a baseball cap. Hide all hair under a wrap.
  coveredHair(id, material) {
    if (ROLE.get(id) === 'insp') return false;
    const acc = this.lookFor(id)?.acc;
    return acc?.includes('scarf') || (material.userData.outerHair && acc?.includes('visor'));
  }
  hairM(id, kind, M, material) {
    if (kind !== 'hair' || !this.coveredHair(id, material)) return M;
    return this._zeroM ||= new THREE.Matrix4().makeScale(0, 0, 0);
  }
  // מוסיף את האביזרים של הנוסע (לפי המראה שלו) במקום M; mats — המטריצות של התנוחה; seated — רק מה שעל הראש
  emitAcc(id, mats, M, seated, noHand = false) {   // noHand: היד מחזיקה בעמוד או מושיטה — שקית הקניות על הרצפה, לא ביד
    if (ROLE.get(id) === 'insp') return;
    const lk = this.lookFor(id); if (!lk || !lk.acc.length || !mats) return;
    for (const t of lk.acc) {
      if (seated && !ACC_HEAD.has(t)) continue;
      if (noHand && t === 'shop') continue;
      const L = mats[t], im = this.accIM[ACC_KIND[t]]; if (!L || !im || this.accN[ACC_KIND[t]] >= 512) continue;
      const n = this.accN[ACC_KIND[t]]++, cols = ACC_COLOR[t];
      im.setMatrixAt(n, this.tmpA2.multiplyMatrices(M, L)); im.setColorAt(n, this.tmpC2.setHex(cols[Math.floor(hash(id + 41) * cols.length)]));
    }
  }
  // מגישים רב-קו לפקח (מבט פקח): ביושב — היד שבצד המעבר עולה אל המעבר, מעט קדימה ובגובה החזה; בעומד — היד הפנויה
  // (זו שלא מחזיקה ברצועה או בעמוד) עוברת לפני הגוף אל המעבר. הכרטיס תפוס בין האגודל לאצבעות, והראש מסתובב אל הפקח. frac — כמה מהדרך (0.33 / 0.66 / 1, לתנועה של שלבים).
  // אותו IK של שתי עצמות כמו בשאר התנוחות, על השלד של תנוחת הישיבה/העמידה; כל תנוחה נבנית פעם אחת ונשמרת.
  // slot: { kind: 'seat' | 'stand', x: x של המקום באוטובוס, grip: היד שעל העמוד }
  reachPose(vi, slot, fr0, empty = false, look = 0, probe = false) {   // look: 0 — מסתכל אל הפקח, 1 — אל הכרטיס והמכשיר
    const V = this.variants[vi]; if (!V) return null;
    const sx = Math.sign(slot.x) || 1, aisle = -sx, win = slot.kind === 'seat' && Math.abs(slot.x) > 0.7;
    const key = `${slot.kind}|${sx}|${slot.grip || ''}|${win ? 1 : 0}|${slot.pole ? 1 : 0}|${slot.front ? 1 : 0}|${fr0}|${empty ? 1 : 0}|${look}`;
    V.reach = V.reach || {}; if (!probe && V.reach[key] !== undefined) return V.reach[key];
    const base = slot.kind === 'seat' ? V.bus?.sit : V.stand?.[slot.grip]?.st;
    if (!base) return (V.reach[key] = null);
    const root = base.root, B = n => root.getObjectByName(n), W = o => o.getWorldPosition(new THREE.Vector3());
    // יושב: בונים את התנוחה המלאה (frac = 1), ושלבי הביניים הם מעבר בין המפרקים של תנוחת המנוחה לאלה של התנוחה המלאה —
    // הזרוע נפתחת בקשת קדימה מהירך (המרפק נשאר בצד הגוף ונפתח), ולא בקו ישר של כף היד עם מרפק שמחושב מחדש בכל שלב:
    // כך המרפק קפץ אל מול החזה והאמה עברה דרך הבטן (שלמה 15.11). עומד: אותו דבר — קודם המסלול של כף היד חצה את הגוף
    // (היד הפנויה בצד החלון, והאמה עברה דרך החזה בדרך אל המעבר), ועכשיו הגו מסתובב מעט אל המעבר והיד יוצאת קדימה (שלמה 16.11)
    const frac = 1;
    // ‎-x היא צד ימין של הדמות (פונה ל-‎+z)
    // עומד: ממשיך להחזיק בעמוד, ומושיט ביד השנייה — קודם קדימה (לפני העמוד) ורק אז אל המעבר
    const hand = slot.kind === 'seat' ? (aisle < 0 ? 'Right' : 'Left') : (gripHand(slot.grip) === 'Right' ? 'Left' : 'Right');
    const arm = B(hand + 'Arm'), fore = B(hand + 'ForeArm'), hd = B(hand + 'Hand'), fb = B(hand + 'FingerBase');
    if (!arm || !fore || !hd || !fb) return (V.reach[key] = null);
    const saved = []; root.traverse(b => { if (b.isBone) saved.push([b, b.quaternion.clone()]); });   // כל השלד (גם הגו נוטה)
    root.updateMatrixWorld(true);
    // עומד: היד שעל העמוד או הרצועה נשארת בדיוק במקומה (אותו מקום ואותו כיוון של כף היד) גם כשהגו מסתובב — IK של הזרוע אליה
    let pin = null;
    if (slot.kind === 'stand') { const gh = gripHand(slot.grip), ga = B(gh + 'Arm'), gf = B(gh + 'ForeArm'), gd = B(gh + 'Hand');
      if (ga && gf && gd) { const pole = W(gf).sub(W(ga).add(W(gd)).multiplyScalar(0.5)); pin = { ga, gf, gd, p: W(gd), q: gd.getWorldQuaternion(new THREE.Quaternion()), pole: pole.lengthSq() > 1e-5 ? pole : new THREE.Vector3(gh === 'Right' ? -0.5 : 0.5, -1, -0.3) }; } }
    const repin = () => { if (!pin) return; root.updateMatrixWorld(true); twoBone(pin.ga, pin.gf, pin.gd, pin.p, pin.pole); root.updateMatrixWorld(true);
      pin.gd.quaternion.copy(pin.gd.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(pin.q)); root.updateMatrixWorld(true); };
    const o = base.origin, h0 = W(hd);
    // עם כרטיס: הגו נוטה אל המעבר ומסתובב אליו (ליד החלון יותר — הכתף זזה 10–15 ס"מ), והזרוע נשלחת כמעט עד הסוף,
    // בגובה החזה, קדימה ואל המעבר; ליד החלון — לפני החזה של השכן (קדימה יותר). עומד — יד מתוחה אל הפקח.
    // בלי כרטיס: כף יד ריקה ופתוחה לפני הגוף, נמוך (בלי להושיט ובלי לנטות)
    if (!empty) {
      const lb = B('LowerBack'), s1 = B('Spine1') || B('Spine'), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
      const side = (win ? 8 : slot.kind === 'seat' ? 6 : 0) * frac, twist = (win ? 18 : slot.kind === 'seat' ? 12 : 0) * frac, fwd = (win ? 6 : slot.kind === 'seat' ? 0 : 0) * frac;   // כמעט בלי להתכופף קדימה — הגו נשאר מאחורי המשענת שלפניו
      if (lb) { turn(lb, Z, -aisle * side); turn(lb, X, fwd); }
      if (s1) turn(s1, Y, aisle * twist);
      // עומד: הגו מסתובב אל המעבר (הכתף הפנויה, שבצד החלון, באה קדימה) — כך היד מושיטה קדימה ולא חוצה את החזה
      if (slot.kind === 'stand') { if (lb) turn(lb, Y, aisle * standReach(slot.grip).twist[0]); if (s1) turn(s1, Y, aisle * standReach(slot.grip).twist[1]); }
      root.updateMatrixWorld(true); repin();
    }
    // הנוסע מסתכל אל הפקח: הראש מסתובב אל המעבר (בשורה הראשונה — יותר, הפקח עומד מאחוריו)
    { const nk = B('Neck'), hb = B('Head'), Y = new THREE.Vector3(0, 1, 0), a = slot.front ? 28 : slot.kind === 'stand' ? 14 : win ? 20 : 17;
      // אל הפקח: הראש מסתובב אל המעבר (יושב — גם מעט למעלה); אל הכרטיס: פחות הצידה ומעט למטה
      // בלי כרטיס ("אין לי"): המבט נשאר אל הפקח, ו-look הוא נענוע הראש — 0.25 ימינה, 0.75 שמאלה (inspfp.js מחליף ביניהם)
      const lk = empty ? 0 : look, shake = empty ? [0, 1, 0, -1, 0][Math.round(look * 4)] * EMPTY_SHAKE : 0;
      const yk = 1 - 0.45 * lk, pitch = (lk * 13 - (1 - lk) * (slot.kind === 'seat' ? 5 : 0)) * frac, X = new THREE.Vector3(1, 0, 0);
      if (nk) { turn(nk, Y, aisle * a * yk * frac + shake * 0.4); turn(nk, X, pitch * 0.5); } if (hb && hb !== nk) { turn(hb, Y, aisle * a * 1.2 * yk * frac + shake * 0.6); turn(hb, X, pitch * 0.5); } root.updateMatrixWorld(true); }
    // בלי כרטיס: משיכת כתפיים קטנה (שתי הכתפיים עולות מעט)
    if (empty) { const Z = new THREE.Vector3(0, 0, 1), ls = B('LeftShoulder'), rs = B('RightShoulder'); if (ls) turn(ls, Z, EMPTY_SHRUG * frac); if (rs) turn(rs, Z, -EMPTY_SHRUG * frac); root.updateMatrixWorld(true); }
    // בלי כרטיס, יושב: הגו מסתובב מעט אל המעבר (אל הפקח), וכל התנועה של הידיים איתו — כפות הידיים מוצגות לפקח, לא קדימה אל השורה שלפניו
    const qE = new THREE.Quaternion(), rE = v => v.applyQuaternion(qE);
    if (empty && slot.kind === 'seat') { const lb = B('LowerBack'), s1 = B('Spine1') || B('Spine'), Y = new THREE.Vector3(0, 1, 0);
      if (lb) turn(lb, Y, aisle * EMPTY_TWIST[0]); if (s1) turn(s1, Y, aisle * EMPTY_TWIST[1]); root.updateMatrixWorld(true);
      qE.setFromAxisAngle(Y, THREE.MathUtils.degToRad(aisle * (EMPTY_TWIST[0] + EMPTY_TWIST[1] + EMPTY_TWIST[2]))); }
    const sh = W(arm), L = W(arm).distanceTo(W(fore)) + W(fore).distanceTo(W(hd));
    // בשורה הראשונה הפקח עומד מאחוריו (לא עובר את מחיצת הנהג): מושיטים הצידה ומעט אחורה, אל המעבר
    const dirF = (slot.front ? new THREE.Vector3(aisle * (win ? .81 : .7), win ? .4 : -.2, win ? -.51 : -.3) : win ? new THREE.Vector3(aisle * 0.5, -0.3, 0.75) : slot.kind === 'seat' ? new THREE.Vector3(aisle * 0.6, -0.55, 0.77) : new THREE.Vector3(aisle * standReach(slot.grip).dir[0], standReach(slot.grip).dir[1], standReach(slot.grip).dir[2])).normalize();   // מחזיק בעמוד: היד הפנויה לפני החזה, בגובה הכתף, אל הרווח שבין העמודים   // עומד: קדימה, לפני העמוד, ומעט אל המעבר
    // בלי כרטיס: כף היד עולה ויוצאת קדימה, פתוחה כלפי מעלה — "אין לי" שרואים מהמעבר. יושב: המרפק ליד הגוף והאמה קדימה (EMPTY_ELBOW, EMPTY_FORE)
    const ua = W(arm).distanceTo(W(fore)), fa = W(fore).distanceTo(W(hd)), eE = sh.clone().addScaledVector(new THREE.Vector3(aisle * EMPTY_ELBOW[0], EMPTY_ELBOW[1], EMPTY_ELBOW[2]).normalize(), ua);   // המרפק בצד הגוף (בלי הסיבוב — אחרת האמה נכנסת בגב)
    const full = empty ? (slot.kind === 'seat' ? eE.clone().addScaledVector(rE(new THREE.Vector3(aisle * EMPTY_FORE[0], EMPTY_FORE[1], EMPTY_FORE[2]).normalize()), fa * 0.97)
        : h0.clone().add(new THREE.Vector3(-aisle * 0.05, EMPTY_UP[1], EMPTY_FWD[1])))
      : sh.clone().addScaledVector(dirF, L * (slot.front ? (win ? .96 : .62) : slot.kind === 'stand' ? standReach(slot.grip).len : win ? 0.8 : 0.68));   // היד והכרטיס ממשיכים עוד כ-20 ס"מ מפרק היד — לא מושיטים עד הסוף
    // קודם למעלה ואל המעבר, ורק בסוף קדימה (כך היד לא עוברת דרך המשענת שלפניו); ליד החלון ובעמידה — קודם קדימה, ורק אז אל המעבר
    const T = h0.clone().lerp(full, frac);
    if (win) { T.x = h0.x + (full.x - h0.x) * frac * frac; } else T.z = h0.z + (full.z - h0.z) * frac * frac;
    twoBone(arm, fore, hd, T, empty && slot.kind === 'seat' ? rE(new THREE.Vector3(aisle * 0.3, -1, -0.2)) : win ? new THREE.Vector3(-aisle * 0.15, -1, 0.15) : slot.kind === 'stand' && !empty ? new THREE.Vector3(aisle * STAND_REACH.elbow[0], STAND_REACH.elbow[1], STAND_REACH.elbow[2]) : new THREE.Vector3(-aisle * 0.4, -1, -0.1));   // ליד החלון: המרפק למטה, ליד הגוף (קודם פנה קדימה — הזרוע העליונה התרוממה אל מול החזה והאמה נתלתה ממנה, שלמה 15.11)
    // האצבעות אל המעבר ואל הפקח (הכרטיס ממשיך אותן), ובלי כרטיס — קדימה
    const fdir = empty ? rE(new THREE.Vector3(aisle * 0.15, -0.1, 1)) : slot.front ? new THREE.Vector3(aisle * 0.9, 0.1, -0.35) : /Strap/.test(slot.grip || '') ? new THREE.Vector3(aisle * 0.6, 0.15, 0.8) : slot.kind === 'stand' ? new THREE.Vector3(aisle * 0.5, 0.15, 0.85) : win ? new THREE.Vector3(aisle * 0.85, 0.2, 0.45) : new THREE.Vector3(aisle * 0.7, 0.15, 0.7);
    const dir = T.clone().sub(W(fore)).normalize().lerp(fdir.normalize(), frac).normalize();
    aimBone(hd, empty ? fb : (B(hand + 'HandFinger1') || fb), W(hd).add(dir));   // עם כרטיס: כף היד כולה (מפרק היד עד מפרקי האצבעות) אל הכיוון
    if (empty) { const ax = W(fb).sub(W(hd)).normalize(); turn(hd, ax, (hand === 'Right' ? 1 : -1) * 150 * frac); }   // כף היד כלפי מעלה
    // האצבעות פתוחות (כמו בעמידה), לא מכווצות כמו על הירך — אוחזות בכרטיס בקצותיהן
    if (!V.idleRef) { V.idleRef = SkeletonUtils.clone(V.gltf.scene); const ic = V.gltf.animations.find(a => /idle/i.test(a.name)); if (ic) { const mx = new THREE.AnimationMixer(V.idleRef); mx.clipAction(ic).play(); mx.update(0); } }
    fb.traverse(b => { const r = V.idleRef.getObjectByName(b.name); if (r && b !== fb) b.quaternion.copy(r.quaternion); });
    { const th = B(hand === 'Left' ? 'LThumb' : 'RThumb'), r = th && V.idleRef.getObjectByName(th.name); if (r) th.quaternion.copy(r.quaternion); }
    root.updateMatrixWorld(true);
    // בלי כרטיס, יושב: גם היד השנייה עולה מהירך, כף היד פתוחה כלפי מעלה (המרפק ליד הגוף) — שתי כפות ידיים ריקות בגובה החזה
    const hand2 = hand === 'Right' ? 'Left' : 'Right';
    if (empty && slot.kind === 'seat') { const a2 = B(hand2 + 'Arm'), f2 = B(hand2 + 'ForeArm'), d2 = B(hand2 + 'Hand'), b2 = B(hand2 + 'FingerBase');
      if (a2 && f2 && d2 && b2) { const s2 = W(a2), u2 = s2.distanceTo(W(f2)), l2 = W(f2).distanceTo(W(d2)), out = -aisle;
        const e2 = s2.clone().addScaledVector(new THREE.Vector3(out * EMPTY_ELBOW2[0], EMPTY_ELBOW2[1], EMPTY_ELBOW2[2]).normalize(), u2);
        twoBone(a2, f2, d2, e2.addScaledVector(rE(new THREE.Vector3(out * EMPTY_FORE2[0], EMPTY_FORE2[1], EMPTY_FORE2[2]).normalize()), l2 * 0.97), new THREE.Vector3(out * 0.3, -1, -0.2)); root.updateMatrixWorld(true);
        aimBone(d2, b2, W(d2).add(rE(new THREE.Vector3(out * 0.15, -0.1, 1).normalize()))); root.updateMatrixWorld(true);
        turn(d2, W(b2).sub(W(d2)).normalize(), (hand2 === 'Right' ? 1 : -1) * 150);
        b2.traverse(b => { const r = V.idleRef.getObjectByName(b.name); if (r && b !== b2) b.quaternion.copy(r.quaternion); });
        { const th = B(hand2 === 'Left' ? 'LThumb' : 'RThumb'), r = th && V.idleRef.getObjectByName(th.name); if (r) th.quaternion.copy(r.quaternion); }
        root.updateMatrixWorld(true); } }
    // אחיזת הכרטיס: כף היד כלפי מעלה ואל הפקח, האצבעות (ישרות, מתקפלות במפרק) מתקפלות למעלה, והאגודל נסגר מולן מאחור —
    // הכרטיס תפוס בין כרית האגודל לכריות האצבעות, זקוף, הפנים אל הפקח, ורובו בולט מעל קצות האצבעות
    let pinch = null; const fp0 = root.userData.fingerPose;
    if (!empty) {
      V.idleRef.updateMatrixWorld(true); const ih = V.idleRef.getObjectByName(hd.name), ihips = V.idleRef.getObjectByName('Hips');
      const inward = new THREE.Vector3(Math.sign(W(ihips).x - W(ih).x), 0, 0), wq0 = ih.getWorldQuaternion(new THREE.Quaternion());
      let palm = null, bd = 0; for (const ax of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)]) { const d = ax.clone().applyQuaternion(wq0).dot(inward); if (Math.abs(d) > Math.abs(bd)) { bd = d; palm = ax.clone(); } }
      palm.multiplyScalar(-Math.sign(bd));   // בתנוחת המנוחה של הדגמים האלה גב כף היד הוא שפונה אל הגוף
      const tips = this.handTips(V, hand), th = B(hand === 'Left' ? 'LThumb' : 'RThumb'), f1 = B(hand + 'HandFinger1');
      const h = W(f1 || fb).sub(W(hd)).normalize(), n = new THREE.Vector3(0, 1, 0); n.addScaledVector(h, -n.dot(h)).normalize();
      const hi = handInfo(root, hand), pw = hi && f1 ? hi.palm.clone().transformDirection(f1.matrixWorld) : palm.clone().applyQuaternion(hd.getWorldQuaternion(new THREE.Quaternion())); pw.addScaledVector(h, -pw.dot(h)).normalize();   // כף היד האמיתית (הצד שאליו האצבעות מתכופפות) — כלפי מעלה
      turn(hd, h, THREE.MathUtils.radToDeg(Math.atan2(new THREE.Vector3().crossVectors(pw, n).dot(h), pw.dot(n))) * frac);
      root.updateMatrixWorld(true);
      if (tips && th && f1 && hi) {
        // צביטה: המורה והאמה מתכופפות עד שהכריות שלהן במרחק של אורך האגודל מבסיס האגודל; האגודל נסגר מולן; הקמיצה והזרת מקופלות אל כף היד
        const tb = W(th), Lt = th.localToWorld(tips.th.clone()).distanceTo(tb);
        const padAt = (c, off) => { root.userData.fingerPose = { ...(fp0 || {}), [hand]: FINGERS.pinch(c) }; return fingerPoint(root, hand, 0, 0.86, off).add(fingerPoint(root, hand, 1, 0.86, off)).multiplyScalar(0.5); };
        let bc = 55, be = Infinity; for (let c = 30; c <= 88; c += 2) { const e = Math.abs(padAt(c, 0.022).distanceTo(tb) - Lt); if (e < be) { be = e; bc = c; } }
        const target = padAt(bc, 0.022), cur = th.localToWorld(tips.th.clone()).sub(tb).normalize(), want = target.clone().sub(tb).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(cur, want), wq = th.getWorldQuaternion(new THREE.Quaternion()), pq = th.parent.getWorldQuaternion(new THREE.Quaternion());
        th.quaternion.copy(pq.invert().multiply(q.multiply(wq))); root.updateMatrixWorld(true);
        pinch = { c: padAt(bc, 0.011), ...fingerDirs(root, hand, 0), at: () => padAt(bc, 0.011) };
      }
    }
    if (fr0 < 1) {
      // עומד: הזרוע יוצאת מהצד מהר יותר בהתחלה (ease-out) — במנוחה האמה צמודה לגוף (בחלק מהדגמים קצת בתוך הז'קט)
      const sq = new Map(saved), k = fr0 * fr0 * (3 - 2 * fr0), ka = slot.kind === 'stand' ? 1 - Math.pow(1 - fr0, 4) : fr0, inHand = new Set(); hd.traverse(b => { if (b !== hd) inHand.add(b); });
      // האצבעות כבר אוחזות בכרטיס (או פתוחות) מהשלב הראשון; הכתף והמרפק מקדימים מעט את הגו והראש
      root.traverse(b => { if (!b.isBone || inHand.has(b)) return; const f = b.quaternion.clone(), q0 = sq.get(b); if (!q0 || q0.angleTo(f) < 1e-5) return;
        b.quaternion.copy(q0).slerp(f, b === arm || b === fore || b === hd ? ka : k); });
      // עומד: בדרך הזרוע נפתחת מעט הצידה (החוצה, לצד החלון) — כך האמה לא נגררת על הגו כשהיא יוצאת מהמנוחה
      if (slot.kind === 'stand') turn(arm, new THREE.Vector3(0, 0, 1), sx * STAND_REACH.abduct * Math.sin(Math.PI * fr0));
      // At the first row the inspector is behind the presenting arm.
      // Lift the wrist off the lap before sweeping it towards the aisle.
      if(slot.kind==='seat' && slot.front && !win && !empty){
        const lift=travel(fr0/.1)*(1-travel((fr0-.1)/.35));
        turn(arm,new THREE.Vector3(1,0,0),-8*lift);
      }
      root.updateMatrixWorld(true); repin();
    }
    const us = unsinkHands(root, slot.kind === 'stand' ? hand : null);
    // A clearance adjustment can move the wrist after the pinch was solved.
    if(pinch && !probe)pinch={c:pinch.at(),...fingerDirs(root,hand,0)};
    let pen = probe ? reachPen(root, hand) : null;
    // שתי הידיים עלו ("אין לי" ביושב): גם היד השנייה נבדקת — לא בתוך הגו ולא בתוך היד הראשונה (העמוק מבין השתיים)
    if (pen && empty && slot.kind === 'seat') { const p2 = reachPen(root, hand2); for (const k of ['torso', 'arm']) if (p2[k].depth > pen[k].depth) pen[k] = p2[k]; }
    // הזרוע בשלב הזה (לבדיקה): כמה הזרוע העליונה מורמת מהאנך (מעלות), והגובה של המרפק ושל פרק היד יחסית לכתף
    const armM = (() => { const s = W(arm), e = W(fore), h = W(hd), u = e.clone().sub(s).normalize(); return { elev: Math.round(THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(-u.y, -1, 1)))), elbowDy: +(e.y - s.y).toFixed(3), handDy: +(h.y - s.y).toFixed(3), flex: Math.round(THREE.MathUtils.radToDeg(s.clone().sub(e).angleTo(h.clone().sub(e)))) }; })();
    if (probe) { root.userData.fingerPose = fp0; for (const [b, q] of saved) b.quaternion.copy(q); root.updateMatrixWorld(true); return { pen, unsink: us, arm: armM, grip: pin ? +W(pin.gd).distanceTo(pin.p).toFixed(4) : null }; }
    const groups = bakeVariant(V.gltf, base, V.cache);
    // הכרטיס (8.5×5.4 ס"מ) זקוף בין האגודל לאצבעות, הפנים שלו אל הפקח שבמעבר
    const headP = B('Head') ? W(B('Head')).sub(o) : null;
    const accM = {}; { const T0 = new THREE.Matrix4().makeTranslation(-o.x, -o.y, -o.z); for (const [t, a] of Object.entries(V.insp?.acc || {})) { const bb = B(a.bone); if (bb) accM[t] = bb.matrixWorld.clone().multiply(a.local).premultiply(T0); } }
    const hp = W(hd), fp = W(fb), d = fp.clone().sub(hp).normalize(), hp2 = empty && slot.kind === 'seat' && B(hand2 + 'Hand') ? W(B(hand2 + 'Hand')).sub(o) : null;
    const Z = new THREE.Vector3(aisle * 0.8, 0.1, 0.6).normalize(), Y = new THREE.Vector3(0, 1, 0).addScaledVector(Z, -Z.y).normalize(), X = new THREE.Vector3().crossVectors(Y, Z);
    const card = new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(fp.clone().addScaledVector(d, 0.03).addScaledVector(Y, 0.025).addScaledVector(Z, 0.03).sub(o));   // לפני האצבעות, אל הפקח
    if (pinch) {   // על הכריות של המורה והאמה (מישור הכרטיס — מישור הכריות), 1.8 ס"מ ממנו בתוך הצביטה והשאר ממשיך את האצבעות הלאה
      const nz = pinch.pad.clone(), out = pinch.dir.clone().addScaledVector(nz, -pinch.dir.dot(nz)).normalize(), cy = new THREE.Vector3().crossVectors(nz, out);
      card.makeBasis(out, cy, nz).setPosition(pinch.c.clone().addScaledVector(out, 0.0425 - 0.018).sub(o)); }
    root.userData.fingerPose = fp0;
    for (const [b, q] of saved) b.quaternion.copy(q);
    root.updateMatrixWorld(true);
    const meshes = groups.map(gr => { const im = new THREE.InstancedMesh(gr.geo, gr.mat, 1); im.count = 0; im.visible = false; im.frustumCulled = false; im.name = `crowd-${vi}-reach-${gr.kind}`; im.setColorAt(0, new THREE.Color(1, 1, 1)); this.group.add(im); return im; });
    return (V.reach[key] = { groups, meshes, card: empty ? null : card, hand: hp.sub(o), hand2: hp2, head: headP, acc: accM, seated: slot.kind === 'seat', unsink: us, pen });
  }
  // כף יד ימין של אחד הדגמים בשביל מבט הפקח (היד שמחזיקה את המכשיר): הקודקודים של כף היד, האצבעות, האגודל ו-6 ס"מ של
  // האמה, במערכת הצירים של היד — x: לרוחב (מהמורה אל הזרת), y: כיוון האצבעות, z: אל כף היד; הראשית — אמצע כף היד.
  // pose(to) — מקבל פונקציה שממירה נקודה ממערכת היד לעולם של הדגם ומחזיר { fingers, thumbTo } (לאן קצה האגודל פונה)
  handMesh(vi, pose) {
    const V = this.variants[vi]; if (!V?.gltf) return null;
    const root = SkeletonUtils.clone(V.gltf.scene), hand = 'Right'; root.updateMatrixWorld(true);
    const B = n => root.getObjectByName(n), W = o => o.getWorldPosition(new THREE.Vector3()), info = handInfo(root, hand); if (!info) return null;
    const hd = B('RightHand'), f1 = B('RightHandFinger1'), th = B('RThumb'), fa = B('RightForeArm');
    const frame = () => { const y = W(f1).sub(W(hd)).normalize(), z = info.palm.clone().transformDirection(f1.matrixWorld); z.addScaledVector(y, -z.dot(y)).normalize();
      return { o: W(hd).lerp(W(f1), 0.6), x: new THREE.Vector3().crossVectors(z, y), y, z }; };
    let F = frame(); const to = p => F.o.clone().addScaledVector(F.x, p.x).addScaledVector(F.y, p.y).addScaledVector(F.z, p.z);
    const P = pose(to); root.userData.fingerPose = { Right: P.fingers };
    const off = new THREE.Vector3();   // כמה כף היד זזה לאחור (במערכת היד) כדי שלא תיכנס למכשיר
    const FPz = P.sdf ? (root.userData.fingerPose.Right = { ...P.fingers, curl: [0, 1, 2, 3].map(() => [0, 0, 0]), thumb: 0 }) : null;
    const toH = w => { const r = w.sub(F.o); return new THREE.Vector3(r.dot(F.x), r.dot(F.y), r.dot(F.z)).add(off); };
    if (P.sdf) {
      // קודם כף היד עצמה (בלי האצבעות): אם היא נכנסת למכשיר — כל היד זזה לאחור, בכיוון ההפוך מכף היד
      for (let it = 0; it < 3; it++) { let mn = Infinity; const v = new THREE.Vector3();
        for (const { o, P: Q, kind } of skinVerts(root)) { if (!o.isSkinnedMesh || kind !== 'skin') continue; const g = o.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bs = o.skeleton.bones;
          for (let i = 0; i < g.attributes.position.count; i++) { let bw = 0, bn = ''; for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); if (w > bw) { bw = w; bn = bs[si.getComponent(i, j)]?.name || ''; } }
            if (bn === 'RightHand' || bn === 'RightFingerBase' || bn === 'RightHandThumb1') mn = Math.min(mn, P.sdf(toH(v.set(Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2])))); } }
        if (mn >= 0.003) break; off.z -= 0.004 - mn; } }
    if (P.thumbTo) { if (!V.idleRef) { V.idleRef = SkeletonUtils.clone(V.gltf.scene); V.idleRef.updateMatrixWorld(true); } const tips = this.handTips(V, hand);
      if (tips) { const tb = W(th), cur = th.localToWorld(tips.th.clone()).sub(tb).normalize(), want = to(P.thumbTo.clone().sub(off)).sub(tb).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(cur, want), wq = th.getWorldQuaternion(new THREE.Quaternion()), pq = th.parent.getWorldQuaternion(new THREE.Quaternion());
        th.quaternion.copy(pq.invert().multiply(q.multiply(wq))); root.updateMatrixWorld(true); } }
    // האצבעות נסגרות על המכשיר עד שהן נוגעות בו (P.sdf — המרחק מנקודה במערכת היד אל המכשיר): כל פרק בתורו, מהשורש
    // אל הקצה, מתכופף עד שהאצבע שאחריו מגיעה למכשיר. כך האצבעות עוטפות אותו ולא חודרות לתוכו. אצבע שלא מגיעה למכשיר
    // (הזרת, מתחת לקצה שלו) מתכופפת כמו האצבע שלידה
    if (P.sdf) {
      const RAD = [0.0085, 0.009, 0.0085, 0.0075], MAX = [85, 100, 70], GAP = 0.003;
      info.fingers.forEach((Fg, f) => { const fr0 = [0, Fg.seg[0] / Fg.L, (Fg.seg[0] + Fg.seg[1]) / Fg.L], c = FPz.curl[f];
        const hit = k => { for (let j = 1; j <= 8; j++) if (P.sdf(toH(fingerPoint(root, hand, f, fr0[k] + (1 - fr0[k]) * j / 8))) < RAD[f] + GAP) return true; return false; };
        for (let k = 0; k < 3; k++) { let found = false; for (let a = 0; a < MAX[k]; a += 3) { c[k] = a + 3; if (hit(k)) { c[k] = a; found = true; break; } }
          if (!found) { c[k] = f > 0 ? FPz.curl[f - 1][k] : P.fingers.curl[f][k]; while (c[k] > 0 && hit(k)) c[k] -= 3; } } });
      const thit = () => { for (let j = 3; j <= 8; j++) if (P.sdf(toH(thumbPoint(root, hand, j / 8))) < 0.0095 + GAP) return true; return false; };
      FPz.thumb = P.fingers.thumb || 0; while (FPz.thumb > 0 && thit()) FPz.thumb -= 3;
      this.inspHand = { curl: FPz.curl.map(c => [...c]), thumb: FPz.thumb, off: off.toArray() }; }
    const keepB = new Set(['RightHand', 'RightFingerBase', 'RightHandFinger1', 'RThumb']), wrist = W(hd), geos = [], wristUV = []; let map = null;
    for (const { o, P: Q, N, kind } of skinVerts(root)) { if (!o.isSkinnedMesh || kind !== 'skin') continue;
      const g = o.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bs = o.skeleton.bones, n = g.attributes.position.count, ok = new Uint8Array(n), v = new THREE.Vector3();
      for (let i = 0; i < n; i++) { let bw = 0, bn = null; for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); if (w > bw) { bw = w; bn = bs[si.getComponent(i, j)]; } }
        ok[i] = keepB.has(legacyBone(bn?.name)) || (bn === fa && v.set(Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]).distanceTo(wrist) < 0.07) ? 1 : 0; if (ok[i] && bn === fa && g.attributes.uv) wristUV.push([g.attributes.uv.getX(i), g.attributes.uv.getY(i)]); }
      const I = g.index, idx = []; for (let t = 0; t < I.count; t += 3) { const a = I.getX(t), b = I.getX(t + 1), c = I.getX(t + 2); if (ok[a] && ok[b] && ok[c]) idx.push(a, b, c); }
      if (!idx.length) continue;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { v.set(Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2]).sub(F.o); pos[i * 3] = v.dot(F.x) + off.x; pos[i * 3 + 1] = v.dot(F.y) + off.y; pos[i * 3 + 2] = v.dot(F.z) + off.z;
        if (N) { v.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); nor[i * 3] = v.dot(F.x); nor[i * 3 + 1] = v.dot(F.y); nor[i * 3 + 2] = v.dot(F.z); } }
      const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.BufferAttribute(pos, 3)); ng.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      // blend: 0 באמה (5 ס"מ לפני פרק היד) → 1 בפרק היד: שם הטקסטורה של העור עוברת בהדרגה לצבע האחיד של האמה — בלי תפר
      { const bl = new Float32Array(n), wl0 = wrist.clone().sub(F.o).dot(F.y); for (let i = 0; i < n; i++) { const t = Math.min(1, Math.max(0, (pos[i * 3 + 1] - off.y - wl0 + 0.05) / 0.06)); bl[i] = t * t * (3 - 2 * t); } ng.setAttribute('blend', new THREE.BufferAttribute(bl, 1)); }
      ng.setAttribute('uv', g.attributes.uv ? g.attributes.uv.clone() : new THREE.BufferAttribute(new Float32Array(n * 2), 2)); ng.setIndex(idx); geos.push(ng); map = map || o.material.map; }
    if (!geos.length) return null;
    const wl = wrist.clone().sub(F.o);
    // צבע האמה (הגליל שממשיך את היד): הצבע של הטקסטורה בקודקודי פרק היד — בלי תפר בין כף היד לאמה
    let color = V.skin || null;
    try { const img = map?.image, c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 128, 128); const d = x.getImageData(0, 0, 128, 128).data, acc = [0, 0, 0]; let n = 0;
      for (const [u, v] of wristUV) { const i = (Math.min(127, Math.max(0, Math.floor((map.flipY ? 1 - v : v) * 128))) * 128 + Math.min(127, Math.max(0, Math.floor(u * 128)))) * 4; if (d[i + 3] < 200) continue; acc[0] += d[i]; acc[1] += d[i + 1]; acc[2] += d[i + 2]; n++; }
      if (n) color = new THREE.Color().setRGB(acc[0] / n / 255, acc[1] / n / 255, acc[2] / n / 255, THREE.SRGBColorSpace); } catch { }
    return { geo: geos.length > 1 ? mergeGeometries(geos, false) : geos[0], map, color, wrist: new THREE.Vector3(wl.dot(F.x), wl.dot(F.y), wl.dot(F.z)).add(off) };
  }
  // קצה האגודל וקצה האצבע (המורה) של כל דגם, במערכת הצירים של העצם שלהם — מהקודקודים של היד בתנוחת המנוחה
  handTips(V, hand) {
    V.tips = V.tips || {}; if (V.tips[hand] !== undefined) return V.tips[hand];
    const ref = V.idleRef, th = ref.getObjectByName(hand === 'Left' ? 'LThumb' : 'RThumb'), f1 = ref.getObjectByName(hand + 'HandFinger1'), hd = ref.getObjectByName(hand + 'Hand');
    if (!th || !f1 || !hd) return (V.tips[hand] = null);
    ref.updateMatrixWorld(true); const TH = [], FI = [], W = o => o.getWorldPosition(new THREE.Vector3());
    for (const { o, P, kind } of skinVerts(ref)) { if (!o.isSkinnedMesh || kind !== 'skin') continue;
      const g = o.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bs = o.skeleton.bones;
      for (let i = 0; i < g.attributes.position.count; i++) { let bw = 0, bn = null; for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j); if (w > bw) { bw = w; bn = bs[si.getComponent(i, j)]; } }
        const ln = legacyBone(bn?.name); if (ln === th.name) TH.push(new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])); else if (ln === f1.name) FI.push(new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])); } }
    if (TH.length < 8 || FI.length < 8) return (V.tips[hand] = null);
    const mean = a => a.reduce((s, v) => s.add(v), new THREE.Vector3()).multiplyScalar(1 / a.length);
    const far = (a, from, dir, k) => { const d = dir.clone().normalize(); return [...a].sort((p, q) => q.clone().sub(from).dot(d) - p.clone().sub(from).dot(d)).slice(0, Math.max(3, Math.round(a.length * k))); };
    const tb = W(th), fbp = W(f1), tT = mean(far(TH, tb, mean(TH).sub(tb), 0.15));
    const fd = mean(FI).sub(fbp).normalize(), sd = tb.clone().sub(W(hd)); sd.addScaledVector(fd, -sd.dot(fd));
    const tI = mean(far(far(FI, fbp, fd, 0.2), fbp, sd, 0.35)), tM = mean(far(FI, fbp, fd, 0.2));
    return (V.tips[hand] = { th: th.worldToLocal(tT), ix: f1.worldToLocal(tI), mid: f1.worldToLocal(tM) });
  }
  // איפה יהיו הכרטיס והראש של עומד כשיושיט את הכרטיס עד הסוף (במערכת הצירים של האוטובוס) — בשביל הפקח, שבוחר איפה לעמוד
reachPreview(pid, hasCard = true) {
    const ob = this.onboard; if (!ob) return null; const vi = this.variantOf(pid); let pose, o;
    if(wheelchairEnabled && ob.bus.chair?.id===pid){
      const slot=chairPose(Infinity);
      pose=this.reachPose(vi,{kind:'seat',x:-.64},1,!hasCard);
      if(!pose)return null;
      const m=new THREE.Matrix4().makeRotationY(slot.yaw).setPosition(slot.x,CITY_DECK+.002+FOOT,slot.z+PIVOT);
      return {card:pose.card?new THREE.Vector3().setFromMatrixPosition(pose.card).applyMatrix4(m):null,head:pose.head?.clone().applyMatrix4(m)};
    }
    const k=ob.seatOf(pid);
    if (k < 0) { const sp = ob.stands[ob.standOf(pid)]; if (!sp) return null; pose = this.reachPose(vi, { kind: 'stand', x: sp[0], grip: sp[3] }, 1, !hasCard); const sh = this.variants[vi]?.stand?.[sp[3]]?.st.shift; o = new THREE.Vector3(sp[0] + (sh?.x || 0), sp[1], sp[2] + (sh?.z || 0)); }
    else { const st = ob.seats[k]; if (!st) return null; pose = this.reachPose(vi, { kind: 'seat', x: st[0], pole: st[3], front: st[2] > 3.3 }, 1, !hasCard); o = new THREE.Vector3(st[0], st[1], st[2]); }
    if (!pose) return null;
    return { card: pose.card ? new THREE.Vector3().setFromMatrixPosition(pose.card).add(o) : null, head: pose.head ? pose.head.clone().add(o) : null };
  }
  busSitters(seatH, depth) {
    if (this.busSit) return this.busSit;
    const t0 = performance.now();
    this.variants.forEach((V, vi) => this.busSitter(V, vi, seatH, depth));
    this.busSit = { ms: Math.round(performance.now() - t0) };
    return this.busSit;
  }
  // מכינים מראש, דגם אחד בכל פעם בזמן פנוי — כדי שהעלייה לאוטובוס (מבט פקח) לא תתקע את המסך לכמה שניות
  async prepBusSitters(seatH, depth) {
    for (let vi = 0; vi < this.variants.length && !this.busSit; vi++) {
      await new Promise(r => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 400 }) : setTimeout(r, 30)));
      if (!this.busSit) this.busSitter(this.variants[vi], vi, seatH, depth);
    }
    return this.busSitters(seatH, depth);
  }
  busSitter(V, vi, seatH, depth, neutralOnly=false) {
      if (V.busDone || (neutralOnly&&V.bus)) return;
        const inst = (groups, tag) => groups.map(gr => { const im = new THREE.InstancedMesh(gr.geo, gr.mat, 24); im.count = 0; im.frustumCulled = false; im.name = `crowd-${vi}-${tag}-${gr.kind}`; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); this.group.add(im); return im; });
      if (!V.gltf || !V.sit) return;
      try {
        if(!V.bus){
        const [armPose, side, pushFore] = POSE_OF[V.gltf.userData.source ?? (vi % POSE_OF.length)];
        const key = `bus|${V.gltf.userData.file}|${armPose === 'phone' ? 'thighs' : armPose}|${side}|${pushFore ? 1 : 0}`;
        const S = buildSitter(V.gltf, skinVerts, seatH, depth, armPose === 'phone' ? 'thighs' : armPose, side, pushFore, (!NO_PRESETS && SIT_PRESETS[key]) || null); if (!S) return;
        S.key = key; try { S.tuck = pokeBase(V.gltf); } catch (e) { console.warn(e); }
        // באוטובוס: הראש מורם (מסתכל קדימה, לא אל הברכיים) — כך הפנים רחוקות מהמשענת ומהידית של המושב שלפניו
        { const nk = S.root.getObjectByName('Neck') || S.root.getObjectByName('Head'), hd = S.root.getObjectByName('Head'), X = new THREE.Vector3(1, 0, 0);
          if (nk) turn(nk, X, -10); if (hd && hd !== nk) turn(hd, X, -8); S.root.updateMatrixWorld(true); }
        S.root.userData.fingerPose ||= { Left: FINGERS.relaxed, Right: FINGERS.relaxed };
        try { (V.gltf.userData.unsink = V.gltf.userData.unsink || {}).bus = unsinkHands(S.root); } catch (e) { console.warn(e); }
        V.bus = { sit: S, groups: bakeVariant(V.gltf, S, V.cache), n: 0 };
        { const hb = S.root.getObjectByName('Head'); if (hb) V.bus.headP = hb.getWorldPosition(new THREE.Vector3()).sub(S.origin).add(new THREE.Vector3(0, -0.08, 0)); }   // הראש האמיתי (לסימן ✓ ולמבט), לא הערכה מהאגן

        V.bus.meshes = inst(V.bus.groups, 'bus');
        }
        if(neutralOnly)return;
        V.busDone=true;
        const S=V.bus.sit;
        // לא כולם מסתכלים קדימה: יש מי שמסתכל מהחלון (ראש מסובב) ויש מי שמסתכל למטה (אל הטלפון או הברכיים). כשהפקח מתקרב
        // הם מרימים את הראש — לכן לכל הרגל גם תנוחת ביניים (½). אותה תנוחת גוף, רק הצוואר והראש
        V.bus.alt = {};
        { const nk = S.root.getObjectByName('Neck'), hd = S.root.getObjectByName('Head'), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
          if (nk && hd) for (const [tag, yaw, pitch] of [['down', 0, 15], ['winL', 33, 1], ['winR', -33, 1]]) for (const k of [1, 0.5]) {
            const q0 = [nk.quaternion.clone(), hd.quaternion.clone()];
            turn(nk, Y, yaw * 0.45 * k); turn(nk, X, pitch * 0.5 * k); turn(hd, Y, yaw * 0.55 * k); turn(hd, X, pitch * 0.5 * k); S.root.updateMatrixWorld(true);
            const name=tag+(k===1?'':'½');
            V.bus.alt[name]={
              groups:bakeVariant(V.gltf,S,V.cache),
              acc:this.accPose(V,'seat-'+name,S.root,S.origin),
              headP:hd.getWorldPosition(new THREE.Vector3()).sub(S.origin).add(new THREE.Vector3(0,-.08,0))
            };
            nk.quaternion.copy(q0[0]); hd.quaternion.copy(q0[1]); S.root.updateMatrixWorld(true); } }
        // עומדים ליד הדלת האמצעית: יד אחת על העמוד שלפניהם, בצד המעבר (STAND_POLE)
        V.stand = {};
        // ורוב העומדים — ביד אחת על ידית תלויה (StrapR/StrapL — היד שבצד המעבר), אם הם מגיעים אליה בלי למתוח את הכתף
        for (const grip of ['Left', 'Right', 'StrapL', 'StrapR']) {
          const hand = gripHand(grip), strap = grip.startsWith('Strap'), sg = hand === 'Right' ? -1 : 1;
          // כלל האחיזה: מי שמגיע למוט עצמו בזרוע כמעט ישרה (גבוהים) מחזיק בו; אחרת ברצועה; ומי שלא מגיע גם אליה — בעמוד
          const T = strap ? (buildStander(V.gltf, hand, sg * STRAP.dx, STRAP.dz, RAIL_H, RAIL_GRIP_R, new THREE.Vector3(0, 0, 1), null, 0.97, true)
              || buildStander(V.gltf, hand, sg * (STRAP.dx - STRAP.pull), STRAP.dz, STRAP.h, STRAP.r, new THREE.Vector3(0, 0, 1), null, 0.97))
            : buildStander(V.gltf, hand, hand === 'Right' ? -STAND_POLE.dx : STAND_POLE.dxL, hand === 'Right' ? STAND_POLE.dz : STAND_POLE.dzL, null);
          if (!T) continue;
          try { (V.gltf.userData.unsink = V.gltf.userData.unsink || {})['pole' + grip] = unsinkHands(T.root); } catch (e) { console.warn(e); }
          const groups = bakeVariant(V.gltf, T, V.cache);
          V.stand[grip] = { st: T, groups, meshes: inst(groups, 'stand' + grip), n: 0 };
          { const hb = T.root.getObjectByName('Head'); if (hb) V.stand[grip].headP = hb.getWorldPosition(new THREE.Vector3()).sub(T.origin).add(new THREE.Vector3(0, -0.08, 0)); }
        }
      } catch (e) { console.warn('bus sitter failed', e); }
  }
  // מסגרת התחנה (js/stops.js): השפה, כיוון "הרחק מהכביש" וכיוון לאורך הכביש; px,py — עמוד השלט
  stopFrame(stop) { return stopFrame(stop, this.graph); }
  // מקום המתנה קבוע (SLOTS): בין השפה לסככה, בתוך הסככה מול הספסל ובצדדים. כולם פונים לכביש
  slot(stop, i) {
    const f = this.stopFrame(stop), [a, d] = f.slots[i % f.slots.length], [x, y] = [f.kx + f.tx * a + f.ux * d, f.ky + f.ty * a + f.uy * d];
    return [x, y, Math.atan2(-f.ux, f.uy), d, a];
  }
  // מקום קבוע לכל ממתין: מי שמגיע מקבל את המקום הפנוי הראשון ונשאר בו עד שהוא הולך לאוטובוס
  // (קודם המקום נקבע לפי הסדר בתור, ולכן כולם קפצו מקום בכל פעם שמישהו עלה)
  seatOf(stop, pid) {
    let m = this.seats.get(stop.id);
    if (!m) { m = new Map(); this.seats.set(stop.id, m); }
    let i = m.get(pid);
    const slots=this.stopFrame(stop).slots, reserve=this.rampStops?.has(stop.id);
    const landing = j => reserve && slots[j]?.[0]<-3.44 && slots[j][1]<1.98;
    if (i === undefined || landing(i)) {
      // מקום פנוי — ולא צמוד למי שנראה בדיוק כמוהו (אותו דגם ואותם בגדים: "תאומים")
      const at = new Map(); for (const [q, j] of m) at.set(j, q); const me = this.lookOf(pid);
      const twin = j => [j - 1, j + 1].some(k => at.has(k) && this.lookOf(at.get(k)) === me);
      const nS = slots.length;
      i = 0; while (i < nS && (at.has(i) || landing(i) || twin(i))) i++;
      if (i >= nS) { i = 0; while (at.has(i) || landing(i)) i++; }
      m.set(pid, i); }
    return i;
  }
  // ישיבה על הספסל: מי שמגיע לתחנה עם סככה ויש מקום פנוי — יושב, ונשאר על הספסל עד שהאוטובוס שלו מגיע.
  // מבוגרים יושבים בכל מקום פנוי; צעירים — רק כשנשארו לפחות שני מקומות. מי שכבר עומד לא עובר לשבת (בלי קפיצות).
  // מחזיר את מספר המקום על הספסל, או ‎-1
  benchOf(stop, pid) {
    let b = this.benches.get(stop.id);
    if (!b) { b = new Map(); this.benches.set(stop.id, b); }
    const k = b.get(pid); if (k !== undefined) return k;
    if (this.seats.get(stop.id)?.has(pid) || !this.stopFrame(stop).shelter) return -1;
    const V = this.variants[this.variantOf(pid)];
    if (!V.sit || V.sn >= SIT_MAX) return -1;
    const used = new Set(b.values()), free = [0, 1, 2].filter(j => !used.has(j) && this.seatFits(stop, j, pid, b));
    if (!free.length || (V.age === 'young' && free.length < 2)) return -1;
    b.set(pid, free[0]); return free[0];
  }
  // ממתין שעומד בתחנה עם סככה מתיישב כשהתפנה מקום על הספסל — אם האוטובוס הבא לתחנה עוד רחוק (4 דק' ומעלה, stopEta):
  // הולך אל מול המקום, מסתובב ומתיישב בהדרגה. אותם כללים כמו ב-benchOf (מקום שלא נוגע בשכנים, צעירים משאירים מקום).
  // בודקים כל ממתין פעם ב-3 שנ', ובכל תחנה מתיישב אחד בכל פעם
  trySit(stop, p, sim, i) {
    const f = this.stopFrame(stop);
    if (!f.shelter || p.role) return false;
    const T = this.sitT || (this.sitT = new Map());
    if ((T.get(p.id) || 0) > sim.time) return false;
    if (T.size > 3000) T.clear();
    T.set(p.id, sim.time + 3);
    const V = this.variants[this.variantOf(p.id)];
    if (!V.sit || V.sn >= SIT_MAX || this.stopEta(sim, stop) < 240) return false;
    for (const w of this.toSit?.values() || []) if (w.stop === stop && !w.sat && this.walkers.includes(w)) return false;
    let b = this.benches.get(stop.id); if (!b) { b = new Map(); this.benches.set(stop.id, b); }
    const used = new Set(b.values()), free = [0, 1, 2].filter(j => !used.has(j) && this.seatFits(stop, j, p.id, b));
    if (!free.length || (V.age === 'young' && free.length < 2)) return false;
    const [x, y, , d, a] = this.slot(stop, i);
    const k = free.reduce((m, j) => Math.abs(BENCH.seats[j] - a) < Math.abs(BENCH.seats[m] - a) ? j : m, free[0]);
    const feet = V.sit.feet.clone().applyMatrix4(this.sitMatrix(stop, k, p.id)), [fa] = frameAD(f, feet.x, -feet.z);
    // מי שעומד בתוך הסככה או בצדדים — יוצא קודם קדימה, ונכנס אל מול המקום (לא דרך הדופן או הספסל)
    const pts = [new THREE.Vector3(x, CURB_HEIGHT, -y), ...(d > 1.8 ? [frameV(f, a, 1.15, CURB_HEIGHT)] : []), frameV(f, fa, 1.15, CURB_HEIGHT), feet];
    b.set(p.id, k); this.seats.get(stop.id)?.delete(p.id);
    const w = this.walkP(p, pts, 'sit', null, this.personYaw(stop, i, p.id));
    if (!w) { b.delete(p.id); return false; }
    w.stop = stop; w.sitYaw = Math.atan2(-f.ux, f.uy); w.sitV = V.sit; w.speed = 0.9;
    (this.toSit = this.toSit || new Map()).set(p.id, w);
    return true;
  }
  // בעוד כמה שניות מגיע לתחנה אוטובוס כלשהו (כל קו שעוצר בה — אפשר שיעלו גם אליו, sim.altRider), לפי sim.eta
  stopEta(sim, stop) {
    const C = this.etaC || (this.etaC = new Map()), c = C.get(stop.id);
    if (c && c.t === sim.time) return c.v;
    let v = Infinity;
    for (const L of sim.lines) { if (L.retired) continue; for (let k = 0; k < L.stops.length - 1; k++) if (L.stops[k] === stop) v = Math.min(v, sim.eta?.(L, k) ?? 0); }
    if (C.size > 500) C.clear();
    C.set(stop.id, { t: sim.time, v });
    return v;
  }
  // המקום של היושב לאורך הספסל (a), והרוחב של הגוף שלו (מרפקים, ידיים) לכל צד — מהרשת האפויה, בגודל שלו
  seatA(k, pid) { return BENCH.seats[k] + (hash(pid + 41) - 0.5) * 0.06; }
  sitSpan(stop, pid) {
    const V = this.variants[this.variantOf(pid)], f = this.stopFrame(stop), yaw = Math.atan2(-f.ux, f.uy), s = this.personScale(pid);
    const [lo, hi] = V.sitExt, sg = Math.sign(Math.cos(yaw) * f.tx + Math.sin(yaw) * f.ty) || 1;
    return sg > 0 ? [lo * s, hi * s] : [-hi * s, -lo * s];
  }
  // יושב חדש רק במקום שבו הגוף שלו לא נוגע בשכנים (לפחות 1 ס"מ ביניהם); אחרת — עומד
  seatFits(stop, k, pid, b) {
    const [lo, hi] = this.sitSpan(stop, pid), a = this.seatA(k, pid);
    for (const [q, j] of b) {
      const aj = this.seatA(j, q), [ql, qh] = this.sitSpan(stop, q);
      const gap = a < aj ? (aj + ql) - (a + hi) : (a + lo) - (aj + qh);
      if (gap < 0.01) return false;
    }
    return true;
  }
  // המיקום של היושב: הגב צמוד לקיר הרפפות, פונה לכביש. הגובה לא משתנה עם personScale (האגן על המושב, הרגליים על הקרקע)
  sitMatrix(stop, k, pid, out = new THREE.Matrix4()) {
    const f = this.stopFrame(stop), s = this.personScale(pid);
    const p = frameV(f, BENCH.seats[k] + (hash(pid + 41) - 0.5) * 0.06, BENCH.wall - SIT_GAP, CURB_HEIGHT);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-f.ux, f.uy));
    return out.compose(p, q, new THREE.Vector3(s, 1, s));
  }
  personScale(id) { return this.fromGlb ? 0.96 + hash(id + 9) * 0.08 : 0.92 + hash(id + 9) * 0.14; }
  personYaw(stop, i, id) { return this.slot(stop, i)[2] + (hash(id) - 0.5) * 0.9; }
  variantOf(id) { const L = this.lookList(); return L ? L[this.lookIndex(id)].vi : Math.floor(hash(id * 1.37 + 17.1) * this.variants.length) % this.variants.length; }
  // המראה של כל נוסע (LOOKS) — לפי משקל; רק לדגמים שנטענו (בלי ?placeholders)
  lookList() {
    if (this._looks !== undefined) return this._looks;
    if (this.fromGlb === undefined) return null;                  // עוד לא נטענו
    if (!this.fromGlb || this.variants.length < 9) return (this._looks = null);
    const L = LOOKS.filter(l => l.vi < this.variants.length); let tot = 0; for (const l of L) tot += l.w;
    let acc = 0; this._cum = L.map(l => (acc += l.w) / tot);
    // Extend casual outfits without changing the distribution of bodies,
    // accessories, uniforms or chair users. Reuse the existing material atlas.
    this._casual=new Map();
    const fabrics=[[13,1,5],[8,0,1],[11,3,0],[14,1,0],[5,4,0],[6,1,5],[4,3,1],[9,0,0]];
    for(const [i,look] of L.slice().entries()){
      if(look.vi===4||look.shirt!=null||look.acc.length||look.w!==2)continue;
      const [shirt,pants,pat]=fabrics[look.vi%fabrics.length];
      this._casual.set(i,L.length);
      L.push({...look,name:'לבוש עירוני',shirt,pants,pat,w:0});
    }
    return (this._looks = L);
  }
  lookIndex(id) { const L = this.lookList(); if (!L) return this.variantOf(id); const r = hash(id * 1.37 + 17.1); let i = 0; while (i < this._cum.length - 1 && r > this._cum[i]) i++;
    return id>0&&id%2&&!chairCandidate(id)&&!ROLE.has(id)?(this._casual.get(i)??i):i;
  }
  get looks() { return this.lookList(); }
  lookOf(id) { return this.lookList() ? this.lookIndex(id) : this.variantOf(id); }
  lookFor(id) { const L = this.lookList(); return L ? L[this.lookIndex(id)] : null; }
  // הצבע לכל חלק: בדגמים האמיתיים — לבן (הטקסטורה כמו שהיא), חוץ מגוון עדין לבגדים ושינוי קטן בבהירות העור
  tint(id, kind, flat, out, seated = false, instanced = true) {
    if(kind==='eyes' && instanced && !flat)return out.setRGB(1,1+(id*.618033989)%1,1);
    // פקח: גוון-סימן (INSP_FLAG, ולשליש מהם עניבה — INSP_TIE) — השיידר של הבגד מצייר את המדים (vestShader); נעליים שחורות.
    // מבקר סמוי — כמו כולם
    if (ROLE.get(id) === 'insp') {
      if (kind === 'cloth') { const f = hash(id + 77) < 0.34 ? INSP_TIE : INSP_FLAG; return flat ? out.setHex(0xbcd4ee) : out.setRGB(f, f, f); }
      if (kind === 'shoes') return out.setRGB(0.16, 0.16, 0.17);
    }
    if (flat) return out.setHex(personColors(id)[kind] ?? 0x888888);
    const lk = this.lookFor(id);
    if (kind === 'cloth' && lk && lk.shirt != null) return out.setRGB(10 + lk.shirt, 10 + lk.pants + (lk.short ? 50 : 0), 10 + lk.pat + (seated ? 0 : 10 * lk.strap));
    if (kind === 'hair' && lk?.hair != null) return out.setHex(lk.hair).multiplyScalar(1.6);
    if (kind === 'shoes' && lk?.shoes != null) return out.setHex(lk.shoes).multiplyScalar(2.2);
    if (kind === 'cloth' && lk?.shirt == null && lk?.strap === 1 && !seated) return out.setRGB(2,2,2);
    if (kind === 'cloth') { const t = CLOTH_TINT[Math.floor(hash(id + 3) * CLOTH_TINT.length)]; return out.setRGB(t[0], t[1], t[2]); }
    if (kind === 'skin') { const k = 0.94 + hash(id + 21) * 0.1; return out.setRGB(k, k, k); }
    return out.setRGB(1, 1, 1);
  }

  // Bake the right hand over the joystick once per model. Restore the
  // sitter's bones so regular seats and card inspections stay independent.
  controlPose(V) {
    const seat=V.bus;
    if(seat.control)return seat.control;
    const {root,origin}=seat.sit, bone=n=>root.getObjectByName('Right'+n);
    const hand=bone('Hand'),base=bone('HandFinger1'),info=base&&handInfo(root,'Right');
    if(!info)return seat;
    const saved=[],fingers=root.userData.fingerPose;
    root.traverse(b=>{if(b.isBone)saved.push([b,b.quaternion.clone()]);});
    try{
      const W=b=>b.getWorldPosition(new THREE.Vector3());
      const forward=new THREE.Vector3(0,0,1);
      const wrist=origin.clone().add(new THREE.Vector3(-.266,.842-FOOT,.429-W(hand).distanceTo(W(base))));
      twoBone(bone('Arm'),bone('ForeArm'),hand,wrist,new THREE.Vector3(-.13,-1,-.32));
      aimBone(hand,base,W(hand).add(forward));
      const down=new THREE.Vector3(0,-1,0);
      const palm=info.palm.clone().transformDirection(base.matrixWorld).setZ(0).normalize();
      turn(hand,forward,THREE.MathUtils.radToDeg(Math.atan2(palm.clone().cross(down).z,palm.dot(down))));
      root.userData.fingerPose={...fingers,Right:{curl:[[15,28,10],[18,32,10],[20,34,10],[22,36,12]],add:.75,thumb:15}};
      // Leave both sides of the lap clear for the two belt fittings.
      const left=n=>root.getObjectByName('Left'+n);
      const rest=origin.clone().add(new THREE.Vector3(.265,.811-FOOT,.304-W(left('Hand')).distanceTo(W(left('HandFinger1')))));
      twoBone(left('Arm'),left('ForeArm'),left('Hand'),rest,new THREE.Vector3(.16,-1,-.35));
      aimBone(left('Hand'),left('HandFinger1'),W(left('Hand')).add(forward));
      const other=handInfo(root,'Left');
      if(other){
        const lPalm=other.palm.clone().transformDirection(left('HandFinger1').matrixWorld).setZ(0).normalize();
        turn(left('Hand'),forward,THREE.MathUtils.radToDeg(Math.atan2(lPalm.clone().cross(down).z,lPalm.dot(down))));
      }
      root.userData.fingerPose.Left=FINGERS.relaxed;
      root.updateMatrixWorld(true);
      const groups=bakeVariant(V.gltf,seat.sit,V.cache);
      const meshes=groups.map(g=>{
        const im=new THREE.InstancedMesh(g.geo,g.mat,24);
        im.name='chair-rider-'+g.kind;im.count=0;im.frustumCulled=false;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.group.add(im);return im;
      });
      return seat.control={groups,meshes,n:0};
    }finally{
      root.userData.fingerPose=fingers;
      for(const [b,q] of saved)b.quaternion.copy(q);
      root.updateMatrixWorld(true);
    }
  }

  // One chair and one seated instance per rider. Reuse the game's
  // clothed sitter, portrait, card hand and actual shoe dimensions.
  chairPassenger(p,frame,bus,waiting=false) {
    const id=p.id,vi=this.variantOf(id),V=this.variants[vi];
    if(!V)return;
    if(!V.busDone)this.busSitter(V,vi,.477,.37);
    const seat=V.bus;
    if(!seat)return;
    const control=this.controlPose(V);
    if(control.n>=24)return;
    if(seat.toe==null){
      seat.toe=0;
      for(const g of seat.groups){
        const a=g.geo.attributes.position;
        for(let i=0;i<a.count;i++)if(a.getY(i)<.15)seat.toe=Math.max(seat.toe,a.getZ(i));
      }
    }
    control.lapHeight ??= lapHeight(control.groups);
    const pool=this.chairs ||= [];
    const slot=this.chairCount++;
    if(!pool[slot]){pool[slot]=newChair();this.group.add(pool[slot]);}
    const rig=pool[slot];rig.visible=true;
    const action=waiting?{t:0}:bus.access;
    const world=placeChair(rig,frame,action,waiting?0:travel(bus.kneel||0)*KNEEL.th,CITY_DECK,seat.toe,bus?.type,control.lapHeight);
    const M=new THREE.Matrix4().makeTranslation(0,FOOT,0).premultiply(world);
    const onboard=!waiting&&this.onboard?.bus===bus;
    const R=onboard&&!action&&this.reach?.pid===id&&this.reach.frac>0?this.reach:null;
    // Seated backwards: the aisle is to the other side of the skeleton.
    const reach=R&&this.reachPose(vi,{kind:'seat',x:-.64},R.frac,!R.card,R.look||0);
    const batch=reach||control,idx=reach?0:control.n++;
    batch.meshes.forEach((im,g)=>{
      const kind=batch.groups[g].kind;
      im.setMatrixAt(idx,this.hairM(id,kind,M,im.material));
      im.setColorAt(idx,this.tint(id,kind,false,this.tmpC,true));
      if(reach){flushIM(im,1);im.visible=true;this.reachShown.add(im);}
    });
    const acc=reach?reach.acc:this.accPose(V,'bus',seat.sit.root,seat.sit.origin);
    this.emitAcc(id,acc,M,true);
    const head=(reach?.head||seat.headP||seat.sit.hip).clone().applyMatrix4(M);
    if(waiting)this.waitPos.set(id,{p,pos:head});
    if(onboard){
      this.onboardShapes.push({pid:id,groups:batch.groups,M,key:reach?'cr'+R.frac:'chair'});
      if(!action)this.onboardPos.set(id,head);
      if(reach){
        if(R.card&&reach.card){
          this.card.matrix.multiplyMatrices(M,reach.card);this.card.matrixWorldNeedsUpdate=true;
          this.card.visible=true;this.cardWorld=new THREE.Vector3(.012,0,0).applyMatrix4(this.card.matrix);
        }
        this.reachHandWorld=reach.hand.clone().applyMatrix4(M);
        this.reachHand2World=reach.hand2?.clone().applyMatrix4(M)||null;
      }
    }
    return rig.children[0];
  }
  drawChairs(sim,per,busLayer) {
    this.chairCount=0;
    const helpers=this.helpers ||= [];
    let drivers=0;
    const frame=this.chairSpace ||= new THREE.Matrix4();
    const eye=this.camera?.getWorldPosition(this.chairEye ||= new THREE.Vector3());
    for(const L of sim.lines)for(const bus of L.buses){
      const p=wheelchairEnabled && (bus.access?.p||bus.chair);
      const v=busLayer.map.get(bus.id);
      if(!v)continue;
      const near=v.obj.visible&&!v.isLite&&L.visible!==false&&bus.state!=='done';
      const tour=bus.walkround&&!bus.access;
      if(v.assisting)v.obj.userData.serviceEye=null;
      if(v.assisting&&((!bus.access&&!tour)||!near)){
        v.assisting=false;
        if(v.cabDrv)v.cabDrv.visible=!bus.noDrv;
        if(v.gate)v.gate.rotation.y=0;
        if(v.column)v.column.rotation.x=0;
        if(v.driverSeat){v.driverSeat.rotation.y=0;v.driverSeat.position.z=4.56;}
        hingePose(v,{type:bus.type},0,CITY_DECK);
      }
      if((!p&&!tour)||!near)continue;
      const chair=p?this.chairPassenger(p,chairFrame(v,frame),bus):null;
      if((bus.access||tour)&&v.ramp){
        const lean=travel(bus.kneel||0)*KNEEL.th;
        const handle=tour?null:hingePose(v,bus,lean,CITY_DECK);
        const helper=helpers[drivers] ||= makeHelper(this);
        v.assisting=true;
        if(v.cabDrv)v.cabDrv.visible=!helper&&!bus.noDrv;
        if(helper){
          const actor=tour?{access:walkSample(bus),type:bus.type,ctl:bus.ctl,walkround:bus.walkround}:bus;
          poseHelper(helper,v,actor,CITY_DECK,lean,handle,chair);
          drivers++;
        }
      }
    }
    for(let i=drivers;i<helpers.length;i++)if(helpers[i])helpers[i].obj.visible=false;
    if(!wheelchairEnabled)return;
    for(const [stop,list] of per){
      if(!this.rampStops.has(stop.id))continue;
      const serving=this.rampStops.get(stop.id);
      let n=0;
      if(serving&&!serving.access.exit){
        // The next chair advances only after the landing is clear.
        n=1-travel(Math.max(0,Math.min(1,(serving.access.t-chairStart(serving.type,serving.access.exit)-2.4)/2.1)));
      }
      for(const p of list){
        if(!p.wheelchair)continue;
        const f=this.stopFrame(stop);
        const rear=(serving?.type||p.line.def?.vtype)==='artic';
        const a=-5.15+(rear?REAR_Z-DOOR_Z-4.1:0)-n++*1.26;
        const origin=frameV(f,a,-1.55,0);
        if(eye&&origin.distanceToSquared(eye)>55*55&&p.id!==this.promote)continue;
        frame.makeRotationY(Math.atan2(f.tx,-f.ty)).setPosition(origin);
        this.chairPassenger(p,frame,null,true);
      }
    }
    if(this.chairs)for(let j=this.chairCount;j<this.chairs.length;j++)this.chairs[j].visible=false;
  }
  // The simulator validates one rider at a time. Approaching the bus is
  // independent, with stable places along the curb, not through the bench.
  approachBus(sim,busLayer){
    const active=new Set(), queue=this.approaching ||= new Map();
    for(const L of sim.lines)for(const b of L.buses){
      if(b.state!=='dwell'||b.ph==='close'||b.express||b.walkround||L.visible===false||b.next>=L.stops.length-1)continue;
      const q=L.queues[b.next];if(!q?.length)continue;
      const path=this.doorPath(busLayer,b,'front');if(!path)continue;
      if(this.camera&&this.camera.position.distanceToSquared(path.out)>75**2)continue;
      const stop=L.stops[b.next],f=this.stopFrame(stop);
      if(!f.slots.length||f.depth<1)continue;
      const [a0]=frameAD(f,path.out.x,-path.out.z);
      let rank=0;
      for(const p of q){
        if(rank>=Math.min(6,b.cap-b.pax.length)||this.walkers.length>=145)break;
        if(p.role||p.wheelchair||active.has(p.id)||this.toSit?.has(p.id))continue;
        const goal=frameV(f,a0-rank*.71,Math.min(.68,f.depth-.35),CURB_HEIGHT);
        let w=queue.get(p.id);
        if(!w){
          if(this.walkers.some(o=>o.pid===p.id))continue;
          const bk=this.benches.get(stop.id)?.get(p.id);
          const seated=bk==null?null:this.variants[this.variantOf(p.id)].sit;
          const i=this.seatOf(stop,p.id);
          if(i>=f.slots.length&&!seated)continue;
          const [x,y]=this.slot(stop,i);
          const start=seated?seated.feet.clone().applyMatrix4(this.sitMatrix(stop,bk,p.id)):new THREE.Vector3(x,CURB_HEIGHT,-y);
          const [a,d]=frameAD(f,start.x,-start.z);
          const points=d>1.75?[start,frameV(f,a,1.31,CURB_HEIGHT),goal]:[start,goal];
          w=this.walkP(p,points,'approach',null,this.personYaw(stop,i,p.id),null,null,seated);
          if(!w)continue;
          this.benches.get(stop.id)?.delete(p.id);
          queue.set(p.id,w);
        }else if(w.pts.at(-1).distanceToSquared(goal)>.01){
          w.pts=[w.obj.position.clone(),goal];w.lens=[Math.max(.05,w.pts[0].distanceTo(goal))];
          w.seg=w.d=0;w.total=w.lens[0];w.queuedIdle=false;this.setIdle(w,false);
        }
        active.add(p.id);w.queueFrame=f;w.queueBus=b;w.rank=rank++;w.speed=1.26;
      }
    }
    for(const [id,w] of queue)if(!active.has(id)){
      queue.delete(id);
      const j=this.walkers.indexOf(w);if(j>=0&&w.mode==='approach')this.finish(w,j);
    }
  }
  boardingClearance(w,dt){
    const p=w.obj.position,next=w.pts[w.seg+1],dx=next.x-p.x,dz=next.z-p.z;
    let move=1;
    for(const other of this.walkers){
      if(other===w||other.mode==='ride'||!other.obj.visible)continue;
      if(other.mode!=='board'&&other.mode!=='approach'&&other.mode!=='alight')continue;
      if(other.mode==='approach'&&(w.mode==='board'||w.rank<other.rank))continue;
      if(other.mode==='board'&&w.mode==='board'&&other.order>w.order)continue;
      const q=other.obj.position;
      if((q.x-p.x)*dx+(q.z-p.z)*dz<=0)continue;
      const dist=Math.hypot(q.x-p.x,q.z-p.z);
      if(dist<1.1)move=Math.min(move,Math.max(0,(dist-.59)/Math.max(.32,dt*1.36)));
    }
    return move;
  }
  update(sim, stops, simDt, busLayer) {
    this.cabPassengers?.refresh();
    // 1. עולים ויורדים — לפני שמעדכנים את הממתינים, כדי שההולך יתחיל בדיוק מהמקום שבו עמד
    for (const ev of sim.events) {
      if(ev.p?.wheelchair)continue;
      if (ev.type === 'board') {
        const path = this.doorPath(busLayer, ev.bus, ev.p.door || 'front'); if (!path) continue;    // פקחים בקבוצה — כל אחד בדלת אחרת
        // היה בדרך לספסל (trySit): עוד הולך — ממשיך מהמקום שלו לדלת; כבר מתיישב — קם מהספסל כרגיל
        const cabin=this.onboard||this.cabPassengers;
        if(cabin?.bus===ev.bus&&!ev.p.role&&(!ev.p.door||ev.p.door==='front')&&ev.bus.type!=='mini'){
          const at=(x,z)=>cabin.obj.localToWorld(new THREE.Vector3(x,ev.bus.type==='coach'?COACH_DECK:CITY_DECK,z));
          const k=cabin.seatOf(ev.p.id),seat=cabin.seats[k];
          const z=seat?Math.max(-4.62,Math.min(4.08,seat[2]+.33)):2.55;
          path.toIn.push(at(-.20,4.84),at(0,4.38),at(0,z));
          if(seat)path.toIn.push(at(Math.sign(seat[0])*.24,z));
        }
        const queued=this.approaching?.get(ev.p.id);
        if(queued){
          this.approaching.delete(ev.p.id);
          const start=queued.obj.position.clone(),yaw=queued.obj.rotation.y;
          this.finish(queued,this.walkers.indexOf(queued));
          this.seats.get(ev.stop.id)?.delete(ev.p.id);
          this.walkP(ev.p,[start,...path.toIn],'board',ev.bus,yaw,undefined,path.door);
          continue;
        }
        const tw = this.toSit?.get(ev.p.id);
        if (tw) {
          this.toSit.delete(ev.p.id);
          if (tw.pid === ev.p.id && tw.mode === 'sit' && this.walkers.includes(tw)) {
            if (!tw.rise && !tw.sat) {
              const start = tw.obj.position.clone(), yaw = tw.obj.rotation.y, f = this.stopFrame(ev.stop), [a, d] = frameAD(f, start.x, -start.z);
              this.finish(tw, this.walkers.indexOf(tw)); this.benches.get(ev.stop.id)?.delete(ev.p.id); this.seats.get(ev.stop.id)?.delete(ev.p.id);
              this.walkP(ev.p, [start, ...(d > 1.8 ? [frameV(f, a, 1.15, CURB_HEIGHT)] : []), ...path.toIn], 'board', ev.bus, yaw, undefined, path.door);
              continue;
            }
            this.finish(tw, this.walkers.indexOf(tw));
          }
        }
        const bm = this.benches.get(ev.stop.id), bk = bm?.get(ev.p.id);
        if (bk !== undefined) {
          // קם מהספסל (במקום, מעל כפות הרגליים), יוצא קדימה אל מול הסככה, ומשם הולך לדלת
          bm.delete(ev.p.id);
          const V = this.variants[this.variantOf(ev.p.id)], f = this.stopFrame(ev.stop), M = this.sitMatrix(ev.stop, bk, ev.p.id);
          const start = V.sit.feet.clone().applyMatrix4(M), [a] = frameAD(f, start.x, -start.z);
          this.walkP(ev.p, [start, frameV(f, a, 1.15, CURB_HEIGHT), ...path.toIn], 'board', ev.bus, Math.atan2(-f.ux, f.uy), undefined, path.door, V.sit);
          continue;
        }
        const i = this.seatOf(ev.stop, ev.p.id), [x, y, , d, a] = this.slot(ev.stop, i);
        this.seats.get(ev.stop.id).delete(ev.p.id);
        const start = new THREE.Vector3(x, CURB_HEIGHT, -y);
        // מי שעומד בתוך הסככה או בצדדים — קודם יוצא קדימה, אל מול הסככה, ורק אז הולך לדלת (לא דרך הדופן או הספסל)
        const via = d > 1.8 ? [frameV(this.stopFrame(ev.stop), a, 1.15, CURB_HEIGHT)] : [];
        this.walkP(ev.p, [start, ...via, ...path.toIn], 'board', ev.bus, this.personYaw(ev.stop, i, ev.p.id), undefined, path.door);
      } else if (ev.type === 'drvWalk') {
        // נהג שבא ברגל להחליף נהג (crew.js): הולך על המדרכה מהרחוב שליד אל המקום שלו בתחנה
        const along = this.graph.walkAlong?.(ev.stop, hash(ev.p.id) > 0.5 ? 1 : -1, 6, 6 + ev.dur * 1.35); if (!along || along.length < 2) continue;
        const i = this.seatOf(ev.stop, ev.p.id), [x, y] = this.slot(ev.stop, i);
        const pts = along.reverse().map(([a, b]) => new THREE.Vector3(a, 0.07, -b)); pts.push(new THREE.Vector3(x, CURB_HEIGHT, -y));
        if(!this.graph.walkSafe(pts.map(v=>[v.x,-v.z])))continue;
        const w = this.walkP(ev.p, pts, 'drvwalk', null); if (w) { w.platform = this.stopFrame(ev.stop); w.platformFrom = 0; let len = 0; for (let j = 0; j + 1 < pts.length; j++) len += pts[j].distanceTo(pts[j + 1]); w.speed = Math.max(0.9, Math.min(1.8, len / Math.max(1, ev.dur))); }
      } else if (ev.type === 'alight') {
        const insp = ROLE.get(ev.p.id) === 'insp';
        const path = this.doorPath(busLayer, ev.bus, ev.door || ((insp || ev.drv) && ev.p.door ? ev.p.door : 'mid')); if (!path) continue;    // הנהג שמתחלף — בדלת הקדמית
        // פקח שנסע בתוך האוטובוס (ride): יוצא מהמקום שבו עמד
        const rw = insp && this.walkers.find(x => x.mode === 'ride' && x.pid === ev.p.id);
        const pre = rw ? [rw.obj.getWorldPosition(new THREE.Vector3())] : [];
        if (rw) this.finish(rw, this.walkers.indexOf(rw));
        const f = this.stopFrame(ev.stop), side = (hash(ev.p.id) - 0.5) * 2;
        const dir = side >= 0 ? 1 : -1, far = 12 + Math.abs(side) * 10;
        // יורדים אל הרצועה שליד השפה, הולכים לאורכה עד קצה התחנה (לפני העמוד או אחרי הסככה), ומשם מתרחקים
        const toOut = path.toIn.slice().reverse(), o = toOut[toOut.length - 1], [ad] = frameAD(f, o.x, -o.z);
        const end = dir > 0 ? Math.max(ad + 0.8, 2.8) : Math.min(ad - 0.8, -7.9);
        const curb = frameV(f, ad + dir * 0.6, 0.5, CURB_HEIGHT), edge = frameV(f, end, 0.5, CURB_HEIGHT);
        // מעבר לקו אחר: הולך מהדלת אל התחנה של הקו הבא — ברחובות, על המדרכה (graph.walkPath), ומצטרף שם לממתינים כשהוא מגיע
        if (ev.xfer && this.walkers.reduce((n, w) => n + (w.mode === 'xfer'), 0) < XFER_MAX) {
          const g = this.stopFrame(ev.xfer);
          const pts = [...toOut, frameV(f, ad, 0.9, CURB_HEIGHT)];
          if (ev.xfer === ev.stop) pts.push(frameV(f, -2.2 + (hash(ev.p.id) - 0.5) * 3, 1.5, CURB_HEIGHT));
          else {
            const A = frameV(f, ad, 1.0, CURB_HEIGHT), B = frameV(g, 0.6, 1.0, CURB_HEIGHT), Bk = frameV(g, -2.5 + (hash(ev.p.id) - 0.5) * 3, 1.5, CURB_HEIGHT);
            const R=this.graph.walkPath?.(ev.stop,ev.xfer);
            // Never interpolate directly between platforms across a road.
            // If the transfer cannot be drawn, finish the exit at the stop.
            if(!R||!this.graph.walkSafe([[A.x,-A.z],...R,[B.x,-B.z],[Bk.x,-Bk.z]])){
              const exit=this.graph.sidewalkPrefix([[curb.x,-curb.z],[edge.x,-edge.z]]);
              const w=this.walkP(ev.p,[...toOut,curb,...exit.slice(1).map(([x,y])=>new THREE.Vector3(x,CURB_HEIGHT,-y))],'alight',ev.bus,undefined,toOut.length,path.door);
              if(w){w.platform=f;w.platformFrom=toOut.length-1;}
              continue;
            }
            const mid=R.map(([x,y])=>new THREE.Vector3(x,.07,-y));
            let wl = 0; for (let j = 0; j + 1 < mid.length; j++) wl += mid[j].distanceTo(mid[j + 1]);
            // רחוק (או סיבוב ארוך ברחובות): הולכים 60 מ' בדרך ונעלמים בהדרגה
            if (wl > 450 || wl > A.distanceTo(B) * 2.5 + 60) { pts.push(A, ...cutV(mid, 60)); const w = this.walkP(ev.p, pts, 'alight', ev.bus, undefined, toOut.length, path.door); if (w) { w.platform = f; w.platformFrom = toOut.length - 1; } continue; }
            pts.push(A, ...mid, B, Bk);
          }
          let len = 0; for (let j = 0; j + 1 < pts.length; j++) len += pts[j].distanceTo(pts[j + 1]);
          // הקצב: כך שיגיע בערך כשהסימולציה מכניסה אותו לתור (בין הליכה איטית לזריזה); אם הקדים — מחכה במקום
          const left = Math.max(1, ev.at - sim.time - 1);
          const w = this.walkP(ev.p, pts, 'xfer', ev.bus, undefined, toOut.length, path.door); if (!w) continue;
          w.platform = f; w.toPlatform = g; w.platformFrom = toOut.length - 1;
          w.speed = THREE.MathUtils.clamp(len / left, 0.9, 1.8); w.p = ev.p; w.sim = sim;
          continue;
        }
        // מתרחקים מהתחנה על המדרכה, לאורך הרחוב (ובצומת — ממשיכים ישר וחוצים), ונעלמים בהדרגה בסוף — לא על הכביש
        const along = this.graph.walkAlong?.(ev.stop, dir, Math.abs(end) + 2, Math.abs(end) + 2 + far);
        const tail=this.graph.sidewalkPrefix([[curb.x,-curb.z],[edge.x,-edge.z],...(along||[])]);
        const away=tail.slice(1).map(([x,y])=>new THREE.Vector3(x,.07,-y));
        // במבט הפקח (onboard): יוצא מהמקום שלו — קם למעבר, הולך בו עד הדלת, ורק אז יורד (לא מופיע פתאום בדלת)
        const ob = this.onboard;
        if (!rw && ob?.obj && ob.bus === ev.bus) {
          const k = ob.seatOf(ev.p.id), sp = k >= 0 ? ob.seats[k] : ob.stands[ob.standOf(ev.p.id)];
          if (sp) { ob.obj.updateMatrixWorld(true);
            const fl = ob.floor, dz = ob.obj.worldToLocal(path.in.clone()).z, P = (x, z) => ob.obj.localToWorld(new THREE.Vector3(x, fl, z));
            pre.push(P(Math.sign(sp[0]) * 0.12, sp[2] + 0.42), P(0, sp[2] + 0.42 + Math.sign(dz - sp[2]) * 0.3), P(0, dz)); }
        }
        const w = this.walkP(ev.p, [...pre, ...toOut, curb, ...away], 'alight', ev.bus, undefined, toOut.length + pre.length, path.door);
        if (w) { w.platform = f; w.platformFrom = pre.length + toOut.length - 1; }
      }
    }

    // 2. קהל ממתין: לפי תחנה, כל אחד במקום הקבוע שלו
    this.approachBus(sim,busLayer);
    const per = new Map();
    const rampStops=this.rampStops ||= new Map();
    rampStops.clear();
    for (const L of sim.lines) {
      if (L.visible === false) continue;
      for(const b of L.buses)if(b.access&&L.stops[b.next]){
        rampStops.set(L.stops[b.next].id,b);
      }
      L.queues.forEach((q, k) => { if (!q.length) return; const s = L.stops[k]; const a = per.get(s) || []; for (const p of q) {
        a.push(p);
        if(p.wheelchair&&!rampStops.has(s.id))rampStops.set(s.id,null);
      } per.set(s, a); });
    }
    // נהגים שמחכים בתחנה להחליף נהג (crew.js)
    for (const w of sim.crew?.waiting() || []) { const a = per.get(w.stop) || []; a.push(w.p); per.set(w.stop, a); }
    // מי שכבר לא בתור בתחנה הזו (עלה, ויתר, קו שנמחק או הוסתר) — משחררים את המקום שלו, גם על הספסל
    // (גם בתחנה שבה כולם ישבו, ולכן אין לה רשימת מקומות עמידה)
    const ids = new Map(); for (const [s, list] of per) ids.set(s.id, new Set(list.map(p => p.id)));
    for (const M of [this.seats, this.benches]) for (const [sid, m] of M) {
      const here = ids.get(sid);
      for (const pid of m.keys()) if (!here || !here.has(pid)) m.delete(pid);
    }
    let n = 0;
    for (const V of this.variants) V.n = V.sn = 0;
    this.waitPos = new Map();                 // ממתינים: הראש בעולם (להקשה — כרטיס נוסע)
    const M = this.tmpM, Q = this.tmpQ, C = this.tmpC, up = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
    const B = new THREE.Matrix4(); let np = 0, nc = 0, nr = 0, nb = 0; const A = new THREE.Matrix4();
    this.accN = this.accN || {}; for(const key of Object.keys(this.accIM)) this.accN[key]=0; this.tmpA2 = this.tmpA2 || new THREE.Matrix4(); this.tmpC2 = this.tmpC2 || new THREE.Color();
    // רמת פירוט (LOD): דמות מלאה רק קרוב למצלמה (LOD.near מ', עם מרווח — LOD.far — כדי שלא תתחלף הלוך ושוב) ורק ל-LOD.max
    // הקרובים ביותר (הממתינים וההולכים יחד). כל השאר — דמות פשוטה וזולה (liteFor) בצבעי הבגדים שלהם
    const lod = this.lodOn(), cand = this._cand || (this._cand = []), items = this._items || (this._items = []); let ni = 0; cand.length = 0;
    const cw = lod ? this.camera.getWorldPosition(this._camW || (this._camW = new THREE.Vector3())) : null;
    for (const [stop, list] of per) {
      for (const p of list) {
        if(p.wheelchair||this.approaching.has(p.id))continue;
        if (ni >= this.max) break;
        // בדרך לספסל (trySit) — מצויר כהולך, לא בתור (בלי כפילות)
        const tw = this.toSit?.get(p.id); if (tw) { if (tw.pid === p.id && tw.mode === 'sit' && !tw.sat && this.walkers.includes(tw)) continue; if (!tw.sat) this.toSit.delete(p.id); }
        const bk = this.benchOf(stop, p.id), it = items[ni] || (items[ni] = { M: new THREE.Matrix4() });
        if (bk >= 0) { this.sitMatrix(stop, bk, p.id, it.M); it.i = -1; }
        else { const i = this.seatOf(stop, p.id); if (i >= this.stopFrame(stop).slots.length) continue; if (this.trySit(stop, p, sim, i)) continue; it.i = i; }
        it.p = p; it.stop = stop; it.bk = bk; it.key = p.id; ni++;
        if (!lod) continue;
        const [x, y] = bk >= 0 ? [it.M.elements[12], -it.M.elements[14]] : this.slot(stop, it.i);
        it.lodD = Math.hypot(x - cw.x, -y - cw.z, 1 - cw.y); cand.push(it);
      }
    }
    if (lod) for (const w of this.walkers) {
      const wp = w.mode === 'ride' ? w.obj.getWorldPosition(P) : w.obj.position;
      w.key = w.pid + 1e9; w.lodD = Math.hypot(wp.x - cw.x, wp.z - cw.z, 1 - cw.y); cand.push(w);
    }
    const full = lod ? this.lodPick(cand) : null;
    const lite = full ? this.liteBegin() : null;
    for (let j = 0; j < ni; j++) {
      const { p, stop, bk } = items[j], V = this.variants[this.variantOf(p.id)], far = full && !full.has(p.id);
      if (bk >= 0) {
        M.copy(items[j].M);
        this.waitPos.set(p.id, { p, pos: V.sit.hip.clone().applyMatrix4(M).add(new THREE.Vector3(0, 0.55, 0)) });
        P.copy(V.sit.feet).lerp(V.sit.hip, 0.5).setY(0.015).applyMatrix4(M); B.makeTranslation(P.x, P.y, P.z); this.blobs.setMatrixAt(n, B);
        n++;
        if (far) { this.liteEmit(p.id, V, M, true); continue; }
        V.sitMeshes.forEach((im, g) => { im.setMatrixAt(V.sn, this.hairM(p.id, V.sitGroups[g].kind, M, im.material)); im.setColorAt(V.sn, this.tint(p.id, V.sitGroups[g].kind, false, C, true)); });
        V.sn++;
        if (V.sit.root) this.emitAcc(p.id, this.accPose(V, 'bench', V.sit.root, V.sit.origin), M, true);
        const insp = ROLE.get(p.id) === 'insp';
        if (V.sit.phone && np < SIT_MAX && !insp) this.phones.setMatrixAt(np++, this.tmpP.multiplyMatrices(M, V.sit.phone));
        if (insp && V.capSit && nc < 96) this.caps.setMatrixAt(nc++, A.multiplyMatrices(M, V.capSit));
        if (insp && V.bagSit && nb < 96) this.bags.setMatrixAt(nb++, A.multiplyMatrices(M, V.bagSit));
        continue;
      }
      const i = items[j].i, [x, y] = this.slot(stop, i);
      Q.setFromAxisAngle(up, this.personYaw(stop, i, p.id));
      P.set(x, CURB_HEIGHT, -y); S.setScalar(this.personScale(p.id));
      M.compose(P, Q, S);
      this.waitPos.set(p.id, { p, pos: new THREE.Vector3(x, CURB_HEIGHT + 1.33, -y) });
      B.makeTranslation(x, CURB_HEIGHT + .015, -y); this.blobs.setMatrixAt(n, B);
      n++;
      if (far) { this.liteEmit(p.id, V, M, false); continue; }
      V.meshes.forEach((im, g) => { im.setMatrixAt(V.n, this.hairM(p.id, V.groups[g].kind, M, im.material)); im.setColorAt(V.n, this.tint(p.id, V.groups[g].kind, V.groups[g].flat, C)); });
      V.n++;
      if (V.insp?.acc) { V.accStand = V.accStand || Object.fromEntries(Object.entries(V.insp.acc).map(([t, a]) => [t, a.stand])); this.emitAcc(p.id, V.accStand, M, false); }
      if (ROLE.get(p.id) === 'insp' && V.insp) {
        if (V.insp.capStand && nc < 96) this.caps.setMatrixAt(nc++, A.multiplyMatrices(M, V.insp.capStand));
        if (V.insp.readerStand && nr < 96) this.readers.setMatrixAt(nr++, A.multiplyMatrices(M, V.insp.readerStand));
        if (V.insp.bagStand && nb < 96) this.bags.setMatrixAt(nb++, A.multiplyMatrices(M, V.insp.bagStand));
      }
    }
    // הולכים: רחוק — בלי השלד והאנימציה (הגוף מוסתר; הדמות הפשוטה מצוירת במקומו, למטה)
    this.faceClock=(this.faceClock||0)+(sim.speed?Math.min(.1,simDt/sim.speed):0);
    passengerSeconds.value=this.faceClock;
    const closest=this._portraits||(this._portraits=[]);
    closest.length=0;
    if(cw)for(const w of this.walkers){
      if(w.portrait?.length && w.lodD<(w.closeFace?9:7) && (!full||full.has(w.key)))closest.push(w);
    }
    if(closest.length>5){
      closest.sort((a,b)=>a.lodD-b.lodD);
      closest.length=5;
    }
    for (const w of this.walkers) {
      const far = !!full && !full.has(w.key);
      const near=skinReady.value>0 && closest.includes(w);
      updatePortrait(w,near,this.faceClock);
      if (far === !!w.lodFar) continue;
      w.lodFar = far; w.body.visible = !far;
      if (!far && w.mixer && !w.rise) { w.mixer.update(0); this.centre(w); }
    }
    // נוסעים בתוך האוטובוס של הפקח (מבט פקח, js/inspfp.js): יושבים במושבים האמיתיים — הישבן על הכרית, הגב למשענת,
    // הרגליים על הרצפה (busSitters). מי שאין לו מושב עומד ליד הדלת האמצעית ומחזיק בעמוד
    this.onboardPos = new Map();
    for (const im of this.reachShown || []) { im.count = 0; im.visible = false; }
    this.reachShown = new Set(); if (this.card) this.card.visible = false;
    this.cardWorld = null; this.reachHandWorld = null; this.reachHand2World = null; this.onboardShapes = [];
    for (const V of this.variants) { if (V.bus) { V.bus.n = 0; if(V.bus.control)V.bus.control.n=0; for (const A of Object.values(V.bus.alt || {})) if(A.blend)A.blend.n=0; } for (const S of Object.values(V.stand || {})) S.n = 0; }
    const ob = this.onboard||this.cabPassengers;
    if (ob?.obj && ob.bus) {
      ob.refresh?.(this.walkers);
      cabinMotion(ob,simDt);
      const SG = ob.obj.userData.strapGrp || (ob.obj.userData.strapGrp = ob.obj.getObjectByName('Straps')); if (SG) SG.userData.held = new Set();   // הרצועות שמחזיקים בהן — לא מתנדנדות
      ob.obj.updateMatrixWorld(true); const OM = ob.obj.matrixWorld;   // המיקום של האוטובוס בפריים הזה (אחרת הנוסעים מפגרים פריים אחד — בנסיעה הם "שוקעים" במושבים)
      for (const p of cabinPassengers(ob.bus,this.walkers)) {
        const V = this.variants[this.variantOf(p.id)], k = ob.seatOf(p.id);
        // מי שמגיש עכשיו רב-קו לפקח (this.reach מ-inspfp.js): בתנוחת ההגשה במקום התנוחה הרגילה
        const R = this.reach?.pid === p.id && this.reach.frac > 0 ? this.reach : null;
        const show = (pose, x, y, z) => { M.makeTranslation(x, y, z).premultiply(OM);
          pose.meshes.forEach((im, g) => { im.setMatrixAt(0, this.hairM(p.id, pose.groups[g].kind, M, im.material)); im.setColorAt(0, this.tint(p.id, pose.groups[g].kind, false, C, pose.seated)); im.count = 1; im.visible = true; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; this.reachShown.add(im); });
          if (R.card && pose.card) { this.card.matrix.multiplyMatrices(M, pose.card); this.card.matrixWorldNeedsUpdate = true; this.card.visible = true; this.cardWorld = new THREE.Vector3(0.012, 0, 0).applyMatrix4(this.card.matrix); }   // החלק של הכרטיס שבולט מהאצבעות — אליו מגיע המכשיר
          this.reachHandWorld = pose.hand.clone().applyMatrix4(M); this.reachHand2World = pose.hand2 ? pose.hand2.clone().applyMatrix4(M) : null; this.onboardShapes.push({ pid: p.id, groups: pose.groups, M: M.clone(), key: 'r' + R.frac + (R.card ? 'c' : 'e') + (R.look || 0) }); };
        if(ob.driver&&k<0){
          const point=ob.standing(p.id);
          if(point&&V.n<this.max){
            M.makeTranslation(...point).premultiply(OM);
            V.meshes.forEach((im,g)=>{
              im.setMatrixAt(V.n,this.hairM(p.id,V.groups[g].kind,M,im.material));
              im.setColorAt(V.n,this.tint(p.id,V.groups[g].kind,V.groups[g].flat,C));
            });
            V.n++;this.onboardPos.set(p.id,new THREE.Vector3(0,1.48,0).applyMatrix4(M));
          }
          continue;
        }
        if (k < 0) {                          // אין מושב: עומד ליד הדלת האמצעית ומחזיק בעמוד
          const j = ob.standOf(p.id), sp0 = ob.stands[j], S = sp0 && V.stand?.[sp0[3]], sp = S ? [sp0[0] + S.st.shift.x, sp0[1], sp0[2] + S.st.shift.z, sp0[3]] : sp0;
          if (!S || S.n >= 24) continue;
          if (SG && /Strap/.test(sp[3]) && !S?.st.rail) { const i = SG.userData.spots.findIndex(q => Math.sign(q[0]) === Math.sign(sp[0]) && Math.abs(q[2] - (sp[2] + STRAP.dz)) < 0.05); if (i >= 0) SG.userData.held.add(i); }
          const pose = R && this.reachPose(this.variantOf(p.id), { kind: 'stand', x: sp[0], grip: sp[3] }, R.frac, !R.card, R.look || 0);
          const pm = this.accPose(V, 'pole' + sp[3], S.st.root, S.st.origin);
          if (pose) { show(pose, sp[0], sp[1], sp[2]); this.emitAcc(p.id, pose.acc, M, false, true); this.onboardPos.set(p.id, (pose.head ? pose.head.clone().add(new THREE.Vector3(0, -0.08, 0)) : S.st.hip.clone().add(new THREE.Vector3(0, 0.62, 0))).applyMatrix4(M)); continue; }
          M.makeTranslation(sp[0], sp[1], sp[2]).premultiply(OM);
          S.meshes.forEach((im, g) => { im.setMatrixAt(S.n, this.hairM(p.id, S.groups[g].kind, M, im.material)); im.setColorAt(S.n, this.tint(p.id, S.groups[g].kind, false, C)); });
          this.emitAcc(p.id, pm, M, false, true);
          this.onboardShapes.push({ pid: p.id, groups: S.groups, M: M.clone(), key: 'p' });
          S.n++;
          this.onboardPos.set(p.id, (S.headP ? S.headP.clone() : S.st.hip.clone().add(new THREE.Vector3(0, 0.62, 0))).applyMatrix4(M));
          continue;
        }
        if (k >= ob.seats.length || !V.bus || V.bus.n >= 24) continue;
        const st = ob.seats[k];               // [x, רצפה, z של הגב בגובה האגן]
        // Let the aisle rider make room for a neighbour's card without
        // changing the proportions of either person or their accessories.
        const offer=this.reach;
        const yieldSeat=offer?.card && offer.frac>0 && Math.abs(st[0])<.7 && ob.partner?.(k)===offer.pid;
        const seatX=st[0];
        const pose = R && this.reachPose(this.variantOf(p.id), { kind: 'seat', x: st[0], pole: st[3], front: st[2] > 3.3 }, R.frac, !R.card, R.look || 0);
        const bm = V.bus?.sit?.root ? this.accPose(V, 'bus', V.bus.sit.root, V.bus.sit.origin) : null;
        if (pose) { show(pose, seatX, st[1], st[2]); this.emitAcc(p.id, pose.acc, M, true); this.onboardPos.set(p.id, (pose.head ? pose.head.clone().add(new THREE.Vector3(0, -0.08, 0)) : V.bus.sit.hip.clone().add(new THREE.Vector3(0, 0.62, 0.02))).applyMatrix4(M)); continue; }
        if(yieldSeat){
          // Pivot about the seated pelvis so shoes stay clear of the pole.
          const lean=Math.sign(seatX)*.046*travel(offer.frac);
          M.makeRotationZ(lean).setPosition(seatX+.54*Math.sin(lean),st[1]+.54*(1-Math.cos(lean)),st[2]);
        }else M.makeTranslation(seatX,st[1],st[2]);
        M.premultiply(OM);
        // Ease from an individual idle gaze towards the inspector over a distance band.
        const hb=hash(p.id+17);
        // Ease back to neutral before changing partners or direction.
        const turns=this._turns ||= new WeakMap();
        const prev=turns.get(p);
        const [targetHabit,attention]=glance(ob,p,k,st,hb,this.faceClock);
        const changing=prev&&prev.habit!==targetHabit&&prev.f>.009;
        const habit=changing?prev.habit:targetHabit;
        const seat=V.bus,fullTurn=seat.alt?.[habit],halfTurn=seat.alt?.[habit+'½'];
        let batch=seat,shape=seat,acc=bm;
        const head=(seat.headP||seat.sit.hip).clone();
        if(!seat.headP)head.y+=.62;
        if(fullTurn&&halfTurn&&(!this.economy||hb<.42)){
          const blend=fullTurn.blend ||= seatedBlend(seat,halfTurn,fullTurn);
          const pos=this._seatPos ||= new THREE.Vector3();
          const d=!ob.driver&&this.fpEye?pos.set(seatX,st[1]+1.15,st[2]).applyMatrix4(OM).distanceTo(this.fpEye):9;
          const goal=changing?0:THREE.MathUtils.smoothstep(d,1.42,2.28)*Math.min(1,attention);
          const from=prev?.f??goal;
          const f=from+(goal-from)*(-Math.expm1(-Math.min(.1,simDt)*8));
          if(prev){prev.habit=habit;prev.f=f;}else turns.set(p,{habit,f});
          if(f>.001&&blend.n<24){
            batch=blend;
            const strength=yieldSeat?0:THREE.MathUtils.smoothstep(f,.001,.11)*
              THREE.MathUtils.smoothstep(d,1.42,2.28)*(1-THREE.MathUtils.smoothstep(d,9,13));
            const motion=bodyOffset(this._motion ||= new THREE.Vector3(),ob,p.id,this.faceClock,strength,!this.economy);
            batch.offsets.setXYZ(batch.n,motion.x,motion.y,motion.z);
            const w=batch.weights.morphTargetInfluences;
            w[0]=1-Math.abs(2*f-1);w[1]=Math.max(0,2*f-1);
            const a=f<.5?seat:halfTurn,b=f<.5?halfTurn:fullTurn,t=f<.5?2*f:2*f-1;
            acc=headAccessories(batch.accessories,a===seat?bm:a.acc,b.acc,t,motion);
            head.copy(a.headP).lerp(b.headP,t).add(motion);
            // Keep the inspector's collision grid on its nearest cached pose.
            shape=t<.5?a:b;
          }
        }
        batch.meshes.forEach((im,g)=>{
          if(im.morphTexture)im.setMorphAt(batch.n,batch.weights);
          const kind=seat.groups[g].kind;
          im.setMatrixAt(batch.n,this.hairM(p.id,kind,M,im.material));
          im.setColorAt(batch.n,this.tint(p.id,kind,false,C,true));
        });
        this.emitAcc(p.id,acc,M,true);
        this.onboardShapes.push({pid:p.id,groups:shape.groups,M:M.clone(),key:'s'+(shape===seat?'':habit+(shape===fullTurn?1:2))});
        batch.n++;
        this.onboardPos.set(p.id,head.applyMatrix4(M));
      }
    }
    this.drawChairs(sim,per,busLayer);
    for(const V of this.variants)if(V.bus){
      for(const pose of [V.bus,V.bus.control,...Object.values(V.bus.alt||{})]){
        const batch=pose===V.bus||pose===V.bus.control?pose:pose.blend;
        if(!batch)continue;
        if(batch.n&&batch.offsets)batch.offsets.needsUpdate=true;
        for(const im of batch.meshes){
          im.visible=batch.n>0;flushIM(im,batch.n);
          if(batch.n&&im.morphTexture)im.morphTexture.needsUpdate=true;
        }
      }
    }
    for (const V of this.variants) for (const S of Object.values(V.stand || {})) for (const im of S.meshes) { im.visible = S.n > 0; flushIM(im, S.n); }
    flushIM(this.phones, np);
    for (const [k, im] of Object.entries(this.accIM)) { flushIM(im, this.accN[k]); }
    flushIM(this.caps, nc); flushIM(this.readers, nr); flushIM(this.bags, nb);
    for (const V of this.variants) for (const im of V.sitMeshes) {
      im.visible = V.sn > 0; flushIM(im, V.sn);
    }
    for (const V of this.variants) for (const im of V.meshes) {
      flushIM(im, V.n);
    }
    flushIM(this.blobs, n);
    this.crowdCount = n;

    // 3. הולכים: לאורך מסלול של כמה נקודות, בקצב הליכה קבוע
    this.fpBlock = null;
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i];
      this.releaseStep(w);
      if (w.mode === 'ride') { this.riding(w, i, simDt, busLayer); continue; }
      // במבט הפקח: מי שקם מהמושב לא קם אל המעבר כשהפקח צמוד אליו (פחות מ-75 ס"מ) — נשאר בישיבה עד שהפקח מתרחק, והפקח
      // מפנה לו את הדרך (inspfp.js, fpBlock). קודם הוא קם לתוך המצלמה (בירידה של הפקח בבין-עירוני)
      if (w.rise && w.rise.t < 0.05 && this.fpEye && this.onboard && w.bus === this.onboard.bus) {
        const P = w.obj.getWorldPosition(new THREE.Vector3());
        if (Math.hypot(this.fpEye.x - P.x, this.fpEye.z - P.z) < 0.75) { w.fpHold = true; w.waitFP = (w.waitFP || 0) + simDt; this.fpBlock = w; this.rising(w, 0); continue; }
      }
      w.fpHold = false;
      if (w.sat) { this.toSit?.delete(w.pid); this.finish(w, i); continue; }       // ישב: מעכשיו מצויר על הספסל (בקבוצה)
      if (w.rise) { if (this.rising(w, simDt)) continue; if (w.mode === 'sit') { w.sat = true; continue; } }
      const lastSeg = w.seg === w.pts.length - 2 && w.d >= w.lens[w.seg];
      // מעבר: הגיע לתחנה הבאה לפני שהסימולציה הכניסה אותו לתור — עומד ומחכה (עד 20 שנ')
      if (w.mode === 'xfer' && lastSeg && w.sim.pending.some(x => x.p === w.p) && (w.hold = (w.hold || 0) + simDt) < 20) {
        if (w.mixer && !w.lodFar) { w.mixer.setTime(0.02); this.centre(w); }
        continue;
      }
      // ריצה לאוטובוס (sim.js: x.run): אותה הליכה, מהר יותר — צעדים מהירים יותר וגם תנועה מהירה יותר
      if (w.mode === 'xfer' && !w.running && w.sim?.pending.some(x => x.p === w.p && x.run)) { w.running = true; w.speed = Math.min(3.4, (w.speed || 1.35) * 1.8); if (w.mixer) w.mixer.timeScale = 1.65; }
      // בדלת: צעדים קצרים ואיטיים במדרגה (בלי "לעוף" מהרצפה למדרכה), ואז שוב בקצב הליכה
      let slow = 1;
      if (w.door && w.legs) { const { o, u } = w.door, P = w.obj.position, dx = (P.x - o.x) * u.x + (P.z - o.z) * u.z; const pace=THREE.MathUtils.smoothstep(dx,.038,.303)*(1-THREE.MathUtils.smoothstep(dx,1.074,1.358));
        slow=1-.62*pace; }
      // במבט הפקח: מי שהולך במעבר לא נכנס בפקח — מחכה מולו (inspfp.js זז הצידה במעבר)
      if (this.fpEye && this.onboard && w.bus === this.onboard.bus) {
        const P0 = w.obj.position, nx = w.pts[w.seg + 1], ex = this.fpEye.x - P0.x, ez = this.fpEye.z - P0.z, d = Math.hypot(ex, ez);
        const mx = nx.x - P0.x, mz = nx.z - P0.z, ml = Math.hypot(mx, mz) || 1;
        // אחרי 2.5 ש' (הפקח זז הצידה) עובר לידו במעבר — אבל לא קרוב מ-40 ס"מ
        // הצעד הבא מקרב אותו לפקח: במרחק 75 ס"מ — מחכה, והפקח מפנה לו את הדרך במעבר (inspfp.js)
        const st = 0.08, qx = P0.x + mx / ml * st - this.fpEye.x, qz = P0.z + mz / ml * st - this.fpEye.z, dn = Math.hypot(qx, qz);
        if (dn < d && d < 0.75) { w.waitFP = (w.waitFP || 0) + simDt; this.fpBlock = w; slow = 0; } else if (d >= 0.9) w.waitFP = 0;
      }
      // מטייל (stroll.js): הולך לאט, ובחלק מהפינות נעצר לכמה שניות ומסתכל סביב
      if (w.mode === 'stroll' && w.pause > 0) { w.pause -= simDt; slow = 0; w.obj.rotation.y += simDt * 0.5 * (hash(w.pid) > 0.5 ? 1 : -1); if (w.pause <= 0) this.setIdle(w, false); }
      if(w.mode==='board'||w.mode==='approach')slow=Math.min(slow,this.boardingClearance(w,simDt));
      w.d += simDt * (w.speed || 1.35) * slow;
      if(w.mixer&&(slow<1||w.slowed)){
        const rate=w.mode==='stroll'?(w.strollRate||.6):w.running?1.65:1;
        w.mixer.timeScale=slow===0?(w.pause>0?1:.05):rate*(1-(1-slow)*.4/.62);
      }
      w.slowed = slow < 1;
      while (w.seg < w.pts.length - 2 && w.d > w.lens[w.seg]) { w.d -= w.lens[w.seg]; w.seg++; }
      if (w.mode === 'stroll' && w.pid!==sim.traffic?.crossing?.id && w.seg !== w.lastSeg) { w.lastSeg = w.seg; if (hash(w.pid + w.seg * 7.3) < 0.6) { w.pause = 2 + hash(w.pid + w.seg * 3.1) * 4; this.setIdle(w, true); } }
      const a = w.pts[w.seg], b = w.pts[w.seg + 1], L = w.lens[w.seg];
      const k = Math.min(1, w.d / L);
      w.obj.position.lerpVectors(a, b, k);
      if (w.platform && w.seg >= w.platformFrom) {
        const p = w.obj.position;
        p.y = platformHeight(w.platform, p.x, p.z);
        if (w.toPlatform && p.y < CURB_HEIGHT) p.y = Math.max(p.y, platformHeight(w.toPlatform, p.x, p.z));
      }
      // בדרך לספסל: הגיע מול המקום — מסתובב אל הכביש ומתיישב (קימה הפוכה, rising)
      if (w.mode === 'sit' && w.seg === w.pts.length - 2 && k >= 1) {
        let dy = w.sitYaw - w.obj.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        if (Math.abs(dy) > 0.04 && (w.turnT = (w.turnT || 0) + simDt) < 1.5) {
          w.obj.rotation.y += Math.sign(dy) * Math.min(Math.abs(dy), simDt * 3.5);
          if (w.mixer && !w.lodFar) { w.mixer.update(simDt * 0.6); this.centre(w); }
          continue;
        }
        w.obj.rotation.y = w.sitYaw;
        if (w.mixer && w.bones && w.sitV) { w.rise = { t: 0, dur: 0.9, sit: w.sitV, t0: w.mixer.time, s: this.personScale(w.pid), back: true }; this.rising(w, 0); }
        else w.sat = true;
        continue;
      }
      // מסתובבים בהדרגה לכיוון ההליכה
      const want = Math.atan2(b.x - a.x, b.z - a.z);
      let dy = want - w.obj.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      if (!(w.mode === 'stroll' && w.pause > 0)) w.obj.rotation.y += dy * -Math.expm1(-9*simDt);
      if (w.mixer) { if (!w.lodFar) { w.mixer.update(simDt); this.centre(w); if (w.door && w.legs) this.stairs(w); } }
      else w.body.position.y = Math.abs(Math.sin(w.d * 6.7)) * 0.05;
      const last = w.seg === w.pts.length - 2;
      // יורד משחרר את האוטובוס כשהגיע למדרכה, לא כשסיים ללכת
      if (w.mode !== 'board' && w.counted && w.seg >= (w.release || 2)) { w.bus.walking = Math.max(0, (w.bus.walking || 0) - 1); w.counted = false; }
      // יורד: נעלם בהדרגה בסוף ההליכה. עולה: נכנס בדלת ונעלם בתוך האוטובוס
      // נעלמים בהדרגה ב-3 המטרים האחרונים של ההליכה (לא לפי האורך של הקטע האחרון — קטע קצר היה נעלם בבת אחת)
      if (w.mode === 'alight' || w.mode === 'stroll' || w.mode === 'commute') { let done = w.d; for (let j = 0; j < w.seg; j++) done += w.lens[j]; this.setOpacity(w, THREE.MathUtils.clamp((w.total - done) / 3, 0, 1)); }
      // פקח שעלה: לא נעלם — נשאר לעמוד ליד הדלת ובודק כרטיסים עד שהוא יורד
      if(last&&k>=1&&w.mode==='approach'){
        if(!w.queuedIdle){this.setIdle(w,true);w.queuedIdle=true;}continue;
      }
      if (last && k >= 1 && w.mode === 'board' && ROLE.get(w.pid) === 'insp' && this.ride(w, busLayer)) continue;
      if (last && k >= 1) this.finish(w, i);
    }
    // Project unresolved near contacts back onto the platform. When two
    // approach paths cross, yield to the boarding passenger, not the door.
    if(this.approaching.size){
      const line=this.walkers.filter(w=>w.mode==='board'||w.mode==='approach'||w.mode==='alight');
      for(let pass=0;pass<4;pass++)for(const w of this.approaching.values()){
        const p=w.obj.position;
        for(const leader of line){
          if(leader===w||leader.mode==='approach'&&w.rank<leader.rank)continue;
          const q=leader.obj.position,dx=p.x-q.x,dz=p.z-q.z,d=Math.hypot(dx,dz);
          if(d>=.60)continue;
          const f=w.queueFrame;
          if(d>.03){p.x+=dx*(.60-d)/d;p.z+=dz*(.60-d)/d;}
          else {p.x-=f.tx*.6;p.z+=f.ty*.6;}
          const [a,depth]=frameAD(f,p.x,-p.z);
          frameV(f,a,THREE.MathUtils.clamp(depth,.34,Math.min(1.75,f.depth-.24)),CURB_HEIGHT,p);
        }
      }
    }
    // הדמויות הפשוטות של ההולכים הרחוקים (לא מי שבתוך האוטובוס, ולא מי שכמעט נעלם)
    if (lite) {
      for (const w of this.walkers) {
        if (!w.lodFar || w.mode === 'ride' || !w.obj.visible || (w.op ?? 1) < 0.35) continue;
        Q.setFromAxisAngle(up, w.obj.rotation.y); S.setScalar(this.personScale(w.pid));
        this.liteEmit(w.pid, this.variants[w.vi], M.compose(w.obj.position, Q, S), false);
      }
      this.liteEnd();
    } else if (this.lite) for (const S of [this.lite.stand, this.lite.sit]) for (const im of Object.values(S.ims)) { im.count = 0; im.visible = false; }
    this.lodStats = { full: full ? full.size : -1, lite: lite ? lite.stand.n + lite.sit.n : 0, skinned: this.walkers.filter(w => !w.lodFar).length };
  }
  // ---------- רמת פירוט (LOD) ----------
  lodOn() { return LOD.on && !!this.camera && this.fromGlb; }
  // מי מצויר מלא: מי שקרוב מ-LOD.near (מי שכבר מלא — עד LOD.far), רק LOD.max הקרובים; מי שכבר מלא מקבל עדיפות קטנה (LOD.stick),
  // כדי שלא יתחלפו שניים שבאותו מרחק. מי שנבחר בכרטיס נוסע (promote) — תמיד מלא
  lodPick(cand) {
    const prev = this.lodFull || new Set(), pr = this.promote, out = new Set(), pool = this._pool || (this._pool = []); pool.length = 0;
    for (const c of cand) {
      const was = prev.has(c.key), pin = pr != null && (c.key === pr || c.key === pr + 1e9);
      if (!pin && c.lodD > (was ? LOD.far : LOD.near)*(this.economy ? .68:1)) continue;
      c.rank = pin ? -1 : c.lodD - (was ? LOD.stick : 0); pool.push(c);
    }
    pool.sort((a, b) => a.rank - b.rank);
    const limit=this.economy?32:LOD.max;
    for(let i=0;i<pool.length&&(i<limit||pool[i].rank<12);i++)out.add(pool[i].key);
    return (this.lodFull = out);
  }
  // הדמות הפשוטה: רגליים (צבע המכנסיים), גו וזרועות (החולצה), ראש (העור) ושיער (או מטפחת) — InstancedMesh אחד לכל חלק,
  // בעמידה ובישיבה (הישיבה — לפי האגן וכפות הרגליים של תנוחת הספסל). בערך 200 משולשים במקום כ-15,000
  liteMake() {
    if (this.lite) return this.lite;
    const mat = () => new THREE.MeshLambertMaterial({ color: 0xffffff });
    const cyl = (r0, r1, h, seg) => new THREE.CylinderGeometry(r0, r1, h, seg, 1, false);
    const limb = (a, b, r0, r1, seg) => { const d = b.clone().sub(a), g = cyl(r0, r1, d.length(), seg);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize())); return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); };
    const head = (y, z = 0) => new THREE.SphereGeometry(0.105, 8, 6).scale(0.92, 1.12, 1).translate(0, y, z);
    const hair = (y, z = 0) => new THREE.SphereGeometry(0.113, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.36).rotateX(-0.35).scale(0.95, 1.05, 1.02).translate(0, y + 0.02, z - 0.02);   // הקודקוד והעורף — הפנים גלויות
    const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
    // עמידה: גובה 1.7 מ', כפות הרגליים על 0, פנים ל-‎+z
    const stand = {
      pants: mergeGeometries([limb(V3(-0.095, 0.9, 0), V3(-0.1, 0.02, 0), 0.085, 0.06, 6), limb(V3(0.095, 0.9, 0), V3(0.1, 0.02, 0), 0.085, 0.06, 6)]),
      shirt: mergeGeometries([cyl(0.175, 0.16, 0.6, 8).scale(1, 1, 0.62).translate(0, 1.16, 0),
        limb(V3(-0.225, 1.42, 0), V3(-0.25, 0.86, 0.02), 0.05, 0.04, 5), limb(V3(0.225, 1.42, 0), V3(0.25, 0.86, 0.02), 0.05, 0.04, 5)]),
      skin: mergeGeometries([head(1.6), cyl(0.048, 0.05, 0.12, 5).translate(0, 1.47, 0)]),
      hair: hair(1.6),
    };
    // Dress distant silhouettes without adding draw calls.
    stand.pants=mergeGeometries([stand.pants,...[-1,1].map(k=>new THREE.SphereGeometry(1,7,4)
      .scale(.075,.052,.137).translate(k*.1,.054,.045))]);
    stand.skin=mergeGeometries([stand.skin,...[-1,1].map(k=>new THREE.SphereGeometry(1,6,4)
      .scale(.038,.078,.04).translate(k*.25,.815,.025))]);
    stand.shirt=mergeGeometries([stand.shirt,new THREE.SphereGeometry(1,9,5)
      .scale(.235,.09,.115).translate(0,1.402,0)]);
    // ישיבה: לפי תנוחת הספסל של הדגם הראשון (האגן וכפות הרגליים, במערכת של sitMatrix)
    const Vs = this.variants.find(V => V.sit?.hip && V.sit?.feet), sit = {};
    if (Vs) {
      const H = Vs.sit.hip.clone(), F = Vs.sit.feet.clone(), f = F.clone().sub(H).setY(0).normalize(), sd = new THREE.Vector3().crossVectors(f, V3(0, 1, 0)).normalize();
      const K = H.clone().addScaledVector(f, 0.46), at = (o, k) => o.clone().addScaledVector(sd, k), hy = H.y;
      sit.pants = mergeGeometries([-1, 1].flatMap(k => [limb(at(H, 0.1 * k), at(K, 0.1 * k), 0.085, 0.07, 6), limb(at(K, 0.1 * k), at(F, 0.1 * k).setY(0.02), 0.065, 0.055, 6)]));
      const B0 = H.clone().addScaledVector(f, -0.04), sh = B0.clone().setY(hy + 0.52);
      sit.shirt = mergeGeometries([limb(B0.clone().setY(hy + 0.56), B0.clone().setY(hy - 0.02), 0.175, 0.16, 8),
        ...[-1, 1].map(k => limb(at(sh, 0.225 * k), at(H.clone().addScaledVector(f, 0.28).setY(hy + 0.1), 0.2 * k), 0.05, 0.04, 5))]);
      sit.skin = mergeGeometries([head(0, 0).translate(B0.x, hy + 0.71, B0.z), cyl(0.048, 0.05, 0.12, 5).translate(B0.x, hy + 0.6, B0.z)]);
      sit.hair = hair(0).translate(B0.x, hy + 0.71, B0.z);
      // הגו בישיבה — שטוח בכיוון קדימה (כמו בעמידה)
    }
    const mk = (geos, cap, tag) => ({ n: 0, cap, ims: Object.fromEntries(Object.entries(geos).map(([k, g]) => {
      const im = new THREE.InstancedMesh(g, mat(), cap); im.count = 0; im.frustumCulled = false; im.name = `crowd-lite-${tag}-${k}`;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, new THREE.Color(1, 1, 1)); this.group.add(im); return [k, im]; })) });
    return (this.lite = { stand: mk(stand, this.max, 'stand'), sit: mk(sit, this.max, 'sit'), m: new THREE.Matrix4(), v: new THREE.Vector3() });
  }
  liteBegin() { const L = this.liteMake(); L.stand.n = L.sit.n = 0; return L; }
  liteEnd() { for (const S of [this.lite.stand, this.lite.sit]) for (const im of Object.values(S.ims)) { im.visible = S.n > 0; flushIM(im, S.n); } }
  liteEmit(id, V, M, seated) {
    const L = this.lite, S = seated ? L.sit : L.stand; if (S.n >= S.cap || !S.ims.skin) return;
    const c = this.liteColors(id, V), h = V.liteH || 1;
    const T = seated ? M : L.m.copy(M).scale(L.v.setScalar(h));   // בעמידה — בגובה של הדגם
    for (const k in S.ims) { S.ims[k].setMatrixAt(S.n, T); S.ims[k].setColorAt(S.n, c[k]); }
    S.n++;
  }
  // הצבעים של הדמות הפשוטה: חולצה ומכנסיים לפי המראה (LOOKS), אחרת — הצבע הממוצע של הבגד בטקסטורה של הדגם (בגוון שלו);
  // פקח — חולצה תכלת ומכנסיים שחורים; מטפחת — בצבע שלה במקום השיער
  liteColors(id, V) {
    const cache = this._liteC || (this._liteC = new Map()); let c = cache.get(id); if (c) return c;
    if (cache.size > 4000) cache.clear();
    const base = this.liteBase(V), lk = ROLE.get(id) === 'insp' ? null : this.lookFor(id);
    c = { shirt: base.shirt.clone(), pants: base.pants.clone(), skin: base.skin.clone(), hair: base.hair.clone() };
    if (ROLE.get(id) === 'insp') { c.shirt.setHex(0xbcd4ee); c.pants.setHex(0x15171b); }
    else if (lk && lk.shirt != null) { c.shirt.setHex(SHIRTS[lk.shirt]); c.pants.setHex(PANTS_P[lk.pants] ?? 0x2f3a4a); }
    else { const t = CLOTH_TINT[Math.floor(hash(id + 3) * CLOTH_TINT.length)]; c.shirt.multiply(this.tmpC.setRGB(t[0], t[1], t[2])); c.pants.multiply(this.tmpC); }
    if (lk?.hair != null) c.hair.setHex(lk.hair);
    if (lk?.acc.includes('scarf')) c.hair.setHex(ACC_COLOR.scarf[Math.floor(hash(id + 41) * ACC_COLOR.scarf.length)]);
    { const k = 0.94 + hash(id + 21) * 0.1; c.skin.multiplyScalar(k); }
    cache.set(id, c); return c;
  }
  // לכל דגם: הגובה, וצבעי החולצה, המכנסיים והשיער — ממוצע הטקסטורה בקודקודים של כל אזור (פעם אחת)
  liteBase(V) {
    if (V.liteC) return V.liteC;
    const out = { shirt: new THREE.Color(0x7a8494), pants: new THREE.Color(0x2f3a4a), hair: new THREE.Color(0x2a2018), skin: V.skin ? V.skin.clone() : new THREE.Color(0xd9ab8a) };
    let top = 0; for (const g of V.groups) { g.geo.computeBoundingBox(); top = Math.max(top, g.geo.boundingBox.max.y); }
    V.liteH = top > 1 ? top / 1.72 : 1;
    try {
      const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d', { willReadFrequently: true }), acc = {};
      for (const g of V.groups) {
        if (g.kind !== 'cloth' && g.kind !== 'hair') continue;
        const map = g.mat.map, img = map?.image, mc = g.mat.color || new THREE.Color(1, 1, 1), U = g.geo.attributes.uv, Pp = g.geo.attributes.position; if (!img || !U) continue;
        x.clearRect(0, 0, 64, 64); x.drawImage(img, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data;
        for (let i = 0; i < Pp.count; i++) {
          const y = Pp.getY(i) / (top || 1.7), part = g.kind === 'hair' ? 'hair' : y > 0.58 && y < 0.8 ? 'shirt' : y > 0.12 && y < 0.45 ? 'pants' : null; if (!part) continue;
          let u = U.getX(i) % 1, v = U.getY(i) % 1; if (u < 0) u += 1; if (v < 0) v += 1;
          const k = (Math.min(63, Math.floor((map.flipY ? 1 - v : v) * 64)) * 64 + Math.min(63, Math.floor(u * 64))) * 4; if (d[k + 3] < 128) continue;
          const a = acc[part] || (acc[part] = [0, 0, 0, 0]); a[0] += d[k] * mc.r; a[1] += d[k + 1] * mc.g; a[2] += d[k + 2] * mc.b; a[3]++;
        }
      }
      for (const [k, a] of Object.entries(acc)) if (a[3] > 20) out[k].setRGB(a[0] / a[3] / 255, a[1] / a[3] / 255, a[2] / a[3] / 255, THREE.SRGBColorSpace);
    } catch (e) { console.warn('lite colors failed', e); }
    return (V.liteC = out);
  }
  // פקח בתוך האוטובוס: נצמד לאוטובוס במקום שבו נגמרה העלייה (מעבר, ליד הדלת), עומד ומסתובב לאט אל הנוסעים
  ride(w, busLayer) {
    const v = busLayer?.map.get(w.bus.id); if (!v) return false;
    if (w.counted) { w.bus.walking = Math.max(0, (w.bus.walking || 0) - 1); w.counted = false; }
    v.obj.updateMatrixWorld(true); v.obj.attach(w.obj);
    if(v.obj.getObjectByName('Interior_AccessibleBay')&&Math.abs(w.obj.position.z)<.75)
      w.obj.position.set(0,CITY_DECK,-1.02);
    w.obj.position.y = v.kind==='coach' ? COACH_DECK : CITY_DECK; w.mode = 'ride'; w.rideT = hash(w.pid + 5) * 10;
    w.rideYaw = w.door && w.obj.position.z > 2 ? Math.PI : (hash(w.pid) < 0.5 ? 0 : Math.PI);     // ליד הדלת הקדמית — פונה אחורה
    const facing=new THREE.Vector3(0,0,1).applyQuaternion(w.obj.quaternion);
    w.obj.rotation.set(0,Math.atan2(facing.x,facing.z),0);
    if(w.mixer)w.mixer.timeScale=1;
    this.setIdle(w,true);
    return true;
  }
  riding(w, i, dt, busLayer) {
    const v = busLayer?.map.get(w.bus.id);
    if (!v || w.obj.parent !== v.obj || w.bus.state === 'done' || w.bus.state === 'gone') { this.finish(w, i); return; }
    w.rideT += dt;
    const yaw=w.rideYaw+.32*Math.sin(w.rideT*.45)-w.obj.rotation.y;
    w.obj.rotation.y+=Math.atan2(Math.sin(yaw),Math.cos(yaw)) * -Math.expm1(-5*dt);
    if (w.mixer && !w.lodFar) { w.mixer.update(dt); this.centre(w); }
  }
  setIdle(w,on,reset=false){
    if(!w.mixer||!w.walkAct||!w.idleClip)return;
    // A pooled walker's last fade must never leak into the next passenger.
    if(reset){
      w.idleAct?.stop();
      w.walkAct.reset().setEffectiveWeight(1).play();
      return;
    }
    const idle=w.idleAct ||= w.mixer.clipAction(w.idleClip);
    const from=on?w.walkAct:idle,to=on?idle:w.walkAct;
    to.reset().setEffectiveWeight(1).play().crossFadeFrom(from,.26,false);
  }

  // בדיקה (לבדיקות ולקונסולה): כל מי שמצויר יושב או עומד בתחנה — נוסע שנמצא עכשיו בתור באותה תחנה. מחזיר את החריגים
  audit(sim, reach = true) {
    const at = new Map();
    for (const L of sim.lines) L.queues.forEach((q, k) => { for (const p of q) at.set(p.id, L.stops[k].id); });
    const bad = [];
    for (const [name, M] of [['seat', this.seats], ['bench', this.benches]])
      for (const [sid, m] of M) for (const pid of m.keys()) if (at.get(pid) !== sid) bad.push({ name, sid, pid, at: at.get(pid) });
    if (reach) bad.push(...this.auditReach());
    return bad;
  }
  // בגדים בישיבה (בספסל ובאוטובוס): כמה קודקודים של המכנסיים/החצאית יוצאים מעל החולצה — לפני התיקון ואחריו (clothPoke)
  auditCloth() {
    return this.variants.map((V, vi) => { const r = { vi }; for (const [nm, S] of [['bus', V.bus?.sit], ['bench', V.sit]]) { if (!S) continue;
      const base = S.tuck || pokeBase(V.gltf), t0 = performance.now(), verts = skinVerts(S.root), before = clothPoke(verts, base, true).n, ms = Math.round(performance.now() - t0);
      for (let k = 0; k < 2 && clothPoke(verts, base, true).n; k++);
      r[nm] = { before, after: clothPoke(verts, base).n, ms }; } return r; });
  }
  // בגדים בכל תנוחות הישיבה שנאפות (ישיבה בספסל ובאוטובוס, וכל שלבי ההגשה של יושב — עם כרטיס ובלי, מבט אל הפקח ואל הכרטיס):
  // כמה קודקודים של המכנסיים בולטים מעל החולצה לפני התיקון ואחריו. אופה מחדש (התוצאות נזרקות) — כבד, רק לבדיקה
  auditClothPoses() {
    CLOTH_LOG = []; const out = [];
    try {
      for (const [vi, V] of this.variants.entries()) {
        const at = CLOTH_LOG.length, keep = V.reach; V.reach = {};
        for (const S of [V.sit, V.bus?.sit]) if (S) bakeVariant(V.gltf, S, V.cache);
        if (V.bus?.sit) for (const sx of [1, -1]) for (const win of [false, true]) for (const front of [false, true]) for (const empty of [false, true]) for (const look of empty ? [0, 0.25, 0.75] : [0, 1]) for (const fr of REACH_FR)
          this.reachPose(vi, { kind: 'seat', x: sx * (win ? 0.9 : 0.45), front }, fr, empty, look);
        V.reach = keep;
        const L = CLOTH_LOG.slice(at); out.push({ vi, poses: L.length, before: L.reduce((a, r) => a + r.before, 0), after: L.reduce((a, r) => a + r.after, 0), worst: Math.max(0, ...L.map(r => r.after)) });
      }
    } finally { CLOTH_LOG = null; }
    return out;
  }
  // ההגשה של כרטיס לפקח: בכל שלב (REACH_FR — בעלייה ובירידה אותן תנוחות), לכל דגם ולכל מקום (מעבר/חלון, שורה ראשונה, עם כרטיס ובלי,
  // ועומדים בכל אחיזה) — היד המושיטה (אמה, כף יד, אצבעות) לא בתוך הגו או הרגליים ולא בתוך היד השנייה של אותה דמות (reachPen).
  // רק לדגמים שתנוחות האוטובוס שלהם כבר נבנו (אחרי כניסה למבט הפקח). כבד (כמה דקות) — people.audit(sim, false) מדלג
  auditReach(tol = { torso: 0.004, arm: 0.002 }) {
    const bad = [];
    for (const [vi, V] of this.variants.entries()) {
      const slots = [];
      if (V.bus?.sit) for (const sx of [1, -1]) for (const win of [false, true]) for (const front of [false, true]) slots.push([`seat ${sx > 0 ? 'R' : 'L'} ${win ? 'win' : 'aisle'}${front ? ' front' : ''}`, { kind: 'seat', x: sx * (win ? 0.9 : 0.45), front }]);
      for (const grip of Object.keys(V.stand || {})) slots.push([`stand ${grip}`, { kind: 'stand', x: /R/.test(grip) ? 0.75 : -0.75, grip }]);
      for (const [name, slot] of slots) for (const empty of [false, true]) for (const frac of REACH_FR) {
        const r = this.reachPose(vi, slot, frac, empty, 0, true); if (!r?.pen) continue;
        if (r.pen.torso.depth > tol.torso || r.pen.arm.depth > tol.arm) bad.push({ name: 'reach', vi, slot: name, empty, frac, torso: r.pen.torso, arm: r.pen.arm });
        // יושב: הזרוע העליונה נשארת נמוכה בכל שלב — עד tol.elev מעלות מהאנך, והמרפק לפחות tol.elbow מתחת לכתף (היד עולה מכיפוף המרפק)
        // (חוץ מהשורה הראשונה ליד החלון: שם מושיטים הצידה ואחורה מעל המשענת, אל הפקח שעומד מאחור — היד מעל הכתף)
        if (slot.kind === 'seat' && !(slot.front && Math.abs(slot.x) > 0.7) && r.arm && (r.arm.elev > (tol.elev ?? 50) || r.arm.elbowDy > -(tol.elbow ?? 0.12))) bad.push({ name: 'reach-elbow', vi, slot: name, empty, frac, ...r.arm });
      }
    }
    return bad;
  }
  // מהמשטח המוגבה בתחנה לסף הדלת ולמעבר. מדרגת ביניים רק בבין־עירוני.
  doorPath(busLayer, bus, which) {
    const v = busLayer.map.get(bus.id); if (!v) return null;
    const a = v.anchors[which]; if (!a) return null;
    v.obj.updateMatrixWorld(true);
    const at = (dx, y) => { const l = a.position.clone(); l.x += dx; return a.parent.localToWorld(l).setY(y); };
    // גובה הנקודות כמו במדרגות (stairs): מדרכה בחוץ, רצפת האוטובוס בפנים — כך מי שיורד מתחיל על הרצפה ולא בתוכה
    const coach=v.kind==='coach',end=coach ? 1.07 : 1.4;
    const kn = bus.kneel || 0, fl = dx => (coach ? COACH_DECK : CITY_DECK) - kneelDrop(kn, dx - 1.875);
    const pts = [at(0, CURB_HEIGHT), at(.7, coach ? COACH_TREAD-kneelDrop(kn,-1.175) : fl(.7)), at(end,fl(end))];
    // מסגרת הדלת: נקודת המוצא בחוץ, וכיוון פנימה — לחישוב הגובה מתחת לכל כף רגל
    const o = at(0, 0), u = at(1, 0).sub(o).normalize();
    return { out: pts[0], in: pts[pts.length - 1], toIn: pts, door: { o, u, coach, curb: pts[0].y } };
  }
  finish(w, i) {
    if (w.bus && w.counted) { w.bus.walking = Math.max(0, (w.bus.walking || 0) - 1); w.counted = false; }
    // התיישב (או באמצע התיישבות): העצמות חוזרות לעמידה לפני שההולך חוזר למאגר
    const r = w.unsit || (w.rise?.back ? w.rise : null); w.unsit = null; if (w.rise?.back) w.rise = null;
    if (r?.q0) { for (const [name, q] of r.q0) w.bones.get(name)?.quaternion.copy(q); if (r.orig) for (const [name, sc] of r.orig) w.bones.get(name)?.scale.copy(sc); }
    w.platform = w.toPlatform = null;
    w.obj.visible = false; this.setOpacity(w, 1);
    if (w.obj.parent !== this.group) this.group.add(w.obj);
    this.pools[w.vi].push(w); this.walkers.splice(i, 1);
  }
  setOpacity(w, o) {
    if (w.op === o) return; w.op = o;
    for (const [m] of w.mats) { m.transparent = o < 1; m.opacity = o; m.depthWrite = o >= 1; }
    w.blob.material.opacity = o;
    // האביזרים (תיק, כובע, מכשיר) נעלמים יחד עם הגוף — לא נשארים "באוויר" כשהוא שקוף. לפקח החומר משותף — מסתירים
    for (const m of Object.values(w.lookAcc || {})) { m.material.transparent = o < 1; m.material.opacity = o; m.material.depthWrite = o >= 1; }
    for (const a of w.acc || []) a.visible = !!a.userData.on && o > 0.4;
  }
  // הולך עם הנוסע עצמו (pax) — להקשה על מי שהולך אל התחנה או ממנה (כרטיס נוסע, main.js)
  walkP(p, ...a) { const w = this.walk(p.id, ...a); if (w) w.pax = p; return w; }

  walk(id, pts, mode, bus, yaw0, release, door, sit) {
    const vi = this.variantOf(id);
    let w = this.pools[vi].pop();
    if (!w) {
      if (this.walkers.length >= 150) {          // הרבה מאוד הולכים בבת אחת: מסיימים את הוותיק ביותר במקום לבטל את החדש
        const j = this.walkers.findIndex(x => x.mode === 'alight'); if (j < 0) return;
        this.finish(this.walkers[j], j);
        w = this.pools[vi].pop();
      }
      w = w || this.makeWalker(vi);
    }
    for (const [m, k, flat, base] of w.mats) { this.tint(id, k, flat, this.tmpC,false,false); if (this.tmpC.r > 9.5) m.color.copy(this.tmpC); else m.color.copy(base).multiply(this.tmpC); }
    for (const [m, k] of w.mats) if (k === 'hair') m.visible = !this.coveredHair(id, m);
    for (const a of w.acc || []) a.visible = a.userData.on = ROLE.get(id) === 'insp';
    { const lk = ROLE.get(id) === 'insp' ? null : this.lookFor(id); for (const [t, m] of Object.entries(w.lookAcc || {})) { m.visible = !!lk?.acc.includes(t); if (m.visible) m.material.color.setHex(ACC_COLOR[t][Math.floor(hash(id + 41) * ACC_COLOR[t].length)]); } }
    this.setOpacity(w, 1);
    if(w.inner){
      w.inner.userData.fingerPose=w.lookAcc.shop?.visible ? {Left:FINGERS.wrap} :
        w.acc.some(a=>a.visible) ? {Right:FINGERS.phone} : null;
      poseFingers(w.inner);
    }
    w.pts = pts.map(p => p.clone()); w.lens = [];
    for (let j = 0; j < w.pts.length - 1; j++) w.lens.push(Math.max(0.05, w.pts[j].distanceTo(w.pts[j + 1])));
    w.total = w.lens.reduce((a, l) => a + l, 0);
    if (w.obj.parent !== this.group) this.group.add(w.obj);
    this.releaseStep(w);
    this.setIdle(w, false, true); w.slowed=false; w.pause=0; w.lastSeg=undefined; w.waitFP=0; w.pid = id; w.running = false; if (w.mixer) w.mixer.timeScale = 1;
    w.seg = 0; w.d = 0; w.speed = 0; w.hold = 0; w.p = null; w.pax = null; w.sim = null; w.mode = mode; w.sat = false; w.turnT = 0; w.sitV = null; w.bus = bus; w.release = release; w.door = door || null; w.baseY = pts[0].y;
    w.order=this.walkOrder=(this.walkOrder||0)+1;w.queueBus=null;w.queuedIdle=false;
    w.counted = !!bus; if (bus) bus.walking = (bus.walking || 0) + 1;
    w.body.scale.setScalar(this.personScale(id));
    w.obj.rotation.y = yaw0 ?? Math.atan2(w.pts[1].x - w.pts[0].x, w.pts[1].z - w.pts[0].z);
    w.obj.position.copy(w.pts[0]); w.obj.visible = true;
    // מתחילים את ההליכה מנקודה אחרת במחזור, כדי שלא כולם ידרכו באותו צעד
    if (w.mixer) { w.mixer.setTime(hash(id + 31) * 2); this.centre(w); }
    // קם מהספסל: מתחילים בתנוחת הישיבה, ובשנייה הראשונה עוברים בהדרגה לעמידה (rising)
    w.rise = sit && w.mixer && w.bones ? { t: 0, dur: 0.8, sit, t0: hash(id + 31) * 2, s: this.personScale(id) } : null;
    if (w.rise) this.rising(w, 0);
    this.walkers.push(w);
    return w;
  }
  makeWalker(vi) {
    const V = this.variants[vi], mats = [], portrait=[], shoes=[];
    const obj = new THREE.Group(), body = new THREE.Group(); obj.add(body);
    let mixer = null, inner = null, hips = null, clip = null;
    if (V.gltf) {
      inner = SkeletonUtils.clone(V.gltf.scene);
      body.add(inner);
      hips = inner.getObjectByName('Hips');
      const cache = new Map();
      inner.traverse(o => {
        if (!o.isMesh) return;
        const kind = partKind(o.material.name + ' ' + o.name);
        let m = cache.get(o.material);
        if (!m) { m = gameMaterial(o.material, kind); cache.set(o.material, m); mats.push([m, kind, false, m.color.clone()]); }
        o.material = m; o.frustumCulled = false;
        if (kind==='shoes' && o.isSkinnedMesh) shoes.push({ mesh:o, indices:soleSamples(o.geometry) });
        if(o.geometry.userData.portrait && o.geometry.index) portrait.push({mesh:o,base:o.geometry});
      });
      clip = V.gltf.animations.find(a => /walk/i.test(a.name));
      if (clip) { mixer = new THREE.AnimationMixer(inner); var walkAct = mixer.clipAction(clip); walkAct.play(); }
    } else {
      for (const gr of V.groups) {
        const m = new THREE.MeshLambertMaterial(); mats.push([m, gr.kind, true, new THREE.Color(1, 1, 1)]);
        body.add(new THREE.Mesh(gr.geo, m));
      }
    }
    const blob = new THREE.Mesh(this.blobGeo, this.blobMat.clone()); blob.position.y = 0.015; blob.renderOrder = 1; obj.add(blob);
    this.group.add(obj);
    const legs = inner && ['Left', 'Right'].map(sd => ({ up: inner.getObjectByName(sd + 'UpLeg'), knee: inner.getObjectByName(sd + 'Leg'),
      foot: inner.getObjectByName(sd + 'Foot'), toe: inner.getObjectByName(sd + 'ToeBase') }));
    const bones = inner && new Map(); if (inner) inner.traverse(o => { if (o.isBone) bones.set(o.name, o); });
    const w = { portrait, shoes, obj, body, mixer, mats, inner, hips, blob, vi, bones, legs: legs && legs.every(l => l.up && l.knee && l.foot && l.toe) ? legs : null,
      walkAct: walkAct || null, idleClip: V.gltf?.animations.find(a => /idle/i.test(a.name)) || null };
    // פקח: כובע על עצם הראש ומכשיר ביד ימין (מוסתרים, ומופיעים רק לפקח); וצבע העור לאמה
    for (const [m] of mats) { const U = m.userData.insp; if (!U) continue; if (V.skin) U.skinC.value.copy(V.skin); if (V.insp) U.vTop.value = V.insp.vTop; }
    w.acc = [];
    for (const [bn, geo, L] of [['Head', capGeo, V.insp?.capLocal], ['RightHand', readerGeo, V.insp?.readerLocal], ['Hips', bagGeo, V.insp?.bagLocal]]) {
      const b = bones?.get(bn); if (!b || !L) continue;
      const m = new THREE.Mesh(geo, geo === capGeo ? CAP_MAT : ACC_MAT); m.name = 'insp-' + bn; m.matrixAutoUpdate = false; m.matrix.copy(L); m.visible = false; m.frustumCulled = false; b.add(m); w.acc.push(m);
      if (geo === readerGeo) w.reader = m;
    }
    // אביזרי הנוסעים (LOOKS): צמודים לעצמות, מוסתרים; walk() מראה את אלה של המראה של מי שהולך
    w.lookAcc = {};
    for (const [t, a] of Object.entries(V.insp?.acc || {})) {
      const b = bones?.get(a.bone); if (!b) continue;
      const m = new THREE.Mesh(ACC_GEO[ACC_KIND[t]], accessoryMaterial(ACC_KIND[t]));
      m.name = 'acc-' + t; m.matrixAutoUpdate = false; m.matrix.copy(a.local); m.visible = false; m.frustumCulled = false; b.add(m); w.lookAcc[t] = m;
    }
    if (w.legs && mixer) {
      // הגובה הנמוך ביותר של הקרסול ושל הבוהן בזמן ההליכה (כף הרגל על הרצפה)
      let ra = Infinity, rt = Infinity; const P = new THREE.Vector3(), dur = clip ? clip.duration : 1.2;
      for (let k = 0; k < 24; k++) { mixer.setTime(k / 24 * dur); obj.updateMatrixWorld(true);
        for (const l of w.legs) { ra = Math.min(ra, l.foot.getWorldPosition(P).y); rt = Math.min(rt, l.toe.getWorldPosition(P).y); } }
      w.rest = { a: ra - obj.position.y, t: rt - obj.position.y };
    }
    return w;
  }
  releaseStep(w) {
    if (!w.stepping) return;
    for (const [bone, q] of w.stepPose) bone.quaternion.copy(q);
    w.stepping = false;
  }
  stairs(w) {
    // The mixer may skip unchanged tracks (including when paused). Restore
    // the unmodified pose before the next update so IK cannot accumulate.
    if (!w.stepPose) {
      const bones = ['LowerBack', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand'].map(name => w.bones.get(name));
      for (const leg of w.legs) bones.push(leg.up, leg.knee, leg.foot);
      w.stepPose = bones.filter(Boolean).map(bone => [bone, new THREE.Quaternion()]);
    }
    for (const [bone, q] of w.stepPose) q.copy(bone.quaternion);
    w.stepping = true;
    const { o, u } = w.door, kn = w.bus?.kneel || 0;
    const advance=(w.obj.position.x-o.x)*u.x+(w.obj.position.z-o.z)*u.z;
    const fwd = new THREE.Vector3(Math.sin(w.obj.rotation.y), 0, Math.cos(w.obj.rotation.y));
    const curb = w.door.curb ?? CURB_HEIGHT, coach = w.door.coach;
    const top = coach ? COACH_DECK : CITY_DECK;
    const drop = s => kneelDrop(kn, s-1.875);
    const ground = top - drop(advance);
    // A transfer can stay on the same walker for the rest of its street
    // route. Only correct feet in the doorway, not at a parallel curb.
    const across = (w.obj.position.x-o.x)*u.z-(w.obj.position.z-o.z)*u.x;
    if (Math.abs(across)>.54 || advance<-.48 || advance>2.2) return;
    const smooth = (a,b) => THREE.MathUtils.smoothstep(advance,a,b);
    const mix = THREE.MathUtils.lerp;
    // Cross the sill once. Both feet and the pelvis follow the same distance
    // along the doorway, independently of the phase of the street walk.
    const contact = smooth(-.08,.212) * (1-smooth(1.09,1.415));
    const first = (coach ? COACH_TREAD : top) - drop(.704);
    w.baseY = mix(mix(curb,first,smooth(.418,.697)),ground,smooth(.69,1.035));
    // Allow the supporting leg to extend before transferring the load.
    w.baseY -= .014*contact**3*(1-smooth(.28,.428));
    w.obj.position.y = w.baseY;
    w.obj.updateMatrixWorld(true);
    if (contact > 0) {
      const A = this.tmpA ||= new THREE.Vector3(), T = this.tmpT ||= new THREE.Vector3();
      const direction = fwd.dot(u), lead = w.pid & 1;
      for (let k=0;k<2;k++) {
        const leg = w.legs[k];
        leg.foot.getWorldPosition(A);
        leg.toe.getWorldPosition(T);
        T.sub(A);
        const sc = w.body.scale.y;
        const ankle = w.rest.a*sc, toe = w.rest.t*sc;
        const front = k === lead;
        // Plant the ball of the supporting foot, then transfer weight.
        // The coach has a second rise. The city aisle stays level.
        const a = front ? smooth(.116,.465) : smooth(.455,.897);
        const b = front ? smooth(.848,1.244) : 0;
        const center = front ? mix(mix(.085,.765,a),1.407,b) : mix(.249,1.125,a);
        const lift = front ? smooth(.163,.316) : smooth(.425,.571);
        const plane = front ? mix(mix(curb,first,lift),ground,coach ? smooth(.808,.921) : b)
          : mix(curb,coach ? mix(first,ground,smooth(.563,.703)) : ground,lift);
        const arc = (front ? .029 : .038)*Math.sin(Math.PI*a)+.037*Math.sin(Math.PI*b);
        const target = center-.061*direction;
        const dx = (A.x-o.x)*u.x+(A.z-o.z)*u.z;
        A.addScaledVector(u,(target-dx)*contact);
        A.y = mix(A.y,plane+ankle+arc+.007,contact);
        if (contact < 1) A.y = Math.max(A.y,(advance < .5 ? curb : ground)+ankle+.003);
        twoBone(leg.up,leg.knee,leg.foot,A,fwd);
        // Counter-rotate the ankle after solving the knee. Otherwise the
        // foot points down through the floor as the calf rotates.
        leg.foot.getWorldPosition(A);
        const len = T.length();
        T.add(A);
        const goal = A.clone().addScaledVector(fwd,Math.sqrt(Math.max(0,len*len-(ankle-toe)**2)));
        goal.y += toe-ankle;
        aimBone(leg.foot,leg.toe,T.lerp(goal,contact));
      }
      // The door origin is .325 m behind the kerb. The gap between
      // kerb and sill provides no support. Account for body roll at
      // each sample, including the horizontal shift of the threshold.
      let lift=-Infinity;
      for (const {mesh,indices} of w.shoes) for (const i of indices) {
        mesh.getVertexPosition(i,T).applyMatrix4(mesh.matrixWorld);
        const d=(T.x-o.x)*u.x+(T.z-o.z)*u.z;
        // Include one sample cell of clearance at the edge of the paving.
        if (d>.357 && d<.586-travel(kn)*KNEEL.th*CITY_DECK) continue;
        const surface=d<=.357 ? curb+(KERB_TOP-CURB_HEIGHT) :
          (coach && d<.96-travel(kn)*KNEEL.th*COACH_DECK ? COACH_TREAD : top)-drop(d);
        lift=Math.max(lift,surface-T.y);
      }
      if (Number.isFinite(lift)) {
        const correction=THREE.MathUtils.clamp(lift+.002,-.012,.019)*Math.min(1,contact*3);
        w.baseY+=correction;
        w.obj.position.y=w.baseY;
      }
    }
    if(w.door.coach&&advance>.12&&advance<1.82){
      // Dip the upper body under the coach shelf, independently of the legs.
      const bend=THREE.MathUtils.smoothstep(advance,.12,.61)*(1-THREE.MathUtils.smoothstep(advance,1.32,1.82));
      const spine=w.bones.get('LowerBack');
      if(spine)turn(spine,new THREE.Vector3(Math.cos(w.obj.rotation.y),0,-Math.sin(w.obj.rotation.y)),18*bend);
    }
    const reader = w.reader?.userData.on;
    if (w.lookAcc.shop?.visible || reader) {
      const a=THREE.MathUtils.smoothstep(advance,-.48,.03)*(1-THREE.MathUtils.smoothstep(advance,1.57,2.2));
      if(a>0)this.carryThroughDoor(w,a,fwd,reader);
    }
  }
  // Raise a loaded hand in front of the knee, not beside the door jamb.
  // The wrist keeps its grip and the handles stay attached to the palm.
  carryThroughDoor(w,a,fwd,reader){
    const handSide=reader?'Right':'Left';
    const arm=w.bones.get(handSide+'Arm'),el=w.bones.get(handSide+'ForeArm'),hand=w.bones.get(handSide+'Hand');
    if(!arm||!el||!hand)return;
    const side=new THREE.Vector3(fwd.z,0,-fwd.x),hip=w.hips.getWorldPosition(new THREE.Vector3());
    // Keep the inspector's scanner close to the sternum. A grocery bag
    // needs more room in front to clear the raised thigh.
    if(reader)side.negate();
    const high = w.door.coach;
    const target=hip.addScaledVector(side,reader ? .052 : high ? .135 : .224)
      .addScaledVector(fwd,reader ? .337 : high ? .485 : .368);
    target.y+=reader ? .317 : high ? .39 : .186;
    const grip=hand.getWorldQuaternion(new THREE.Quaternion());
    const dest=hand.getWorldPosition(new THREE.Vector3()).lerp(target,a);
    twoBone(arm,el,hand,dest,side.clone().multiplyScalar(.4).setY(-1));
    hand.quaternion.copy(el.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(grip));
    hand.updateWorldMatrix(false,true);
    if(!reader)this.steadyBag(w);
  }
  steadyBag(w){
    const bag=w.lookAcc.shop;
    const parent=bag.parent.getWorldQuaternion(this.tmpQ).invert();
    const rotation=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI/2+w.obj.rotation.y);
    bag.matrix.makeRotationFromQuaternion(parent.multiply(rotation)).copyPosition(this.variants[w.vi].insp.acc.shop.local);
    bag.matrixWorldNeedsUpdate=true;
  }
  // קימה מהספסל: כל עצם עובר מתנוחת הישיבה (האפויה) אל הצעד הראשון של ההליכה, האגן עולה ומתקדם אל מעל כפות הרגליים,
  // והגב נוטה קדימה באמצע (כמו שקמים באמת). כפות הרגליים נשארות על הקרקע. מחזיר true כל עוד הקימה נמשכת
  rising(w, dt) {
    const r = w.rise; r.t += dt;
    // back — התיישבות: אותו מעבר בכיוון ההפוך (מהצעד אל הישיבה)
    const k0 = r.back ? Math.max(0, 1 - r.t / r.dur) : Math.min(1, r.t / r.dur), k = k0*k0*k0*(10+k0*(6*k0-15));
    w.mixer.setTime(r.t0);
    const T = this.tmpQ;
    if (r.back && !r.q0) { r.q0 = new Map(); for (const [name] of r.sit.quats) { const b = w.bones.get(name); if (b) r.q0.set(name, b.quaternion.clone()); } }
    for (const [name, q] of r.sit.quats) { const b = w.bones.get(name); if (!b) continue; T.copy(b.quaternion); b.quaternion.copy(q).slerp(T, k); }
    // האצבעות שצומצמו בישיבה (סגורות) חוזרות בהדרגה לרוחב הרגיל
    if (r.sit.scales) for (const [name, sc] of r.sit.scales) { const b = w.bones.get(name); if (!b) continue; if (!r.orig) r.orig = new Map(); if (!r.orig.has(name)) r.orig.set(name, b.scale.clone()); b.scale.copy(sc).lerp(r.orig.get(name), k); }
    w.body.scale.set(r.s, 1 + (r.s - 1) * k, r.s);
    this.centre(w);
    // האגן: מהמושב (מאחורי כפות הרגליים ונמוך) אל העמידה
    const h = w.body.worldToLocal(w.hips.getWorldPosition(new THREE.Vector3()));
    const want = r.sit.hip.clone().sub(r.sit.feet);
    w.inner.position.addScaledVector(want.sub(h), 1 - k);
    w.obj.updateMatrixWorld(true);
    // נטייה קדימה באמצע הקימה
    const lb = w.bones.get('LowerBack');
    if (lb) turn(lb, new THREE.Vector3(Math.cos(w.obj.rotation.y), 0, -Math.sin(w.obj.rotation.y)), 26 * Math.sin(Math.PI * k0) * (1 - k0 * 0.5));
    // כפות הרגליים: נשארות במקום שבו היו בישיבה, ועוברות בהדרגה למקום של הצעד הראשון
    if (w.legs) {
      const fwd = new THREE.Vector3(Math.sin(w.obj.rotation.y), 0, Math.cos(w.obj.rotation.y));
      w.legs.forEach((l, j) => {
        const sitA = r.sit.ankles[j]; if (!sitA) return;
        const A0 = w.body.localToWorld(sitA.clone().sub(r.sit.feet));
        const A1 = l.foot.getWorldPosition(new THREE.Vector3());
        const fq = l.foot.getWorldQuaternion(new THREE.Quaternion());
        twoBone(l.up, l.knee, l.foot, A0.lerp(A1, k), fwd.clone().add(new THREE.Vector3(0, 0.3, 0)));
        // כף הרגל שומרת על הכיוון שלה בעולם (שטוחה על הקרקע)
        const pq = l.foot.parent.getWorldQuaternion(new THREE.Quaternion());
        l.foot.quaternion.copy(pq.invert().multiply(fq)); l.foot.updateWorldMatrix(false, true);
      });
    }
    // ישב: מעכשיו מצויר בקבוצה של הספסל. ההולך נשאר עוד פריים בתנוחה הזו, ורק אז העצמות חוזרות למצב הרגיל (unsit)
    if (r.back && k0 <= 0) { w.rise = null; w.unsit = r; return false; }
    if (!r.back && k0 >= 1) { w.rise = null; w.body.scale.setScalar(r.s); return false; }
    return true;
  }
  // ההליכה במקום: מזיזים את הדמות כך שהאגן יישאר מעל נקודת ההליכה
  centre(w) {
    if (!w.hips) return;
    // Only the short path from the hips to the body is needed. The renderer
    // updates the complete skeleton after this translation has been applied.
    w.inner.position.set(0, 0, 0);
    const h = this._hipOffset || (this._hipOffset = new THREE.Vector3());
    h.copy(w.hips.position);
    for (let p = w.hips.parent; p && p !== w.body; p = p.parent) {
      if (p.matrixAutoUpdate) p.updateMatrix();
      h.applyMatrix4(p.matrix);
    }
    w.inner.position.set(-h.x, 0, -h.z);
    if(w.lookAcc.shop?.visible)this.steadyBag(w);
  }
}
