import { hasBay, assistPhase } from './access.js';
// משחק הקווים — קריית מלאכי (אב-טיפוס): חיבור העולם, הסימולציה, התצוגה והממשק
import { installRide } from './ride.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadCity, buildWorld, bayMesh, zebraMesh } from './world.js';
import {Roadworks} from './roadworks.js';
import { Traffic } from './traffic.js';
import { stopGuide, segmentAt, legPoints, slotText, alongLeg } from './stopGuide.js';
import { RoadGraph, speedProfile, Polyline } from './graph.js';
import { Line, loadLines, saveLines, computeRoute, routeMesh, labelSprite, COLORS } from './lines.js';
import { Sim, clockText, DRIVE } from './sim.js';
import { loadAssets, BusLayer, PeopleLayer } from './actors.js';
import { neighbourhoods, insertionIndex, positionOptions, clearPlatform } from './stopPlan.js';
import { StopLayer, assignRoadWidths, frameV } from './stops.js';
import { refreshAll } from './texkeep.js';
import { INSPECTOR_DAY, FINE, RESERVE_COST } from './ops.js';
import { DispUI } from './dispui.js';
import { Cloud, GOOGLE, userOk, hash } from './cloud.js';
import { CITY_ID, DEFAULT_CITY, cityKey, legacyKey, cityInfo, loadCities, switchCity, backToDefault, ownKey, busLots } from './cityconf.js';
const NEXT_ROLE = 'busgame.nextRole';     // מתכנן שבחר עיר אחרת: אחרי הטעינה ממשיכים ישר לתכנון (askPlannerCity)
// ---------- תחנות שהשחקן הקים (שלמה 16.12): נשמרות לכל עיר, ונכנסות לרשימת התחנות של העיר בטעינה — לפני הביקוש, התושבים
// והסיכות, כך שהן תחנות רגילות לכל דבר. תחנה מתווספת בזמן המשחק. RESUME_PLAN לתאימות עם שמירות ישנות
const RESUME_PLAN = 'busgame.resumePlan';
const STOP_PRICE = { pole: 15000, shelter: 40000 };      // עמוד בלבד (מדרכה צרה) / סככה — לפי רוחב המדרכה, כמו בתחנות האמיתיות
const customKey = () => cityKey('customStops');
function loadCustomStops() { try { const a = JSON.parse(localStorage.getItem(customKey()) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }
function saveCustomStops(a) { try { localStorage.setItem(customKey(), JSON.stringify(a));return true; } catch {return false;} }
// הביקוש של תחנה חדשה: כל בניין שייך לתחנה הקרובה אליו (כמו ב-tools/build_demand.py). בניינים שהתחנה החדשה קרובה אליהם
// יותר — החלק שלהם (לפי שטח הבנייה) עובר מהתחנה הישנה אל החדשה: תושבים, עבודה, לימודים וקניות
function splitDemand(dj, stops, newIds) {
  const isNew = new Set(newIds), old = stops.filter(s => !isNew.has(s.id)), fresh = stops.filter(s => isNew.has(s.id));
  const tot = new Map(), moved = new Map(), original = new Map();
  for (const b of city.buildings) {
    const P = b.pts; if (!P || P.length < 3) continue;
    let a = 0, x = 0, y = 0;
    for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; x += p[0]; y += p[1]; }
    x /= P.length; y /= P.length; const w = Math.abs(a) / 2 * Math.max(1, Math.round((b.h || 3) / 3));
    let bo = null, bd = 900; for (const s of old) { const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; bo = s; } }
    if (!bo) continue;
    tot.set(bo.id, (tot.get(bo.id) || 0) + w);
    let bn = null, nd = bd; for (const s of fresh) { const d = Math.hypot(s.x - x, s.y - y); if (d < nd) { nd = d; bn = s; } }
    if (bn) { const k = bn.id + '|' + bo.id; moved.set(k, (moved.get(k) || 0) + w); }
  }
  for (const n of fresh) {
    let zo = null, zd = Infinity; for (const s of old) { const d = Math.hypot(s.x - n.x, s.y - n.y); if (d < zd && dj.stops[s.id]) { zd = d; zo = s; } }
    const row = [zo ? dj.stops[zo.id][0] : 0, 0, 0, 0, 0];
    for (const [k, w] of moved) {
      const [nid, oid] = k.split('|'); if (nid !== n.id || !dj.stops[oid] || !tot.get(oid)) continue;
      const f = w / tot.get(oid), r = dj.stops[oid];
      if (!original.has(oid)) original.set(oid, r.slice());
      for (let i = 1; i <= 4; i++) { const v = original.get(oid)[i] * f; r[i] = Math.max(0,r[i]-v); row[i] += v; }
    }
    dj.stops[n.id] = row;
  }
}
import { Coverage, Career, CoverageLayer, STAGES, newCareer, COVER_M } from './career.js';
import { MODES, MODE_ORDER, modeOf, normMode, HARD_GONE } from './difficulty.js';
import { setupLook, updateLook } from './look.js';
import { CameraModes } from './cameras.js';
import { DriveControls } from './drivectl.js';
import { routeStrip } from './drvroute.js';
import { DriverShift } from './duty.js';
import { driverSeats } from './passengerView.js';
import { InspectorFP, SEAT_H, SEAT_DEPTH, INSP_SEATS } from './inspfp.js';
import { Residents, inZone, isIndustry } from './residents.js';
import { Homes, inStreet } from './homes.js';
import { busCardHTML, driverName, Crew } from './crew.js';
import { Strollers } from './stroll.js';
import { Commuters } from './commute.js';
import { Bank, TYPES, TYPE_ORDER, FARE, SELL_BACK, SUBSIDY_KM, typeOf, lineCycle, vehiclesNeeded, fleetChange, fleetValue, isLease, money, dayOf, subsidyKm, applyPrices } from './fleet.js';
import { NightFast, FAST } from './night.js';
import { Scheduler, DRIVER_HIRE, DRIVER_WAGE, SIZE, MAX_DRIVE, MAX_SHIFT, BREAK } from './sched.js';
import { mapTouch } from './touch.js';
import { Music } from './music.js';
import { Demand, DEFAULT_HOURS, hoursOf, inHours } from './demand.js';
import { DemandLayer, FLOW_COL, FLOW_ICON, FLOW_TXT, flowClass, ZTYPES, symSvg, statusSvg } from './demandview.js';

const $ = s => document.querySelector(s);
const isTouch = matchMedia('(pointer: coarse)').matches;
const params = new URLSearchParams(location.search);

// ---------- three
const canvas = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' });
const MAX_PR = Math.min(devicePixelRatio, isTouch ? 1.5 : 1.75);
let pixelRatio = MAX_PR;
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 2, 9000);
camera.position.set(-260, 520, 560);
// תאורה, צללים, שמיים וערפל — js/look.js
const look = setupLook(renderer, scene, { touch: isTouch });
if (params.has('noshadow')) { look.sun.castShadow = false; renderer.shadowMap.enabled = false; }
let slowSec = 0;
// סביבה להחזרות: בלעדיה חומרים מתכתיים (הפח הכסוף של האוטובוס, הזכוכית) נראים שטוחים ואפורים.
// ניתנת רק לחומרי האוטובוס (BusLayer), כל חומר בעוצמה משלו; העיר והאנשים לא משתנים
{
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.userData.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
}

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.12;
controls.screenSpacePanning = false;
controls.maxPolarAngle = 1.42; controls.minDistance = 12; controls.maxDistance = 2600;
controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
// במגע — שליטה בסגנון מפות (touch.js); OrbitControls נשאר לעכבר
controls.touches = { ONE: -1, TWO: -1 };
// טיפ פעם אחת: בשתי אצבעות אפשר גם להטות את המבט (כדי להסתכל לתוך הסככה)
const touch = mapTouch(canvas, camera, controls, { onTwoFingers: () => {
  let seen = false; try { seen = localStorage.getItem('busgame.tiltHint') === '1'; localStorage.setItem('busgame.tiltHint', '1'); } catch { }
  if (!seen) toast('טיפ: גוררים בשתי אצבעות יחד למעלה או למטה כדי להטות את המבט');
} });
controls.target.set(0, 0, 0);

// ---------- מצב המשחק
const G = window.__game = { scene, camera, controls, renderer, lighting: look, fps: 0, frames: 0 };
const PRESET_WARM = 1500 * 0.5;           // שנ' — הרשת המוכנה רצה קצת לפני שמתחילים, כדי שהאוטובוסים כבר בדרך
let worldView;
let ride;
let dispUI = null, residents, drive, shift, fp, cloud, career, coverage, covLayer, night, city, graph, sim, bank, buses, people, stopsById, lineDefs, lines = [], cams, demand, dlayer;
// מוזיקת רקע (music.js): כפתור השתקה בפס העליון; הקטע לפי המצב במשחק — musicState
const music = G.music = new Music();
{
  const btn = $('#musicBtn');
  const ON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
  const OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';
  if (music.disabled) btn.hidden = true;
  else {
    btn.onclick = () => music.toggle();
    music.onChange(m => { btn.innerHTML = `<i aria-hidden="true">${m.muted ? OFF : ON}</i><span>${m.muted ? 'בלי מוזיקה' : 'מוזיקה'}</span>`; btn.setAttribute('aria-pressed', String(!m.muted)); btn.classList.toggle('off', m.muted); });
  }
}
// בוקר — נהג ומשחק רגיל; שעת שיא — סדרן במשמרת או עם תקלות, ושעות העומס (07–09, 16–18:30); לילה — 21:00–05:00 ומסכי הפתיחה והסיכום
const SCREENS_NIGHT = ['#roleAsk', '#modeAsk', '#daySum', '#stageModal', '#ifpSum'];
const brokenBus = L => L.buses.some(b => b.broken || b.lateDrv);
function musicMood() {
  if (!G.ready || SCREENS_NIGHT.some(id => !$(id).hidden)) return 'night';
  const h = sim.time / 3600 % 24;
  if (h >= 21 || h < 5) return 'night';
  if (bank.role === 'driver') return 'morning';
  if (bank.role === 'dispatcher' && (sim.ops.inShift || sim.ops.jams.length || sim.lines.some(brokenBus))) return 'rush';
  return (h >= 7 && h < 9) || (h >= 16 && h < 18.5) ? 'rush' : 'morning';
}
let musicT = 0;
function musicState(dt) {
  musicT += dt; if (musicT < 0.5 || music.disabled || !sim) return; musicT = 0;   // בזמן הטעינה עוד אין sim
  // מהירות המשחק — רמת השכבות (×1 בסיס … ×200 הכול; גם ההאצה של הלילה); עצירה או חלון פתוח — חצי עוצמה
  const sp = sim.speed, lvl = !G.ready ? 2 : !sp ? null : sp < 3 ? 1 : sp < 12 ? 2 : sp < 40 ? 3 : sp < 120 ? 4 : 5;
  music.update(musicMood(), lvl, !!G.ready && (!sp || modalOpen()));
}
const lineGroups = new Map();
const FAR_LABELS = 1500;   // מרחק מצלמה שמעליו מסתירים את מספרי התחנות של הקווים
let labelsFar = false;
let planning = null, selectedStop = null, selectedLine = null;

async function init() {
  const msg = $('#loadMsg');
  // העיר (cityconf.js): השם והתיקייה מ-world/cities.json. עיר שהקבצים שלה עוד לא נבנו — חוזרים לברירת המחדל
  const ci = await loadCities(); showCityName(ci.name);
  let c, dj;
  try { [c, dj] = await Promise.all([loadCity(ci.dir + 'city.json'), fetch(ci.dir + 'demand.json').then(r => { if (!r.ok) throw new Error('demand.json ' + r.status); return r.json(); })]); }
  catch (e) { if (CITY_ID !== DEFAULT_CITY) { msg.textContent = `${ci.name} עוד לא מוכנה. חוזרים ל${cityInfo.all[DEFAULT_CITY]?.name || 'עיר הראשונה'}…`; await new Promise(r => setTimeout(r, 1800)); if (backToDefault()) return new Promise(() => { }); } throw e; }
  city = c;
  controls.maxDistance = 2600 * Math.max(1, Math.max(...city.meta.half) / 2300);   // עיר גדולה יותר: אפשר להתרחק עד שרואים את כולה
  msg.textContent = 'בונה רחובות ובניינים…';
  await new Promise(r => setTimeout(r, 20));
  worldView = buildWorld(scene, city, {touch:isTouch, streetDetail:!params.has("lowdetail")});
  graph = new RoadGraph(city);
  assignRoadWidths(city, graph);
  try { city.markedCrossings=graph.crossings();scene.add(zebraMesh(city.markedCrossings)); } catch (e) { console.warn('crossings', e); }
  const custom = loadCustomStops().filter(s => s && typeof s.id === 'string' && Number.isInteger(s.e) && s.e >= 0 && s.e < graph.E && !city.stops.some(c => c.id === s.id));
  for (const s of custom) city.stops.push({ id: s.id, code: '', name: String(s.name || 'תחנה חדשה').slice(0, 40), x: +s.x, y: +s.y, e: s.e, t: Math.max(0, Math.min(1, +s.t || 0)), w: 0, custom: true });
  baseDemand=structuredClone(dj);
  if (custom.length) splitDemand(dj, city.stops, custom.map(s => s.id));
  stopsById = new Map(city.stops.map(s => [s.id, s]));
  msg.textContent = 'טוען את האוטובוס והנוסעים…';
  const assets = params.has('placeholders') ? { bus: null, person: null, people: [] } : await loadAssets('assets/');
  buses = new BusLayer(scene, assets.bus, assets.people, assets.busVariants); buses.camera = camera; buses.clock = () => clockText(sim.time);
  people = new PeopleLayer(scene, assets.people, graph); people.camera = camera;   // רמת פירוט: דמויות מלאות רק קרוב למצלמה
  G.assets = { bus: !!assets.bus, person: !!assets.person, peopleModels: assets.people.length, crowdFromGlb: people.fromGlb };
  // הקופה והשעון נשמרים; האוטובוסים שהיו בדרך — לא (הקווים מתחילים מחדש מהמסוף)
  const saved = Bank.load();
  const t0 = typeof saved?.time === 'number' && saved.time > 0 ? saved.time : 6.5 * 3600;
  bank = new Bank(saved, t0);
  bank.onDay = d => { showDaySummary(d); career?.newDay(d.day + 1); };
  neighbourhoods(city.buildings,city.stops,dj,bank.mode==='easy');
  demand = new Demand(dj, city.stops);
  residents = makeResidents();
  sim = new Sim(city.stops, bank, t0, demand); sim.residents = residents; sim.graph = graph;
  sim.traffic = new Traffic(scene,graph,isTouch,assets.people);
  sim.works = new Roadworks(sim,dj.meta?.residents,roadworksChanged);
  sim.traffic.enabled=!params.has("lowdetail");
  sim.city = city; sim.lotList = busLots();        // חניה במסוף: מפרצים במדרכה ובחניונים המאושרים
  // סידור רכבים ונהגים לכל הקווים יחד (sched.js). נסיעה ריקה בין מסופים — לפי אורך הדרך ברשת
  sim.roster = new Scheduler(sim);
  sim.crew = new Crew(sim); sim.crew.noSwap = b => !!fp?.on && fp.bus === b; sim.crew.homes = () => homes || (demand?.stops ? (homes = new Homes(city, demand.stops)) : null);    // החלפת נהגים (crew.js) — לא באוטובוס שהפקח בתוכו
  sim.roster.routeLen = (a, b) => { const r = graph.route(a, b); if (!r) return null; let s = 0; for (let i = 1; i < r.length; i++) s += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); return s; };
  dlayer = new DemandLayer(scene, demand.zones, city.stops, city.buildings, city.meta.half); dlayer.resize(innerWidth, innerHeight);
  dlayer.obstacles = () => ['.bar', '#dLegend', '#dlFocus', '#panel'].map(q => $(q)).filter(e => e && !e.hidden).map(e => e.getBoundingClientRect()).filter(r => r.width);
  buildStops();
  cams = new CameraModes(camera, controls, { hold: () => viewHold > 0, warmView: () => { if(!driverShadersReady)warmView(); }, pickBus, busObject: b => buses.objectOf(b), toast, onDriver, renderer, scene, clock: () => clockText(sim.time), nextDriverBus: prev => shift.on ? shift.next(prev) : undefined });
  shift = new DriverShift({ sim, lines: () => lines, toast, demand, setSpeed, speed: () => sim.speed || G.lastSpeed || 1, score: n => { drive.score.pts += n; },
    ui: { qBox: $('#qBox'), qText: $('#qText'), qBtns: $('#qBtns') }, ended: () => { $('#dhDuty').hidden = true; } });
  fp = new InspectorFP({ camera, controls, scene, canvas, people, sim, bank, info: who => residents?.info(who), busObject: b => buses.objectOf(b), busDoorActs: b => buses.map.get(b.id)?.action || null, useStd: (b, on) => { buses.useStd(b, on); if (!buses.objectOf(b)) buses.update(sim.lines, 0, 0); }, toast, setSpeed, speed: () => sim.speed || G.lastSpeed || 1,
    ui: { root: $('#ifp'), top: $('#ifpTop'), num: $('#ifpNum'), next: $('#ifpNext'), stat: $('#ifpStat'), up: $('#ifpUp'), down: $('#ifpDown'), exit: $('#ifpExit'),
      decide: $('#ifpDecide'), hist: $('#ifpHist'), sum: $('#ifpSum'), sumBody: $('#ifpSumBody'), sumStay: $('#ifpStay'), sumLeave: $('#ifpLeave') },
    onExit: pose => { document.body.classList.remove('fpview'); $('#inspHud').hidden = bank.role !== 'inspector'; cams.set('follow'); if (bank.role !== 'inspector') plannerLayers(cams.current !== 'driver');
      // מהמבט האחרון של הפקח (אחרי הירידה) אל המבט הרגיל — בתנועה רכה, לא בקפיצה
      // המצלמה עולה מאחורי הפקח ומעליו (קשת), והמבט עובר בהדרגה מהנקודה שלפניו אל האוטובוס — בלי סיבוב חד. היעד זז עם האוטובוס
      if (pose && cams.current === 'follow') { const o = buses.objectOf(cams.modes.follow.bus), f1 = camera.fov;
        const rel = o ? { o, p: camera.position.clone().sub(o.position), t: controls.target.clone().sub(o.position) } : null;
        const fw = pose.t.clone().sub(pose.p).setY(0).normalize(), ctrl = pose.p.clone().addScaledVector(fw, -4).add(new THREE.Vector3(0, 12, 0));
        // הקשת עוברת מעל הכביש (לצד האוטובוס), לא מעל המדרכה — כך היא לא חותכת את גג הסככה
        if (o) { const tb = o.position.clone().sub(pose.p).setY(0); if (tb.lengthSq() > 1e-4) ctrl.addScaledVector(tb.normalize(), 2.5); }
        // (בזמן המעבר בלי המרחק המינימלי של OrbitControls — אחרת המצלמה נדחפת אחורה מהעיניים של הפקח בפריים הראשון)
        const p1 = camera.position.clone(), t1 = controls.target.clone(); camAnim = null;
        camera.position.copy(pose.p); controls.target.copy(pose.t);
        camAnim = { t: 0, dur: 2, p0: pose.p.clone(), t0: pose.t.clone(), p1, t1, f0: pose.fov, f1, rel, ctrl, minD: controls.minDistance, near: camera.near }; controls.minDistance = 0; camera.near = 0.05;   // (קרוב לקרקע: המדרכה לא נחתכת)
        if (rel) { camAnim.p1.copy(o.position).add(rel.p); camAnim.t1.copy(o.position).add(rel.t); } } } });
  Object.defineProperty(G, "insp", { get: () => fp, configurable: true });
  drive = new DriveControls({ canvas, camera, toast, setSpeed, rain:()=>sim.rain, speed: () => sim.speed, ui: { root: $('#drvCtl'), stop: $('#dhStop'), score: $('#dhScore') } });
  dispUI = new DispUI({ sim, toast, setSpeed: v => { night?.manual(); setSpeed(v); }, speed: () => sim.speed, started: () => { showTab('dispatch'); openPanel(); }, preset: t => presetNetwork(t), warm: PRESET_WARM, active: () => bank.role === 'dispatcher' && $('#roleAsk').hidden && cams.current !== 'driver' });
  G.disp = dispUI;
  buildCamButtons();
  lineDefs = loadLines();
  // קווים שנשמרו לפני שהיה כסף במשחק: מקבלים אוטובוסים רגילים במתנה, כמה שצריך לתדירות שלהם
  // וקווים שנשמרו לפני שהיו שעות פעילות: 05:00–24:00
  let gift = 0, hrs = 0;
  for (const d of lineDefs) {
    if (!Array.isArray(d.hours)) { d.hours = [...DEFAULT_HOURS]; hrs++; }
    const L = addLine(d, false);
    if (L && d.fleet == null) { d.vtype = 'std'; d.fleet = vehiclesNeeded(L); gift += d.fleet; }
  }
  if (gift || hrs) saveLines(lineDefs);
  // המפרצים והחניונים ידועים רק מהקווים (sim.js, layPath): מחשבים לכל הקווים עכשיו, וקו חדש — כשהוא נוסף
  for (const L of sim.lines) sim.layPath(L);
  drawBays(); sim.onBay = drawBays;
  // שמירה מלפני המאגר המשותף והנהגים: הרכבים של כל קו נכנסים למאגר (הם כבר נספרים לפי סוג), והנהגים שהקווים צריכים נרשמים
  sim.roster.ensure();
  if (bank.driversMigrated) { const n = bank.driversMigrated; bank.driversMigrated = 0; bank.save(t0); if (n) setTimeout(() => toast(`הרכבים של כל הקווים עברו למאגר משותף, ו-${n} הנהגים שלכם נרשמו בסידור (לשונית "סדרן")`), 900); }
  if (bank.wasHard) { bank.wasHard = false; bank.save(t0); setTimeout(() => toast(HARD_GONE), 700); }
  if (bank.migrated) setTimeout(() => toast(`המחירים השתנו: רכבים זולים יותר, ויש סבסוד לכל ק"מ. הקופה הותאמה: ${money(bank.money)}`), 600);
  else if (gift) setTimeout(() => toast(`הקווים שכבר בניתם קיבלו ${gift} אוטובוסים רגילים במתנה`), 600);
  else if (hrs) setTimeout(() => toast('לקווים שלכם נקבעו שעות פעילות 05:00–24:00. משנים ב"רכבים ותדירות"'), 600);
  // מצבי משחק ושלבים (career.js). שמירה ישנה — קריירה, והשלבים שכבר מתקיימים מושלמים בשקט; התחנות של הקווים הקיימים "שולמו"
  coverage = new Coverage(demand, city);
  covLayer = new CoverageLayer(scene, city.meta.half);
  career = new Career({ bank, sim, lines: () => lines, coverage, served: servedStops, toast, onDone: stageDone, onMiss: stageMissed });
  if (modeOf(bank).stages && !bank.career) {
    bank.career = newCareer();
    career.payStops(lineDefs.flatMap(d => d.stopIds));
    if (bank.legacy) career.tick(true);
  }
  // משחק ריק שעוד לא נבחר בו תפקיד (פעם ראשונה, או אחרי "התחל מחדש" ורענון) — מסך הפתיחה
  let picked = false; try { picked = localStorage.getItem(legacyKey('rolePicked')) === '1'; } catch { }
  let nextRole = null; try { nextRole = localStorage.getItem(NEXT_ROLE); localStorage.removeItem(NEXT_ROLE); } catch { }
  let resume = null; try { resume = JSON.parse(sessionStorage.getItem(RESUME_PLAN) || 'null'); sessionStorage.removeItem(RESUME_PLAN); } catch { }
  if (resume) setTimeout(() => resumePlan(resume), 500);
  else if (nextRole === 'planner') setTimeout(() => chooseRole('planner', true), 400);
  else if (!lineDefs.length && (!saved || !picked)) setTimeout(() => askRole(), 400);
  night = new NightFast(sim, () => lines, { setSpeed, toast, busy: () => !!planning || !$('#lineForm').hidden });
  bindUI(); applyModeUI(); renderLines(); renderMoney();
  // תפקיד הפקח מוסתר בגרסה הזו (עוד בעבודה). שמירה ישנה של פקח — עוברת לסדרן
  for (const r of ROLE_OFF) document.querySelector(`#roleAsk [data-role="${r}"]`)?.remove();
  if (ROLE_OFF.has(bank.role)) bank.role = 'dispatcher';
  if (saved && bank.role !== 'planner') applyRoleUI(false);
  setInterval(() => { if (!wiping) bank.save(sim.time); }, 4000);
  addEventListener('pagehide', () => { if (wiping) return; bank.save(sim.time); if (cloud?.on) cloud.beacon(autoPayload(), bank.mode); });
  // ענן: רק אם השחקן כבר בחר בזה במכשיר הזה (יש חיבור שמור). אחרת — אין גישה לרשת
  cloud = new Cloud(() => renderAccount());
  renderAccount();
  // הענן שומר משחק אחד לחשבון (של קריית מלאכי). בעיר אחרת — השמירה במכשיר בלבד, בלי ענן
  if (CITY_ID === DEFAULT_CITY) cloud.resume().then(on => { if (on) cloudStart(); });
  else { const ab = $('#accountBox'); if (ab) ab.hidden = true; }
  setInterval(() => { if (cloud.on && !cloud.busy) pushAuto(); }, 60_000);
  document.addEventListener('visibilitychange', () => { if (document.hidden && !wiping) bank.save(sim.time); else refreshGraphics('visible'); });
  Object.assign(G, { city, graph, sim, bank, people, buses, residents: () => residents, paxCardAt: (x, y) => paxCardAt(x, y), fp: () => fp, boardFP: () => boardFP(), shift: () => shift, drive: () => drive, lines: () => lines, stopsById, cams, planTap: id => tapStop(stopsById.get(id)), removeLine, startReverse, cloud: () => cloud, pushAuto, cloudStart, renderDispatch, renderOps, career: () => career, coverage: () => coverage, renderMissions, setCoverView, askMode, saveSlot, loadSlot, readSlots, resetGame, reverseStops, stopScreen, busScreen, startPlanning, finishPlanning, saveForm: saveLineFromForm, editLine: openEdit, TYPES, sched: () => sim.roster, hireDrivers, setDispView: v => { dispView = v; renderDispatch(true); },
    night, demand, dlayer, net: sim.net, editRoute, routeAction, saveRoute: () => finishPlanning(), cancelPlanning, setDemandView, renderDemand, showTab, planning: () => planning });
  msg.textContent = 'מכין את הגרפיקה…';
  for(const [i,V] of people.variants.entries()){
    people.busSitter(V,i,SEAT_H,SEAT_DEPTH,true);
    if(i%2===1)await new Promise(r=>setTimeout(r,0));
  }
  await warmShaders();driverShadersReady=true;
  $('#loading').classList.add('gone');
  const displayPrefs=document.createElement('div');
  displayPrefs.className='game-box';
  displayPrefs.innerHTML='<h4>תצוגת העיר</h4><label><input type="checkbox" checked> פרטי רחוב מקרוב</label><p class="hint">אפשר לכבות מרפסות, תריסים וצמחייה נוספת כדי להקל על המכשיר.</p>';
  const toggle=displayPrefs.querySelector('input');
  toggle.disabled=!worldView.updateStreetDetail;
  toggle.checked=!toggle.disabled;
  toggle.onchange=()=>{worldView.simplify=!toggle.checked;};
  const trafficLabel=document.createElement('label');
  trafficLabel.style.display='block';
  trafficLabel.innerHTML='<input type="checkbox"> תנועה ורמזורים מדומים';
  const useTraffic=trafficLabel.querySelector('input');
  useTraffic.checked=sim.traffic.enabled;
  useTraffic.onchange=()=>{sim.traffic.enabled=useTraffic.checked;};
  displayPrefs.append(trafficLabel);
  document.querySelector('[data-pane="help"]').prepend(displayPrefs);
  ride=installRide(displayPrefs,sim,cams,worldView,bank,drive);
  G.ready = true;
}
// השיידרים של כל מה שיש בעולם — גם מה שעוד לא נראה (נוסעים בתחנות, פנים האוטובוס, הנהג) וגם בשביל המראות (ציור לטקסטורה,
// בלי מיפוי טונים — שיידר אחר). בלי זה הם נבנו ברגע המעבר למבט נהג או פקח, והמסך נתקע עד חצי דקה בטלפון
async function warmShaders() {
  if (!renderer.compileAsync) return;
  // אוטובוס לדוגמה מכל סוג (עם תא הנהג, הנהג, המושבים והשלטים). באמת יוצרים אותם רק כשקו יוצא לדרך
  const fakes = [], line = { def: { number: '0' }, color: '#888888', stops: [] };
  try { Object.keys(TYPES).forEach((t, i) => { const id = '__warm' + i; buses.make({ id, type: t, line }); fakes.push(id); }); } catch (e) { console.warn('warm bus', e); }
  // הולך אחד מכל דגם (עם שלד — שיידר אחר מהממתינים בתחנה), שמחכה במאגר להולך הראשון של הדגם
  try { people.pools.forEach((q, vi) => { if (q.length) return; const w = people.makeWalker(vi); w.obj.visible = false; q.push(w); }); } catch (e) { console.warn('warm walkers', e); }
  const rt = new THREE.WebGLRenderTarget(4, 4); rt.texture.colorSpace = THREE.SRGBColorSpace;
  const jobs = [];
  try {
    jobs.push(renderer.compileAsync(scene, camera));
    const prev = renderer.getRenderTarget(); renderer.setRenderTarget(rt); jobs.push(renderer.compileAsync(scene, camera)); renderer.setRenderTarget(prev);
  } catch (e) { console.warn('warmShaders', e); }
  for (const id of fakes) { const v = buses.map.get(id); if (v) { buses.group.remove(v.obj); buses.map.delete(id); } }
  await Promise.race([Promise.all(jobs).catch(() => { }), new Promise(r => setTimeout(r, 8000))]);
  rt.dispose();
}

// ---------- תחנות: הסככה, העמוד והשלטים (js/stops.js), וסיכה (שגדלה כשמתרחקים, כדי שיהיה קל להקיש)
let pins, stopView, pinBase = [],baseDemand;
const extraStops=[];
const PIN_COL = new THREE.Color(0x0ea5e9), PIN_SEL = new THREE.Color(0xf59e0b), PIN_ON = new THREE.Color(0x0369a1), PIN_USED = new THREE.Color(0x38bdf8);
function buildStops() {
  const n = city.stops.length;
  stopView = new StopLayer(scene, city.stops.slice(), s => people.stopFrame(s));
  const pinGeo = new THREE.SphereGeometry(1, 14, 10);
  pins = new THREE.InstancedMesh(pinGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
  pins.name = 'stop-pins'; pins.renderOrder = 5;
  city.stops.forEach((s, i) => {
    const f = people.stopFrame(s);
    clearPlatform(worldView,city,f);
    const p = new THREE.Vector3(f.px, 0.12, -f.py);
    s.world = p; pinBase[i] = p;
    pins.setColorAt(i, PIN_COL);
  });
  scene.add(pins);
  G.stopView = stopView;
}
function stopIndex(s) { return city.stops.indexOf(s); }
function updatePins() {
  const d = camera.position.distanceTo(controls.target);
  const k = THREE.MathUtils.clamp(d / 220, planning ? 0.5 : 0.2, 7) * (planning ? 1.35 : 1);
  const used = new Set(); for (const L of lines) if (L.visible) for (const s of L.stops) used.add(s);
  const sel = new Set(planning ? planning.stops : []), cur = planning?.selStop;
  const m = new THREE.Matrix4(), v = new THREE.Vector3();
  city.stops.forEach((s, i) => {
    v.copy(pinBase[i]); v.y = 4.3 + k * 1.6;
    const r = (s === cur ? 1.6 : sel.has(s) || s === selectedStop ? 1.25 : 1) * k * 0.9;
    m.makeScale(r, r, r).setPosition(v); pins.setMatrixAt(i, m);
    pins.setColorAt(i, s === cur ? PIN_ON : sel.has(s) ? PIN_SEL : s === selectedStop ? PIN_ON : used.has(s) ? PIN_USED : PIN_COL);
  });
  pins.instanceMatrix.needsUpdate = true; pins.instanceColor.needsUpdate = true;
}
function stopScreen(id) {
  const s = stopsById.get(id); const i = stopIndex(s);
  const m = new THREE.Matrix4(); pins.getMatrixAt(i, m);
  const v = new THREE.Vector3().setFromMatrixPosition(m).project(camera);
  const r = canvas.getBoundingClientRect();
  return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, vis: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 };
}
function busScreen() {
  const b = pickBus(); if (!b) return null; const o = buses.objectOf(b); if (!o) return null;
  const v = o.position.clone().project(camera), r = canvas.getBoundingClientRect();
  return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
}
function pickStop(cx, cy) {
  const r = canvas.getBoundingClientRect(), m = new THREE.Matrix4(), v = new THREE.Vector3();
  let best = null, bd = isTouch ? 30 : 22;
  city.stops.forEach((s, i) => {
    pins.getMatrixAt(i, m); v.setFromMatrixPosition(m).project(camera);
    if (v.z > 1) return;
    const x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height;
    const d = Math.hypot(x - cx, y - cy);
    if (d < bd) { bd = d; best = s; }
  });
  return best;
}

// ---------- הקשה על המפה (להבדיל מגרירה)
let down = null;
canvas.addEventListener('pointerdown', e => { if (e.isPrimary) down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', e => {
  if (!down || !e.isPrimary) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null;
  if (moved > 8 || dt > 600) return;
  if (cams?.current === 'driver' || fp?.on || sw) return;        // במבט נהג / פקח הקשה על המסך היא על התא או על הנוסעים
  // אוטובוס ממש מתחת לאצבע — הכרטיס שלו (גם כשמישהו עולה או יורד לידו); אחרת קודם נוסע, ואז אוטובוס קרוב
  const bp = planning ? null : busPick(e.clientX, e.clientY);
  if (bp && bp.d < 18 && busCardAt(e.clientX, e.clientY, bp)) return;
  if (!planning && paxCardAt(e.clientX, e.clientY)) return;
  if (!planning && busCardAt(e.clientX, e.clientY, bp)) return;
  if (dview.on && !planning) {        // במפת הביקוש: הקשה על שכונה מציגה לאן נוסעים ממנה; הקשה במקום ריק מחזירה לכל העיר
    const z = pickZone(e.clientX, e.clientY);
    if (z != null || dview.focus != null) { dview.tapT = performance.now(); focusZone(z === dview.focus ? null : z); return; }
  }
  if (planning && buildMode) { buildStopAt(e.clientX, e.clientY); return; }
  const s = labelledStop(e.clientX,e.clientY)||pickStop(e.clientX, e.clientY);
  if (s) return tapStop(s);
  if(planning&&!planning.standalone){
    const hit=planHit(e.clientX,e.clientY);
    if(hit)chooseLeg(hit.at,false,hit);
  }
});
// ---------- הקמת תחנה: בזמן תכנון מסלול, "הקמת תחנה" ואז הקשה על הרחוב
let buildMode = false, pendingStop = null;
function setBuildMode(on) {
  buildMode = !!on; const b = $('#planBuild'); if (!b) return;
  b.setAttribute('aria-pressed', String(buildMode)); b.classList.toggle('on', buildMode);
  b.textContent = buildMode ? 'הקישו על הרחוב…' : '＋ הקמת תחנה';
}
const revEdgeOf = (() => { let M = null; return e => {
  if (!M) { M = new Map(); for (let i = 0; i < graph.E; i++) { const [a, b] = graph.edge(i); M.set(a + ',' + b, i); } }
  const [a, b] = graph.edge(e); return M.get(b + ',' + a);
}; })();
function streetName(x, y) {
  const near = [];
  for (const r of city.roads) {
    if (!r.name || r.cls === 'f') continue; let bd = Infinity;
    for (let i = 1; i < r.pts.length; i++) { const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2)); bd = Math.min(bd, Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y)); }
    if (bd < 200) near.push([bd, r.name]);
  }
  near.sort((a, b) => a[0] - b[0]);
  // הרחוב עצמו (גם כביש ראשי בלי שם בנתוני המפה): הרחוב עם שם הכי קרוב, עד 200 מ'; ואם אין — ליד התחנה הקרובה
  const first = near[0]?.[1];
  let nm;
  if (first) { const second = near[0][0] < 80 ? near.find(n => n[1] !== first && n[0] < 70)?.[1] : null; nm = second ? `${first}/${second}` : first; }
  else { let bs = null, bd = Infinity; for (const s of city.stops) { const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; bs = s; } } nm = bs ? `ליד ${bs.name}` : 'תחנה חדשה'; }
  if (city.stops.some(s => s.name === nm)) nm += " ב'";
  return nm.slice(0, 40);
}
function buildStopAt(cx, cy, point=null) {
  const r = canvas.getBoundingClientRect(), ray = new THREE.Raycaster(), hit = new THREE.Vector3();
  if(point)hit.set(point.x,0,-point.y);
  else {
    ray.setFromCamera(new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
    if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return;
  }
  const x = hit.x, y = -hit.z, ne = graph.nearEdge(x, y);
  if (!ne) { planError('הקישו על רחוב שאוטובוס יכול לנסוע בו.'); return; }
  const [px, py] = graph.stopPointXY(ne);
  if (Math.hypot(px - x, py - y) > 20) { planError('הקישו על הכביש עצמו, במקום שבו תעמוד התחנה.'); return; }
  const rev = revEdgeOf(ne.e);
  const cands = [{ e: ne.e, t: ne.t }]; if (rev != null) cands.push({ e: rev, t: 1 - ne.t });
  cands.forEach((c, i) => { c.id = 'tmp' + c.e + '_' + c.t + '_' + i; [c.x, c.y] = graph.stopPointXY(c); });
  // הכיוון: בקו שכבר יש בו תחנות — מה שמוסיף הכי מעט אורך; בקו ריק — הצד שבו הקישו (תחנה עומדת מימין לכיוון הנסיעה)
  const P = planning.stops; let pick = null, at = P.length;
  if (P.length) {
    let bd = Infinity;
    const fixed=planning.at??null;
    for (const c of cands) for (let i = 0; i <= P.length; i++) {
      if(fixed!==null&&i!==fixed)continue;
      const a = P[i - 1], b = P[i], add = (a ? segLen(a, c) : 0) + (b ? segLen(c, b) : 0) - (a && b ? segLen(a, b) : 0);
      if (add < bd) { bd = add; pick = c; at = i; }
    }
    if (!pick || !isFinite(bd)) { planError(NO_ROUTE); return; }
  } else pick = ne.s === 1 || rev == null ? cands[0] : cands[1];
  const close = city.stops.find(s => Math.hypot(s.x - pick.x, s.y - pick.y) < 50 && people.stopFrame(s).tx * people.stopFrame(pick).tx + people.stopFrame(s).ty * people.stopFrame(pick).ty > 0.5);
  if (close) { planError(`יש כבר תחנה קרובה מאוד באותו כיוון: ${close.name}. אפשר להוסיף אותה לקו.`); return; }
  const f = people.stopFrame(pick), kind = f.shelter ? 'shelter' : 'pole', price = career.creative ? 0 : STOP_PRICE[kind];
  if(f.free<1.25)return planError('אין די מקום על המדרכה. בחרו נקודה אחרת ברחוב.');
  $('#planErr').hidden=true;
  showStopChoices({...pick,name:streetName(pick.x,pick.y),kind,price,at});
}
function beginStop(){
  if(planning)return;
  startPlanning();
  planning.standalone=true;
  $('#plan').classList.add('standalone');guide.collapse();guide.update();
  $('#planDone').hidden=$('#planUndo').hidden=$('#planBuild').hidden=true;
  $('#planTxt').textContent='תחנה חדשה · הקישו על הכביש בצד הנסיעה הרצוי';
  setBuildMode(true);
}
function showStopChoices(p,existing=false){
  pendingStop=p;
  $('#stopAsk h2').textContent=existing?'הוספת קווים לתחנה':'תחנה חדשה';
  $('#stopNameRow').hidden=existing;
  $('#stopName').value=p.name;
  $('#stopError').hidden=true;
  $('#stopAskTxt').textContent=existing?p.name:
    (p.kind==='shelter'?'סככה עם ספסל':'עמוד בלבד')+' · '+(p.price?money(p.price):'חינם')+
    (planning?.standalone?'': ' · '+(planning.stops.length?slotText(planning.stops,p.at):'תחנה ראשונה בקו'));
  const list=$('#stopChoices');list.replaceChildren();
  const choose=existing||planning?.standalone;
  $('#stopRoutes').hidden=!choose;
  p.choices=[];
  if(choose){
    const rows=lines.filter(L=>!L.retired&&L.stops.length>=2&&!(L.roadwork?.base.stops||L.stops).some(s=>s.id===p.id)).map(L=>{
      const [x,y]=L.poly.at(L.poly.project(p.x,p.y));
      return {L,dist:Math.hypot(x-p.x,y-p.y)};
    }).sort((a,b)=>a.dist-b.dist);
    for(const {L,dist} of rows){
      const row=document.createElement('div'),label=document.createElement('label'),box=document.createElement('input'),slot=document.createElement('select');
      box.type='checkbox';
      label.append(box,'קו '+L.def.number+' · לכיוון '+L.stops.at(-1).name+' · '+Math.round(dist)+' מ׳');
      slot.hidden=true;slot.setAttribute('aria-label','מיקום בקו '+L.def.number);
      box.onchange=()=>{slot.hidden=!box.checked;if(box.checked&&!slot.length)positionOptions(slot,L.stops,insertionIndex(L,p));};
      row.append(label,slot);list.append(row);p.choices.push({L,box,slot});
    }
    if(!rows.length)list.textContent=lines.length?'אין קווים נוספים לבחירה':'עדיין אין קווים בעיר';
  }
  const ok=$('#stopAskOk');ok.disabled=!!p.price&&bank.money<p.price;
  ok.textContent=ok.disabled?'אין מספיק כסף':existing?'שמירת הקווים':'הקמת תחנה';
  $('#stopAsk').hidden=false;
}
function rebuildDemand(){
  const dj=structuredClone(baseDemand), ids=city.stops.filter(s=>s.custom).map(s=>s.id);
  if(ids.length)splitDemand(dj,city.stops,ids);
  neighbourhoods(city.buildings,city.stops,dj,bank.mode==='easy');
  Object.assign(demand,new Demand(dj,city.stops));sim.net.invalidate();flowCache.clear();
  Object.assign(coverage,new Coverage(demand,city));dlayer.zones=demand.zones;
  homes=null;
}
function installStop(stop){
  city.stops.push(stop);stopsById.set(stop.id,stop);
  rebuildDemand();resetResidents(false);
  sim.stopStats.set(stop.id,{board:0,alight:0,left:0,gaveUp:0,xfer:0});

  const f=people.stopFrame(stop);
  clearPlatform(worldView,city,f);
  extraStops.push(new StopLayer(scene,[stop],s=>people.stopFrame(s)));
  stop.world=new THREE.Vector3(f.px,.12,-f.py);pinBase.push(stop.world);
  const old=pins;
  pins=new THREE.InstancedMesh(old.geometry,old.material,city.stops.length);
  pins.name=old.name;pins.visible=old.visible;pins.renderOrder=old.renderOrder;
  scene.remove(old);old.dispose();scene.add(pins);updatePins();
}
function confirmBuildStop(){
  const p=pendingStop;if(!p)return;
  const fail=msg=>{const e=$('#stopError');e.textContent=msg;e.hidden=false;};
  if(p.price&&bank.money<p.price)return fail('אין מספיק כסף להקמת התחנה');
  const name=$('#stopName').value.trim()||p.name;
  const stop=p.existing||{id:'u'+Date.now().toString(36),code:'',name,x:p.x,y:p.y,e:p.e,t:p.t,kind:p.kind,w:0,custom:true};
  const lookup=new Map(stopsById);lookup.set(stop.id,stop);
  const changes=[];
  for(const {L,box,slot} of p.choices){
    if(!box.checked)continue;
    if(!lines.includes(L))return fail('הקו השתנה. פתחו שוב את בחירת הקווים.');
    const ids=(L.roadwork?.base.stops||L.stops).map(s=>s.id);ids.splice(Number(slot.value),0,stop.id);
    const neo=new Line({...L.def,stopIds:ids},graph,lookup);
    if(neo.error!==undefined)return fail('קו '+L.def.number+' לא יכול להגיע לתחנה בכיוון הזה. בחרו מיקום אחר במסלול או בטלו את הסימון.');
    changes.push({L,neo});
  }
  let draft;
  if(planning&&!planning.standalone){
    draft=planning.stops.slice();draft.splice(p.at,0,stop);
    if(computeRoute(graph,draft).error!==undefined)return fail(NO_ROUTE);
  }
  if(!p.existing){
    const list=loadCustomStops();list.push({...stop});
    if(!saveCustomStops(list))return fail('השמירה בדפדפן נכשלה. לא בוצע חיוב.');
    installStop(stop);
    if(p.price)bank.spend('buy',p.price);
    career.payStops([stop.id]);
  }
  for(const {L,neo} of changes)replaceRoute(L,neo);
  if(changes.length){saveLines(lineDefs);renderLines();}
  bank.save(sim.time);pendingStop=null;$('#stopAsk').hidden=true;setBuildMode(false);
  if(draft){planning.selStop=stop;tryStops(draft);}
  else {if(planning?.standalone)cancelPlanning();selectedStop=stop;renderStop();updatePins();}
  toast((p.existing?'עודכנה התחנה ':'הוקמה התחנה ')+stop.name+(changes.length?' · קווים שנוספו '+changes.length:''));
}
function replaceRoute(old,neo){
  const d=old.def;d.stopIds=neo.def.stopIds;neo.def=d;neo.visible=old.visible;
  sim.retire(old,neo);lines[lines.indexOf(old)]=neo;
  scene.remove(lineGroups.get(d.id));
  const g=routeMesh(neo.poly,d.color,neo.stops.map(s=>[s.world.x,-s.world.z]));g.visible=neo.visible;
  g.userData.path=neo.poly;lineGroups.set(d.id,g);scene.add(g);
  if(selectedLine===old)selectedLine=neo;
}
function resumePlan(R) {
  const L = R.edit != null ? lines.find(l => l.id === R.edit) : null;
  if (L) editRoute(L); else startPlanning();
  if (!planning) return;
  if (R.color) planning.color = R.color;
  const st = (R.stops || []).map(id => stopsById.get(id)).filter(Boolean);
  if (st.length > 1) { if (!tryStops(st)) { planning.stops = st; updatePlan(); } } else { planning.stops = st; updatePlan(); }
  toast(`התחנה "${R.name || ''}" הוקמה ונוספה למסלול`);
}
function pickZone(cx, cy) { return dlayer.pick(cx, cy, camera, canvas.getBoundingClientRect(), isTouch ? 30 : 22); }
function tapStop(s) {
  if (!s) return;
  if (planning) return planning.standalone?null:planAdd(s);
  selectedStop = s; showTab('stop'); renderStop(); openPanel();
}

// ---------- תכנון קו
// Route selection lives only in the draft. A plain pan, search or tap on
// a segment never changes stop order or charges the player.
let guide;
function clearGuideTarget(){
  planning.at=null;planning.point=null;planning.focusStop=null;planning.nearby=[];
  setBuildMode(false);
}
function chooseLeg(at,zoom=false,point=null){
  if(!planning||planning.standalone)return;
  clearGuideTarget();
  planning.at=at;planning.point=point;planning.selStop=null;
  const P=planning.stops;
  const pts=at&&at<P.length?legPoints(planning.route,at):[];
  if(pts.length){
    const known=new Set(P);
    planning.nearby=alongLeg(pts,city.stops.filter(s=>!known.has(s)),s=>people.stopFrame(s),point);
    guide.clearSearch();
  }
  $('#planErr').hidden=true;
  drawPlan(planning.route);updatePlan();
  if(!zoom||at==null)return;
  if(pts.length)focusPlan(pts);
  else focusPlanStop(P[at?P.length-1:0]);
}
function focusPlan(pts){
  if(!pts.length)return;
  camAnim=null;
  fitPoints(pts,52,8,true);
}
function focusPlanStop(s){
  const x=s.world.x,y=-s.world.z;
  focusPlan([[x-47,y-36],[x+47,y+36]]);
}
function guideLocate(s,i){
  if(!planning)return;
  setBuildMode(false);
  if(i>=0&&planning.edit){
    clearGuideTarget();
    planning.selStop=s;
  }else planning.selStop=null;
  planning.focusStop=s;
  $('#planErr').hidden=true;
  drawPlan(planning.route);updatePlan();
  focusPlanStop(s);
}
function guideOverview(){
  if(planning?.stops.length)focusPlan(planning.route?.poly?.pts||planning.stops.map(s=>[s.x,s.y]));
}
function planHit(cx,cy){
  const r=canvas.getBoundingClientRect(),ray=new THREE.Raycaster(),hit=new THREE.Vector3();
  ray.setFromCamera(new THREE.Vector2(2*(cx-r.left)/r.width-1,1-2*(cy-r.top)/r.height),camera);
  if(!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-.2),hit))return;
  const mpp=2*hit.distanceTo(camera.position)*Math.tan(camera.fov*Math.PI/360)/r.height;
  return segmentAt(planning.route,hit.x,-hit.z,Math.min(38,1.1+mpp*(isTouch?15:10)));
}
function planUndo(){
  const prev=planning?.history?.pop();
  if(!prev)return;
  planning.selStop=null;clearGuideTarget();guide.clearSearch();
  planning.stops=prev;
  $('#planErr').hidden=true;
  drawPlan(prev.length?computeRoute(graph,prev):null);updatePlan();
}
function discardDraftMesh(){
  if(!planning?.group)return;
  scene.remove(planning.group);
  planning.group.traverse(o=>{
    if(o.isMesh)o.geometry.dispose();
    o.material?.dispose();
  });
  planning.group=null;
}
function prepareDraft(){
  if(cams.current!=='free')cams.set('free');
  if(dview.on)setDemandView(false);
  if(covLayer.visible)setCoverView(false);
  planning.history=[];
  planning.panelMin=$('#panel').classList.contains('min');
  planning.hiddenRoutes=[];
  for(const g of lineGroups.values())if(g.visible){g.visible=false;planning.hiddenRoutes.push(g);}
  document.body.classList.add('planning');
  $('#plan').classList.remove('standalone');
  $('#planUndo').hidden=false;
  $('#planBuild').hidden=false;
  $('#planDone').hidden=false;
  $('#guideLabels').replaceChildren();guide.begin();
}
function endDraft(){
  discardDraftMesh();
  for(const g of planning.hiddenRoutes||[])g.visible=true;
  $('#panel').classList.toggle('min',!!planning.panelMin);
  $('#guideLabels').replaceChildren();
  $('#guideSearch').blur();
  setBuildMode(false);
}
function refreshGuideLabels(){
  const root=$('#guideLabels');root.replaceChildren();
  planning.tags=[];
  const P=planning.stops,at=planning.at,focus=planning.focusStop||planning.selStop;
  const seen=new Set();
  function label(s,i,priority){
    if(!s||seen.has(s))return;
    seen.add(s);
    const el=document.createElement('div'),n=document.createElement('b'),name=document.createElement('span');
    el.className='guide-tag'+(priority?' focus':'');
    n.textContent=i>=0?String(i+1):'•';name.textContent=s.name;
    el.append(n,name);root.append(el);
    planning.tags.push({el,s,priority,name});
  }
  label(focus,P.indexOf(focus),true);
  if(at!=null){label(P[at-1],at-1,true);label(P[at],at,true);}
  for(const s of (planning.nearby||[]).slice(0,6))label(s,-1,false);
  P.forEach((s,i)=>label(s,i,false));
  if(planning.point){
    const el=document.createElement('div');el.className='guide-pin';el.textContent='＋';
    root.append(el);planning.tags.unshift({el,point:planning.point,priority:true});
  }
}
const guideV=new THREE.Vector3();
function placeGuideLabels(){
  if(!planning?.tags?.length)return;
  camera.updateMatrixWorld();
  const near=camera.position.distanceTo(controls.target)<870,used=[];
  const box=$('#plan').getBoundingClientRect(),side=box.width<innerWidth*.6;
  const right=side?box.left-4:innerWidth-4,bottom=side?innerHeight-4:box.top-4;
  for(const item of planning.tags){
    const {el,s,point,priority,name}=item;
    if(point)guideV.set(point.x,.3,-point.y);
    else guideV.set(s.world.x,5.2,s.world.z);
    guideV.project(camera);
    const x=Math.round((guideV.x+1)*innerWidth/2),y=Math.round((1-guideV.y)*innerHeight/2);
    let full=!!name&&(priority||near),w=full?164:30;
    if(guideV.z>1||guideV.z< -1||x<0||x>right||y<0||y>bottom){el.hidden=true;continue;}
    let left=Math.max(3,Math.min(right-w,x-w/2));
    let top=Math.min(bottom-32,Math.max(3,y-15));
    const collides=()=>used.some(o=>Math.abs(o.top-top)<34&&o.left<left+w+3&&left<o.right+3);
    if(full&&collides()&&!priority){full=false;w=30;left=Math.max(3,Math.min(right-w,x-w/2));}
    if(priority&&collides())top+=top>=40?-36:36;
    if(collides()){el.hidden=true;continue;}
    used.push({left,right:left+w,top});
    if(name)name.hidden=!full;
    el.hidden=false;
    el.style.transform='translate('+left+'px,'+top+'px)';
    item.rect={left,top,w};
  }
}
function labelledStop(x,y){
  return planning?.tags?.find(({s,el,rect:r})=>s&&!el.hidden&&r&&x>=r.left&&x<=r.left+r.w&&y>=r.top&&y<=r.top+30)?.s;
}

function startPlanning() {
  if (planning) return;
  setBuildMode(false);
  planning = { stops: [], color: COLORS[lineDefs.length % COLORS.length], group: null };
  selectedStop = null;
  prepareDraft();
  $('#planTxt').innerHTML = 'קו חדש <span id="planCount" class="pill">0 תחנות</span>';
  $('#planDone').textContent = 'המשך'; $('#planUndo').hidden = false; $('#planInfo').hidden = true; $('#planSel').hidden = true;
  $('#plan').hidden = false; $('#planErr').hidden = true; updatePlan();

}
// ---------- הכיוון ההפוך של קו: תחנות GTFS הן לכיוון נסיעה אחד, אז לכל תחנה מחפשים את התחנה שמולה —
// הקרובה ביותר (עד 150 מ') שהאוטובוס עובר בה בכיוון ההפוך. תחנה בלי תחנה מולה — מדלגים עליה, חוץ מהמסוף
// (אז נשארת אותה תחנה). קטע שאין אליו דרך (פרסה) — מורידים את התחנה שבאמצע
function oppositeStop(s) {
  const f = people.stopFrame(s); let best = null, bd = 150;
  for (const c of city.stops) {
    if (c === s) continue;
    const g = people.stopFrame(c), d = Math.hypot(c.x - s.x, c.y - s.y);
    if (d < bd && f.tx * g.tx + f.ty * g.ty < -0.5) { bd = d; best = c; }
  }
  return best;
}
function reverseStops(L) {
  const src = [...(L.roadwork?.base.stops||L.stops)].reverse(), n = src.length;
  let out = [];
  src.forEach((s, i) => { const c = oppositeStop(s) || ((i === 0 || i === n - 1) ? s : null); if (c && out[out.length - 1] !== c) out.push(c); });
  for (let guard = 0; out.length >= 2 && guard < 40; guard++) {
    const r = computeRoute(graph, out); if (r.error === undefined) return out;
    const k = r.error;
    out.splice(k < out.length - 1 ? k : k - 1 > 0 ? k - 1 : k, 1);
  }
  return out.length >= 2 && computeRoute(graph, out).error === undefined ? out : null;
}
// פותח תכנון של הקו בכיוון ההפוך, כבר עם התחנות, כדי שהשחקן יראה את המסלול לפני שהוא מאשר.
// "המשך" פותח את טופס הקו עם אותו מספר, השם הפוך, ואותם שעות, תדירות, סוג רכב וקנייה/ליסינג
function startReverse(L) {
  if (planning || !L) return;
  const stops = reverseStops(L);
  if (!stops) { toast('לא מצאתי מסלול בכיוון ההפוך — אפשר לתכנן אותו ידנית'); return; }
  startPlanning();
  planning.stops = stops; planning.color = L.color; planning.rev = L;
  $('#planTxt').innerHTML = `<b>קו ${esc(L.def.number)} — כיוון הפוך</b> <span id="planCount" class="pill"></span>`;
  drawPlan(computeRoute(graph, stops)); updatePlan();
  const pts = stops.map(s => s.world); if (pts.length) fitPoints(pts.map(p => [p.x, -p.z]));
  return stops;
}
const NO_ROUTE = 'אין דרך להגיע לתחנה הזו בלי פרסה באמצע הרחוב — אוטובוס מסתובב רק בכיכר או בצומת גדולה. נסו תחנה בצד השני של הרחוב או תחנה אחרת.';
function planAdd(s) {
  const P=planning.stops;
  if(planning.at!=null&&!P.includes(s)){
    const at=planning.at,next=P.slice();next.splice(at,0,s);
    if(tryStops(next))toast('נוספה כתחנה '+(at+1)+' · '+s.name);
    return;
  }
  if(planning.edit)return routeTap(s);
  if(P.at(-1)===s)return;
  tryStops([...P,s]);
}
function drawPlan(r) {
  discardDraftMesh();
  planning.route=r;
  if(r&&planning.stops.length){
    planning.group=routeMesh(r.poly,planning.color);
    if(planning.at>0&&planning.at<planning.stops.length){
      const pts=legPoints(r,planning.at);
      if(pts.length){
        const edge=routeMesh(new Polyline(pts),'#ffca37');
        edge.position.y=.04;
        edge.children[0].renderOrder=3;
        planning.group.add(edge);
      }
    }
    scene.add(planning.group);
  }
  refreshGuideLabels();
}
function planError(t) { const e = $('#planErr'); e.hidden = false; e.textContent = t; }
function updatePlan() {
  if(planning.standalone)return;
  guide.update();
  const n = planning.stops.length;
  if (planning.edit) return updateRouteEdit();
  $('#planCount').textContent = n === 1 ? 'תחנה אחת' : `${n} תחנות`;
  $('#planDone').disabled = n < 2;
}
function cancelPlanning() {
  if (!planning) return;
  endDraft();
  pendingStop=null;$('#stopAsk').hidden=true;
  if (planning.edit) { const g = lineGroups.get(planning.edit.id); if (g) g.visible = planning.edit.visible; }
  planning = null; form = null; $('#plan').hidden = true; $('#lineForm').hidden = true;
  document.body.classList.remove('planning');
}

// ---------- עריכת מסלול של קו קיים: הסרה, הוספה (במקום הכי קצר) והזזה של תחנות; שמירה בונה את הקו מחדש באותו מקום
function editRoute(L) {
  if (planning || !L) return;
  setBuildMode(false);
  planning = { stops: [...(L.roadwork?.base.stops||L.stops)], color: L.color, group: null, edit: L, selStop: null, segs: new Map() };
  selectedStop = null;
  const g = lineGroups.get(L.id); if (g) g.visible = false;
  prepareDraft();
  $('#planTxt').innerHTML = `<b>מסלול קו ${esc(L.def.number)}</b>`;
  $('#planDone').textContent = 'שמירה';
  $('#plan').hidden = false; $('#planErr').hidden = true; $('#planInfo').hidden = false;
  drawPlan(computeRoute(graph, planning.stops)); updatePlan();
}
// אורך מסלול בין שתי תחנות (במטמון — ההוספה בודקת כל מקום אפשרי)
function segLen(a, b) {
  const key = a.id + '>' + b.id, M = planning.segs || (planning.segs = new Map());
  if (M.has(key)) return M.get(key);
  const r = graph.route(a, b); let len = Infinity;
  if (r) { len = 0; for (let i = 1; i < r.length; i++) len += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); }
  M.set(key, len); return len;
}
function tryStops(next) {
  const r = computeRoute(graph, next);
  if (r.error !== undefined) { planError(NO_ROUTE); return false; }
  $('#planErr').hidden = true;
  planning.history.push(planning.stops.slice());
  if(planning.history.length>80)planning.history.shift();
  clearGuideTarget();guide.clearSearch();
  const added=next.find(s=>!planning.stops.includes(s));
  if(added){planning.focusStop=added;planning.selStop=planning.edit?added:null;}
  planning.stops = next; drawPlan(r); updatePlan(); return true;
}
function routeTap(s) {
  const P = planning.stops;
  if (P.includes(s)) { clearGuideTarget();planning.selStop = planning.selStop === s ? null : s; $('#planErr').hidden = true; drawPlan(computeRoute(graph, P)); updatePlan(); return; }
  // תחנה חדשה: המקום שמוסיף הכי מעט אורך (גם לפני הראשונה או אחרי האחרונה)
  let best = -1, bd = Infinity;
  for (let i = 0; i <= P.length; i++) {
    const a = P[i - 1], b = P[i];
    const add = (a ? segLen(a, s) : 0) + (b ? segLen(s, b) : 0) - (a && b ? segLen(a, b) : 0);
    if (add < bd) { bd = add; best = i; }
  }
  if (best < 0 || !isFinite(bd)) { planError(NO_ROUTE); return; }
  const next = [...P.slice(0, best), s, ...P.slice(best)];
  planning.selStop = s;
  if (tryStops(next)) toast(`נוספה כתחנה ${best + 1}`); else planning.selStop = null;
}
// a: 'del' | 'up' (מקום מוקדם יותר) | 'down'
function routeAction(a, sid) {
  if (!planning?.edit) return;
  const s = sid ? stopsById.get(sid) : planning.selStop, P = planning.stops, i = P.indexOf(s);
  if (i < 0) return;
  if (a === 'del') {
    if (P.length <= 2) { planError('בקו צריכות להיות לפחות 2 תחנות.'); return; }
    planning.selStop = null;
    if (!tryStops(P.filter((_, k) => k !== i))) planning.selStop = s;
  } else {
    const j = a === 'up' ? i - 1 : i + 1; if (j < 0 || j >= P.length) return;
    const next = [...P]; [next[i], next[j]] = [next[j], next[i]];
    tryStops(next);
  }
}
function updateRouteEdit() {
  const L = planning.edit, P = planning.stops, r = computeRoute(graph, P);
  const tmp = { poly: r.poly, stops: P, profile: speedProfile(r.poly, r.stopS), def: { headway: L.def.headway } };
  const need = vehiclesNeeded(tmp), have = L.def.fleet || 0, cyc = Math.round(lineCycle(tmp).total / 60);
  const km = (r.poly.length / 1000).toFixed(1), was = (L.poly.length / 1000).toFixed(1);
  $('#planInfo').innerHTML = `${P.length} תחנות · ${km} ק"מ${km !== was ? ` <span class="lmeta">(היה ${was})</span>` : ''} · סיבוב ${cyc} דק' · ` +
    (need > have ? `<b class="bad">צריך ${need} רכבים, יש ${have}</b>` : `<span class="good">${have} רכבים מספיקים</span>`);
  const sel = $('#planSel'), s = planning.selStop, i = P.indexOf(s);
  sel.hidden = i < 0;
  if (i >= 0) sel.innerHTML = `<span class="sname"><b>${i + 1}.</b> ${esc(s.name)}</span>
    <button data-r="del" class="del">הסרה מהקו</button>${i > 0 ? `<button data-r="up">למקום ${i}</button>` : ''}${i < P.length - 1 ? `<button data-r="down">למקום ${i + 2}</button>` : ''}`;
  const same = P.length === L.stops.length && P.every((x, k) => x === (L.roadwork?.base.stops||L.stops)[k]);
  $('#planDone').disabled = same;
}
function saveRouteEdit() {
  const old = planning.edit, P = planning.stops;
  if (P.length < 2 || computeRoute(graph, P).error !== undefined) return;
  // קריירה: תחנות שנוספו ועוד לא שירתו אף קו — ₪500 כל אחת
  const sf = career.stopFee(P.map(s => s.id));
  if (sf.fee && bank.money < sf.fee) { planError(`אין מספיק כסף ל-${sf.n} התחנות החדשות (${money(sf.fee)}).`); return; }
  if (sf.fee) { bank.spend('buy', sf.fee); career.payStops(sf.ids); toast(`${sf.n} תחנות חדשות: ${money(sf.fee)}`); }
  endDraft();
  planning = null; $('#plan').hidden = true; document.body.classList.remove('planning');
  const d = old.def;
  const neo=new Line({...d,stopIds:P.map(s=>s.id)},graph,stopsById);
  if(neo.error!==undefined)return;
  replaceRoute(old,neo);
  saveLines(lineDefs); renderLines(); openPanel(); showTab('lines');
  const busy = old.buses.filter(b => b.state === 'drive' || b.state === 'dwell').length;
  toast(`המסלול של קו ${d.number} עודכן${busy ? ' — האוטובוסים שבדרך מסיימים את המסלול הקודם' : ''}`);
  return neo;
}
function finishPlanning() {
  if (planning?.edit) return saveRouteEdit();
  if (!planning || planning.stops.length < 2) return;
  const used = new Set(lineDefs.map(d => d.number));
  let num = 1; while (used.has(String(num))) num++;
  $('#fNum').value = num;
  const a = planning.stops[0].name, b = planning.stops[planning.stops.length - 1].name;
  $('#fName').value = `${a} — ${b}`.slice(0, 40);
  $('#fHead').value = '10'; setHoursForm(DEFAULT_HOURS);
  const R = planning.rev?.def;
  if (R) {      // הכיוון ההפוך: אותו מספר, השם הפוך, ואותם שעות ותדירות
    $('#fNum').value = R.number;
    const parts = (R.name || '').split(' — ');
    if (parts.length === 2) $('#fName').value = `${parts[1]} — ${parts[0]}`.slice(0, 40);
    if ([...$('#fHead').options].some(o => +o.value === R.headway)) $('#fHead').value = String(R.headway);
    setHoursForm(hoursOf(R));
  }
  renderSwatches(planning.color);
  // קו זמני רק כדי לחשב זמן סיבוב וכמה רכבים צריך
  const r = computeRoute(graph, planning.stops);
  const tmp = { poly: r.poly, stops: planning.stops, profile: speedProfile(r.poly, r.stopS), def: { headway: 10 } };
  form = { line: null, tmp, type: R ? typeOf(R) : 'std', lease: R && modeOf(bank).lease ? isLease(R) : false, n: 0, touched: false };
  advForm(false);
  $('#fTitle').textContent = 'פרטי הקו';
  $('#fSave').textContent = 'שמירה והפעלה';
  $('#fColors').hidden = false;
  $('#fRev').hidden = !!planning.rev;
  renderForm();
  $('#lineForm').hidden = false;
  if (!isTouch) $('#fNum').focus();
}
// ---------- טופס הקו: סוג רכב, כמה רכבים, ומה זה עולה
let form = null;
function formHeadway() { return +$('#fHead').value || 10; }
function formNeed() { return vehiclesNeeded(form.line || form.tmp, formHeadway()); }
function formCost() {
  const d = form.line?.def;
  const c = fleetChange(d && { type: typeOf(d), n: d.fleet || 0, lease: isLease(d) }, { type: form.type, n: form.n, lease: form.lease });
  // קריירה: תחנה שעוד לא שירתה אף קו — ₪500 בפעם הראשונה
  const sf = form.line ? { n: 0, fee: 0, ids: [] } : career.stopFee(form.tmp.stops.map(s => s.id));
  if(form.used && !form.lease) c.buy=Math.round(c.buy*.8);
  c.fee = sf.fee; c.feeN = sf.n; c.feeIds = sf.ids;
  return c;
}
// ליסינג: אין תשלום מראש, אבל חברה בחובות לא מקבלת רכבים חדשים. במצב יצירתי — אין הגבלה
const formBlocked = ({ buy, sell, added, fee = 0 }) => career.creative ? false : buy + fee > 0 ? bank.money - buy - fee + sell < 0 : added > 0 && bank.money + sell < 0;
function renderForm() {
  if(!$('#usedFleet')){
    const label=document.createElement('label');
    label.innerHTML='<input type="checkbox" id="usedFleet"> קנייה מיד שנייה בהנחה של 20%';
    $('#fTypes').after(label);
    $('#usedFleet').onchange=e=>{form.used=e.target.checked;form.touched=true;renderFormCost();};
  }
  $('#usedFleet').checked=!!form.used && !form.lease;
  $('#usedFleet').disabled=form.lease;
  const box = $('#fTypes'); box.innerHTML = '';
  for (const id of TYPE_ORDER) {
    const T = TYPES[id];
    const b = document.createElement('button'); b.type = 'button'; b.dataset.type = id;
    b.className = 'vtype' + (id === form.type ? ' on' : ''); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', id === form.type);
    const locked = !career.unlocked(id) && !(form.line && typeOf(form.line.def) === id);
    const at = STAGES.findIndex(S => S.unlock.includes(id));
    b.innerHTML = `<b>${T.name}</b><span>${T.cap} מקומות${T.seated ? ' ישיבה' : ''}</span><span class="vp">${locked ? `נפתח אחרי שלב ${at + 1}` : form.lease ? `${money(T.lease)} ליום` : money(T.price)}</span>`;
    if (locked) { b.disabled = true; b.classList.add('locked'); }
    b.onclick = () => { if (locked) return; form.type = id; renderForm(); };
    box.appendChild(b);
  }
  // הסבר קצר לסוג שנבחר (בין-עירוני)
  const hint = TYPES[form.type]?.hint; if (hint) { const h = document.createElement('p'); h.className = 'vhint'; h.textContent = hint; box.appendChild(h); }
  $('#fMode').querySelectorAll('button').forEach(b => { const on = (b.dataset.m === 'lease') === form.lease; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  renderFormCost();
}
// הכמות, המחיר ו"בקופה אחרי" — גם כל כמה רגעים בזמן שהטופס פתוח (הכסף בקופה משתנה בזמן המשחק: כשיש מספיק — אפשר לשמור)
function renderFormCost() {
  const need = formNeed();
  if (!form.touched && !form.line) form.n = form.lease ? need : Math.max(0, Math.min(need, Math.floor(bank.money / TYPES[form.type].price)));
  $('#fN').textContent = form.n;
  $('#fMinus').disabled = form.n <= 0;
  const T = TYPES[form.type];
  const cyc = Math.round(lineCycle(form.line || form.tmp).total / 60);
  $('#fNeed').innerHTML = form.n >= need ? `מספיק לכל ${formHeadway()} דק'` : `<span class="bad">צריך ${need} לכל ${formHeadway()} דק'</span>`;
  const c = formCost(), { buy, sell, leaseDay, fee } = c, after = bank.money - buy - fee + sell, blocked = formBlocked(c);
  const parts = [];
  if (buy) parts.push(`קנייה <b>${money(buy)}</b>`);
  if (fee) parts.push(`${c.feeN} תחנות חדשות <b>${money(fee)}</b>`);
  if (sell) parts.push(`מכירה <b class="good">+${money(sell)}</b>`);
  if (leaseDay) parts.push(`ליסינג <b>${money(leaseDay)} ליום</b>`);
  parts.push(`בקופה אחרי: <b class="${after < 0 ? 'bad' : ''}">${money(after)}</b>`);
  const err = !blocked ? '' : buy > 0 ? `<div class="bad">אין מספיק כסף. הורידו רכבים${modeOf(bank).lease ? ', בחרו רכב זול יותר או ליסינג' : ' או בחרו רכב זול יותר'}.</div>`
    : `<div class="bad">החברה בחובות — אי אפשר לקחת עוד רכבים.</div>`;
  const zero = form.n === 0 ? `<div class="bad">בלי רכבים משלו הקו יפעל רק אם יש רכבים פנויים במאגר.</div>` : '';
  const [ha, hb] = formHours(), badH = hb <= ha;
  const hrs = badH ? `<div class="bad">שעת הסיום צריכה להיות אחרי שעת ההתחלה.</div>` : '';
  $('#fCost').innerHTML = `<div>${parts.join(' · ')}</div>
    <div class="fsub">הרכבים נכנסים למאגר המשותף, והסידור משבץ אותם גם בקווים אחרים. סיבוב (הלוך, חזרה ריקה והפסקה) בערך ${cyc} דק'. ${T.cap * form.n ? `נסיעה: ₪${T.km} לק"מ ו-₪${T.hour} לשעת נהג. סבסוד: ₪${+subsidyKm(bank).toFixed(1)} לכל ק"מ בקו.` : ''}</div>${err}${zero}${hrs}`;
  $('#fSave').disabled = $('#fRev').disabled = blocked || badH;
  form.m0 = Math.round(bank.money);
}
// עריכת קו קיים: תדירות, סוג רכב וכמה רכבים (המסלול נשאר)
function openEdit(L) {
  if (planning) return;
  form = { line: L, type: typeOf(L.def), lease: isLease(L.def), n: L.def.fleet || 0, touched: true };
  advForm(false);
  $('#fNum').value = L.def.number; $('#fName').value = L.def.name || ''; $('#fHead').value = String(L.def.headway); setHoursForm(hoursOf(L.def));
  $('#fTitle').textContent = `קו ${L.def.number}: רכבים ותדירות`;
  $('#fSave').textContent = 'שמירה';
  $('#fColors').hidden = true; $('#fRev').hidden = true;
  renderForm();
  $('#lineForm').hidden = false;
}
// שעות פעילות: כל חצי שעה. הסיום אחרי ההתחלה (בלי קווי לילה שעוברים את חצות)
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
// טווח שעות משמאל לימין גם בתוך משפט בעברית (בלי זה הדפדפן הופך את הסדר: 24:00–05:00)
const span = (a, b) => `\u2066${hm(a)}–${hm(b)}\u2069`;
function setHoursForm([a, b]) {
  const opt = (from, to, v) => { let h = ''; for (let m = from; m <= to; m += 30) h += `<option value="${m}"${m === v ? ' selected' : ''}>${hm(m)}</option>`; return h; };
  $('#fFrom').innerHTML = opt(0, 1410, a); $('#fTo').innerHTML = opt(30, 1440, b);
}
const formHours = () => [+$('#fFrom').value, +$('#fTo').value];
function renderSwatches(cur) {
  const box = $('#fColors'); box.innerHTML = '';
  for (const c of COLORS) {
    const b = document.createElement('button'); b.type = 'button'; b.style.background = c; b.setAttribute('aria-label', 'צבע ' + c);
    b.className = c === cur ? 'on' : ''; b.onclick = () => { planning.color = c; renderSwatches(c); drawPlan(computeRoute(graph, planning.stops)); };
    box.appendChild(b);
  }
}
// o (לבדיקות): { vtype, fleet, headway } במקום מה שבטופס
// קו חדש שכמעט זהה לקו קיים — באותו כיוון, או בכיוון ההפוך (בדרך כלל בתחנות שמעבר לרחוב, לכן לפי מרחק ולא לפי מזהה):
// כל תחנה מותאמת לתחנה הקרובה של הקו הקיים (עד 120 מ', או באותו שם). הפוך — ההתחלה ליד הסוף שלו והסוף ליד ההתחלה,
// ולפחות 70% מהתחנות בסדר הפוך. אותו כיוון — ההתחלה והסוף ליד שלו, ולפחות 70% מהתחנות (של שניהם) באותו סדר. רק אזהרה
function similarLine(stops, skipRev) {
  const n = stops.length; if (n < 2) return null;
  const dist = (a, b) => Math.hypot(a.world.x - b.world.x, a.world.z - b.world.z);
  const near = (a, b, r) => a === b || dist(a, b) <= r || (a.name && a.name === b.name);
  const seq = (js, cmp) => { const best = []; for (const j of js) { if (j < 0) continue; let k = 0; while (k < best.length && cmp(best[k], j)) k++; best[k] = j; } return best.length; };   // הרצף הארוך ביותר (עולה / יורד)
  for (const L of lines) {
    if (L.retired || L.stops.length < 2) continue;
    const S = L.stops, m = S.length;
    const js = stops.map(a => { let bj = -1, bd = Infinity; S.forEach((b, j) => { const d = a === b || (a.name && a.name === b.name) ? 0 : dist(a, b); if (d <= 120 && d < bd) { bd = d; bj = j; } }); return bj; });
    if (L !== skipRev && near(stops[0], S[m - 1], 250) && near(stops[n - 1], S[0], 250) && seq(js, (x, j) => x > j) >= 0.7 * n) return { L, rev: true };
    const inc = seq(js, (x, j) => x < j);
    if (near(stops[0], S[0], 250) && near(stops[n - 1], S[m - 1], 250) && inc >= 0.7 * n && inc >= 0.7 * m) return { L, rev: false };
  }
  return null;
}
// אישור כללי: כותרת, טקסט, כפתור לביצוע וכפתור ביטול
function askConfirm(title, body, okText, onOk) {
  $('#confirmTitle').textContent = title; $('#confirmBody').textContent = body; $('#confirmOk').textContent = okText;
  $('#confirmOk').onclick = () => { $('#confirmAsk').hidden = true; onOk(); };
  $('#confirmNo').onclick = () => { $('#confirmAsk').hidden = true; };
  $('#confirmAsk').hidden = false;
}
function saveLineFromForm(o = {}) {
  if (!form) return;
  // שמירה מהטופס של קו חדש: אם יש כבר קו כמעט זהה (או בכיוון ההפוך) — שואלים קודם
  if (o.check && !form.line && planning) {
    const hit = similarLine(planning.stops, planning.rev);
    if (hit) {
      const D = hit.L, from = D.stops[0].name, to = D.stops[D.stops.length - 1].name;
      askConfirm('קו דומה כבר קיים', hit.rev ? `יש כבר קו בכיוון ההפוך: קו ${D.def.number} (מ-${from} ל-${to}). ליצור בכל זאת?` : `יש כבר קו כמעט זהה באותו כיוון: קו ${D.def.number} (מ-${from} ל-${to}). ליצור בכל זאת?`,
        'צור בכל זאת', () => { const L = saveLineFromForm({ ...o, check: false }); if (L) o.then?.(L); });
      return;
    }
  }
  if (o.vtype) form.type = o.vtype;
  if (o.lease != null) form.lease = !!o.lease;
  if (o.fleet != null) form.n = o.fleet;
  if (o.headway) $('#fHead').value = String(o.headway);
  if (o.hours) setHoursForm(o.hours);
  const hours = formHours();
  const cost = formCost(), { buy, sell, fee } = cost;
  if (formBlocked(cost)) { toast('אין מספיק כסף'); return; }
  if (fee) { bank.spend('buy', fee); }
  career.payStops(cost.feeIds || []);
  if (hours[1] <= hours[0]) { toast('שעת הסיום צריכה להיות אחרי שעת ההתחלה'); return; }
  const number = ($('#fNum').value || '1').trim().slice(0, 3), name = ($('#fName').value || '').trim().slice(0, 40);
  if (buy) bank.spend('buy', buy);
  if (sell) bank.refund(sell);
  if (form.line) {
    const L = form.line, d = L.def, hw = formHeadway();
    if(typeOf(d)!==form.type) delete L.battery;
    if (typeOf(d) !== form.type || isLease(d) !== form.lease) L.returning = [];      // הרכבים הישנים נמכרו / הוחזרו
    d.number = number; d.name = name; d.vtype = form.type; d.fleet = form.n; d.hours = hours;
    if (form.lease) d.lease = true; else delete d.lease;
    sim.net.invalidate();
    if (hw !== d.headway) {
      d.headway = hw;
      const last = L.dispatches[L.dispatches.length - 1];
      L.nextDispatch = last != null ? Math.max(sim.time, Math.min(L.nextDispatch, last + hw * 60)) : sim.time;
    }
    form = null; $('#lineForm').hidden = true;
    saveLines(lineDefs); autoHire(); bank.save(sim.time);
    renderLines(); renderMoney();
    toast(`קו ${d.number}: ${d.fleet} × ${TYPES[d.vtype].name}${d.lease ? ' בליסינג' : ''}, כל ${d.headway} דק', ${span(hours[0], hours[1])}`);
    return L;
  }
  const def = {
    id: 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), number, name, color: planning.color,
    headway: formHeadway(), stopIds: planning.stops.map(s => s.id), vtype: form.type, fleet: form.n, hours,
  };
  if (form.lease) def.lease = true;
  cancelPlanning();
  lineDefs.push(def); saveLines(lineDefs); bank.save(sim.time);
  const L = addLine(def, true);
  autoHire(); sim.roster.dirty = true; bank.save(sim.time);
  selectedLine = L; renderLines(); renderMoney(); showTab('lines'); openPanel();
  toast(!def.fleet && sim.roster.serves(L) ? `קו ${def.number} יצא לדרך ברכבים פנויים מהמאגר המשותף, כל ${def.headway} דק'` : def.fleet ? `קו ${def.number} יצא לדרך — ${def.fleet} × ${TYPES[def.vtype].name}${def.lease ? ' בליסינג' : ''}, כל ${def.headway} דק'` : `קו ${def.number} נשמר בלי רכבים — הוסיפו רכבים כדי שיפעל`);
  return L;
}

function addLine(def, fresh) {
  const L = new Line(def, graph, stopsById);
  if (L.error !== undefined) { console.warn('line route failed', def); return null; }
  sim.addLine(L); lines.push(L);
  if (sim.onBay) sim.layPath(L);
  const g = routeMesh(L.poly, def.color, L.stops.map(s => [s.world.x, -s.world.z]));
  if (dview.on || labelsFar) g.children.forEach(c => { if (c.isSprite) c.visible = false; });
  g.userData.path=L.poly;lineGroups.set(def.id, g); scene.add(g);
  return L;
}
// מפרצי החניה ומקומות החניה בחניונים (world.js, bayMesh) — רשת אחת, נבנית מחדש כשנוסף מפרץ או חניון
let bayM = null;
function drawBays() {
  if (bayM) { scene.remove(bayM); bayM.geometry.dispose(); }
  const st = new Map(), drive = []; for (const lot of sim.lots || []) for (const p of lot.plans.values()) if (p) { for (const s of p.stalls) st.set(s.key, s.c); drive.push(...p.drive); }
  bayM = bayMesh(graph.bays || [], [...st.values()], drive); scene.add(bayM);
  const tg = scene.getObjectByName('trees'); if (tg?.userData.hide) for (const B of graph.bays || []) for (const i of B.trees || []) tg.userData.hide(i);
}
function removeLine(L, refund = true) {
  const got = refund ? fleetValue(L.def) : 0;
  if (got) { bank.refund(got); bank.save(sim.time); toast(`קו ${L.def.number} נמחק. ${L.def.fleet} הרכבים שלו נמכרו ב-${money(got)}`); }
  else if (refund && L.def.fleet && isLease(L.def)) toast(`קו ${L.def.number} נמחק. ${L.def.fleet} הרכבים בליסינג הוחזרו`);
  sim.removeLine(L); lines = lines.filter(x => x !== L);
  for (const K of sim.lines) if (K.retired && sim.current(K) === L) K.buses = [];
  scene.remove(lineGroups.get(L.id)); lineGroups.delete(L.id);
  lineDefs = lineDefs.filter(d => d.id !== L.id); saveLines(lineDefs);
  L.buses = []; sim.roster.dirty = true;
  if (selectedLine === L) selectedLine = null;
  renderLines(); renderMoney();
}

// ---------- מבט נהג (cameras.js): תצוגה קטנה — מספר הקו, התחנה הבאה, כמה נוסעים — וכפתור יציאה
let driverBus = null, drvRoute = null;
function onDriver(on, bus) {
  driverBus = on ? bus : null;
  people.cabPassengers=null;
  document.body.classList.toggle('driving', on);
  $('#drvHud').hidden = !on;
  if (on) { cancelPlanning(); $('#panel').classList.add('min'); placeDriverHud(); updateDriverHud(); const o = buses.objectOf(bus); if (o) { drive.attach(bus, o);  } }
  else drive.detach();
  plannerLayers(!on && bank.role !== 'inspector');
}
// שכבות של המתכנן: הקווים הצבועים על הכביש, הסיכות של התחנות, השלטים מעל האוטובוסים, הביקוש והכיסוי —
// במבט נהג ובתפקיד הפקח מוסתרות (כביש רגיל)
function plannerLayers(show) {
  for (const L of lines) { const g = lineGroups.get(L.id); if (g) g.visible = show && L.visible !== false; }
  if (pins) pins.visible = show; buses.hideLabels = !show || dview.on;
  if (!show && dview.on) setDemandView(false); if (!show && covLayer.visible) setCoverView(false);
}
// התצוגה למעלה, מתחת לסרגל (בתחתית רואים את לוח השעונים)
function placeDriverHud() {
  const r = document.querySelector('.bar')?.getBoundingClientRect(), top = Math.round((r?.bottom || 60) + 8);
  $('#drvHud').style.top = `${top}px`;
  $('#drvCtl').style.setProperty('--dc-top', `${top + ($('#drvHud').offsetHeight || 52) + 6}px`);
}
addEventListener('resize', () => { if (driverBus) placeDriverHud(); });
// מד ההתקרבות לתחנה (נהג שנוהג בעצמו): מ-60 מ' לפני התחנה. הסמן הלבן הוא האוטובוס, והאזור הירוק — המקום שבו עוצרים
// (DRIVE.before לפני התחנה עד DRIVE.past אחריה). בתוך האזור: "עצרו כאן", ואחרי שעוצרים — פותחים דלת
function stopGauge() {
  const el = $('#stopG'), b = drive?.on ? drive.bus : null;
  const L = b?.line, d = b && b.state === 'drive' && b.ctl?.hands ? L.stopS[b.next] - b.s : null;
  if (d == null || d > 60 || d < -DRIVE.past - 5) { if (!el.hidden) el.hidden = true; return; }
  el.hidden = false;
  const inZ = d <= DRIVE.before && d >= -DRIVE.past, past = d < -DRIVE.past;
  el.classList.toggle('in', inZ); el.classList.toggle('past', past);
  const t = past ? 'עברתם את התחנה' : inZ ? (b.v < 0.05 ? 'עצרתם בתחנה ✓ פתחו דלת' : 'עצרו כאן') : `תחנה בעוד ${Math.round(d - DRIVE.before)} מ'`;
  if ($('#stopGTxt').textContent !== t) $('#stopGTxt').textContent = t;
  $('#stopGBus').style.left = `${THREE.MathUtils.clamp((60 - d) / 68, 0, 1) * 100}%`;
}
function updateDriverHud() {
  const b = driverBus; if (!b) return;
  const L = b.line, at = b.state === 'dwell' && b.ph === 'xchg', S = L.stops[Math.min(L.stops.length - 1, b.next)];
  const n = b.pax.filter(p => !p.role).length;
  const num = $('#dhNum'); num.textContent = L.def.number; num.style.background = L.color;
  // בנסיעה, קרוב לתחנה — כמה מטרים נשארו (לעצירה מדויקת)
  const left = b.state === 'drive' ? L.stopS[b.next] - b.s : null, far = left != null && left < 300 ? ` בעוד ${Math.max(0, Math.round(left))} מ'` : '';
  const detour=L.roadwork, prefix=detour?.alt&&S===detour.alt?'תחנה חלופית · ':detour?.changed.includes(b.next-1)?'מעקף · ':'';
  const nx = S ? `${at ? 'בתחנה' : 'הבאה'}${far}: ${S.name}` : 'נוסע למסוף';
  if ($('#dhNext').textContent !== prefix+nx) $('#dhNext').textContent = prefix+nx;
  $('#dhPax').textContent = `${n} נוסעים · ${Math.round((b.v || 0) * 3.6)} קמ"ש`;
  const X = exchangeText(b), xe = $('#dhX');
  if (!X) xe.hidden = true; else { xe.hidden = false; if (xe.textContent !== X.t) xe.textContent = X.t; xe.className = `dc-x ${X.k}`; }
  (drvRoute || (drvRoute = routeStrip($('#drvRoute'), graph))).update(b);
  if (shift?.on) { const st = shift.short(); $('#dhDutyTxt').textContent = st; $('#dhSkip').hidden = !/הפסקה/.test(st); }
}
// בתחנה: כמה עוד יורדים ועולים, ומתי סיימו — כדי שהנהג יידע מתי לסגור דלתות ולצאת
function exchangeText(b) {
  if (b.state !== 'dwell' || !b.ctl?.drv) return null;
  const L = b.line, k = b.next, last = k === L.stops.length - 1;
  const off = b.pax.filter(p => p.to === k || (last && !(p.wrap && b.goOn))).length;
  const full = b.pax.length - off >= b.cap, on = last || b.express ? 0 : (L.queues[k]?.length || 0);
  const walk = b.walking || 0, fOpen = (b.dF ?? 0) >= 1, anyOpen = fOpen || (b.dM ?? 0) >= 1;
  if(b.walkround)return {k:'wait',t:'סיור במעבר · גררו כדי להסתכל לצדדים'};
  if(b.access?.stops&&b.access.t===b.access.limit)return {k:'wait',t:'ממתין לפעולה שלכם'};
  if (b.access) {
    const phase=assistPhase(b.access.t,b.access.exit,b.type);
    const status={
      approach:'הנהג בדרך לדלת האחורית',
      unfold:'הנהג פותח את המשטח בידית',
      clear:'הנהג מפנה את הפתח',
      cross:b.access.exit?'נוסע בכיסא גלגלים יורד':'נוסע בכיסא גלגלים עולה',
      fold:'הנהג מקפל את המשטח',
      enter:'הנהג ניגש לעמדת הנגישות',
      buckle:'הנהג חוגר את הנוסע',
      unbuckle:'הנהג משחרר את החגורה',
      return:'הנהג חוזר לתא הנהג'
    };
    return { k:'wait', t:status[phase]+' · יש להמתין' };
  }
  const needsRear = b.chair && (b.chair.to === k || last);
  const queuedChair = hasBay(b.type) && !full && on && L.queues[k].some(p => p.wheelchair);
  if ((needsRear || (!b.chair && queuedChair)) && !(b.dM >= 1))
    return { k:'wait', t:'כיסא גלגלים · פתחו את הדלת האחורית' };
  if (queuedChair && b.chair && !off && !walk && L.queues[k].every(p=>p.wheelchair))
    return { k:'done', t:'המקום לכיסא גלגלים תפוס · אפשר לצאת' };
  if (queuedChair && !b.chair && b.dM >= 1 && !off && (walk || L.queues[k][0].wheelchair || !fOpen))
    return { k:'wait', t:'ממתינים לפינוי המעבר לכיסא גלגלים' };
  const cnt = [off ? `יורדים ${off}` : '', on ? `${full ? 'ממתינים' : 'עולים'} ${on}` : ''].filter(Boolean).join(' · ');
  if (off && !anyOpen) return { k: 'wait', t: `${cnt} — פתחו דלת` };
  if (on && !full && !fOpen) return { k: 'wait', t: `${cnt} — פתחו את הדלת הקדמית` };
  if ((off || (on && !full) || walk) && anyOpen) return { k: 'wait', t: cnt ? `${cnt}…` : 'נוסעים בדרך לדלת…' };
  if (anyOpen) return { k: 'done', t: full && on ? '✓ האוטובוס מלא — סגרו דלתות וצאו' : '✓ כולם עלו וירדו — סגרו דלתות וצאו' };
  return b.opened || (!off && !on) ? { k: 'done', t: last ? '✓ סוף הקו' : '✓ אפשר לצאת' } : null;
}
function pickBus(after) {
  const all = lines.flatMap(L => L.buses.filter(b => b.state === 'drive' || b.state === 'dwell'));
  const pref = selectedLine ? all.filter(b => b.line === selectedLine) : [];
  const list = pref.length ? pref : all;
  if (!list.length) return null;
  const i = after ? list.indexOf(after) : -1;
  return list[(i + 1) % list.length];
}

// ---------- ממשק
function bindUI() {
  $('#newLine').onclick = startPlanning;$('#newStop').onclick=beginStop;
  guide=stopGuide({getPlan:()=>planning,getStops:()=>city.stops,
    locate:guideLocate,choose:chooseLeg,overview:guideOverview,
    add:s=>{planAdd(s);if(planning.stops.includes(s))focusPlanStop(s);},
    buildHere:()=>{if(planning?.point)buildStopAt(null,null,planning.point);}
  });
  $('#planUndo').onclick=planUndo;
  $('#planCancel').onclick = cancelPlanning;
  $('#planBuild').onclick = () => {
    if(planning?.point)chooseLeg(planning.at);
    if(innerWidth<=660)guide.collapse();
    setBuildMode(!buildMode);
  };
  Object.assign(G, { plan: () => planning, startPlanning, tapStop, buildStopAt, stops: () => city.stops, money: () => bank.money });   // לבדיקות
  $('#stopAskOk').onclick = confirmBuildStop;
  $('#stopAskNo').onclick = () => { pendingStop = null; $('#stopAsk').hidden = true; };
  $('#planDone').onclick = finishPlanning;
  $('#planSel').onclick = e => { const a = e.target.closest('button')?.dataset.r; if (a) routeAction(a); };
  $('#dlClose').onclick = () => setDemandView(false);
  $('#dlChips').onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.h === 'now') dview.now = true; else { dview.now = false; dview.hour = +b.dataset.h; }
    refreshDemandView(true); };
  $('#dlHour').oninput = e => { dview.now = false; dview.hour = +e.target.value; refreshDemandView(true); };
  // הלחיצה ה"מדומה" שאחרי מגע במפה עלולה ליפול על הכרטיס שהופיע עכשיו באותו מקום — מתעלמים ממנה
  $('#dlFocus').addEventListener('click', e => {
    if (performance.now() - (dview.tapT || 0) < 450) return;
    const d = e.target.closest('[data-dir]'); if (d) { dview.dir = d.dataset.dir; dview.dirUser = true; dview.fit = true; refreshDemandView(true); return; }
    const z = e.target.closest('[data-zone]');
    if (z) { focusZone(z.dataset.zone === '' ? null : +z.dataset.zone); }
  });
  $('#demandBody').onclick = e => { if (e.target.closest('#dShow')) setDemandView(!dview.on, null, true); };
  $('#fBack').onclick = () => { $('#lineForm').hidden = true; if (form?.line) form = null; };
  $('#fAdvBtn').onclick = () => advForm(!$('#lineFormCard').classList.contains('showadv'));
  $('#fMode').onclick = e => { const m = e.target.closest('button')?.dataset.m; if (!m || !form) return; form.lease = m === 'lease'; renderForm(); };
  $('#fMinus').onclick = () => { form.n = Math.max(0, form.n - 1); form.touched = true; renderForm(); };
  $('#fPlus').onclick = () => { form.n = Math.min(40, form.n + 1); form.touched = true; renderForm(); };
  $('#fHead').onchange = () => { if (form) renderForm(); };
  $('#fFrom').onchange = $('#fTo').onchange = () => { if (form) renderForm(); };
  $('#money').onclick = () => { showTab('money'); openPanel(); };
  $('#dayClose').onclick = () => { $('#daySum').hidden = true; };
  $('#stopPane').addEventListener('click', e => { if (e.target.closest('[data-close]')) closeLook(selectedStop);if(e.target.closest('[data-stop-lines]')&&selectedStop&&!planning)showStopChoices({...selectedStop,existing:selectedStop},true); });
  canvas.addEventListener('pointerdown', () => { if (camAnim?.minD != null) { controls.minDistance = camAnim.minD; camera.near = camAnim.near; camera.updateProjectionMatrix(); } camAnim = null; });
  canvas.addEventListener('wheel', () => { if (camAnim?.minD != null) controls.minDistance = camAnim.minD; camAnim = null; }, { passive: true });
  bindReset();
  $('#lineFormCard').onsubmit = e => { e.preventDefault(); saveLineFromForm({ check: true }); };
  // קו חדש: שומרים אותו, ומיד פותחים את הכיוון ההפוך לבדיקה (רק כשהשחקן מבקש)
  $('#fRev').onclick = () => { const then = L => { if (L && startReverse(L)) toast(`קו ${L.def.number} יצא לדרך. עכשיו הכיוון ההפוך: בדקו את המסלול ולחצו "המשך"`); }; then(saveLineFromForm({ check: true, then })); };
  $('#play').onclick = () => { night.manual(); setSpeed(sim.speed ? 0 : (G.lastSpeed || 5)); };
  document.querySelectorAll('#speeds button').forEach(b => b.onclick = () => { night.manual(); setSpeed(+b.dataset.s); });
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  $('#grip').onclick = () => $('#panel').classList.toggle('min');
  $('#creditsBtn').onclick = () => { $('#credits').hidden = false; };
  $('#creditsClose').onclick = () => { $('#credits').hidden = true; };
  addEventListener('keydown', e => {
    if (e.target.closest('input,select')) return;
    if (e.code === 'Space'&&!e.target.closest('button')) { e.preventDefault(); $('#play').click(); }
    if(e.key==='Escape'){
      if(!$('#stopAsk').hidden)$('#stopAskNo').click();
      else if(planning?.at!=null)chooseLeg(null);
      else cancelPlanning();
    }
  });
  if (params.has('fps')) $('#fps').hidden = false;
}
function setSpeed(s, auto = false) {
  if (s && !auto) G.lastSpeed = s;
  sim.speed = s;
  $('#play').textContent = s ? '❚❚' : '▶';
  document.querySelectorAll('#speeds button').forEach(b => b.classList.toggle('on', +b.dataset.s === s));
}
function showTab(t) {
  if (t === 'money') renderMoney();
  if (t === 'demand') renderDemand();
  if (t === 'missions') renderMissions();
  if (t === 'dispatch') renderDispatch(true);
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.dataset.pane === t));
}
function openPanel() { $('#panel').classList.remove('min'); }
function buildCamButtons() {
  const box = $('#cams'); box.innerHTML = '';
  for (const [id, m] of Object.entries(cams.modes)) {
    const b = document.createElement('button'); b.dataset.cam = id; b.textContent = m.label;
    if (!m.ready) { b.className = 'soon'; b.title = m.soon; b.onclick = () => toast(m.soon); }
    // בתפקיד הפקח "פקח" הוא המבט מהעיניים של הפקח — עולים לאוטובוס שעוקבים אחריו (applyRoleUI)
    // "פקח" כבר קיים כתפקיד (שלמה 12.12: הכפתור נראה כמו "בקרוב"): מחוץ לתפקיד הלחיצה פותחת את בחירת התפקיד
    if (id === 'inspector') { b.className = ''; b.onclick = () => bank.role === 'inspector' ? boardFP() : quickInspect(); }
    else if (m.ready) b.onclick = () => { if (id === 'follow' && cams.current === 'follow') cams.modes.follow.next(); else cams.set(id); };
    box.appendChild(b);
  }
  const sync = id => box.querySelectorAll('button').forEach(b => {
    b.classList.toggle('on', b.dataset.cam === id);
    if (b.dataset.cam === 'follow') b.textContent = id === 'follow' ? 'אוטובוס הבא ›' : cams.modes.follow.label;
  });
  const dm = document.createElement('button'); dm.id = 'demandBtn'; dm.className = 'dm'; dm.textContent = 'ביקוש';
  dm.title = 'מאיפה לאן רוצים לנסוע'; dm.onclick = () => setDemandView(!dview.on, null, true);
  box.prepend(dm);
  const cv = document.createElement('button'); cv.id = 'coverBtn'; cv.className = 'dm cv'; cv.textContent = 'כיסוי';
  cv.title = `מה שבטווח ${COVER_M} מ' הליכה מתחנה עם קו`; cv.onclick = () => setCoverView(!covLayer.visible);
  dm.after(cv);
  cams.onChange(sync); sync('free');
}

const fmtMin = s => s < 60 ? `${Math.round(s)} שנ'` : `${(s / 60).toFixed(1)} דק'`;
// הנסיעות של הקו היום לפי הסידור: הזמן הממוצע בין הנסיעות הרגילות שיצאו בשעתיים האחרונות (gap), האיחור הממוצע של
// שתי האחרונות (late, בשניות), וכמה נסיעות תגבור יצאו היום (ext — נסיעה נוספת של הסדרן, sched.js extra)
function lineRun(L) {
  const a = sim.roster.plan?.byLine.get(L.id) || [], t = sim.time, day0 = Math.floor(t / 86400) * 86400;
  const gone = a.filter(x => x.actual != null && x.actual >= day0 && x.actual <= t);
  const recent = gone.filter(x => !x.extra && x.actual > t - 7200).sort((p, q) => p.actual - q.actual), last = recent.slice(-2);
  return { gap: recent.length >= 2 ? (recent[recent.length - 1].actual - recent[0].actual) / (recent.length - 1) : null,
    late: last.length ? last.reduce((s, x) => s + Math.max(0, x.actual - x.dep), 0) / last.length : 0, ext: gone.filter(x => x.extra).length };
}
const fmtHw = s => s < 90 ? `${Math.round(s)} שנ'` : `${Math.round(s / 60)} דק'`;
const num = n => Math.round(n).toLocaleString('en-US');
function renderLines() {
  const box = $('#lineList'); box.innerHTML = '';
  $('#emptyLines').hidden = lines.length > 0;
  for (const L of lines) {
    const T = TYPES[typeOf(L.def)];
    const c = document.createElement('div'); c.className = 'lcard' + (L === selectedLine ? ' sel' : ''); c.dataset.line = L.id;
    c.innerHTML = `<div class="lhead"><span class="num" style="background:${L.color}">${esc(L.def.number)}</span>
      <div style="flex:1;min-width:0"><div class="lname">${esc(L.def.name || 'קו ' + L.def.number)}</div>
      <div class="lmeta">${esc(lineDistance(L))}</div></div></div>
      <div class="fleet"><div><b>${L.def.fleet || 0} × ${T.name}</b> <span class="lmeta">${T.cap} מקומות${isLease(L.def) ? ' · ליסינג' : ''}</span></div><div data-k="need" class="lmeta"></div></div>
      <div class="hw" data-k="hw"></div>
      <div class="dchart" data-k="chart"></div>
      <div class="stats">
        <div class="stat"><b data-k="board">0</b><span>עלו היום</span></div>
        <div class="stat"><b data-k="onboard">0</b><span>באוטובוסים</span></div>
        <div class="stat"><b data-k="waiting">0</b><span>ממתינים</span></div>
        <div class="stat" data-w="left"><b data-k="left">0</b><span>נשארו (מלא)</span></div>
        <div class="stat" data-w="gaveUp"><b data-k="gaveUp">0</b><span>ויתרו והלכו</span></div>
        <div class="stat"><b data-k="wait">—</b><span>המתנה ממוצעת</span></div>
        <div class="stat"><b data-k="load">—</b><span>תפוסה ממוצעת</span></div>
        <div class="stat adv"><b data-k="sat">—</b><span>שביעות רצון</span></div>
        <div class="stat"><b data-k="trips">0</b><span>נסיעות היום</span></div>
        <div class="stat"><b data-k="alight">0</b><span>ירדו היום</span></div>
      </div>
      <div class="lmoney" data-k="money"></div>
      <div class="lbtns"><button data-a="edit" class="primary">רכבים ותדירות</button><button data-a="route">מסלול</button><button data-a="rev">כיוון הפוך</button><button data-a="follow">מעקב</button><button data-a="vis">${L.visible ? 'הסתרה' : 'הצגה'}</button><button data-a="del" class="del">מחיקה</button></div>`;
    c.onclick = e => {
      const a = e.target.dataset?.a;
      selectedLine = L;
      if (a === 'edit') return openEdit(L);
      if (a === 'route') return editRoute(L);
      if (a === 'rev') return startReverse(L);
      if (a === 'follow') { cams.modes.follow.bus = pickBus(); cams.current === 'follow' ? cams.modes.follow.enter() : cams.set('follow'); }
      else if (a === 'vis') { L.visible = !L.visible; lineGroups.get(L.id).visible = L.visible; }
      else if (a === 'del') {
        // confirm() חסום בדף מוטמע — אישור בלחיצה שנייה על אותו כפתור
        if (e.target.classList.contains('sure')) return removeLine(L);
        e.target.classList.add('sure'); e.target.textContent = 'בטוח? לחצו שוב';
        setTimeout(() => { if (e.target.isConnected) { e.target.classList.remove('sure'); e.target.textContent = 'מחיקה'; } }, 4000);
        return;
      }
      renderLines();
    };
    box.appendChild(c);
  }
  updateStats();
}
function updateStats() {
  // גם כשהמשחק עצור: קו חדש או שינוי ברכבים ובנהגים — הסידור נבנה מחדש לפני שמציגים ביטולים
  if (sim.roster.plan && sim.roster.signature() !== sim.roster.sig) { sim.roster.dirty = true; sim.roster.ensure(); }
  for (const L of lines) {
    const c = document.querySelector(`.lcard[data-line="${L.id}"]`); if (!c) continue;
    const set = (k, v, html) => { const e = c.querySelector(`[data-k="${k}"]`); if (!e) return; if (html) { if (e.innerHTML !== v) e.innerHTML = v; } else if (e.textContent !== String(v)) e.textContent = v; };
    set('board', num(L.stats.board)); set('onboard', L.onboard); set('waiting', L.waiting); set('left', num(L.stats.left));
    set('gaveUp', num(L.stats.gaveUp)); set('trips', L.stats.trips); set('alight', num(L.stats.alight));
    c.querySelector('[data-w="left"]').classList.toggle('warn', L.stats.left > 0);
    c.querySelector('[data-w="gaveUp"]').classList.toggle('warn', L.stats.gaveUp > 0);
    set('wait', L.stats.waitN ? fmtMin(L.avgWait) : '—');
    set('load', L.stats.loadT > 60 ? Math.round(L.avgLoad * 100) + '%' : '—');
    set('sat', L.stats.satN ? Math.round(L.stats.satSum / L.stats.satN) : '—');
    const need = vehiclesNeeded(L), n = L.def.fleet || 0, onRoad = L.buses.filter(b => b.state === 'drive' || b.state === 'dwell').length;
    const free = Math.max(0, n - onRoad - L.returning.length);
    // ביטולים: מה שכבר בוטל היום, ובנפרד — נסיעות בהמשך היום שלא ייצאו (אין רכב או נהג פנוי בסידור), עם הסיבה
    const cx = sim.roster.managed(L) ? sim.roster.cancelSplit(sim.roster.plan?.byLine.get(L.id)) : null, whyTxt = w => Object.keys(w).join(' / ');
    if (sim.roster.managed(L)) set('need', `בדרך: ${onRoad} · מהמאגר המשותף${cx?.past ? ` · <span class="bad">${cx.past} נסיעות בוטלו היום</span>` : ''}${cx?.ahead ? ` · <span class="warnt">${cx.ahead} נסיעות לא ייצאו בהמשך היום — ${whyTxt(cx.whyAhead)}</span>` : ''}`, true);
    else set('need', `בדרך: ${onRoad} · חוזרים: ${L.returning.length} · במסוף: ${free}${n < need ? ` · <span class="bad">צריך ${need}</span>` : ''}`, true);
    const hw = L.def.headway, real = sim.realHeadway(L), [ha, hb] = hoursOf(L.def);
    const hrs = `<span class="lmeta">${span(ha, hb)}</span>${L.off ? ' <span class="offnow">לא פועל עכשיו</span>' : ''}<br>`;
    let t;
    if (!sim.inService(L)) t = `<span class="bad">${n ? 'אין רכב או נהג — הקו לא פועל' : 'אין רכבים — הקו לא פועל'}</span>`;
    else if (real == null) t = `מתוכנן כל ${hw} דק'`;
    else if (sim.roster.managed(L)) {
      // לפי הסידור: "בפועל" רק מהנסיעות הרגילות (בשעתיים האחרונות), ובנפרד — נסיעות תגבור של הסדרן ואיחורים.
      // אוטובוסים שיצאו צפוף רק בגלל איחור — לא "תדירות טובה יותר" אלא "יצאו צמודים"
      const R = lineRun(L), late = Math.round(R.late / 60);
      const bunch = R.gap != null && R.gap < hw * 60 * 0.8 && late >= 3;
      const freq = R.gap == null ? '' : bunch ? ` · <b class="warnt">יצאו צמודים אחרי איחור</b>`
        : ` · <b class="${R.gap > hw * 60 * 1.2 ? 'bad' : 'good'}">בפועל כל ${fmtHw(R.gap)}</b>`;
      const lt = late >= 3 && !bunch ? ` · <span class="warnt">איחור של ${late} דק'</span>` : '';
      const ext = R.ext ? ` · <span class="good">${R.ext === 1 ? 'יצאה נסיעת תגבור אחת' : `יצאו ${R.ext} נסיעות תגבור`}</span>` : '';
      t = `מתוכנן כל ${hw} דק'${freq}${lt}${ext}${L.short ? ' <span class="lmeta">(מחכה לרכב)</span>' : ''}`;
    } else {
      const bad = real > hw * 60 * 1.2;
      t = `מתוכנן כל ${hw} דק' · <b class="${bad ? 'bad' : 'good'}">בפועל כל ${fmtHw(real)}</b>${L.short ? ' <span class="lmeta">(מחכה לרכב)</span>' : ''}`;
    }
    set('hw', hrs + t, true);
    set('chart', lineChart(L), true);
    const m = bank.today.byLine[L.id] || { fares: 0, cost: 0 }, sub = m.subsidy || 0, prof = m.fares + sub - m.cost;
    set('money', `היום: כרטיסים ${money(m.fares)} · סבסוד ${money(sub)} · הוצאות ${money(m.cost)} · <b class="${prof < 0 ? 'bad' : 'good'}">${prof < 0 ? 'הפסד' : 'רווח'} ${money(Math.abs(prof))}</b>`, true);
  }
  if (selectedStop && $('[data-pane="stop"]').classList.contains('on')) renderStop();
  if ($('[data-pane="money"]').classList.contains('on')) renderMoney();
  if ($('[data-pane="demand"]').classList.contains('on')) renderDemand();
}
function updateMoneyChip() {
  const e = $('#money'), t = money(bank.money);
  const M = modeOf(bank), mb = $('#modeBadge'), mt = !M.stages ? M.label : bank.career ? `${M.label} · ${STAGES[bank.career.stage] ? `שלב ${bank.career.stage + 1}/${STAGES.length}` : 'כל השלבים ✓'}` : M.label;
  if (mb && mb.textContent !== mt) mb.textContent = mt;
  if (e.textContent !== t) e.textContent = t;
  e.classList.toggle('neg', Math.round(bank.money) < 0);      // אדום רק כשמוצג מינוס, לא ב-₪0 של שברי שקל
}
function dayRows(d) {
  const net = Bank.net(d), op = net + d.buy + (d.hire || 0) - d.sell;
  return `<table class="ledger">
    <tr><td>כרטיסים <span class="lmeta">${num(d.pax)} נוסעים × ₪${FARE}</span></td><td class="good">+${money(d.fares)}</td></tr>
    <tr><td>סבסוד ממשלתי לק"מ <span class="lmeta">₪${+subsidyKm(bank).toFixed(1)} לק"מ בקו</span></td><td class="good">+${money(d.subsidy || 0)}</td></tr>
    <tr><td>דלק, חשמל ותחזוקה</td><td>−${money(d.km)}</td></tr>
    <tr><td>שכר נהגים</td><td>−${money(d.drivers)}</td></tr>
    ${d.lease ? `<tr><td>ליסינג</td><td>−${money(d.lease)}</td></tr>` : ''}
    ${d.insp ? `<tr><td>פקחים</td><td>−${money(d.insp)}</td></tr>` : ''}
    ${d.fineIn ? `<tr><td>קנסות שגבו הפקחים <span class="lmeta">${num(d.caught || 0)} נתפסו</span></td><td class="good">+${money(d.fineIn)}</td></tr>` : ''}
    ${d.evaded ? `<tr><td class="lmeta">נסעו בלי לשלם (הכנסה שלא נכנסה)</td><td class="lmeta">${money(d.evaded)}</td></tr>` : ''}
    ${d.bonus ? `<tr><td>מענקים ובונוסים</td><td class="good">+${money(d.bonus)}</td></tr>` : ''}
    ${d.penalty ? `<tr><td>קנסות מהמשרד ורכב חלופי</td><td>−${money(d.penalty)}</td></tr>` : ''}
    ${d.buy || d.sell || d.hire ? `<tr class="sub"><td>רווח מהקווים</td><td class="${op < 0 ? 'bad' : 'good'}">${op < 0 ? '−' : '+'}${money(Math.abs(op))}</td></tr>` : ''}
    ${d.buy ? `<tr><td>קניית רכבים</td><td>−${money(d.buy)}</td></tr>` : ''}
    ${d.hire ? `<tr><td>גיוס נהגים</td><td>−${money(d.hire)}</td></tr>` : ''}
    ${d.sell ? `<tr><td>מכירת רכבים</td><td class="good">+${money(d.sell)}</td></tr>` : ''}
    <tr class="tot"><td>סה"כ</td><td class="${net < 0 ? 'bad' : 'good'}">${net < 0 ? '−' : '+'}${money(Math.abs(net))}</td></tr>
  </table>`;
}
function renderMoney() {
  if (!bank) return;
  updateMoneyChip();
  const M = modeOf(bank);
  const d = bank.today;
  const fleet = {}, leased = {};
  for (const L of lines) { const t = typeOf(L.def), o = isLease(L.def) ? leased : fleet; o[t] = (o[t] || 0) + (L.def.fleet || 0); }
  const fleetTxt = [...TYPE_ORDER.filter(t => fleet[t]).map(t => `${fleet[t]} × ${TYPES[t].name}`),
    ...TYPE_ORDER.filter(t => leased[t]).map(t => `${leased[t]} × ${TYPES[t].name} בליסינג`)].join(' · ') || 'אין עדיין רכבים';
  const perLine = lines.map(L => {
    const m = d.byLine[L.id] || { fares: 0, cost: 0, pax: 0 }, sub = m.subsidy || 0, p = m.fares + sub - m.cost;
    return `<tr><td><span class="num sm" style="background:${L.color}">${esc(L.def.number)}</span></td><td>${num(m.pax)}</td><td>${money(m.fares)}</td><td>${money(sub)}</td><td>${money(m.cost)}</td><td class="${p < 0 ? 'bad' : 'good'}">${p < 0 ? '−' : ''}${money(Math.abs(p))}</td></tr>`;
  }).join('');
  const prev = bank.history[bank.history.length - 1];
  const html = `<div class="bigmoney ${bank.money < 0 ? 'neg' : ''}"><span>בקופה</span><b>${money(bank.money)}</b>${bank.money < 0 ? '<small>החברה בחובות — אי אפשר לקנות רכבים</small>' : ''}</div>
    <h4>היום · יום ${d.day}</h4>${dayRows(d)}
    ${lines.length ? `<h4>לפי קו, היום <span class="lmeta">(בלי קניית רכבים)</span></h4>
    <table class="perline"><tr><th>קו</th><th>נוסעים</th><th>כרטיסים</th><th>סבסוד</th><th>הוצאות</th><th>רווח</th></tr>${perLine}${d.idle >= 1 ? `<tr><td colspan="4" class="lmeta">נהגים בהמתנה, כשהקו שלהם לא פועל</td><td>${money(d.idle)}</td><td class="bad">−${money(d.idle)}</td></tr>` : ''}</table>` : ''}
    ${M.evade && lines.length ? `<h4>התחמקות מתשלום לפי קו</h4><table class="perline"><tr><th>קו</th><th>ביקורות (3 ימים)</th><th>מתחמקים</th></tr>${lines.filter(L => !L.retired).map(L => { const h = bank.inspHist?.[L.def.id] || [0, 0, 0];
      return `<tr><td><span class="num sm" style="background:${L.color}">${esc(L.def.number)}</span></td><td>${h[0] + h[1] + h[2]}</td><td>${(sim.ops.evadeRate(L) * 100).toFixed(1)}%</td></tr>`; }).join('')}</table>
    <p class="hint">בקו שיש בו הרבה ביקורות, פחות נוסעים מעזים לנסוע בלי לשלם.</p>` : ''}
    <h4>הצי</h4><p class="lmeta big">${fleetTxt}</p>
    <h4>מחירון רכבים</h4>
    <table class="prices"><tr><th>סוג</th><th>מקומות</th><th>קנייה</th>${M.lease ? '<th>ליסינג ליום</th>' : ''}<th>לק"מ</th><th>לשעה</th></tr>
    ${TYPE_ORDER.map(t => { const T = TYPES[t]; return `<tr><td>${T.name}</td><td>${T.cap}</td><td>${money(T.price)}</td>${M.lease ? `<td>${money(T.lease)}</td>` : ''}<td>₪${T.km}</td><td>₪${T.hour}</td></tr>`; }).join('')}</table>
    <p class="hint">כל נוסע משלם ₪${FARE}, והמדינה משלמת ₪${+subsidyKm(bank).toFixed(1)} על כל ק"מ שאוטובוס נוסע בקו (לא על החזרה הריקה). מכירת רכב קנוי מחזירה ${Math.round(SELL_BACK * 100)}% מהמחיר.${M.lease ? ' רכב בליסינג משלמים עליו כל יום ומחזירים מתי שרוצים, בלי החזר.' : ''}</p>
    ${prev ? `<h4>אתמול · יום ${prev.day}</h4>${dayRows(prev)}` : ''}
    ${bank.cityNews?.length ? `<h4>מה חדש בעיר</h4><ul class="dlist">${bank.cityNews.slice(0, 8).map(n => `<li><span class="lmeta">יום ${n.day}</span> ${esc(n.t)}</li>`).join('')}</ul>` : ''}`;
  const body = $('#moneyBody');
  if (body.dataset.html === html) return;
  body.dataset.html = html; body.innerHTML = html;
}
// ---------- מצבי משחק, שלבים וכיסוי (career.js)
function activeLines() { return lines.filter(L => sim.inService(L)); }
function servedStops() { const set = new Set(); for (const L of activeLines()) for (const s of L.stops) set.add(stopIndex(s)); return set; }
function setCoverView(on) {
  covLayer.visible = on; $('#coverBtn')?.classList.toggle('on', on);
  if (on) { drawCover(); toast(`כחול — עד ${COVER_M} מ' הליכה מתחנה עם קו${covLayer.simple ? '' : '. נקודות אדומות — תושבים בלי תחנה קרובה'}`); }
}
function drawCover() {
  const served = servedStops(), key = [...served].sort().join(',') + (covLayer.simple ? 's' : '');
  coverage.compute(served); covLayer.draw(coverage, [...served].map(i => city.stops[i]), key);
}
const bar = (v, t, done) => `<div class="mbar"><i style="width:${Math.min(100, Math.round(v / (t || 1) * 100))}%" class="${done ? 'ok' : ''}"></i></div>`;
function renderMissions() {
  const box = $('#missionBody'); if (!box) return;
  let html = '';
  if (career.creative) {
    const c = coverage.compute(servedStops());
    html = `<div class="scard"><h3>מצב יצירתי</h3><p class="hint">כסף בלי הגבלה, כל סוגי הרכבים, ואין משימות. אפשר לבנות כל רשת שרוצים. הכלכלה מוצגת רק לידיעה.</p>
      <table><tr><td>תושבים עם תחנה קרובה</td><td>${Math.round(c.res * 100)}%</td></tr><tr><td>מקומות עבודה עם תחנה קרובה</td><td>${Math.round(c.jobs * 100)}%</td></tr></table></div>`;
  } else {
    career.tick();
    const r = career.status(), st = bank.career, day = dayOf(sim.time);
    if (r.finished) html = `<div class="scard"><h3>סיימתם את כל השלבים 🎉</h3><p class="hint">משרד התחבורה מרוצה. אפשר להמשיך לשפר את הרשת, או להתחיל משחק חדש.</p></div>`;
    else {
      const left = st.deadline - day + 1;
      html = `<div class="scard mission"><div class="mhead"><span class="pill">שלב ${r.stage + 1} מתוך ${STAGES.length}${r.S.hard ? ' · קשה' : ''}</span><span class="${left <= 1 ? 'bad' : 'lmeta'}">${left > 0 ? `עוד ${left} ימים` : 'היום האחרון'}</span></div>
        <h3>${esc(r.S.title)}</h3><p class="hint">${esc(r.S.desc(modeOf(bank)))}</p>
        <ul class="checks">${r.items.map(i => `<li class="${i.done ? 'ok' : ''}"><div class="crow"><span>${i.done ? '✓' : '○'} ${esc(i.label)}</span><b>${esc(i.txt)}</b></div>${bar(i.v, i.target, i.done)}</li>`).join('')}</ul>
        <div class="reward">פרס: <b>${money(r.S.reward)}</b>${r.S.unlock.length ? ` · נפתח: ${r.S.unlock.map(t => TYPES[t].name).join(', ')}` : ''}</div>
        ${st.subsidyK < 1 ? `<div class="bad">הסבסוד מצומצם ל-${Math.round(st.subsidyK * 100)}% כי מועד עבר (${st.misses}).</div>` : ''}</div>`;
    }
    html += `<p class="hint">שלבים שהושלמו: ${st.done.length ? st.done.map(d => `${d.stage + 1}. ${esc(STAGES[d.stage].title)}`).join(' · ') : 'עדיין אין'}. רמת קושי: <b>${modeOf(bank).label}</b>.${modeOf(bank).stopFee ? ` תחנה שמתחילה לשרת קו בפעם הראשונה עולה ${money(modeOf(bank).stopFee)}.` : ''}</p>`;
  }
  const R = bank.reports || [];
  if (modeOf(bank).audits !== false) html += `<h4>דוחות ביקורת</h4>${R.length ? R.slice(0, 8).map(r => `<div class="report"><div class="rhead"><span class="num sm" style="background:${r.color}">${esc(r.line)}</span>
    <span class="lmeta">יום ${r.day}, ${clockText(r.t)}</span><b class="grade ${r.grade >= 85 ? 'good' : r.grade < 60 ? 'bad' : ''}">${r.grade}</b></div>
    <ul>${r.find.map(f => `<li>${esc(f)}</li>`).join('')}</ul>${r.money ? `<div class="${r.money > 0 ? 'good' : 'bad'}">${r.money > 0 ? 'בונוס' : 'קנס'} ${money(Math.abs(r.money))}</div>` : ''}</div>`).join('')
    : `<p class="hint">${modeOf(bank).toggles && bank.settings.audits === false ? 'הדוחות כבויים (הגדרות בלשונית "קופה").' : 'מבקרים סמויים של משרד התחבורה נוסעים בקווים בלי להודיע, וכותבים דוח: ניקיון, דיוק, התנהגות הנהג, צפיפות, ועצירה בכל תחנה שמחכים בה. ציון 85 ומעלה — בונוס' + (modeOf(bank).fineBelow != null ? `, מתחת ל-${modeOf(bank).fineBelow} — קנס` : '') + '.'}</p>`}`;
  const c = coverage.compute(servedStops());
  html += `<h4>כיסוי לפי שכונה</h4><div class="zcov">${c.zones.filter(z => z.hood && z.pop > 30).sort((a, b) => b.pop - a.pop).map(z => `<div class="zrow"><span>${esc(z.name)}</span>${bar(z.cov, 1, z.cov >= 0.7)}<b>${Math.round(z.cov * 100)}%</b></div>`).join('')}</div>
    <p class="hint">כיסוי: תושבים שיש להם תחנה עם קו עד ${COVER_M} מ' הליכה. רחובות צרים לא חייבים קו. בכפתור "כיסוי" שעל המפה — מה מכוסה ומי עוד לא.</p>`;
  if (box.dataset.html !== html) { box.dataset.html = html; box.innerHTML = html; }
}
function updateMissions() {
  career.tick();
  if ($('[data-pane="missions"]')?.classList.contains('on')) renderMissions();
  if (covLayer.visible) drawCover();
}
function stageDone(S, next) {
  bank.save(sim.time); renderMoney(); renderMissions();
  $('#stageTitle').textContent = `שלב הושלם: ${S.title}`;
  $('#stageBody').innerHTML = `<p class="big">🎉</p><p>משרד התחבורה מאשר. קיבלתם <b>${money(S.reward)}</b>${S.unlock.length ? `, ועכשיו אפשר לקנות ${S.unlock.map(t => TYPES[t].name).join(' ו')}` : ''}.</p>
    ${STAGES[next] ? `<p class="hint">השלב הבא: <b>${esc(STAGES[next].title)}</b> — ${esc(STAGES[next].desc(modeOf(bank)))}</p>` : '<p class="hint">זה היה השלב האחרון. כל הכבוד!</p>'}`;
  $('#stageModal').hidden = false;
}
function stageMissed(S, st) {
  bank.save(sim.time);
  $('#stageTitle').textContent = `המועד עבר: ${S.title}`;
  $('#stageBody').innerHTML = modeOf(bank).missCut ? `<p>השלב לא הושלם בזמן, ולכן משרד התחבורה מקצץ בסבסוד: מעכשיו <b>${Math.round(st.subsidyK * 100)}%</b> מהסבסוד לק"מ.</p>
    <p class="hint">המשחק ממשיך — יש עוד ${st.deadline - dayOf(sim.time) + 1} ימים להשלים את השלב. הסבסוד לא יורד מתחת ל-50%.</p>`
    : `<p>השלב לא הושלם בזמן. ברמה "קל" אין קנס — קיבלתם עוד ${st.deadline - dayOf(sim.time) + 1} ימים.</p>`;
  $('#stageModal').hidden = false;
}
// רמה "קל" (simple): רק הבסיס. ה-CSS מסתיר את מה שמסומן (body.simple); כאן — לשונית פתוחה שהוסתרה, שכבת הביקוש והכיסוי הפשוט
function applyModeUI() {
  const s = !!modeOf(bank).simple;
  document.body.classList.toggle('simple', s);
  covLayer.simple = s;
  if (s) {
    if (dview.on) setDemandView(false);
    const t = document.querySelector('.tabs button.on')?.dataset.tab;
    if (t === 'dispatch' || t === 'demand') showTab('lines');
  }
}
// בטופס הקו ברמה "קל": שם, צבע ושעות — רק אחרי "מתקדם"
function advForm(on) {
  $('#lineFormCard').classList.toggle('showadv', on);
  $('#fAdvBtn').setAttribute('aria-expanded', on);
}
// בחירת מצב: במשחק חדש, ובהתחלה מחדש
let modePick = 'medium';
function askMode(fresh) {
  modePick = normMode(bank.mode); syncModePick();
  $('#modeAsk').dataset.fresh = fresh ? '1' : ''; $('#modeAsk').hidden = false;
}
function buildModePickers() {
  document.querySelectorAll('.modepick').forEach(g => { g.innerHTML = MODE_ORDER.map(m => `<button type="button" data-mode="${m}" role="radio"><b>${MODES[m].label}</b><span>${MODES[m].desc}</span></button>`).join(''); });
}
function syncModePick() { document.querySelectorAll('[data-mode]').forEach(b => { const on = b.dataset.mode === modePick; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); }
function startMode(mode, save) {
  if (save && !saveSlot()) return;
  resetGame(!!save, mode);
}
// ---------- תושבים קבועים ומבקרים (residents.js): נבנים מה-seed שבשמירה, ומגיעים ליום הנוכחי (מעברי דירה ועבודה)
function makeResidents() {
  const t0 = performance.now(), R = new Residents(demand, city.stops, bank.resSeed);
  R.catchUp((sim ? dayOf(sim.time) : bank.today.day) + 1); G.residentsMs = Math.round(performance.now() - t0);
  return R;
}
function resetResidents(newSeed) { if (newSeed) bank.resSeed = ((Math.random() * 4294967295) >>> 0) || 1; residents = makeResidents(); sim.residents = residents; sim.schedDay = null; }
// כרטיס של נוסע (הקשה על ממתין בתחנה): איפה גר, לאן נוסע, מתי יוצא בדרך כלל
// כרטיס נוסע: הקשה על מי שמחכה בתחנה — מי הוא (residents.js), לאן הוא נוסע ובאיזה קו (המסלול שלו בסימולציה), וכמה זמן
// הוא מחכה. הנוסע מסומן בטבעת שעוקבת אחריו, והכרטיס נשאר מעליו עד שמקישים במקום אחר או שהוא עולה לאוטובוס
let paxSel = null, paxRing = null, paxHomeT = 0, homes = null, strollers = null, commuters = null;
// מי הנוסע ולאן הוא נוסע — הכול מהסימולציה: התושב (residents.js), הבניין והרחוב שלו (homes.js), היעד של הנסיעה הזו (p.d)
function paxDetails(p) {
  const Z = demand?.zones, zo = demand?.zoneOf, who = p.who, R = residents, zOf = i => (Z && i >= 0 ? Z[zo[i]] : null);
  if (!homes && demand?.stops) homes = new Homes(city, demand.stops);
  const info = R?.info(who) || { lives: 'נוסע מזדמן', goes: '', out: null }, D = { lives: info.lives, trip: '', home: null, zoneName: '', dz: zOf(p.d), mall: null, shop: false };
  const last = p.legs?.[p.legs.length - 1], dz = D.dz, mall = p.d >= 0 ? homes?.mallNear(p.d) : null; D.mall = mall;
  const toStop = last ? ` (תחנת ${esc(last.L.stops[last.to].name)})` : '';
  if (who >= 0 && R?.home) {                         // תושב העיר
    const hs = R.home[who], hz = zOf(hs), H = homes?.homeOf(who, hs); D.home = H; D.zoneName = hz ? (isIndustry(hz) ? 'ליד ' + hz.name.replace(/^אזור תעשייה/, 'אזור התעשייה') : hz.kind === 'hood' && !/^מרכז /.test(hz.name) ? 'שכונת ' + hz.name : hz.name) : '';
    const where = isIndustry(hz) ? `ליד ${hz.name.replace(/^אזור תעשייה/, 'אזור התעשייה')}` : hz ? inZone(hz).replace(/^ב/, '') : '';
    D.lives = H?.street ? `גר ${inStreet(H.street)}${where ? ', ' + where : ''}` : info.lives;
    const k = R.kind[who];
    if (p.d === hs) D.trip = 'חוזר הביתה' + toStop;
    else if (k && p.d === R.dest[who]) D.trip = (k === 1 ? 'נוסע לעבודה ' : 'נוסע ללימודים ') + esc(inZone(dz)) + toStop + (info.out ? ` · יוצא בדרך כלל ב-${info.out}` : '');
    else if (mall) D.shop = true, D.trip = `נוסע לקניות ${mall.name ? 'ב' + esc(mall.name) : 'במרכז המסחרי'}` + toStop;
    else D.trip = `נוסע לסידורים ${esc(inZone(dz))}` + toStop;
  } else if (who != null && who > -1e6) {            // עובד שגר מחוץ לעיר
    D.trip = (R?.oDest && p.d === R.oDest[-1 - who] ? 'נוסע לעבודה ' + esc(inZone(dz)) : 'חוזר הביתה, מחוץ לעיר') + toStop;
  } else {                                           // מבקר / נוסע מזדמן
    D.shop = !!mall; D.trip = (mall ? `נוסע לקניות ${mall.name ? 'ב' + esc(mall.name) : 'במרכז המסחרי'}` : `נוסע ${esc(inZone(dz))} — ביקור או סידורים`) + toStop;
  }
  return D;
}
// הדעה של הנוסע על הקו — נגזרת ממה שקרה לו בסימולציה: אוטובוס מלא שהשאיר אותו (p.skips), כמה הוא מחכה מול התדירות,
// החלפת קו, מסלול ארוך ביחס לקו ישר, ומרחק התחנה מהבית. הבעיה הראשונה ברשימה היא העיקרית, וההצעה נגזרת ממנה
const HW_STEPS = [5, 10, 15, 20, 30, 60];
let DETOUR_MIN = 7;        // "מסלול ארוך": כמה דקות עודפות לעומת נסיעה ישירה מצדיקות תלונה (חצי מזה — "בסדר")
function paxOpinion(p, D) {
  const g = p.legs?.[p.leg]; if (!g || p.role) return null;
  const pick = a => a[p.id % a.length], wait = Math.max(0, (sim.time - p.t0) / 60), CL = sim.commonLines?.(p) || [g.L], hw = Math.max(2, Math.round(1 / CL.reduce((x, l) => x + 1 / (l.def.headway || 20), 0))), S = demand?.stops;   // התדירות המשולבת של כל הקווים שמתאימים לו
  const dzName = D.dz ? inZone(D.dz).replace(/^ב/, '') : 'היעד', dest = D.shop ? D.mall.name || 'המרכז המסחרי' : dzName;
  let ride = 0; for (const l of p.legs) ride += Math.abs(l.L.stopS[l.to] - l.L.stopS[l.from]);
  const o = S && p.o >= 0 ? S[p.o] : null, d = S && p.d >= 0 ? S[p.d] : null, straight = o && d ? Math.hypot(o.x - d.x, o.y - d.y) : 0;
  const first = p.legs[0], bs = first.L.stops[first.from], walk = D.home && p.leg === 0 && p.d !== p.o ? Math.hypot(D.home.x - bs.x, D.home.y - bs.y) : 0;
  const m = Math.round(wait), faster = HW_STEPS.filter(x => x < hw).pop();
  // תלונה רק על בעיה של ממש (שלמה: הנוסעים היו מפונקים מדי): המתנה — יותר מפי 1.5 מהתדירות וגם יותר מ-12 דקות; החלפה —
  // רק שתי החלפות או המתנה של יותר מ-8 דקות בתחנת ההחלפה; מסלול ארוך — יותר מ-DETOUR_MIN דקות מעבר לנסיעה ישירה בכבישים (בערך
  // פי 1.3 מהקו הישר, 330 מ' בדקה); תחנה רחוקה — יותר מ-500 מ' מהבית. ולפעמים מילה טובה לפני התלונה
  const extraMin = straight > 0 ? (ride - straight * 1.3) / 330 : 0;
  const soft = t => (p.id % 3 === 0 ? pick(['הנהג נחמד, אבל ', 'האוטובוס נקי ונעים, אבל ', 'בסך הכול בסדר, רק ש']) + t : t.replace(/^./, c => c));
  if (p.skips > 0) return { key: 'full', face: '😕', text: soft(pick([`האוטובוס הקודם היה מלא ונשארתי בתחנה`, `לא היה מקום באוטובוס הקודם`, `האוטובוס הגיע מלא ולא עליתי`])), tip: pick([`אוטובוס גדול יותר בקו ${g.L.def.number}`, `עוד נסיעה של קו ${g.L.def.number} בשעה הזו`]), sum: `יותר מקום בקו ${g.L.def.number}` };
  if (wait > hw * 1.5 && wait > 12) return { key: 'wait', face: '😐', text: soft(pick([`מחכה כבר ${m} דקות, והקו אמור להגיע כל ${hw}`, `${m} דקות בתחנה, יותר מהרגיל`, `האוטובוס מתעכב, כבר ${m} דקות כאן`])), tip: faster && wait > hw * 2 ? `קו ${g.L.def.number} כל ${faster} דקות במקום כל ${hw}` : `קו ${g.L.def.number} שמגיע בזמן`, sum: `קו ${g.L.def.number} בזמן ובתדירות טובה יותר` };
  if (p.legs.length > 2) return { key: 'xfer', face: '😐', text: soft(pick([`שתי החלפות בשביל נסיעה אחת, זה הרבה`, `מחליף פעמיים בדרך`])), tip: `קו ישיר ל${dest}, או לפחות החלפה אחת`, sum: `קו ישיר ל${dest}` };
  if (p.leg > 0 && wait > 8) return { key: 'xfer', face: '😐', text: soft(pick([`מחכה כבר ${m} דקות בהחלפה`, `ההחלפה לקו ${g.L.def.number} לוקחת ${m} דקות`])), tip: `שקו ${g.L.def.number} יחכה למי שמחליף, או קו ישיר ל${dest}`, sum: `החלפה קצרה יותר לקו ${g.L.def.number}` };
  if (extraMin > DETOUR_MIN) return { key: 'detour', face: '😐', text: soft(pick([`הנסיעה ארוכה בערך ב-${Math.round(extraMin / 5) * 5} דקות ממה שהייתה יכולה להיות`, `הקו עושה סיבוב גדול בדרך`, `האוטובוס עובר בחצי עיר עד שהוא מגיע`])), tip: `מסלול קצר יותר ל${dest}`, sum: `מסלול קצר יותר ל${dest}` };
  if (walk > 500) return { key: 'far', face: '😐', text: soft(pick([`התחנה רחוקה מהבית, ${Math.round(walk / 50) * 50} מטר ברגל`, `הולך ${Math.round(walk / 50) * 50} מטר עד התחנה`])), tip: D.home.street ? `תחנה קרובה יותר ל${inStreet(D.home.street).replace(/^ב/, '')}` : 'תחנה קרובה יותר לבית', sum: D.home.street ? `תחנה ליד ${inStreet(D.home.street).replace(/^ב/, '')}` : 'תחנה קרובה יותר לבית' };
  // אין בעיה של ממש. ניטרלי (mid): משהו קטן שלא מתלוננים עליו — החלפה אחת, המתנה קצת ארוכה, נסיעה קצת ארוכה, הליכה לתחנה
  if (p.legs.length > 1) return { key: 'mid', face: '🙂', text: pick([`החלפה אחת בדרך, זה בסדר`, `מחליף פעם אחת ומגיע ל${dest}`]), tip: '', sum: '' };
  if (wait > 8 && wait > hw * 0.8) return { key: 'mid', face: '🙂', text: pick([`מחכה קצת, ${m} דקות, אבל זה בסדר`, `עוד מעט האוטובוס מגיע`]), tip: '', sum: '' };
  if (extraMin > DETOUR_MIN / 2) return { key: 'mid', face: '🙂', text: pick([`הנסיעה קצת ארוכה, אבל מגיעים`, `יש סיבוב קטן בדרך, לא נורא`]), tip: '', sum: '' };
  if (walk > 350) return { key: 'mid', face: '🙂', text: pick([`כמה דקות הליכה לתחנה, סביר`, `התחנה לא ממש ליד הבית, אבל בסדר`]), tip: '', sum: '' };
  return { key: 'ok', face: '😊', text: pick([walk && walk < 250 ? 'נוח לי, התחנה ליד הבית' : 'נוח לי, קו ישיר ליעד', `הקו הזה מתאים לי${m <= 3 ? ', וכמעט לא מחכים' : ''}`, `מגיע ישר ל${dest}, בלי החלפות`]), tip: '', sum: '' };
}
G.pax = { setDetour: v => { DETOUR_MIN = v; }, commuters: () => commuters, details: p => paxDetails(p), opinion: (p, D) => paxOpinion(p, D), homes: () => homes };   // לבדיקות ולקונסולה
// סיכום ההצעות של כל מי שמחכה עכשיו בתחנות (ללשונית "ביקוש")
function paxSummaryHTML() {
  const cnt = new Map(); let n = 0, okN = 0, midN = 0;
  for (const L of lines) for (const q of L.queues || []) for (const p of q) { if (p.role) continue; const O = paxOpinion(p, paxDetails(p)); if (!O) continue; n++; if (!O.sum) { if (O.key === 'mid') midN++; else okN++; continue; } cnt.set(O.sum, (cnt.get(O.sum) || 0) + 1); }
  if (!n) return '';
  const top = [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `<li><b>${v}</b> מבקשים: ${esc(k)}</li>`).join('');
  return `<h4>מה הנוסעים אומרים · עכשיו בתחנות</h4><p><b>${Math.round(100 * okN / n)}% מרוצים</b> · ${Math.round(100 * midN / n)}% בסדר · ${Math.round(100 * (n - okN - midN) / n)}% מתלוננים (${n} מחכים עכשיו)</p>${top ? `<ul class="dlist">${top}</ul>` : ''}<p class="hint">הקישו על נוסע בתחנה כדי לשמוע אותו.</p>`;
}
function paxClear() { paxSel = null; if (people) people.promote = null; paxHomeT = 0; if (paxRing) paxRing.visible = false; $('#paxCard').hidden = true; }
function paxCardAt(x, y) {
  const P = people.waitPos, r = canvas.getBoundingClientRect(); let best = null, bd = 28;
  // מי שהולך עכשיו לתחנה או ממנה (commute.js), ומי שהולך בתחנה עצמה — מהמקום שחיכה בו אל הדלת, או מהדלת והלאה (actors.js: walkP)
  const walking = [...(commuters?.act || [])];
  for (const w of people.walkers) if (w.pax && w.obj.visible && w.mode !== 'ride' && w.mode !== 'commute' && !w.pax.role) walking.push({ w, id: w.pid, who: w.pax.who, o: w.pax.o, d: w.pax.d, legs: w.pax.legs, leg: w.pax.leg, atStop: w.mode });
  let wk = null; for (const c of walking) { const v = c.w.obj.position.clone().setY(1.3).project(camera); if (v.z > 1) continue; const d = Math.hypot(r.left + (v.x + 1) / 2 * r.width - x, r.top + (1 - v.y) / 2 * r.height - y); if (d < bd) { bd = d; wk = c; } }
  if (wk) { const p = { id: wk.id, who: wk.who, o: wk.o, d: wk.d, legs: wk.legs, leg: wk.leg || 0, t0: sim.time }, D = paxDetails(p), c = $('#paxCard');
    const what = wk.atStop === 'board' ? 'עולה לאוטובוס' : wk.atStop === 'xfer' ? 'ירד ומחליף לקו אחר' : wk.atStop ? (D.shop ? 'ירד מהאוטובוס, בדרך לקניות' : 'ירד מהאוטובוס')
      : wk.from ? (D.shop ? 'ירד מהאוטובוס והולך לקניות' : 'ירד מהאוטובוס והולך הביתה') : `בדרך לתחנה ${esc(wk.stop.name)} · עוד <i data-eta>1</i> דק'`;
    c.innerHTML = `<b>${esc(D.lives)}</b>${D.trip ? `<span>${D.trip}</span>` : ''}<span class="op">🚶 ${what}</span>${D.home && cams?.current === 'free' ? '<button type="button" data-home="1">הצג איפה הוא גר</button>' : ''}`;
    c.onclick = e => { if (e.target.closest('[data-home]')) showHome(D); }; c.classList.remove('buscard'); c.hidden = false; paxSel = { walker: wk }; people.promote = wk.w.pid; paxUpdate(); return true; }
  if (!P?.size) { if (paxSel) paxClear(); return false; }
  for (const [, w] of P) { const v = w.pos.clone().project(camera); if (v.z > 1) continue; const d = Math.hypot(r.left + (v.x + 1) / 2 * r.width - x, r.top + (1 - v.y) / 2 * r.height - y); if (d < bd) { bd = d; best = w; } }
  if (!best) { if (paxSel) paxClear(); return false; }
  if (best.p.role === 'drv') {      // נהג שבא להחליף נהג (crew.js)
    const p = best.p, c = $('#paxCard'), L = p.swapLine, at = p.swapAt != null ? clockText(p.swapAt) : '';
    const here = p.swapStop && sim.crew?.wait.some(w => w.p === p);
    c.innerHTML = `<b>🧑‍✈️ נהג · ${esc(driverName(p.drv))}</b><span>${L ? `${here ? 'מחכה' : 'בדרך'} להחליף את קו <span class="num sm" style="background:${L.color}">${esc(L.def.number)}</span>${at ? ` ב-${at}` : ''}` : 'נהג'}${!here && p.swapStop ? ` · ב${esc(p.swapStop.name)}` : ''}</span>`;
    c.onclick = null; c.classList.remove('buscard'); c.hidden = false; paxSel = { pid: p.id, t0: p.t0 ?? sim.time }; people.promote = p.id; paxUpdate();
    return true;
  }
  const p = best.p, c = $('#paxCard'), D = paxDetails(p), O = paxOpinion(p, D);
  const g = p.legs?.[p.leg], nx = p.legs?.[p.leg + 1];
  const rows = [`<b>${esc(D.lives)}</b>`];
  if (ROLE_INSP(p)) rows.push('<span class="lmeta">פקח</span>');
  if (D.trip) rows.push(`<span>${D.trip}</span>`);
  if (g) rows.push(`<span>מחכה לקו <span class="num sm" style="background:${g.L.color}">${esc(g.L.def.number)}</span> כבר <i data-w>0</i> דק'${nx ? ` · מחליף ב${esc(g.L.stops[g.to].name)} לקו ${esc(nx.L.def.number)}` : ''}${p.leg > 0 && p.paid ? ' · מעבר, בלי תשלום נוסף' : ''}</span>`);
  if (O) rows.push(`<span class="op">${O.face} ${esc(O.text)}</span>${O.tip ? `<span class="tip">היה עוזר: ${esc(O.tip)}</span>` : ''}`);
  if (D.home && !fp?.on && cams?.current === 'free') rows.push(`<button type="button" data-home="1">הצג איפה הוא גר</button>`);
  c.innerHTML = rows.join(''); c.classList.remove('buscard'); c.hidden = false;
  c.onclick = e => { if (e.target.closest('[data-home]')) showHome(D); };
  paxSel = { pid: p.id, t0: p.t0 }; people.promote = p.id; paxUpdate();   // מי שנבחר — דמות מלאה גם מרחוק
  return true;
}
// אוטובוס שחונה במסוף (sim.js, park): הקשה — איזה קו, ולאיזו נסיעה הוא מחכה (או שסיים לעבוד)
function parkText(b) {
  const P = b.park, L = b.line, K = P.next, at = P.at != null ? clockText(P.at) : '';
  // רכב שישן ליד הבית של הנהג (crew.js)
  if (P.homeIn || P.homeOut) { const st = P.street ? ` · ${esc(inStreet(P.street))}` : '', there = P.homeOut && P.s >= P.poly.length - 1;
    return `<b><span class="num sm" style="background:${L.color}">${esc(L.def.number)}</span> ${P.homeIn && P.s >= P.s1 - 1 ? 'חונה ליד הבית של הנהג' : P.homeIn ? 'בדרך לחנות ליד הבית של הנהג' : 'יצא מהחניה ליד הבית של הנהג'}</b><span>${P.homeIn ? `סיים לעבוד היום${st}` : there ? `מחכה בתחנה הראשונה לנסיעה: קו ${esc(K.def.number)}, יוצא ב-${at}` : `נוסע ריק לנסיעה הראשונה: קו ${esc(K.def.number)} מ${esc(K.stops[0].name)}, ב-${at}`}</span>`; }
  const head = `<b><span class="num sm" style="background:${L.color}">${esc(L.def.number)}</span> הגיע למסוף ${esc(L.stops[L.stops.length - 1].name)}</b>`;
  const t = P.leave ? (K ? `יוצא מהחניה — לנסיעה של קו ${esc(K.def.number)}` : 'יוצא מהחניה') : !K ? (P.depot ? 'נוסע לחניון עד הנסיעה הבאה' : 'סיים לעבוד להיום')
    : K === L ? `חוזר ריק לתחנה הראשונה (${esc(P.home.name)}) — הנסיעה הבאה בערך ב-${at}`
    : P.away ? `נוסע ריק לנסיעה הבאה: קו ${esc(K.def.number)} מ${esc(K.stops[0].name)}, ב-${at}`
    : `מחכה לנסיעה הבאה: קו ${esc(K.def.number)} אל ${esc(K.stops[K.stops.length - 1].name)}, יוצא ב-${at}`;
  return `${head}<span>${t}</span>`;
}
// הקשה על אוטובוס (בדרך, בתחנה או חונה): הקו והנסיעה, הנסיעות הבאות של הרכב היום, והנהג — מי הוא ומתי הוא מתחלף (crew.js)
function busPick(x, y) {
  const r = canvas.getBoundingClientRect(); let best = null, bd = isTouch ? 44 : 34;
  for (const L of sim.lines) for (const b of L.buses) {
    if (b.state === 'gone' || (b.state === 'done' && !b.park) || L.visible === false) continue;
    const o = buses.objectOf(b); if (!o || !o.visible) continue;
    const v = o.position.clone().setY(1.6).project(camera); if (v.z > 1) continue;
    const d = Math.hypot(r.left + (v.x + 1) / 2 * r.width - x, r.top + (1 - v.y) / 2 * r.height - y); if (d < bd) { bd = d; best = b; }
  }
  return best && { b: best, d: bd };
}
function busCardAt(x, y, pick = busPick(x, y)) {
  const best = pick?.b;
  const c = $('#paxCard');
  if (!best) { if (c.classList.contains('buscard')) { c.hidden = true; c.classList.remove('buscard'); } return false; }
  paxClear();
  c.innerHTML = busCardHTML(best, { esc, parkTxt: parkText, now: sim.time, managed: sim.roster.managed(best.line) }); c.onclick = null; c.classList.add('buscard'); c.hidden = false;
  const cw = c.offsetWidth || 280, ch = c.offsetHeight || 150;
  c.style.left = `${Math.min(innerWidth - cw - 6, Math.max(6, x - cw / 2))}px`; c.style.top = `${Math.max(64, Math.min(innerHeight - ch - 6, y - ch - 40))}px`;
  clearTimeout(busCardAt.t); busCardAt.t = setTimeout(() => { if (!paxSel) { c.hidden = true; c.classList.remove('buscard'); } }, 9000);
  return true;
}
const parkCardAt = busCardAt;
G.parkText = parkText; G.parkCardAt = parkCardAt; G.busCardAt = busCardAt;
// "הצג איפה הוא גר": המצלמה מעל הבית, וטבעת סביבו לכמה שניות
function showHome(D) {
  const H = D.home; paxClear();
  const h = 75; controls.target.set(H.x, 0, -H.y); camera.position.set(H.x + h * 0.25, h, -H.y + h * 0.8); camera.lookAt(controls.target); camera.updateMatrixWorld();
  paxMark(H.x, -H.y, Math.max(8, H.r / 0.5), H.h + 0.4); paxHomeT = performance.now() + 7000;
  toast(`${H.street ? inStreet(H.street).replace(/^ב/, '') + ' · ' : ''}${D.zoneName || ''}`.replace(/ · $/, '') || 'כאן הוא גר');
}
function paxMark(x, z, k, y = 0.08) {
  if (!paxRing) { paxRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.62, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide })); paxRing.renderOrder = 30; paxRing.name = 'pax-ring'; scene.add(paxRing); }
  paxRing.position.set(x, y, z); paxRing.scale.setScalar(k); paxRing.visible = true;
}
// בכל פריים: הטבעת מתחת לנוסע שנבחר, והכרטיס מעל הראש שלו (ואם אין מקום למעלה — מתחת לרגליים), בלי לכסות אותו
function paxUpdate() {
  if (!paxSel) { if (paxRing?.visible && paxHomeT) { if (performance.now() > paxHomeT) { paxRing.visible = false; paxHomeT = 0; } else paxRing.scale.multiplyScalar(1 + 0.004 * Math.sin(performance.now() / 150)); } return; }
  const wk = paxSel.walker, w = wk ? (wk.w.pid === wk.id && wk.w.obj.visible && people.walkers.includes(wk.w) && (wk.atStop ? wk.w.mode === wk.atStop : commuters.act.includes(wk)) ? { pos: wk.w.obj.position.clone().setY(1.45), p: { t0: sim.time } } : null) : people.waitPos?.get(paxSel.pid), c = $('#paxCard');
  if (!w || fp?.on || cams?.current === 'driver') { paxClear(); return; }
  paxMark(w.pos.x, w.pos.z, Math.max(1, camera.position.distanceTo(w.pos) / 22) * (1 + 0.08 * Math.sin(performance.now() / 180)));   // ממרחק — טבעת גדולה יותר, שתיראה
  const r = canvas.getBoundingClientRect(), v = w.pos.clone().project(camera), sx = r.left + (v.x + 1) / 2 * r.width, sy = r.top + (1 - v.y) / 2 * r.height, ch = c.offsetHeight || 120, cw = c.offsetWidth || 210;
  const top = sy - ch - 46 > 64 ? sy - ch - 46 : sy + 70;
  c.style.left = `${Math.min(innerWidth - cw - 6, Math.max(6, sx - cw / 2))}px`; c.style.top = `${Math.min(innerHeight - ch - 6, top)}px`;
  { const ee = wk && c.querySelector('[data-eta]'); if (ee) { const m = String(Math.max(1, Math.round((wk.rem || 0) / 1.35 / 60))); if (ee.textContent !== m) ee.textContent = m; } }
  const el = c.querySelector('[data-w]'); if (el) { const m = String(Math.max(0, Math.round((sim.time - w.p.t0) / 60))); if (el.textContent !== m) el.textContent = m; }
}
const ROLE_INSP = p => p.role === 'insp';
// ---------- תפקידים: נהג, מתכנן, סדרן, פקח. מתכנן — המשחק המלא (בחירת רמה, בניית קווים). שאר התפקידים — על רשת
// מוכנה (או על הרשת שכבר בנויה במשחק): נהג — מבט נהג עם השליטה (drivectl.js), סדרן — לשונית "סדרן" בלי בניית קווים,
// פקח — מעקב אחרי אוטובוס ובדיקת כרטיסים בתחנות. התפקיד נשמר בשמירה (שמירה ישנה — מתכנן)
// הקווים העירוניים האמיתיים של העיר (world/real_lines.json, tools/build_real_lines.py): לכל כיוון — התחנות והתדירות בכל שעה
let REAL = null;
async function realLines() {
  if (!REAL) { try { const d = await (await fetch(cityInfo.dir + 'real_lines.json')).json(); REAL = Object.values(d.cities || {})[0]?.lines || []; } catch { REAL = []; } }
  return REAL;
}
const HW_OPTS = [5, 10, 15, 20, 30, 60];
const snapHw = m => HW_OPTS.reduce((a, b) => Math.abs(b - m) < Math.abs(a - m) ? b : a, 20);
const realHw = (def, h) => { const m = def.real?.hw?.[h]; return m ? snapHw(m) : null; };
const LINE_COLOR = { 1: '#0ea5e9', 2: '#ef4444', 3: '#22c55e', 11: '#f59e0b' };
const ROLE_OFF = new Set([]);   // תפקידים שלא מוצעים עדיין (הפקח חזר לבטא 0.5)
const ROLE_NAME = { driver: 'נהג', planner: 'מתכנן', dispatcher: 'סדרן', inspector: 'פקח' };
function askRole() { if (cams.current !== 'free') cams.set('free'); $('#inspHud').hidden = true; renderCityPick(); $('#roleStep').hidden = false; $('#cityStep').hidden = true; $('#roleAsk').hidden = false; }
// מתכנן, כשיש כמה ערים: קודם בוחרים עיר (שלמה 16.12: "שלוחצים מתכנן יופיעו ישר האפשרויות"). עיר אחרת — הדף נטען בה
// ומסך התפקידים מדולג (NEXT_ROLE), כדי שהשחקן ימשיך ישר לתכנון
function askPlannerCity() {
  const ids = Object.keys(cityInfo.all || {});
  const box = $('#cityCards');
  box.innerHTML = ids.map(id => { const c = cityInfo.all[id], cur = id === CITY_ID;
    return `<button type="button" data-city="${esc(id)}"${cur ? ' class="on" aria-pressed="true"' : ''}><b>${esc(c.name)}</b><span>${c.residents ? esc(Number(c.residents).toLocaleString('he-IL')) + ' תושבים' : ''}${cur ? ' · כאן עכשיו' : ''}</span></button>`; }).join('');
  box.onclick = e => { const b = e.target.closest('[data-city]'); if (!b) return;
    if (b.dataset.city === CITY_ID) { chooseRole('planner', true); return; }
    try { localStorage.setItem(NEXT_ROLE, 'planner'); } catch { }
    bank.save(sim.time); switchCity(b.dataset.city); };
  $('#cityBack').onclick = () => { $('#cityStep').hidden = true; $('#roleStep').hidden = false; };
  $('#roleStep').hidden = true; $('#cityStep').hidden = false;
}
// ---------- בחירת עיר (במסך הפתיחה, מעל התפקידים): כל עיר — מפה נפרדת ושמירה נפרדת. מעבר עיר טוען את הדף מחדש
function showCityName(name) {
  document.title = 'משחק הקווים · ' + name;
  for (const e of document.querySelectorAll('.cityName')) e.textContent = name;
  $('#view')?.setAttribute('aria-label', 'מפה תלת־ממדית של ' + name);
}
function renderCityPick() {
  const box = $('#cityPick'); if (!box) return;
  const ids = Object.keys(cityInfo.all); box.hidden = ids.length < 2;
  box.innerHTML = '<span>עיר:</span>' + ids.map(id => `<button type="button" data-city="${esc(id)}"${id === CITY_ID ? ' class="on" aria-pressed="true"' : ''}>${esc(cityInfo.all[id].name)}</button>`).join('');
  box.onclick = e => { const b = e.target.closest('[data-city]'); if (!b || b.dataset.city === CITY_ID) return; bank.save(sim.time); switchCity(b.dataset.city); };
}
// החלפת עיר גם מהלוח (לשונית "קופה", ליד כפתורי המשחק): "עיר: X" פותח רשימה קטנה של הערים. עיר אחת — בלי הכפתור
function renderCityRow() {
  const row = $('#cityRow'), box = $('#cityChoose'); if (!row || !box) return;
  const ids = Object.keys(cityInfo.all || {}); row.hidden = ids.length < 2; if (row.hidden) { box.hidden = true; return; }
  box.innerHTML = ids.map(id => `<button type="button" data-city="${esc(id)}"${id === CITY_ID ? ' class="on" aria-pressed="true"' : ''}>${esc(cityInfo.all[id].name)}</button>`).join('');
  $('#cityBtn').onclick = () => { box.hidden = !box.hidden; $('#cityBtn').setAttribute('aria-expanded', String(!box.hidden)); };
  box.onclick = e => { const b = e.target.closest('[data-city]'); if (!b) return; if (b.dataset.city === CITY_ID) { box.hidden = true; $('#cityBtn').setAttribute('aria-expanded', 'false'); return; } bank.save(sim.time); switchCity(b.dataset.city); };
}
// החלפת עיר מהכותרת (שלמה 12.12: "עדיין קשה מאוד להחליף עיר"): שם העיר ליד "משחק הקווים" לחיץ תמיד ופותח את רשימת הערים
function renderBarCity() {
  const btn = $('#barCity'), box = $('#barCityMenu'); if (!btn || !box) return;
  const ids = Object.keys(cityInfo.all || {}); const many = ids.length > 1;
  btn.hidden = !many; if (!many) { box.hidden = true; return; }
  box.innerHTML = ids.map(id => `<button type="button" data-city="${esc(id)}"${id === CITY_ID ? ' class="on" aria-pressed="true"' : ''}>${esc(cityInfo.all[id].name)}</button>`).join('');
  const close = () => { box.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.onclick = e => { e.stopPropagation(); box.hidden = !box.hidden; btn.setAttribute('aria-expanded', String(!box.hidden)); };
  box.onclick = e => { e.stopPropagation(); const b = e.target.closest('[data-city]'); if (!b) return; if (b.dataset.city === CITY_ID) return close(); bank.save(sim.time); switchCity(b.dataset.city); };
  document.addEventListener('pointerdown', e => { if (!box.hidden && !box.contains(e.target) && e.target !== btn && !btn.contains(e.target)) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) close(); });
}
async function chooseRole(role, cityChosen = false) {
  if (ROLE_OFF.has(role)) return;
  if (role === 'planner' && !cityChosen && Object.keys(cityInfo.all || {}).length > 1) { askPlannerCity(); return; }
  $('#roleAsk').hidden = true;
  if (role !== 'dispatcher') sim.ops.shift = null;          // משמרת של סדרן נגמרת כשעוברים תפקיד
  try { localStorage.setItem(legacyKey('rolePicked'), '1'); } catch { }
  if (role === 'planner') {
    // ממשיכים משחק של מתכנן; אחרת (רשת מוכנה או משחק ריק) — משחק חדש עם בחירת רמה
    if (bank.role === 'planner' && lineDefs.length) { applyRoleUI(false); return; }
    bank.role = 'planner'; applyRoleUI(false); askMode(true); return;
  }
  const real = lines.some(L => L.def.real);
  if (!real) await presetNetwork();
  bank.role = role; bank.save(sim.time); applyRoleUI(true);
}
// הרשת האמיתית: כל הקווים העירוניים בשני הכיוונים, בתדירות של השעה הנוכחית ובשעות הפעילות שלהם,
// עם מספיק אוטובוסים לשעת השיא; וכמה דקות קדימה, כדי שהאוטובוסים כבר בדרך
async function presetNetwork(t0 = 7.5 * 3600) {
  const R = await realLines();
  resetGame(false, 'creative');
  sim.time = t0; sim.works.reset();
  for (const r of R) {
    const ids = r.stops.filter(id => stopsById.has(id)); if (ids.length < 2) continue;
    const hs = Object.keys(r.headway).map(Number); if (!hs.length) continue;
    startPlanning(); planning.color = LINE_COLOR[r.number] || planning.color;
    for (const id of ids) tapStop(stopsById.get(id));
    finishPlanning(); if (!form) { cancelPlanning(); continue; }
    $('#fNum').value = r.number; $('#fName').value = `${r.origin} — ${r.dest}`.slice(0, 40);
    const def0 = { real: { hw: r.headway } }, hw = realHw(def0, 8) || 20, peak = Math.min(...Object.values(r.headway).map(snapHw));
    const L = saveLineFromForm({ vtype: 'std', fleet: 1, headway: hw, hours: [Math.min(...hs) * 60, Math.min(1440, (Math.max(...hs) + 1) * 60)] });
    if (!L) continue;
    L.def.real = { route: r.route_id, dir: r.dir, op: r.operator, origin: r.origin, dest: r.dest, hw: r.headway };
    openEdit(L); saveLineFromForm({ fleet: vehiclesNeeded(L, peak) });
  }
  saveLines(lineDefs);
  for (let i = 0; i < PRESET_WARM / 0.5; i++) { sim.tick(0.5); sim.events.length = 0; }
  $('#toast').hidden = true; renderLines();
}
// קווים אמיתיים: התדירות משתנה לפי השעה (כמו בלוח הזמנים)
let realHour = -1;
function realHeadways() {
  const h = Math.floor(sim.time / 3600) % 24; if (h === realHour) return; realHour = h;
  for (const L of lines) {
    const hw = realHw(L.def, h); if (!hw || hw === L.def.headway) continue;
    L.def.headway = hw; const last = L.dispatches[L.dispatches.length - 1];
    L.nextDispatch = last != null ? Math.max(sim.time, Math.min(L.nextDispatch, last + hw * 60)) : sim.time;
  }
}
// פקח: הנוסעים היושבים באוטובוס והשיידרים שלהם — מוכנים ברקע, דגם אחרי דגם, ולא ברגע העלייה (שם זה תקע את המסך)
let inspPrep = null;
function prepInspector() {
  if (inspPrep) return inspPrep;
  inspPrep = people.prepBusSitters(SEAT_H, SEAT_DEPTH).then(() => renderer.compileAsync ? renderer.compileAsync(scene, camera).catch(() => { }) : null).catch(e => console.warn(e));
  return inspPrep;
}
// מעבר למבט נהג או פקח: הרבה דברים נראים מקרוב בפעם הראשונה (פנים האוטובוס, נוסעים, תחנות) וצריכים שיידרים חדשים.
// בונים אותם ברקע (compileAsync — בלי לתקוע את הדפדפן כשהוא תומך בזה), ובינתיים לא מציירים ומראים "טוען"
let viewHold = 0,driverShadersReady=false;
async function warmView() {
  if (!renderer.compileAsync || viewHold) return;
  viewHold = 1; $('#viewLoad').hidden = false;
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));   // פריים אחד של עדכון — כדי שהאוטובוס והנוסעים יהיו במקום
  const rt = new THREE.WebGLRenderTarget(4, 4); rt.texture.colorSpace = THREE.SRGBColorSpace;
  try {
    const jobs = [renderer.compileAsync(scene, camera)], prev = renderer.getRenderTarget();
    renderer.setRenderTarget(rt); jobs.push(renderer.compileAsync(scene, camera)); renderer.setRenderTarget(prev);
    await Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 12000))]);
  } catch (e) { console.warn('warmView', e); }
  driverShadersReady=true;rt.dispose(); viewHold = 0; $('#viewLoad').hidden = true;
}
function applyRoleUI(fresh) {
  const r = bank.role || 'planner';
  for (const k of Object.keys(ROLE_NAME)) document.body.classList.toggle('role-' + k, r === k);
  $('#inspHud').hidden = r !== 'inspector';
  { const b = $('#cams [data-cam="inspector"]'); if (b) { b.classList.remove('soon'); b.title = 'עלייה לאוטובוס כפקח ובדיקת כרטיסים'; } }
  if (r === 'dispatcher') { showTab('dispatch'); openPanel(); dispUI.enter(); }
  if (r === 'driver') { if (fresh) askLine(); else setTimeout(() => { const b = pickBus(); if (b) cams.modes.driver.drive(b); else toast('אין אוטובוס בדרך'); }, 1500); }
  plannerLayers(r !== 'inspector' && cams.current !== 'driver');
  if (r === 'inspector') { prepInspector(); setTimeout(() => { if (bank.role === 'inspector' && !fp?.bus && !sw && $('#roleAsk').hidden && lines.some(L => L.buses.some(b => b.state === 'drive' || b.state === 'dwell'))) quickInspect(); }, 1500); }      // מתחילים ממבט הפקח, בתחנה
  if (r === 'inspector') { $('#panel').classList.add('min'); placeInspHud(); setTimeout(() => cams.set('follow'), fresh ? 30 : 1500); if (fresh) toast('אתם הפקחים: כשהאוטובוס עומד בתחנה — "בדיקת כרטיסים"'); }
}
// נהג: בוחרים קו (מהקווים האמיתיים), מקבלים סידור עבודה, ומתחילים מהיציאה הראשונה
function askLine() {
  const opts = lines.filter(L => L.def.real && !L.retired).sort((a, b) => (+a.def.number - +b.def.number) || (a.def.real.dir - b.def.real.dir));
  if (!opts.length) { const b = pickBus(); if (b) cams.modes.driver.drive(b); return; }
  $('#linePick').innerHTML = opts.map(L => `<button type="button" data-l="${L.id}"><span class="num" style="background:${L.color}">${esc(L.def.number)}</span><span>אל ${esc(L.def.real.dest)}<small>מ${esc(L.def.real.origin)} · כל ${L.def.headway} דק'</small></span></button>`).join('');
  $('#linePick').onclick = e => { const b = e.target.closest('[data-l]'); if (!b) return; $('#lineAsk').hidden = true; startShift(lines.find(L => L.id === b.dataset.l)); };
  $('#lineAsk').hidden = false;
}
// הקו שבוחרים (נהג): המסלול שלו במפה — קו עבה בצבע הקו עם שוליים לבנים, שאר הקווים דהויים, והתחנות בעיגולים
// ממוספרים עם השם. המפה מתמקדת בקו, וסידור העבודה בגיליון בתחתית
let routeHi = null;
function highlightRoute(L, below = 0) {
  clearRouteHi();
  // המפה על כל הקו (גם מעל הגובה הרגיל), ורוחב הקו לפי הגובה — כ-7 פיקסלים על המסך
  fitWide(L.stops.map(s => [s.world.x, -s.world.z]), 44, below);
  const px = camera.position.y * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / innerHeight;
  const g = new THREE.Group(), P = L.poly.pts;
  const ribbon = (W, color, y, order) => {
    const pos = [];
    for (let i = 0; i + 1 < P.length; i++) {
      const [x0, y0] = P[i], [x1, y1] = P[i + 1], d = Math.hypot(x1 - x0, y1 - y0); if (d < 0.01) continue;
      const nx = -(y1 - y0) / d * W, ny = (x1 - x0) / d * W;
      pos.push(x0 + nx, y, -(y0 + ny), x0 - nx, y, -(y0 - ny), x1 - nx, y, -(y1 - ny), x0 + nx, y, -(y0 + ny), x1 - nx, y, -(y1 - ny), x1 + nx, y, -(y1 + ny));
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 }));
    m.renderOrder = order; g.add(m);
  };
  ribbon(Math.max(9, px * 6.5), 0xffffff, 0.5, 3); ribbon(Math.max(6, px * 4.5), L.color, 0.55, 4);
  // השמות: רק כשיש להם מקום על המסך (קודם הראשונה והאחרונה, ואז לפי הסדר) — בלי ערימה של תוויות זו על זו
  camera.updateMatrixWorld(); const v = new THREE.Vector3(), scr = st => { v.set(st.world.x, 8, st.world.z).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
  const dots = L.stops.map(scr), taken = [];
  const order = L.stops.map((st, k) => k).sort((a, b) => (b === 0 || b === L.stops.length - 1) - (a === 0 || a === L.stops.length - 1) || a - b);
  for (const k of order) {
    const st = L.stops[k], n = labelSprite(String(k + 1), L.color, 1.05); n.position.set(st.world.x, 8, st.world.z); g.add(n);
    const x = dots[k][0], y = dots[k][1] - 24, w = st.name.length * 6.5 + 18, hh = 20;
    if (taken.some(r => Math.abs(r.x - x) < (r.w + w) / 2 && Math.abs(r.y - y) < hh + 2)) continue;
    if (dots.some((d, j) => j !== k && Math.abs(d[0] - x) < w / 2 + 12 && Math.abs(d[1] - y) < hh / 2 + 12)) continue;   // לא על עיגול של תחנה אחרת
    taken.push({ x, y, w });
    const t = labelSprite(st.name, 'rgba(255,255,255,.93)', 0.62, '#0f172a'); t.center.set(0.5, -0.75); t.position.copy(n.position); g.add(t);
  }
  scene.add(g); routeHi = { g, fade: [], labels: buses.hideLabels }; buses.hideLabels = true;
  // שאר הקווים: דהויים, בלי המספרים
  for (const [id, lg] of lineGroups) if (id !== L.id) lg.children.forEach(c => { routeHi.fade.push([c, c.visible, c.material.opacity]); if (c.isSprite) c.visible = false; else c.material.opacity = 0.18; });
  const og = lineGroups.get(L.id); if (og) { routeHi.own = [og, og.visible]; og.visible = false; }
}
function clearRouteHi() {
  if (!routeHi) return;
  scene.remove(routeHi.g); routeHi.g.traverse(o => { o.geometry?.dispose(); if (o.isMesh) o.material.dispose(); else if (o.isSprite) o.material.dispose(); });
  for (const [c, vis, op] of routeHi.fade) { c.visible = vis; c.material.opacity = op; }
  if (routeHi.own) routeHi.own[0].visible = routeHi.own[1];
  buses.hideLabels = routeHi.labels; routeHi = null;
  controls.maxDistance = 2600; look.fogMin.near = 0; look.fogMin.far = 0;
}
function startShift(L) {
  shift.plan(L);
  $('#dutyBody').innerHTML = `<p class="duty-line"><span class="num" style="background:${L.color}">${esc(L.def.number)}</span> אל ${esc(L.def.real?.dest || L.stops[L.stops.length - 1].name)} · ${L.stops.length} תחנות</p>${shift.sheetHTML()}`;
  $('#dutyAsk').hidden = false;
  $('#dutyAsk .card').scrollTop = 0; $('#panel').classList.add('min'); highlightRoute(L, 20);
  $('#dutyOther').onclick = () => { $('#dutyAsk').hidden = true; clearRouteHi(); askLine(); };
  $('#dutyGo').onclick = () => {
    $('#dutyAsk').hidden = true; clearRouteHi();
    // קדימה עד היציאה הראשונה, ונכנסים לאוטובוס שיוצא מהמסוף
    const t = shift.trip; while (sim.time < t.dep + 3600 && !(sim.time >= t.dep && shift.busFor(t))) { sim.tick(0.5); sim.events.length = 0; }
    buses.update(sim.lines, 0, 0);         // האוטובוס נוצר עכשיו — צריך את הדגם שלו לפני שנכנסים
    const b = shift.busFor(t); if (b) cams.modes.driver.drive(b); else toast('האוטובוס עוד לא יצא');
    $('#dhDuty').hidden = false;
  };
}
// פקח: בודקים את הנוסעים באוטובוס שעוקבים אחריו, בתחנה. מי שעלה בלי לשלם (sim.js: noTicket) — קנס. ניקוד: נקודה לכל
// נוסע שנבדק, ו-10 לכל תפיסה
const insp = { checked: 0, caught: 0, fines: 0, pts: 0 };
function inspCheck() {
  const b = cams.modes.follow.bus; if (!b) { toast('אין אוטובוס'); return; }
  if (b.state !== 'dwell') { toast('בודקים כשהאוטובוס עומד בתחנה'); return; }
  if (b.inspAt === b.next) { toast('כבר בדקתם באוטובוס הזה בתחנה הזו'); return; }
  b.inspAt = b.next;
  const pax = b.pax.filter(p => !p.role && !p.checked); let c = 0;
  for (const p of pax) { p.checked = true; if (p.noTicket) { c++; p.noTicket = false; } }
  insp.checked += pax.length; insp.caught += c; insp.fines += c * FINE; insp.pts += pax.length + c * 10;
  if (c) { bank.money += c * FINE; bank.today.fineIn = (bank.today.fineIn || 0) + c * FINE; bank.today.caught = (bank.today.caught || 0) + c; }
  toast(pax.length ? `נבדקו ${pax.length} נוסעים${c ? ` · ${c} בלי כרטיס — קנס ${money(c * FINE)}` : ' · לכולם היה כרטיס'}` : 'אין נוסעים חדשים לבדוק');
  renderInsp();
}
function placeInspHud() { const r = document.querySelector('.bar')?.getBoundingClientRect(); $('#inspHud').style.top = `${Math.round((r?.bottom || 60) + 8)}px`; }
addEventListener('resize', () => { if (!$('#inspHud').hidden) placeInspHud(); });
// עלייה לאוטובוס במבט פקח (js/inspfp.js) — כשהאוטובוס עומד בתחנה
// הכפתור "פקח" בכל תפקיד: עולים כפקח לאוטובוס ברשת הנוכחית — בלי להחליף תפקיד ובלי לאבד את המשחק.
// אוטובוס שעומד בתחנה — עולים מיד; אחרת מחכים לו בתחנה הבאה שלו (startWait)
function quickInspect() {
  if (fp?.bus || sw) return;                     // כבר באוטובוס או מחכים בתחנה
  const all = lines.flatMap(L => L.buses.filter(b => (b.state === 'drive' || b.state === 'dwell') && b.next < L.stops.length - 1));
  if (!all.length) { toast('אין אוטובוסים בדרך. צריך קו פעיל כדי לעלות כפקח'); return; }
  const pref = selectedLine ? all.filter(b => b.line === selectedLine) : [];
  const list = pref.length ? pref : all, f = cams.modes.follow.bus;
  const b = list.find(b => b.state === 'dwell') || (list.includes(f) ? f : list[Math.floor(Math.random() * list.length)]);
  cams.modes.follow.bus = b; boardFP();
}
function boardFP() {
  if (fp?.bus) return;
  const b = cams.modes.follow.bus; if (!b) { toast('אין אוטובוס'); return; }
  if (b.state !== 'dwell') { startWait(b); return; }
  cams.set('free'); $('#inspHud').hidden = true; document.body.classList.add('fpview'); plannerLayers(false);
  sim.ops.noteInspection(b.line);
  if (!fp.enter(b)) { toast('לא הצלחתי לעלות'); fp.g.onExit(); }
  else warmView();
  const r = document.querySelector('.bar')?.getBoundingClientRect(); $('#ifp').style.setProperty('--ifp-top', `${Math.round((r?.bottom || 60) + 8)}px`);
}
// המתנה בתחנה (פקח): עומדים על המדרכה בתחנה הבאה של האוטובוס, בגובה העיניים, עם טיימר עד שהוא מגיע.
// גרירה — מבט מסביב (360°) ולמעלה-למטה. האוטובוס עוצר בתחנה גם אם אף אחד לא מחכה בה (b.inspStop, sim.needStop),
// וכשהוא עומד — עולים אליו (boardFP). "מהר" — הזמן עובר פי 10 עד שהוא מגיע
let sw = null;
const swEta = (b, k) => b.state === 'dwell' && b.next === k ? 0 : Math.max(0, b.line.stopS[k] - b.s) / 7 + (b.state === 'dwell' ? 15 : 0);
function startWait(b) {
  const L = b.line; let k = b.next;
  if (k < L.stops.length - 1 && swEta(b, k) < 12) k++;          // כבר כמעט בתחנה — מחכים בתחנה שאחריה
  if (k >= L.stops.length - 1) { toast('האוטובוס בדרך לתחנה האחרונה. בחרו אוטובוס אחר'); return; }
  const S = L.stops[k], f = people.stopFrame(S); if (!f) { toast('לא מצאתי את התחנה'); return; }
  const eye = frameV(f, 1.0, 1.3, 0.12 + 1.57), look = frameV(f, -30, -1.5, 1.4).sub(eye);
  b.inspStop = k;
  sw = { b, k, S, eye, yaw: Math.atan2(look.x, look.z), pitch: 0, speed0: sim.speed || G.lastSpeed || 1, fast: false,
    cam: { near: camera.near, far: camera.far, fov: camera.fov } };
  cams.set('free'); controls.enabled = false; camAnim = null;
  $('#inspHud').hidden = true; document.body.classList.add('fpview'); plannerLayers(false);
  camera.near = 0.05; camera.far = 2500; camera.fov = THREE.MathUtils.clamp(2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(42)) / camera.aspect)), 70, 100); camera.updateProjectionMatrix();
  setSpeed(1);
  $('#swNum').textContent = L.def.number; $('#swNum').style.background = L.color;
  $('#swTxt').textContent = `מחכים לקו ${L.def.number} בתחנה: ${S.name || ''}`;
  $('#swFast').setAttribute('aria-pressed', 'false');
  const r = document.querySelector('.bar')?.getBoundingClientRect(); $('#swait').style.setProperty('--ifp-top', `${Math.round((r?.bottom || 60) + 8)}px`);
  $('#swait').hidden = false; stepWait(0); warmView();
}
function endWait(board) {
  if (!sw) return;
  const W = sw; sw = null; W.b.inspStop = null; $('#swait').hidden = true;
  camera.near = W.cam.near; camera.far = W.cam.far; camera.fov = W.cam.fov; camera.updateProjectionMatrix();
  setSpeed(W.speed0);
  if (board) { cams.modes.follow.bus = W.b; boardFP(); return; }
  controls.enabled = true; fp.g.onExit(null);
}
function stepWait() {
  if (!sw) return;
  const { b, k } = sw;
  if (!lines.some(L => L.buses.includes(b)) || b.next > k || b.state === 'park') { endWait(false); toast('האוטובוס לא הגיע לתחנה'); return; }
  if (b.state === 'dwell' && b.next === k) { endWait(true); return; }
  camera.position.copy(sw.eye);
  const c = Math.cos(sw.pitch);
  camera.lookAt(sw.eye.x + Math.sin(sw.yaw) * c, sw.eye.y + Math.sin(sw.pitch), sw.eye.z + Math.cos(sw.yaw) * c);
  const t = Math.ceil(swEta(b, k)), txt = t < 5 ? 'מגיע' : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  if ($('#swEta').textContent !== txt) $('#swEta').textContent = txt;
  // השעה שבה הקו מגיע (לפי שעון המשחק)
  const m = Math.floor((sim.time + t) / 60) % 1440, at = t < 5 ? 'הקו בתחנה עכשיו' : `בשעה ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  if ($('#swAt').textContent !== at) $('#swAt').textContent = at;
}
{ let d = null;
  canvas.addEventListener('pointerdown', e => { if (sw && e.isPrimary) { d = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture?.(e.pointerId); } });
  canvas.addEventListener('pointermove', e => { if (!sw || !d || !e.isPrimary) return;
    sw.yaw += (e.clientX - d.x) * 0.006; sw.pitch = THREE.MathUtils.clamp(sw.pitch - (e.clientY - d.y) * 0.005, -1.1, 1.1); d = { x: e.clientX, y: e.clientY }; });
  addEventListener('pointerup', () => { d = null; });
  addEventListener('keydown', e => { if (!sw) return; if (e.key === 'Escape') endWait(false);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') sw.yaw += e.key === 'ArrowLeft' ? 0.15 : -0.15; });
}
function renderInsp() {
  if ($('#inspHud').hidden) return;
  const b = cams.modes.follow.bus, L = b?.line;
  $('#ihNum').textContent = L ? L.def.number : '—'; if (L) $('#ihNum').style.background = L.color;
  const S = L && L.stops[Math.min(L.stops.length - 1, b.next)];
  $('#ihTxt').textContent = !b ? 'מחפשים אוטובוס…' : b.state === 'dwell' ? `בתחנה: ${S?.name || ''}` : `בדרך אל: ${S?.name || ''}`;
  $('#ihStat').textContent = `${b ? b.pax.filter(p => !p.role).length : 0} נוסעים · נבדקו ${insp.checked} · נתפסו ${insp.caught} · ניקוד ${insp.pts}`;
  $('#ihCheck').disabled = !b; $('#ihCheck').textContent = b && b.state !== 'dwell' ? 'לחכות לו בתחנה' : 'עלייה לאוטובוס';
}
// ---------- סדרן: כל קו כרצועה — תחנות כקווים קטנים, אוטובוסים כנקודות לפי האיחור; צפיפות ופערים מסומנים.
// הקשה על אוטובוס בוחרת אותו: החזקה בתחנה, ישר למסוף, רכב חלופי (בתקלה). לכל קו: "אוטובוס נוסף"
let dispSel = null, dispT = 0;

// Refresh the line overlay without reopening forms, rebuilding the bus pool,
// or replacing the stop IDs in the saved network.
function roadworksChanged(message){
  if(!G.ready)return;
  for(const L of lines){
    const g=lineGroups.get(L.id);
    if(!g||g.userData.path===L.poly)continue;
    const ribbon=g.children[0];
    if(!ribbon?.isMesh)continue;
    const mesh=routeMesh(L.poly,L.color).children[0];
    ribbon.geometry.dispose();ribbon.geometry=mesh.geometry;mesh.material.dispose();
    g.userData.path=L.poly;
    for(let i=0;i<L.stops.length;i++){
      const p=L.stops[i].world;
      if(p&&g.children[i+1]?.isSprite)g.children[i+1].position.set(p.x,5.2,p.z);
    }
    const meta=[...document.querySelectorAll('.lcard')].find(c=>c.dataset.line===String(L.id))?.querySelector('.lhead .lmeta');
    if(meta)meta.textContent=lineDistance(L);
  }
  if(message)toast(message);
  renderDispatch(true);
}
function lineDistance(L){
  return L.stops.length+' תחנות · '+(L.poly.length/1000).toFixed(1)+' ק"מ'+
    (L.roadwork?.alt?' · תחנה חלופית '+L.roadwork.alt.name:L.roadwork?' · מעקף זמני':'');
}
function workPanel(){
  const box=$('#roadworks'),W=sim.works,a=W.active;
  const info=$('#workInfo'),options=$('#workOptions'),choice=$('#workLine');
  box.hidden=dispView!=='live';
  if(box.hidden)return;
  const enabled=sim.ops.incidents&&!sim.ops.inShift;
  const h=clockText(Math.floor(sim.time/3600)*3600);
  const text=a?(a.ending?'הכביש נפתח · ממתינים לסיום המעקף':'חסימה עד '+clockText(a.until)):
    enabled?'סיכוי בשעה '+h+' · '+W.chance+'%':'אירועים אוטומטיים כבויים';
  if(info.textContent!==text)info.textContent=text;
  options.hidden=!!a;
  $('#workActive').hidden=!a;
  if(a){
    const details=a.tracks.filter(t=>!t.L.retired).map(t=>{
      const k=t.changed[0],prefix='קו '+t.L.def.number+' · ';
      if(t.alt)return prefix+'במקום '+t.base.stops.find((s,i)=>s!==t.diversion.stops[i]).name+' עוצרים ב'+t.alt.name+' ('+(t.alt.code||t.alt.id)+')';
      return prefix+'בין '+t.L.stops[k].name+' ל'+t.L.stops[k+1].name+' · תוספת '+Math.round(t.extra)+' מ׳';
    }).join('\n');
    const desc=$('#workDescription');
    if(desc.textContent!==details)desc.textContent=details;
    $('#workEnd').hidden=$('#workShow').hidden=!!a.ending;
    return;
  }
  const routes=lines.filter(L=>sim.inService(L));
  const key=JSON.stringify(routes.map(L=>[L.id,L.def.number,L.stops.at(-1).name]));
  if(choice.dataset.routes!==key){
    const was=choice.value;
    choice.replaceChildren(...routes.map(L=>new Option('קו '+L.def.number+' · '+L.stops.at(-1).name,L.id)));
    if(routes.some(L=>String(L.id)===was))choice.value=was;
    choice.dataset.routes=key;
  }
  options.hidden=!routes.length;
}
function setupWorks(){
  $('#workStart').onclick=()=>{
    const L=lines.find(l=>String(l.id)===$('#workLine').value);
    const terminal=$('#workKind').value==='terminal';
    if(!L||!sim.works.start(L,terminal)){
      toast(terminal?'אין כרגע תחנה חלופית מתאימה לכל הקווים. נסו קו אחר או המתינו לפינוי המסוף.':'אין כרגע מעקף פנוי לכל הקווים. נסו קו אחר או המתינו שהאוטובוס יעבור.');
      return;
    }
    $('#workShow').click();
  };
  $('#workEnd').onclick=()=>{sim.works.finish();workPanel();};
  $('#workShow').onclick=()=>{
    const a=sim.works.active;if(!a||a.ending)return;
    if(cams.current!=='free')cams.set('free');
    const pts=[[a.x,a.y]];
    for(const t of a.tracks){
      for(const k of t.changed)pts.push(...legPoints(t.diversion,k+1));
    }
    focusPlan(pts);
  };
}

const ICON = { works:'🚧', spare: '🧑', cancel: '✕', break: '⚠', late: '⏱', jam: '🚦', report: '📋', fixed: '✓', hold: '⏸', express: '⏩', reserve: '🚌' };
function renderDispatch(force) {
  if (!$('[data-pane="dispatch"]')?.classList.contains('on')) return;
  const now = performance.now(); if (!force && now - dispT < 900) return; dispT = now;
  workPanel();
  if (dispView === 'sched') { renderSched(); return; }
  const act = lines.filter(L => sim.inService(L));
  const W = 360, X0 = 12, X1 = W - 12;
  const strips = act.map(L => {
    const len = L.poly.length, x = s => X1 - (X1 - X0) * s / len;          // מימין לשמאל, כמו הקריאה
    const cyc = lineCycle(L), plan = len * L.def.headway * 60 / Math.max(60, cyc.run);
    const bs = L.buses.filter(b => b.state === 'drive' || b.state === 'dwell').sort((a, b) => b.s - a.s);
    // אוטובוסים כמעט באותו מקום (למשל שלושה באותה תחנה): הנקודות נפרשות זו לצד זו (12 לפחות ביניהן), כדי שכל אחד ייראה
    const px = bs.map(b => x(b.s)), MIN = 12;
    for (let i = 0; i < px.length;) {
      let j = i; while (j + 1 < px.length && px[j + 1] - px[j] < MIN) j++;
      if (j > i) { const c = (px[i] + px[j]) / 2; for (let k = i; k <= j; k++) px[k] = Math.min(X1, Math.max(X0, c + (k - i - (j - i) / 2) * MIN)); }
      i = j + 1;
    }
    let bands = '';
    for (let i = 1; i < bs.length; i++) { const g = bs[i - 1].s - bs[i].s, cls = g < plan * 0.4 ? 'bunch' : g > plan * 1.8 ? 'gap' : '';
      // הרצועה מכסה את שתי הנקודות ועוד קצת מכל צד — גם כשהן צמודות
      if (cls) { const a = px[i - 1] - (cls === 'bunch' ? 10 : 0), b = px[i] + (cls === 'bunch' ? 10 : 0); bands += `<rect class="${cls}" x="${a.toFixed(1)}" y="13" width="${(b - a).toFixed(1)}" height="18" rx="6"/>`; } }
    const jams = sim.ops.jams.filter(j => j.L === L).map(j => `<rect class="jam" x="${x(L.stopS[j.k + 1])}" y="18" width="${x(L.stopS[j.k]) - x(L.stopS[j.k + 1])}" height="8"/>`).join('');
    const ticks = L.stopS.map(s => `<line x1="${x(s)}" x2="${x(s)}" y1="17" y2="27"/>`).join('');
    // תקלה ואיחור מצוירים אחרונים (מעל), והנבחר — הכי למעלה
    const rank = b => (dispSel === b.id ? 4 : 0) + (b.broken ? 2 : 0) + ((b.delay || 0) > 120 ? 1 : 0);
    const dots = bs.map((b, i) => [b, px[i]]).sort((p, q) => rank(p[0]) - rank(q[0])).map(([b, cx]) => { const d = (b.delay || 0) / 60, col = b.broken ? '#d03b3b' : d > 5 ? '#d03b3b' : d > 2 ? '#eda100' : '#1baf7a';
      return `<g class="bus${dispSel === b.id ? ' sel' : ''}" data-bus="${b.id}"><circle cx="${cx.toFixed(1)}" cy="22" r="${dispSel === b.id ? 9 : 7}" fill="${col}"/>${b.broken ? `<text x="${cx.toFixed(1)}" y="26" text-anchor="middle">!</text>` : ''}<circle class="hit" cx="${cx.toFixed(1)}" cy="22" r="${Math.min(16, MIN / 2 + 1)}"/></g>`; }).join('');
    const sel = bs.find(b => b.id === dispSel);
    const late = bs.filter(b => (b.delay || 0) > 120).length, bunch = (bands.match(/bunch/g) || []).length, gaps = (bands.match(/class="gap/g) || []).length;
    const info = sel ? `<div class="dsel"><b>אוטובוס ${sel.id}</b> · ${sel.broken ? '<span class="bad">תקלה</span>' : `איחור ${Math.round((sel.delay || 0) / 60)} דק'`} · ${sel.pax.filter(p => !p.role).length} נוסעים${sel.express ? ' · ישר למסוף' : ''}
        <div class="dbtns"><button data-act="drive" data-b="${sel.id}" data-l="${L.id}" class="primary">מבט נהג</button><button data-act="hold" data-b="${sel.id}" data-l="${L.id}">החזקה 1 דק'</button><button data-act="express" data-b="${sel.id}" data-l="${L.id}" ${sel.express ? 'disabled' : ''}>ישר למסוף</button>${sel.broken ? `<button data-act="fix" data-b="${sel.id}" data-l="${L.id}">${sim.ops.inShift ? `אוטובוס רזרבה (${sim.ops.shift.res.bus})` : `רכב חלופי (${money(RESERVE_COST)})`}</button>` : ''}${sel.lateDrv ? `<button data-act="spare" data-b="${sel.id}" data-l="${L.id}">נהג מחליף (${sim.ops.shift?.res.drv ?? 0})</button>` : ''}</div></div>` : '';
    return `<div class="dline"><div class="dhead"><span class="num sm" style="background:${L.color}">${esc(L.def.number)}</span><span class="lmeta">כל ${L.def.headway} דק' · ${bs.length} בדרך${late ? ` · <span class="bad">${late} מאחרים</span>` : ''}${bunch ? ` · <span class="bad">צפיפות</span>` : ''}${gaps ? ` · <span class="warnt">פער</span>` : ''}</span>
      <button class="dres" data-act="reserve" data-l="${L.id}">אוטובוס נוסף</button></div>
      <svg viewBox="0 0 ${W} 44" class="dstrip"><line class="track" x1="${X0}" x2="${X1}" y1="22" y2="22"/>${jams}${bands}${ticks}${dots}</svg>${info}</div>`;
  }).join('');
  const log = sim.ops.log.slice(0, 12).map(e => `<li><span class="lmeta">${clockText(e.t)}</span> ${ICON[e.type] || '•'} ${e.line ? `<span class="num sm" style="background:${e.color}">${esc(e.line)}</span> ` : ''}${esc(e.txt)}</li>`).join('');
  const html = `${dispSwitch()}${act.length ? strips : '<p class="hint">אין קווים פעילים.</p>'}
    <div class="dkey"><span><i style="background:#1baf7a"></i>בזמן</span><span><i style="background:#eda100"></i>איחור 2–5 דק'</span><span><i style="background:#d03b3b"></i>איחור / תקלה</span><span><i class="kb"></i>צפיפות</span><span><i class="kg"></i>פער</span><span><i class="kj"></i>פקק</span></div>
    <h4>יומן אירועים</h4>${log ? `<ul class="dlog">${log}</ul>` : `<p class="hint">${modeOf(bank).toggles && bank.settings.incidents === false ? 'האירועים כבויים (הגדרות בלשונית "קופה").' : 'עוד אין אירועים.'}</p>`}`;
  const box = $('#dispBody'); if (box.dataset.html !== html) { box.dataset.html = html; box.innerHTML = html; }
}
// ---------- סידור רכבים ונהגים (sched.js): סיכום, וגאנט לכל רכב ולכל נהג. הזמן מימין לשמאל, כמו הרצועות של הסדרן
let dispView = 'live';
const SHORT = { mini: 'מיניבוס', emini: 'מיניבוס חשמלי', std: 'רגיל', artic: 'מפרקי', coach: 'בין-עירוני', elec: 'חשמלי' };
const dispSwitch = () => `<div class="dsw" role="tablist"><button type="button" data-dv="live" class="${dispView === 'live' ? 'on' : ''}">מצב הקווים</button><button type="button" data-dv="sched" class="${dispView === 'sched' ? 'on' : ''}">סידור רכבים ונהגים</button></div>`;
// נהגים חסרים (קו חדש או שינוי): מגייסים אותם יחד עם השמירה, בדמי גיוס
function autoHire() {
  const S = sim.roster; S.dirty = true; S.ensure();
  const need = S.plan?.ideal.drvPool || 0, have = bank.drivers || 0;
  if (need > have) hireDrivers(need - have, true);
}
function hireDrivers(n, auto) {
  const S = sim.roster, have = bank.drivers || 0;
  if (n < 0) { bank.drivers = Math.max(0, have + n); S.dirty = true; toast(`נהג שוחרר. נשארו ${bank.drivers} נהגים`); bank.save(sim.time); return; }
  if (!n) { n = Math.max(0, (S.plan?.ideal.drvPool || 0) - have); if (!n) { toast('יש מספיק נהגים לסידור של היום'); return; } }
  const cost = n * DRIVER_HIRE;
  if (!career.creative && bank.money - cost < 0) { toast(auto ? `אין כסף לגייס ${n} נהגים — חלק מהנסיעות יבוטלו (לשונית "סדרן")` : 'אין מספיק כסף לגיוס'); return; }
  bank.spend('hire', cost); bank.drivers = have + n; S.dirty = true; bank.save(sim.time);
  toast(`גויסו ${n} נהגים (${money(cost)}). יש ${bank.drivers} נהגים`);
  renderMoney();
}
function renderSched() {
  const S = sim.roster; S.ensure();
  const P = S.plan, c = S.stats(), box = $('#dispBody');
  if (!P || !P.trips.length) { const html = `${dispSwitch()}<p class="hint">אין עדיין נסיעות לסדר. קווים עם רכבים יופיעו כאן.</p>`; if (box.dataset.html !== html) { box.dataset.html = html; box.innerHTML = html; } return; }
  const byId = new Map(lines.map(L => [L.id, L]));
  const t0 = Math.floor(Math.min(...P.trips.map(x => x.dep)) / 3600) * 3600, t1 = Math.ceil(Math.max(...P.trips.map(x => x.arr)) / 3600) * 3600, span_ = Math.max(3600, t1 - t0);
  const pos = t => ((t - t0) / span_ * 100).toFixed(2);
  const w = (a, b) => Math.max(0.5, (b - a) / span_ * 100).toFixed(2);
  const step = span_ > 12 * 3600 ? 3 : 2, ticks = [];
  for (let t = t0; t <= t1; t += 3600 * step) ticks.push(`<span style="right:${pos(t)}%">${clockText(t).slice(0, 2)}</span>`);
  const now = sim.time >= t0 && sim.time <= t1 ? `<i class="gnow" style="right:${pos(sim.time)}%"></i>` : '';
  const blk = x => { const L = byId.get(x.lid) || x.L, st = x.cancel ? ' gx' : x.status === 'done' || x.status === 'run' ? '' : ' gp';
    return `<b class="gb${st}${x.up ? ' gup' : ''}" style="right:${pos(x.dep)}%;width:${w(x.dep, x.arr)}%;background:${L.color}" title="קו ${esc(L.def.number)} ${clockText(x.dep)}–${clockText(x.arr)}${x.up ? ' · רכב גדול יותר' : ''}">${x.up ? '↑' : x.swap ? '⇄' : ''}</b>`; };
  const typeRank = t => SIZE[t] * 10 + TYPE_ORDER.indexOf(t);
  const vRows = [...P.vehicles].sort((a, b) => typeRank(a.type) - typeRank(b.type) || a.n - b.n).map(v => {
    const live = v.bus ? ' · בדרך' : '';
    return `<div class="grow"><span class="glab">${SHORT[v.type]} ${v.n}<small>${v.trips.length} נסיעות${live}</small></span><span class="gtrk">${now}${v.trips.map(blk).join('')}</span></div>`; }).join('');
  const me = shift?.on && shift.duty ? shift.duty.id : null;
  const aud = new Map(S.constructor.audit(P).map(a => [a.id, a]));
  const dRows = P.drivers.map(d => { const a = aud.get(d.id), h = a ? (a.shift / 3600).toFixed(1) : '0', mc = a ? (a.maxCont / 3600).toFixed(1) : '0';
    return `<div class="grow${me === d.id ? ' gme' : ''}"><span class="glab">${esc(driverName(d))}${me === d.id ? ' (אתם)' : ''}<small>${h} ש' · רצוף ${mc}</small></span><span class="gtrk">${now}<em class="gsh" style="right:${pos(d.start)}%;width:${w(d.start, d.end)}%"></em>${d.trips.map(blk).join('')}</span></div>`; }).join('');
  const cx = P.trips.filter(x => x.cancel);
  const cRow = cx.length ? `<div class="grow"><span class="glab">${cx.some(x => x.status !== 'cancel' && x.dep > sim.time) ? 'בוטלו / לא ייצאו' : 'בוטלו'}<small>${cx.length} נסיעות</small></span><span class="gtrk">${now}${cx.map(blk).join('')}</span></div>` : '';
  const types = TYPE_ORDER.filter(t => P.pool[t] || P.used[t] || P.ideal.veh[t]).map(t => `${TYPES[t].name}: ${P.used[t]} בשימוש מתוך ${P.pool[t]}${P.ideal.veh[t] > P.pool[t] ? ` <span class="bad">(צריך ${P.ideal.veh[t]})</span>` : ''}`).join(' · ');
  const whyOf = w => Object.entries(w).map(([r, n]) => `${r}: ${n}`).join(' · '), sp = c.split, why = whyOf(sp.whyPast), whyA = whyOf(sp.whyAhead);
  // אזהרה: הביקוש בשעת השיא גדול מהמקומות בסוג הרכב של הקו (הסידור לא מחליף לרכב גדול לבד)
  const warn = lines.filter(L => S.managed(L)).map(L => {
    const a = P.byLine.get(L.id) || []; let worst = null;
    for (let h = 0; h < 24; h++) { const want = L.stats.hWant[h]; if (want < 15) continue; const cap = a.filter(x => !x.cancel && Math.floor((x.dep % 86400) / 3600) === h).length * TYPES[typeOf(L.def)].cap; if (want > cap && (!worst || want - cap > worst.d)) worst = { h, want, cap, d: want - cap }; }
    return worst ? `<li><span class="num sm" style="background:${L.color}">${esc(L.def.number)}</span> בשעה ${String(worst.h).padStart(2, '0')}:00 רצו לעלות ${num(worst.want)} ויש מקום ל-${num(worst.cap)} ב${TYPES[typeOf(L.def)].name}. כדאי רכב גדול יותר או תדירות גבוהה יותר</li>` : '';
  }).join('');
  const html = `${dispSwitch()}
    <div class="sgrid">
      <div class="scell"><b>${c.vehUsed}</b><span>רכבים בסידור · ${c.owned} בצי</span><small>צריך ${c.vehNeed} לכל הנסיעות · בלי שיתוף בין קווים: ${c.alone}</small></div>
      <div class="scell"><b>${c.drvUsed}</b><span>נהגים בסידור · ${c.hired === Infinity ? '—' : c.hired} מגויסים</span><small>צריך ${P.ideal.drvPool} לרכבים שיש</small></div>
      <div class="scell${sp.past ? ' sbad' : ''}"><b>${sp.past}</b><span>נסיעות בוטלו היום · מתוך ${c.trips}</span><small>${why || 'אין ביטולים'}${sp.ahead ? `<br><span class="warnt">ועוד ${sp.ahead} בהמשך היום לא ייצאו — ${whyA}</span>` : ''}</small></div>
    </div>
    <p class="lmeta">${types}${c.up ? ` · ${c.up} נסיעות ברכב גדול מהקו (↑)` : ''}</p>
    <div class="dbtns"><button data-hire="1">גיוס נהג (${money(DRIVER_HIRE)})</button><button data-hire="-1" ${bank.drivers ? '' : 'disabled'}>שחרור נהג</button>${P.ideal.drvPool > (bank.drivers || 0) ? `<button class="primary" data-hire="0">גיוס החסרים (${P.ideal.drvPool - (bank.drivers || 0)})</button>` : ''}</div>
    ${warn ? `<ul class="dlist swarn">${warn}</ul>` : ''}
    <div class="glegend">${lines.filter(L => S.managed(L) && P.byLine.has(L.id)).map(L => `<span><i style="background:${L.color}"></i>${esc(L.def.number)}${L.def.real ? ` אל ${esc(L.def.real.dest)}` : ''}</span>`).join('')}${P.trips.some(x => x.up && !x.cancel) ? '<span><i class="gupk">↑</i>רכב גדול מהקו</span>' : ''}<span><i class="gxk"></i>בוטלה</span></div>
    <h4>רכבים</h4><div class="gantt"><div class="gax">${ticks.join('')}</div>${vRows || '<p class="hint">אין רכבים בסידור.</p>'}${cRow}</div>
    <h4>נהגים</h4><div class="gantt"><div class="gax">${ticks.join('')}</div>${dRows || '<p class="hint">אין נהגים בסידור.</p>'}</div>
    <p class="hint">נהג נוהג עד ${MAX_DRIVE / 3600} שעות ברצף ואז הפסקה של ${BREAK / 60} דק' לפחות (או החלפה במסוף), ומשמרת עד ${MAX_SHIFT / 3600} שעות. רכב שמסיים נסיעה לוקח את הנסיעה הבאה מאותו מסוף או ממסוף קרוב, גם בקו אחר. ↑ — רכב גדול מהסוג של הקו (רק כשזה חוסך רכב או מונע ביטול). ⇄ — חשמלי במקום רגיל או להפך. שכר נהג ₪${DRIVER_WAGE} לכל שעה במשמרת (גם הפסקות והמתנה), וגיוס עולה ${money(DRIVER_HIRE)} לנהג.</p>`;
  if (box.dataset.html !== html) { box.dataset.html = html; box.innerHTML = html; }
}
function dispatchAction(e) {
  const sw = e.target.closest('[data-dv]'); if (sw) { dispView = sw.dataset.dv; renderDispatch(true); return; }
  const hb = e.target.closest('[data-hire]'); if (hb) { hireDrivers(+hb.dataset.hire); renderDispatch(true); return; }
  const g = e.target.closest('[data-bus]'); if (g) { dispSel = dispSel === +g.dataset.bus ? null : +g.dataset.bus; renderDispatch(true); return; }
  const a = e.target.closest('[data-act]'); if (!a) return;
  const L = lines.find(x => x.id === a.dataset.l), b = L?.buses.find(x => x.id === +a.dataset.b);
  if (a.dataset.act === 'drive' && b) { cams.modes.driver.drive(b); return; }
  if (a.dataset.act === 'hold' && b) { sim.ops.hold(b, 60); toast('האוטובוס יחכה דקה נוספת בתחנה'); }
  if (a.dataset.act === 'express' && b) { sim.ops.express(b); toast('האוטובוס נוסע ישר למסוף — מוריד נוסעים ולא אוסף'); }
  const sh = sim.ops.inShift;
  if (a.dataset.act === 'fix' && b) toast(sim.ops.reserve(L, b) ? (sh ? 'אוטובוס רזרבה בדרך' : `רכב חלופי בדרך: ${money(RESERVE_COST)}`) : 'לא נשארו אוטובוסי רזרבה');
  if (a.dataset.act === 'spare' && b) { const e = sim.ops.shift?.inc.find(e => e.kind === 'late' && e.bus === b && !e.closed); toast(e && sim.ops.shift.spare(e) ? 'נהג מחליף יוצא — האוטובוס ייצא תוך דקה' : 'לא נשארו נהגים מחליפים'); }
  if (a.dataset.act === 'reserve' && L) toast(sim.ops.reserve(L) ? (sh ? 'אוטובוס רזרבה יוצא עכשיו מהמסוף' : 'אוטובוס נוסף יוצא עכשיו מהמסוף') : sh ? 'צריך אוטובוס רזרבה ונהג מחליף — לא נשארו' : 'אין רכב פנוי במסוף — הוסיפו רכבים לקו');
  renderDispatch(true);
}
// ---------- משחק: התחלה מחדש, ושמירות בשם (נוסף לשמירה האוטומטית). הכל ב-localStorage בתוך try/catch
const SLOTS_KEY = cityKey('slots.v1');     // לכל עיר שמירות משלה (קריית מלאכי: busgame.kiryat-malachi.slots.v1, כמו תמיד)
function readSlots() { try { const a = JSON.parse(localStorage.getItem(SLOTS_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }
function writeSlots(a) { try { localStorage.setItem(SLOTS_KEY, JSON.stringify(a)); return true; } catch { return false; } }
const dayTime = t => `יום ${dayOf(t)}, ${clockText(t)}`;
function saveSlot(name) {
  const now = new Date(), stamp = now.toLocaleDateString('he-IL') + ' ' + now.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  const slot = { id: 'S' + Date.now().toString(36), name: name || `${stamp} · ${money(bank.money)}`, at: Date.now(), time: sim.time, money: bank.money,
    lines: JSON.parse(JSON.stringify(lineDefs)), bank: JSON.parse(JSON.stringify(bank.snapshot(sim.time))) };
  const a = readSlots(); a.unshift(slot);
  if (!writeSlots(a.slice(0, 20))) { toast('לא הצלחתי לשמור — אין מקום בדפדפן'); return null; }
  if (cloud?.on) cloud.put(slot.id, { ...slot, kind: 'slot', title: slot.name, nl: slot.lines.length }, bank.mode).then(() => cloud.refresh()).then(renderSlots);
  renderSlots(); return slot;
}
// טוען משחק: הקווים, הצי, הקופה והשעה כמו שהיו
async function loadSlot(id) {
  let sl = readSlots().find(x => x.id === id);
  if (!sl && cloud?.on) { const r = await cloud.get(id); sl = r?.data; if (sl) { sl.id = id; const a = readSlots(); a.unshift(sl); writeSlots(a.slice(0, 20)); } }
  if (!sl) { toast('לא הצלחתי לטעון את המשחק'); return; }
  applySave(sl);
  toast(`נטען: ${sl.name}`);
}
// טעינה של משחק שמור (שמירה בשם, או השמירה האוטומטית מהענן): הקווים, הצי, הקופה והשעה
function applySave(sl) {
  cancelPlanning(); $('#modeAsk').hidden = true;
  for (const L of [...lines]) removeLine(L, false);
  sim.time = sl.time; sim.works.reset(); sim.resetStops(); sim.resetToday(); sim.pending = []; sim.ops.shift = null;
  const nb = new Bank(sl.bank, sl.time); bank.money = nb.money; bank.today = nb.today; bank.history = nb.history;
  const changedMode=bank.mode!==nb.mode;bank.mode = nb.mode;if(changedMode)rebuildDemand(); applyPrices(nb.mode); bank.career = nb.career || (MODES[nb.mode].stages ? newCareer() : null);
  bank.inspectors = nb.inspectors; bank.drivers = nb.drivers; sim.roster.plan = null; sim.roster.dirty = true; bank.reports = nb.reports; bank.settings = nb.settings; bank.role = nb.role; renderOps();
  bank.resSeed = nb.resSeed; sim.works.schedule(); bank.cityNews = nb.cityNews; bank.warnings = nb.warnings; bank.inspHist = nb.inspHist; resetResidents(false);
  if (nb.wasHard) setTimeout(() => toast(HARD_GONE), 3400);          // אחרי ההודעה על הטעינה
  if (MODES[nb.mode].stages && !nb.career) { career.payStops(sl.lines.flatMap(d => d.stopIds)); }
  lineDefs = [];
  for (const d of sl.lines) { const dd = JSON.parse(JSON.stringify(d)); lineDefs.push(dd); addLine(dd, false); }
  saveLines(lineDefs); bank.save(sim.time);
  applyModeUI(); renderLines(); renderMoney(); renderSlots(); renderMissions(); showTab('lines');
  applyRoleUI(false);
}
function deleteSlot(id) { writeSlots(readSlots().filter(x => x.id !== id)); cloud?.del(id); renderSlots(); }

// ---------- ענן (cloud.js): השמירה האוטומטית והשמירות בשם מסונכרנות כשמחוברים; המכשיר נשאר הראשי
function autoPayload() {
  return { kind: 'auto', title: 'שמירה אוטומטית', at: Date.now(), time: sim.time, money: bank.money, nl: lineDefs.length,
    lines: JSON.parse(JSON.stringify(lineDefs)), bank: JSON.parse(JSON.stringify(bank.snapshot(sim.time))) };
}
const coreHash = d => hash(JSON.stringify({ l: d.lines, m: Math.round(d.bank?.money ?? d.money), t: Math.round((d.time || 0) / 60), c: d.bank?.career, r: d.bank?.reports?.length }));
let pushedHash = '', wiping = false;
const CLOUD_META = 'busgame.cloud.meta.v1';
async function pushAuto(force) {
  const d = autoPayload(), h = coreHash(d);
  if (!force && h === pushedHash) return;
  const r = await cloud.put('auto', d, bank.mode);
  if (r) { pushedHash = h; cloud.setMeta({ syncedAt: r.updated_at, syncedHash: h }); }
}
// אחרי התחברות / בטעינה: משווים את השמירה האוטומטית בענן לזו שבמכשיר. החדשה מנצחת; אם שתיהן השתנו — שואלים
async function cloudStart() {
  await cloud.refresh();
  const remote = await cloud.get('auto'); renderSlots();
  const local = autoPayload(), lh = coreHash(local), m = cloud.meta();
  // אחרי "התחל מחדש" (בלי מחיקת הענן): המשחק שבענן נשמר שם כשמירה בשם, ולא נטען בחזרה. בלי רשת — ננסה בפעם הבאה
  if (m.reset) {
    if (remote?.data?.lines) {
      const id = 'S' + Date.now().toString(36), nm = 'לפני התחלה מחדש';
      if (!(await cloud.put(id, { ...remote.data, kind: 'slot', id, name: nm, title: nm, nl: remote.data.lines.length }, remote.mode))) return;
      await cloud.refresh(); renderSlots();
    }
    cloud.setMeta({ reset: 0 }); await pushAuto(true); return;
  }
  if (!remote) { await pushAuto(true); return; }
  const rd = remote.data, rh = coreHash(rd);
  if (rh === lh) { pushedHash = lh; cloud.setMeta({ syncedAt: remote.updated_at, syncedHash: lh }); return; }
  const remoteChanged = !m.syncedAt || remote.updated_at > m.syncedAt, localChanged = !m.syncedHash || m.syncedHash !== lh;
  const empty = !lineDefs.length && bank.history.length === 0;
  if (remoteChanged && (!localChanged || empty)) { applySave({ ...rd, name: 'השמירה מהענן' }); pushedHash = rh; cloud.setMeta({ syncedAt: remote.updated_at, syncedHash: rh }); toast('נטען המשחק השמור בענן'); return; }
  if (!remoteChanged) { await pushAuto(true); return; }
  // שתיהן השתנו — שואלים
  const desc = d => `יום ${dayOf(d.time)}, ${clockText(d.time)} · ${money(d.money ?? d.bank?.money)} · ${d.nl ?? d.lines.length} קווים`;
  $('#cloudBody').innerHTML = `<p>המשחק השתנה גם במכשיר הזה וגם בענן (ממכשיר אחר). איזה מהם להמשיך?</p>
    <p><b>בענן</b> (נשמר ${new Date(remote.updated_at).toLocaleString('he-IL')}): ${desc(rd)}</p><p><b>במכשיר הזה</b>: ${desc(local)}</p>
    <p class="hint">המשחק שלא נבחר נשמר בשמירות בשם, כדי שלא ילך לאיבוד.</p>`;
  $('#cloudAsk').hidden = false;
  $('#cloudRemote').onclick = async () => { $('#cloudAsk').hidden = true; saveSlot('לפני טעינה מהענן'); applySave({ ...rd, name: 'השמירה מהענן' }); pushedHash = rh; cloud.setMeta({ syncedAt: remote.updated_at, syncedHash: rh }); toast('נטען המשחק מהענן'); };
  $('#cloudLocal').onclick = async () => { $('#cloudAsk').hidden = true; const a = readSlots(); a.unshift({ ...rd, id: 'S' + Date.now().toString(36), name: 'מהענן (לפני החלפה)' }); writeSlots(a.slice(0, 20)); renderSlots(); await pushAuto(true); toast('המשחק מהמכשיר הזה נשמר בענן'); };
}
let accMode = '', lastCloudErr = '';
function renderAccount() {
  const box = $('#accountBox'); if (!box || !cloud) return;
  const why = /fetch|network|load/i.test(cloud.err) ? 'אין חיבור לרשת' : cloud.err.slice(0, 80);
  const err = cloud.err ? `<div class="cnote">הסנכרון לענן לא הצליח (${esc(why)}). המשחק נשמר במכשיר, וננסה שוב בעוד דקה.</div>` : '';
  const busy = cloud.busy ? '<span class="lmeta"> · רגע…</span>' : '';
  const privacy = `<p class="hint privacy">שמירה בענן היא לבחירתכם: נשמרים רק שם המשתמש והמשחקים השמורים, והם משמשים רק את המשחק באתר הזה. אפשר למחוק אותם בכל רגע ("מחיקת הנתונים שלי").</p>`;
  const form = (what) => `<form class="accform" data-form="${what}"><label>שם משתמש <input name="u" autocomplete="username" dir="ltr" placeholder="lowercase, 3–24" required></label>
    <label>סיסמה <input name="p" type="password" autocomplete="${what === 'in' ? 'current-password' : 'new-password'}" dir="ltr" minlength="6" required></label>
    <div class="row"><button type="button" data-acc="cancel">ביטול</button><button type="submit" class="primary">${what === 'in' ? 'כניסה' : what === 'up' ? 'הרשמה' : 'שמירת שם וסיסמה'}</button></div>
    <p class="hint">שם משתמש: אותיות באנגלית, ספרות, נקודה, מקף או קו תחתון.</p></form>`;
  let html;
  if (!cloud.on) {
    html = `<h4>חשבון ושמירה בענן${busy}</h4>${err}${privacy}
      ${accMode ? form(accMode) : `<div class="col-btns"><button type="button" data-acc="anon" class="primary">שמירה בענן בלי חשבון</button>
      <div class="row game-btns"><button type="button" data-acc="in">כניסה</button><button type="button" data-acc="up">הרשמה</button></div>
      ${GOOGLE ? '<button type="button" data-acc="google">כניסה עם Google</button>' : ''}</div>`}`;
  } else {
    const m = cloud.meta(), when = m.syncedAt ? new Date(m.syncedAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : '—';
    html = `<h4>חשבון ושמירה בענן${busy}</h4>${err}
      <p>${cloud.anon ? 'מחוברים <b>בלי חשבון</b>. השמירות בענן קשורות למכשיר הזה — כדי לפתוח אותן במכשיר אחר, קבעו שם משתמש וסיסמה.' : `מחוברים בתור <b dir="ltr">${esc(cloud.username)}</b>.`}</p>
      <p class="lmeta">☁ סונכרן לאחרונה: ${when}. השמירה האוטומטית והשמירות בשם עולות לענן מעצמן.</p>
      ${accMode ? form(accMode) : `<div class="col-btns">${cloud.anon ? '<button type="button" data-acc="upgrade" class="primary">קביעת שם משתמש וסיסמה</button>' : ''}
      <div class="row game-btns"><button type="button" data-acc="sync">סנכרון עכשיו</button><button type="button" data-acc="out">התנתקות</button></div>
      <button type="button" data-acc="wipe" class="del">מחיקת הנתונים שלי</button></div>`}${privacy}`;
  }
  if (cloud.err && cloud.err !== lastCloudErr) toast('הסנכרון לענן לא הצליח — המשחק נשמר במכשיר');
  lastCloudErr = cloud.err;
  if (box.dataset.html !== html) { box.dataset.html = html; box.innerHTML = html; }
}
async function accountAction(a) {
  if (a === 'anon') { if (await cloud.startAnon()) { toast('המשחק יישמר גם בענן'); cloudStart(); } }
  else if (a === 'in' || a === 'up' || a === 'upgrade') { accMode = a; renderAccount(); $('#accountBox input')?.focus(); }
  else if (a === 'cancel') { accMode = ''; renderAccount(); }
  else if (a === 'google') cloud.google();
  else if (a === 'sync') { await pushAuto(true); await cloud.refresh(); renderSlots(); if (!cloud.err) toast('סונכרן לענן'); }
  else if (a === 'out') { await cloud.signOut(); pushedHash = ''; renderSlots(); toast('התנתקתם. המשחק ממשיך במכשיר הזה'); }
  else if (a === 'wipe') {
    const b = $('#accountBox [data-acc="wipe"]');
    if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'כל השמירות בענן יימחקו. לחצו שוב'; return; }
    if (await cloud.deleteAll()) { pushedHash = ''; renderSlots(); toast('השמירות שלכם בענן נמחקו'); }
  }
  renderAccount();
}
async function accountSubmit(f) {
  const u = f.u.value.trim().toLowerCase(), p = f.p.value;
  if (!userOk(u)) { toast('שם משתמש: 3–24 תווים, אותיות באנגלית, ספרות, נקודה, מקף או קו תחתון'); return; }
  const what = f.dataset.form;
  const r = what === 'in' ? await cloud.signIn(u, p) : await cloud.signUp(u, p);
  if (!r) { toast(what === 'in' ? 'הכניסה לא הצליחה — בדקו את השם והסיסמה' : 'ההרשמה לא הצליחה — אולי השם תפוס'); renderAccount(); return; }
  accMode = '';
  if (r === 'confirm') toast('נרשמתם, אבל השרת מבקש אישור במייל — זה עוד לא מוגדר. נסו שוב מאוחר יותר');
  else { toast(what === 'in' ? `ברוכים הבאים, ${u}` : `נשמר: ${u}`); if (what === 'in') cloudStart(); }
  renderAccount();
}
// פקחים והגדרות (בלשונית "קופה")
function renderOps() {
  const box = $('#opsBox'); if (!box) return;
  const n = bank.inspectors || 0, M = modeOf(bank), cre = M.toggles, S = bank.settings;
  box.innerHTML = `${M.inspectors ? `<h4>פקחים</h4>
    <div class="fcount"><span class="flabel">כמה פקחים</span><div class="stepper"><button type="button" data-insp="-1" aria-label="פחות" ${n ? '' : 'disabled'}>−</button><b>${n}</b><button type="button" data-insp="1" aria-label="עוד" ${n < sim.ops.inspRange[1] ? '' : 'disabled'}>+</button></div>
      <span class="fneed">${money(INSPECTOR_DAY)} ליום לפקח</span></div>
    <p class="hint">בלי פקחים כ-6% מהנוסעים לא משלמים. כל פקח מוריד את זה ב-1.2%, ומי שנתפס משלם קנס של ${money(FINE)}. הפקחים עולים לאוטובוסים באפוד צהוב.</p>` : ''}
    <h4>הגדרות</h4>
    <label class="tog"><input type="checkbox" data-set="incidents" ${S.incidents !== false || !cre ? 'checked' : ''} ${cre ? '' : 'disabled'}> תקלות ואירועים (תקלה, נהג מאחר, פקק, עבודות בכביש, התחמקות מתשלום)</label>
    <label class="tog"><input type="checkbox" data-set="audits" ${S.audits !== false || !cre ? 'checked' : ''} ${cre ? '' : 'disabled'}> מבקרים סמויים ודוחות ביקורת</label>
    ${cre ? '' : `<p class="hint">ברמה ${M.label} הכל פעיל. אפשר לכבות ברמה "קל" ובמצב יצירתי.</p>`}`;
}
function renderSlots() {
  const loc = readSlots(), box = $('#slotList'); if (!box) return;
  const cl = cloud?.on ? cloud.list.filter(x => x.name !== 'auto') : [], inCloud = new Set(cl.map(x => x.name));
  const a = [...loc.map(x => ({ ...x, cloud: inCloud.has(x.id) })),
    ...cl.filter(x => !loc.some(l => l.id === x.name)).map(x => ({ id: x.name, name: x.title || 'שמירה', time: +x.time || 0, money: +x.money || 0, lines: { length: +x.nl || 0 }, bank: { mode: x.mode }, cloud: true, only: true }))];
  box.innerHTML = a.length ? a.map(x => `<div class="slot"><div class="sn"><b>${x.cloud ? '<span class="cl" title="בענן">☁</span> ' : ''}${esc(x.name)}</b><span>${MODES[normMode(x.bank?.mode)].label} · ${dayTime(x.time)} · ${money(x.money)} · ${x.lines.length} קווים</span></div>
    <button type="button" data-load="${x.id}">טעינה</button><button type="button" class="del" data-del="${x.id}">מחיקה</button></div>`).join('')
    : '<p class="hint">אין משחקים שמורים. "שמירה" שומרת את המשחק הנוכחי.</p>';
}
function bindReset() {
  buildModePickers();
  $('#resetGame').onclick = () => { modePick = normMode(bank.mode); syncModePick(); $('#resetAsk').hidden = false; };
  $('#resetCancel').onclick = () => { $('#resetAsk').hidden = true; };
  $('#startOver').onclick = askStartOver; $('#roleStartOver').onclick = askStartOver; $('#barRestart').onclick = askStartOver;
  $('#wipeCancel').onclick = () => { $('#wipeAsk').hidden = true; };
  $('#wipeGo').onclick = () => startOver($('#wipeCloud').checked);
  $('#resetNoSave').onclick = () => { $('#resetAsk').hidden = true; startMode(modePick, false); };
  $('#resetSave').onclick = () => { $('#resetAsk').hidden = true; startMode(modePick, true); };
  document.querySelectorAll('.modepick').forEach(g => g.onclick = e => { const b = e.target.closest('[data-mode]'); if (b) { modePick = b.dataset.mode; syncModePick(); } });
  $('#modeGo').onclick = () => { $('#modeAsk').hidden = true; if (modePick !== bank.mode || !$('#modeAsk').dataset.fresh) resetGame(false, modePick); };
  $('#stageClose').onclick = () => { $('#stageModal').hidden = true; flushToasts(); };
  $('#opsBox').onclick = e => { const b = e.target.closest('[data-insp]'); if (!b) return; bank.inspectors = Math.max(0, Math.min(sim.ops.inspRange[1], (bank.inspectors || 0) + +b.dataset.insp)); bank.save(sim.time); renderOps(); };
  $('#opsBox').onchange = e => { const c = e.target.closest('[data-set]'); if (!c) return; bank.settings[c.dataset.set] = c.checked; bank.save(sim.time); renderOps(); };
  setupWorks();
  $('#dispBody').onclick = e => dispatchAction(e);
  $('#dhExit').onclick = () => { shift.trips = null; $('#dhDuty').hidden = true; cams.set('free'); if (bank.role === 'driver') askRole(); };
  $('#dhSkip').onclick = () => { shift.skip(); updateDriverHud(); };
  // מסך מלא בנהיגה: רק במגע ורק כשהדפדפן תומך (באייפון אין) — באנדרואיד גם נעילה לרוחב
  const fsOk = matchMedia('(pointer:coarse)').matches && !!document.documentElement.requestFullscreen;
  $('#dhFs').hidden = !fsOk;
  $('#dhFs').onclick = async () => {
    try {
      if (document.fullscreenElement) { await document.exitFullscreen(); return; }
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation?.lock?.('landscape').catch(() => {});
    } catch (e) { toast('הדפדפן לא מאפשר מסך מלא'); }
  };
  document.addEventListener('fullscreenchange', () => { $('#dhFs').setAttribute('aria-label', document.fullscreenElement ? 'יציאה ממסך מלא' : 'מסך מלא'); if (driverBus) placeDriverHud(); });
  $('#switchRole').onclick = () => askRole();
  renderCityRow(); renderBarCity();
  $('#roleAsk').onclick = e => { const b = e.target.closest('[data-role]'); if (b) chooseRole(b.dataset.role); };
  $('#ihCheck').onclick = () => boardFP();
  $('#ihNext').onclick = () => cams.modes.follow.next();
  $('#swExit').onclick = () => endWait(false);
  $('#swFast').onclick = () => { if (!sw) return; sw.fast = !sw.fast; setSpeed(sw.fast ? 10 : 1); $('#swFast').setAttribute('aria-pressed', String(sw.fast)); };
  $('#ihExit').onclick = () => { cams.set('free'); askRole(); };
  $('#accountBox').onclick = e => { const b = e.target.closest('[data-acc]'); if (b) accountAction(b.dataset.acc); };
  $('#accountBox').addEventListener('submit', e => { e.preventDefault(); accountSubmit(e.target); });
  renderOps();
  $('#saveSlot').onclick = () => { const s = saveSlot(); if (s) toast(`נשמר: ${s.name}`); };
  $('#slotList').onclick = e => {
    const l = e.target.closest('[data-load]'), d = e.target.closest('[data-del]');
    if (l) loadSlot(l.dataset.load);
    if (d) { if (d.classList.contains('sure')) deleteSlot(d.dataset.del); else { d.classList.add('sure'); d.textContent = 'בטוח?'; } }
  };
  renderSlots();
}
// ---------- התחל מחדש: מוחקים את כל ההתקדמות במכשיר (כל המפתחות busgame.* — קווים, קופה וקריירה, שמירות בשם…)
// וטוענים את הדף מחדש — מסך הפתיחה, כמו בפעם הראשונה. החיבור לענן נשאר (busgame.auth*). השמירות בענן נמחקות רק אם
// השחקן סימן את זה; אחרת cloudStart שומר את המשחק מהענן כשמירה בשם ולא טוען אותו בחזרה (cloud meta: reset)
function askStartOver() {
  $('#wipeCloud').checked = false; $('#wipeCloudBox').hidden = !cloud?.on;
  $('#wipeAsk').hidden = false;
}
async function startOver(delCloud) {
  const go = $('#wipeGo'); go.disabled = true;
  if (delCloud && cloud?.on && !(await cloud.deleteAll())) { go.disabled = false; toast('לא הצלחתי למחוק את השמירות בענן — לא נמחק כלום'); return; }
  let hasAuth = false;
  try {
    hasAuth = Object.keys(localStorage).some(k => k.startsWith('busgame.auth'));
    const keep = k => k.startsWith('busgame.auth') || (hasAuth && k === CLOUD_META);
    for (const k of Object.keys(localStorage)) if (ownKey(k) && !keep(k)) localStorage.removeItem(k);   // רק העיר הנוכחית; שמירות של ערים אחרות נשארות
    if (hasAuth && !delCloud) cloud.setMeta({ reset: Date.now() });
  } catch { }
  // מכאן לא נשמר כלום (השמירה האוטומטית, היציאה מהדף) — עד הטעינה מחדש
  wiping = true; sim.speed = 0;
  location.reload();
}
function resetGame(saved, mode = bank.mode) {
  cancelPlanning();
  for (const L of [...lines]) removeLine(L, false);
  sim.time = 6.5 * 3600; sim.works.reset(); sim.resetStops(); sim.resetToday(); sim.pending = []; bank.cityNews = [];
  mode = normMode(mode);
  const changedMode=bank.mode!==mode;bank.reset(sim.time, mode, MODES[mode].stages ? newCareer() : null);if(changedMode)rebuildDemand(); resetResidents(true); sim.works.schedule();
  sim.roster.plan = null; sim.roster.dirty = true;
  sim.ops.log.length = 0; sim.ops.jams.length = 0; sim.ops.shift = null; renderOps(); applyModeUI();
  covLayer && drawCover(); renderMissions();
  bank.save(sim.time); renderMoney(); renderSlots(); showTab('lines');
  toast(mode === 'creative' ? `${saved ? 'המשחק נשמר. ' : ''}מצב יצירתי: כסף בלי הגבלה וכל הרכבים` : `${saved ? 'המשחק נשמר. ' : ''}רמה ${MODES[mode].label}, שלב 1: ${money(bank.money)} בקופה`);
}
function showDaySummary(d) {
  bank.save(sim.time);
  $('#dayTitle').textContent = `סיכום יום ${d.day}`;
  const gaveUp = lines.reduce((a, L) => a + L.stats.gaveUp, 0);
  const best = lines.map(L => [L, d.byLine[L.id]]).filter(x => x[1]).sort((a, b) => b[1].pax - a[1].pax)[0];
  const T = sim.today, sum = a => a.reduce((x, y) => x + y, 0), pot = sum(T.pot);
  const dem = pot ? `<p class="hint">רצו לנסוע ${num(pot)} · נסעו ${num(sum(T.ride))} · בלי קו ${num(sum(T.none))}${T.xferTrips ? ` · עם מעבר ${num(T.xferTrips)}` : ''}</p>` : '';
  $('#dayBody').innerHTML = `${dayRows(d)}${dem}
    <p class="hint">${best ? `הקו העמוס ביותר: ${esc(best[0].def.number)} עם ${num(best[1].pax)} נוסעים.` : 'לא נסעו נוסעים היום.'}
    ${gaveUp ? `<span class="bad">${num(gaveUp)} אנשים ויתרו והלכו.</span>` : ''} בקופה עכשיו: <b>${money(bank.money)}</b></p>`;
  $('#daySum').hidden = false;
}
// מבט מקרוב על תחנה: המצלמה עוברת בתנועה רכה למבט נמוך באלכסון, מהכביש אל הסככה (או אל העמוד בתחנה בלי סככה)
let camAnim = null;
function closeLook(s) {
  if (!s) return;
  const f = people.stopFrame(s), a = f.shelter ? -3.15 : 0.5;
  const tgt = frameV(f, a, f.shelter ? 2.4 : 1.2, 0.9), pos = frameV(f, a + 5.5, -10, 4.4);
  if (cams.current !== 'free') cams.set('free');
  if (innerWidth <= 820) $('#panel').classList.add('min');
  if (camAnim?.minD != null) controls.minDistance = camAnim.minD;
  camAnim = { t: 0, dur: 1.1, p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: tgt };
}
function stepCamAnim(dt) {
  if (!camAnim) return;
  const A = camAnim; A.t = Math.min(A.dur, A.t + dt);
  const k0 = A.t / A.dur, k = k0 * k0 * (3 - 2 * k0);
  if (A.rel) { A.p1.copy(A.rel.o.position).add(A.rel.p); A.t1.copy(A.rel.o.position).add(A.rel.t); }
  // קשת (בזייה) דרך נקודת ביניים, והמבט אל היעד בהדרגה — בלי הרמה נוספת
  if (A.ctrl) { const a = (1 - k) * (1 - k), b2 = 2 * k * (1 - k), c2 = k * k; camera.position.set(0, 0, 0).addScaledVector(A.p0, a).addScaledVector(A.ctrl, b2).addScaledVector(A.p1, c2);
    controls.target.lerpVectors(A.t0, A.t1, k * k * (3 - 2 * k)); camera.fov = A.f0 + (A.f1 - A.f0) * k; camera.updateProjectionMatrix(); if (k0 >= 1) { camAnim = null; controls.minDistance = A.minD; camera.near = A.near; camera.updateProjectionMatrix(); } else if (k > 0.5) { camera.near = Math.min(A.near, 0.05 + (A.near - 0.05) * (k - 0.5) * 2); } return; }
  // דרך קשת: באמצע המעבר המצלמה קצת גבוהה יותר, כדי שלא תעבור דרך בניינים
  const lift = Math.sin(Math.PI * k0) * Math.min(60, A.p0.distanceTo(A.p1) * 0.15);
  camera.position.lerpVectors(A.p0, A.p1, k); camera.position.y += lift;
  controls.target.lerpVectors(A.t0, A.t1, k);
  if (A.f0 != null) { camera.fov = A.f0 + (A.f1 - A.f0) * k; camera.updateProjectionMatrix(); }
  if (k0 >= 1) camAnim = null;
}
G.closeLook = id => closeLook(stopsById.get(id));
// חזרה לדף או שחזור של הקשר הגרפי (טלפון): מעלים מחדש טקסטורות וצל, ומציירים מחדש את השלטים.
// אם הקשר הגרפי לא חוזר תוך 4 שנ' — שומרים וטוענים את הדף מחדש (הקווים, הצי, הקופה והשעה נשמרים)
let glLost = false, glLostT = null;
function refreshGraphics(why) {
  if (!G.ready) return;
  const n = refreshAll(scene, renderer, why === 'restored'); stopView.refreshSigns(); for(const layer of extraStops)layer.refreshSigns();
  G.refreshed = (G.refreshed || 0) + 1; G.refreshWhy = why; G.refreshTex = n;
  if (glLost && !glLostT) glLostT = setTimeout(() => { if (glLost) { try { saveLines(lineDefs); bank.save(sim.time); } catch { } location.reload(); } }, 4000);
}
// בלי קשר גרפי הדפדפן מציג קנבס ריק — "הבהוב לבן". מסתירים אותו עד שהקשר חוזר, וכך רואים את הרקע של הדף
// (בגוון של העיר, game.css) במקום לבן
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); glLost = true; G.glLost = (G.glLost || 0) + 1; canvas.style.visibility = 'hidden';
  if (!document.hidden) refreshGraphics('lost'); }, false);
canvas.addEventListener('webglcontextrestored', () => { glLost = false; clearTimeout(glLostT); glLostT = null; G.glRestored = (G.glRestored || 0) + 1; refreshGraphics('restored');
  redraw(); canvas.style.visibility = ''; }, false);
function renderStop() {
  const s = selectedStop; if (!s) return;
  const sm = sim.stopSummary(s.id);
  const rows = sm.per.map(x => `<tr><td><span class="num sm" style="background:${x.line.color}">${esc(x.line.def.number)}</span> ממתינים לקו</td><td>${x.waiting}</td></tr>`).join('');
  const z = demand.zones[s.zone];
  $('#stopPane').innerHTML = `<div class="scard"><button type="button" class="primary closeLook" data-close="1">מבט מקרוב</button><h3>${esc(s.name)}</h3><div class="code">תחנה ${esc(s.code)} · ${esc(z?.name || '')} · כ-${num(s.pop || 0)} תושבים קרובים</div>
    <p class="hint">ברדיוס 450 מ׳ · ${num(s.areaInfo?.count||0)} בניינים · ${((s.areaInfo?.floors||0)/(s.areaInfo?.count||1)).toFixed(1)} קומות בממוצע</p>
    <button type="button" data-stop-lines>＋ הוספת קווים לתחנה</button>
    <table><tr><td>ממתינים עכשיו</td><td>${sm.waiting}</td></tr><tr><td>עלו כאן היום</td><td>${sm.board}</td></tr><tr><td>ירדו כאן היום</td><td>${sm.alight}</td></tr>
    <tr><td>נשארו בתחנה כי האוטובוס היה מלא</td><td class="${sm.left ? 'bad' : ''}">${sm.left}</td></tr>
    <tr><td>ויתרו והלכו (חיכו יותר מחצי שעה)</td><td class="${sm.gaveUp ? 'bad' : ''}">${sm.gaveUp}</td></tr>
    <tr><td>החליפו כאן קו היום</td><td>${sm.xfer || 0}</td></tr>
    <tr class="adv"><td>שביעות רצון של מי שעלה כאן (0–100)</td><td>${sm.satN ? Math.round(sm.satSum / sm.satN) : '—'}</td></tr>${rows}</table>
    ${sm.per.length ? '' : '<p class="hint">אף קו לא עוצר כאן עדיין.</p>'}</div>`;
}
// ---------- ביקוש: גרף לכל קו, לשונית "ביקוש" ושכבת "מאיפה לאן" במפה
const hourNow = () => Math.floor((sim.time / 3600) % 24);
function lineChart(L) {
  const want = sim.net.summary().lineWant[L.id] || new Float64Array(24);
  const st = L.stats, H = hourNow(), T = TYPES[typeOf(L.def)];
  const perH = L.def.fleet ? Math.min(60 / L.def.headway, L.def.fleet * 60 / (lineCycle(L).total / 60)) : 0;
  const cap = [], board = [], on = [];
  for (let h = 0; h < 24; h++) {
    on.push(inHours(L.def, h * 3600 + 1800));
    const P = sim.roster.plan, pt = sim.roster.managed(L) && P ? P.byLine.get(L.id)?.filter(x => !x.cancel && Math.floor((x.dep % 86400) / 3600) === h).reduce((a, x) => a + TYPES[x.veh?.type || typeOf(L.def)].cap, 0) || 0 : null;
    cap.push(h < H ? st.hCap[h] : pt != null ? pt : on[h] ? perH * T.cap : 0);      // שעות שעברו — מה שיצא בפועל; מעכשיו — לפי התכנון
    board.push(h <= H ? st.hBoard[h] : 0);
  }
  const max = Math.max(10, ...want, ...board) * 1.15;
  const X0 = 4, SW = 280 / 24, Y0 = 4, Y1 = 56, y = v => Y1 - Math.min(1, v / max) * (Y1 - Y0);
  let g = '';
  for (let h = 0; h < 24; h++) if (!on[h]) g += `<rect x="${(X0 + h * SW).toFixed(1)}" y="${Y0}" width="${SW.toFixed(1)}" height="${Y1 - Y0}" fill="#e2e8f0"/>`;
  for (let h = 0; h < 24; h++) {
    const x = X0 + h * SW;
    if (want[h] > 0.05) g += `<rect x="${(x + 1).toFixed(1)}" y="${y(want[h]).toFixed(1)}" width="${(SW - 2).toFixed(1)}" height="${(Y1 - y(want[h])).toFixed(1)}" fill="${L.color}" opacity=".3"/>`;
    if (board[h] > 0) g += `<rect x="${(x + 3).toFixed(1)}" y="${y(board[h]).toFixed(1)}" width="${(SW - 6).toFixed(1)}" height="${(Y1 - y(board[h])).toFixed(1)}" fill="${L.color}"/>`;
  }
  let path = '';
  for (let h = 0; h < 24; h++) { const yy = y(cap[h]).toFixed(1); path += `${h ? 'L' : 'M'}${(X0 + h * SW).toFixed(1)},${yy}L${(X0 + (h + 1) * SW).toFixed(1)},${yy}`; }
  g += `<path d="${path}" fill="none" stroke="#0f172a" stroke-width="1.3" stroke-dasharray="3 2"/>`;
  const nx = X0 + ((sim.time / 3600) % 24) * SW;
  g += `<line x1="${nx.toFixed(1)}" x2="${nx.toFixed(1)}" y1="${Y0 - 2}" y2="${Y1 + 2}" stroke="#f59e0b" stroke-width="1.5"/>`;
  g += `<line x1="${X0}" x2="${X0 + 280}" y1="${Y1}" y2="${Y1}" stroke="#cbd5e1"/>`;
  for (const h of [0, 6, 12, 18, 24]) g += `<text x="${X0 + h * SW}" y="68" font-size="9" fill="#64748b" text-anchor="middle">${h}</text>`;
  let pk = 0; for (let h = 1; h < 24; h++) if (want[h] > want[pk]) pk = h;
  const head = want[pk] >= 1 ? `בשעת השיא ${hm(pk * 60)} רוצים כ-${num(want[pk])} לעלות · מקומות לשעה: ${num(cap[pk] || perH * T.cap)}`
    : (L.def.fleet ? 'כמעט אין ביקוש לקו הזה' : 'בלי רכבים אין נוסעים');
  return `<div class="ct">${head}</div><svg viewBox="0 0 288 72" direction="ltr" role="img" aria-label="ביקוש לפי שעה">${g}</svg>
    <div class="ck"><span><i style="background:${L.color};opacity:.3"></i>רוצים</span><span><i style="background:${L.color}"></i>עלו היום</span><span><i style="border-top:2px dashed #0f172a;height:0;border-radius:0"></i>מקומות</span><span><i style="background:#e2e8f0"></i>לא פועל</span><span>שעות ←</span></div>`;
}
const flowCache = new Map();
function flows(h) {
  const t = sim.net.tableAtHour(h), key = h + '|' + sim.net.ver + '|' + t.key;
  let f = flowCache.get(key);
  if (!f) { f = sim.net.zoneFlows(h); f.key = key; flowCache.clear(); flowCache.set(key, f); }
  return f;
}
let maxDir = 0, symUnit = 0;
const dview = { on: false, now: true, hour: 7, key: '', focus: null, dir: 'out' };
// fit: מבט מלמעלה על כל האזורים (ובטלפון גם מקפלים את הלוח, כדי שהמפה תיראה)
function setDemandView(on, hour, fit) {
  dview.on = on; if (!on) dview.focus = null;
  if (hour != null) { dview.now = false; dview.hour = hour; }
  dlayer.setVisible(on); $('#dLegend').hidden = !on; if (!on) $('#dlFocus').hidden = true; $('#demandBtn')?.classList.toggle('on', on);
  if (on) refreshDemandView(true);
  if (on && fit) {
    if (cams.current !== 'free') cams.set('free');
    if (innerWidth <= 820) $('#panel').classList.add('min');
    // העיר עצמה (בלי המושבים הרחוקים — אליהם מגיעים בגרירה), מלמעלה ובהטיה קלה
    const zs = demand.zones, core = zs.filter(z => z.kind !== 'village');
    fitWide(core.map(z => dlayer.anchor[z.id]), 28, 0);
  }
  // מספרי התחנות ותוויות האוטובוסים מסתירים את קווי הביקוש — מסתירים אותם בזמן הזה
  for (const g of lineGroups.values()) g.children.forEach(c => { if (c.isSprite) c.visible = !on && !labelsFar; });
  buses.hideLabels = on;
  if (!on) { controls.maxDistance = 2600; look.fogMin.near = 0; look.fogMin.far = 0; }
  if ($('[data-pane="demand"]').classList.contains('on')) renderDemand();
}
// מבט מלמעלה על נקודות רחוקות (גם מעל הגובה הרגיל), והערפל והמצלמה בהתאם
function fitWide(pts, pad, below) {
  controls.maxDistance = 10000;
  fitPoints(pts, pad, below);
  const h = camera.position.y;
  controls.maxDistance = Math.max(2600, h * 1.2);
  look.fogMin.near = Math.max(1400, h * 0.9); look.fogMin.far = Math.max(4200, h * 2.2);
  camera.far = Math.max(9000, h * 3); camera.updateProjectionMatrix();
}
// בחירת שכונה (או null — חזרה לכל העיר). הכיוון: מה שיש בו יותר נסיעות בשעה הזו (בוקר בשכונת מגורים — יוצאים; באזור תעשייה — מגיעים)
function focusZone(z) {
  dview.focus = z; dview.dirUser = false; dview.fit = true;
  refreshDemandView(true);
}
// המלבן הפנוי במסך (בלי הסרגל, המקרא, הכרטיס והלוח): מכל רכיב חותכים את הצד שמשאיר הכי הרבה מקום
function freeRect() {
  let r = { l: 0, t: 0, r: innerWidth, b: innerHeight };
  for (const el of [$('.bar'), $('#dLegend'), $('#dlFocus'), $('#panel'), $('#plan'), $('#dutyAsk').hidden ? null : $('#dutyAsk .card')]) {
    if (!el || el.hidden) continue;
    let o = el.getBoundingClientRect();
    if (el.id === 'panel' && el.classList.contains('min') && innerWidth <= 820) o = { left: o.left, right: o.right, top: o.bottom - 96, bottom: o.bottom, width: o.width };   // בזמן האנימציה
    if (!o.width || o.right <= r.l || o.left >= r.r || o.bottom <= r.t || o.top >= r.b) continue;
    const c = [{ ...r, b: Math.min(r.b, o.top) }, { ...r, t: Math.max(r.t, o.bottom) }, { ...r, r: Math.min(r.r, o.left) }, { ...r, l: Math.max(r.l, o.right) }];
    r = c.reduce((a, x) => (x.r - x.l) * (x.b - x.t) > (a.r - a.l) * (a.b - a.t) ? x : a);
  }
  return r;
}
// מבט מלמעלה (בהטיה קלה) כך שהנקודות (במטרים) ייכנסו למלבן הפנוי
function fitPoints(pts, pad = 46, below = 30, draft=false) {
  if (!pts.length) return;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), R = freeRect();
  R.b -= below;        // מקום לשם שמתחת לסמל האחרון
  const rw = Math.max(80, R.r - R.l - 2 * (draft?Math.max(91,pad):pad)), rh = Math.max(80, R.b - R.t - 2 * pad);
  const spanMin=draft?95:300;
  const bw = Math.max(spanMin, Math.max(...xs) - Math.min(...xs)), bh = Math.max(spanMin, Math.max(...ys) - Math.min(...ys));
  const mpp = Math.max(bw / rw, bh / rh), tf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  let h = Math.min(controls.maxDistance, mpp * innerHeight / (2 * tf)), m = h * 2 * tf / innerHeight;
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  let tx = cx - ((R.l + R.r) / 2 - innerWidth / 2) * m, ty = cy + ((R.t + R.b) / 2 - innerHeight / 2) * m;
  if (cams.current !== 'free') cams.set('free');
  const place = () => { controls.target.set(tx, 0, -ty); camera.position.set(tx, h, -ty + h * 0.2); camera.lookAt(controls.target); camera.updateMatrixWorld(); };
  place();
  // תיקון לפרספקטיבה: מודדים איפה הנקודות נופלות בפועל, ומזיזים/מגדילים עוד פעמיים
  const v = new THREE.Vector3();
  for (let it = 0; it < 3; it++) {
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (const [x, y] of pts) { v.set(x, draft?5.2:24, -y).project(camera); const sx = (v.x + 1) / 2 * innerWidth, sy = (1 - v.y) / 2 * innerHeight;
      l = Math.min(l, sx); r = Math.max(r, sx); t = Math.min(t, sy); b = Math.max(b, sy); }
    const k = Math.max((r - l) / rw, (b - t) / rh, 0.3);
    const nh = Math.min(controls.maxDistance, Math.max(draft?80:0,h*k));
    tx += ((l + r) / 2 - (R.l + R.r) / 2) * m; ty -= ((t + b) / 2 - (R.t + R.b) / 2) * m;
    m *= nh / h; h = nh; place();
  }
}
function refreshDemandView(force) {
  if (!dview.on || !demand) return;
  const h = dview.now ? hourNow() : dview.hour;
  if (+$('#dlHour').value !== h) $('#dlHour').value = h;
  for (const b of $('#dlChips').children) b.classList.toggle('on', b.dataset.h === 'now' ? dview.now : !dview.now && +b.dataset.h === h);
  $('#dlTitle').textContent = `מאיפה לאן · ${span(h * 60, h * 60 + 60)}`;
  const f = flows(h), key = f.key + '|' + dview.focus + '|' + dview.dir;
  if (!force && key === dview.key) return;
  dview.key = key;
  const Z = demand.Z, zn = demand.zones;
  // קנה מידה קבוע לכל היום (כך שבוקר וערב בני השוואה): סמל אחד = symUnit נוסעים בשעה, כך שבשכונה העמוסה ביותר יש עד 12 סמלים
  if (!symUnit) {
    let mx = 0;
    for (const R of demand.zoneHour) for (let i = 0; i < Z; i++) {
      let t = 0; for (let j = 0; j < Z; j++) if (j !== i) { t += R[i * Z + j]; maxDir = Math.max(maxDir, R[i * Z + j]); }
      mx = Math.max(mx, t);
    }
    symUnit = [5, 10, 20, 25, 50, 100, 200, 250, 500].find(u => mx / u <= 12) || 1000;
  }
  const U = symUnit, MAXS = 12, F = dview.focus;
  const keys = $('#dlKeys'), note = $('#dlNote'), box = $('#dlFocus');
  if (F == null) {
    // לכל שכונה: סמלים של שכונות היעד (הסמל של היעד), סמל = U נוסעים בשעה. החלוקה בין היעדים — לפי השארית הגדולה,
    // כך שסך הסמלים = סך הנוסעים / U. בכל יעד — המצב שלו (אין קו / חלקי / יש קו)
    const sym = [], more = [];
    let tot = 0, miss = 0;
    zn.forEach((z, i) => {
      const dest = [];
      let sum = 0;
      for (let j = 0; j < Z; j++) {
        const P = f.pot[i * Z + j]; if (j === i || !P) continue;
        sum += P; miss += P * (1 - Math.min(1, f.cov[i * Z + j] / P));
        dest.push({ j, P, k: flowClass(f.cov[i * Z + j] / P) });
      }
      tot += sum;
      let n = Math.round(sum / U); if (!n && sum >= U * 0.4) n = 1;
      dest.sort((a, b) => b.P - a.P);
      const q = dest.map(d => d.P / sum * n), cnt = q.map(Math.floor);
      let left = n - cnt.reduce((a, b) => a + b, 0);
      q.map((v, k) => [v - cnt[k], k]).sort((a, b) => b[0] - a[0]).slice(0, left).forEach(([, k]) => cnt[k]++);
      const list = [];
      dest.forEach((d, k) => { for (let c = 0; c < cnt[k]; c++) list.push({ s: zn[d.j].sym, k: d.k }); });
      more[i] = list.length > MAXS; sym[i] = more[i] ? list.slice(0, MAXS - 1) : list;
    });
    dlayer.setOverview({ sym, more });
    keys.innerHTML = `<div class="dk-types">${ZTYPES.map(t => `<span title="${t.txt}"><i class="sw" style="background:${t.col}"></i>${t.short}</span>`).join('')}</div>
      <div class="dk-sym">${['none', 'some', 'good'].map(k => `<span>${statusSvg(k)}${FLOW_TXT[k]}</span>`).join('')}</div>
      <div class="dk-u">סמל = ${num(U)} נוסעים בשעה · הצורה = שכונת היעד</div>`;
    note.innerHTML = `${num(tot)} רוצים לנסוע בין שכונות${tot ? ` · <b class="${miss / tot > 0.5 ? 'bad' : ''}">${Math.round(miss / tot * 100)}% בלי קו</b>` : ''}. הקישו על שכונה לפרטים`;
    box.hidden = true; box.innerHTML = '';
    $('#dLegend').classList.remove('focus');
    if (dview.fit) { dview.fit = false; setDemandView(true, null, true); }
    return;
  }
  // שכונה אחת: חיצים ליעדים (או מהמקורות), מספר בקצה כל חץ, וטבלה.
  // הכיוון — מה שיש בו יותר נסיעות בשעה הזו (בבוקר משכונת מגורים יוצאים, לאזור תעשייה מגיעים), עד שבוחרים ידנית
  if (!dview.dirUser) {
    let o = 0, i = 0;
    for (let j = 0; j < Z; j++) if (j !== F) { o += f.pot[F * Z + j]; i += f.pot[j * Z + F]; }
    dview.dir = i > o * 1.2 ? 'in' : 'out';
  }
  const dir = dview.dir, all = [];
  for (let j = 0; j < Z; j++) {
    if (j === F) continue;
    const k = dir === 'out' ? F * Z + j : j * Z + F, r = f.pot[k]; if (r < 0.5) continue;
    all.push({ z: j, rate: r, share: f.cov[k] / r });
  }
  all.sort((a, b) => b.rate - a.rate);
  const total = all.reduce((a, x) => a + x.rate, 0);
  const arrows = all.filter(x => x.rate >= Math.max(1, all[0]?.rate * 0.08 || 0)).slice(0, 6);
  dlayer.setFocus({ focus: F, rows: arrows, dir, maxRate: maxDir });
  $('#dLegend').classList.add('focus');
  keys.innerHTML = `<div class="dk-sym">${['none', 'some', 'good'].map(k => `<span><span class="st st-${k}">${FLOW_ICON[k]}</span>${FLOW_TXT[k]}</span>`).join('')}</div>`;
  note.innerHTML = 'עובי החץ והמספר בקצה = נוסעים בשעה';
  const rows = all.slice(0, innerWidth <= 820 ? 6 : 8), mx = Math.max(1, ...rows.map(x => x.rate));
  box.hidden = false;
  // מה יש בשכונה — ממנו נובע הביקוש (בניינים לפי סוג וגודל)
  const zf = zn[F], lvl = v => v >= 0.15 ? 'הרבה' : v >= 0.05 ? 'בינוני' : v > 0.005 ? 'מעט' : '';
  const has = [['work', 'עבודה ותעשייה'], ['school', 'בתי ספר וגנים'], ['other', 'מסחר ושירותים']].filter(([k]) => lvl(zf[k])).map(([k, t]) => `${t}: ${lvl(zf[k])}`);
  const need = rows.filter(x => flowClass(x.share) !== 'good').length;
  box.innerHTML = `<div class="dlf-head">${symSvg(zf.sym)}<b>${esc(zf.name)}</b><button class="link" data-zone="">כל העיר</button></div>
    <div class="dlf-what"><i class="sw" style="background:${ZTYPES[zf.type].col}"></i>${ZTYPES[zf.type].txt} · ${zf.pop >= 50 ? `כ-${num(Math.round(zf.pop / 50) * 50)} תושבים` : 'כמעט בלי מגורים'}${has.length ? ' · ' + has.join(' · ') : ''}</div>
    <div class="dl-chips dir" role="group" aria-label="כיוון"><button data-dir="out" class="${dir === 'out' ? 'on' : ''}">יוצאים מכאן</button><button data-dir="in" class="${dir === 'in' ? 'on' : ''}">מגיעים לכאן</button></div>
    <div class="dlf-tot">${num(total)} נוסעים בשעה ${dir === 'out' ? 'לשכונות אחרות' : 'משכונות אחרות'}${all.length > arrows.length ? ` · במפה ${arrows.length} הגדולים` : ''}</div>
    ${rows.length ? `<table class="dlf"><thead><tr><th><span class="vh">מצב</span></th><th>${dir === 'out' ? 'לאן' : 'מאיפה'}</th><th><span class="vh">כמות</span></th><th>בשעה</th></tr></thead><tbody>
    ${rows.map(x => { const k = flowClass(x.share), z = zn[x.z];
      return `<tr data-zone="${x.z}"><td><span class="st st-${k}" title="${FLOW_TXT[k]}">${FLOW_ICON[k]}</span></td><td class="nm">${symSvg(z.sym)}${esc(z.name)}</td>
        <td><span class="dbar"><i style="width:${Math.max(4, x.rate / mx * 100)}%"></i></span></td><td class="n">${num(x.rate)}</td></tr>`; }).join('')}</tbody></table>` : '<p class="hint">כמעט אין נסיעות בשעה הזו.</p>'}
    ${rows.length ? `<div class="dl-note">${need ? `${need === 1 ? 'יעד אחד' : need + ' יעדים'} בלי קו מלא — כדאי לחבר` : 'לכל היעדים הגדולים יש קו'}</div>` : ''}`;
  if (dview.fit) { dview.fit = false; fitWide([F, ...arrows.map(x => x.z)].map(i => dlayer.anchor[i])); }
}
function renderDemand() {
  if (!sim) return;
  const H = hourNow(), f = flows(H), Z = demand.Z, T = sim.today, sum = a => a.reduce((x, y) => x + y, 0);
  let pot = 0, cov = 0, ride = 0;
  for (let k = 0; k < Z * Z; k++) { pot += f.pot[k]; cov += f.cov[k]; ride += f.ride[k]; }
  const S = sim.net.summary(), byId = new Map(lines.map(L => [L.id, L]));
  const chip = id => { const L = byId.get(id); return L ? `<span class="num sm" style="background:${L.color}">${esc(L.def.number)}</span>` : '?'; };
  const pairs = S.pairs.slice(0, 6).map(p => `<li><span class="pair">${esc(demand.zones[p.a].name)} ↔ ${esc(demand.zones[p.b].name)}</span><b>${num(p.n)} ביום</b></li>`).join('');
  const xf = [...T.xfer].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => { const [a, b] = k.split('>'); return `<li><span>מקו ${chip(a)} לקו ${chip(b)}</span><b>${n === 1 ? 'נוסע אחד' : num(n) + ' נוסעים'}</b></li>`; }).join('');
  const xs = [...T.xferStop].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => `<li><span class="pair">${esc(stopsById.get(id)?.name || id)}</span><b>${num(n)}</b></li>`).join('');
  const tp = sum(T.pot), none = sum(T.none);
  const html = `<h4>עכשיו · ${span(H * 60, H * 60 + 60)}</h4>
    <div class="tiles"><div class="tile"><b>${num(pot)}</b><span>רוצים לנסוע</span></div>
      <div class="tile ${pot && cov / pot < 0.2 ? 'warn' : ''}"><b>${pot ? Math.round(cov / pot * 100) : 0}%</b><span>יש להם קו</span></div>
      <div class="tile"><b>${num(ride)}</b><span>צפויים לנסוע</span></div></div>
    <button id="dShow" class="${dview.on ? '' : 'primary '}wide" style="margin-top:8px">${dview.on ? 'הסתרת "מאיפה לאן" מהמפה' : 'מאיפה לאן — הצגה במפה'}</button>
    <h4>היום</h4>
    <div class="tiles"><div class="tile"><b>${num(tp)}</b><span>רצו לנסוע</span></div><div class="tile"><b>${num(sum(T.ride))}</b><span>נסעו</span></div>
      <div class="tile ${none ? 'warn' : ''}"><b>${num(none)}</b><span>בלי קו בכלל</span></div>
      <div class="tile"><b>${num(sum(T.declined))}</b><span>לא נסעו (ארוך מדי)</span></div><div class="tile"><b>${num(T.xferTrips)}</b><span>נסיעות עם מעבר</span></div>
      <div class="tile"><b>${num(demand.dayTot)}</b><span>ביקוש ביום בכל העיר</span></div></div>
    <h4>חסר חיבור</h4>
    ${pairs ? `<ul class="dlist">${pairs}</ul><p class="hint">בין האזורים האלה רוצים לנסוע, ואין שום דרך בקווים שלכם (גם לא עם מעבר). כדאי לבנות שם.</p>` : '<p class="hint">לכל הזוגות הגדולים יש חיבור.</p>'}
    <h4>מעברים בין קווים · היום</h4>
    ${xf ? `<ul class="dlist">${xf}</ul>` : '<p class="hint">עוד לא היו מעברים. מעבר קורה כשאין קו ישיר, ושני קווים נפגשים באותה תחנה או בתחנות קרובות (עד 400 מטר).</p>'}
    ${xs ? `<h4>איפה מחליפים קו</h4><ul class="dlist">${xs}</ul>` : ''}
    <p class="hint">המעבר בחינם: משלמים ₪${FARE} פעם אחת לנסיעה.</p>${paxSummaryHTML()}`;
  const body = $('#demandBody');
  if (body.dataset.html === html) return;
  body.dataset.html = html; body.innerHTML = html;
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let toastT;
// הודעה קצרה. כשחלון פתוח — ההודעות מחכות בתור ומוצגות אחרי שהוא נסגר (לא מעל החלון)
const toastQ = [];
const modalOpen = () => !!document.querySelector('.modal:not([hidden])');
// הודעה אחת בכל פעם: הודעה חדשה שמגיעה פחות משנייה וחצי אחרי הקודמת מחכה בתור (אחרת שתיהן הבהבו באותו מקום
// ונראו כמו טקסט אחד על השני). אותה הודעה פעמיים — פעם אחת
let toastAt = 0;
function toast(t) {
  const e = $('#toast');
  if (modalOpen()) { if (!toastQ.includes(t)) toastQ.push(t); if (toastQ.length > 4) toastQ.shift(); e.hidden = true; return; }
  if (!e.hidden && e.textContent === t) return;
  if (!e.hidden && performance.now() - toastAt < 1500) {
    if (!toastQ.includes(t)) toastQ.push(t); if (toastQ.length > 4) toastQ.shift();
    clearTimeout(toastT); toastT = setTimeout(() => { e.hidden = true; flushToasts(); }, Math.max(0, 1500 - (performance.now() - toastAt)));
    return;
  }
  e.textContent = t; e.hidden = false; toastAt = performance.now();
  clearTimeout(toastT); toastT = setTimeout(() => { e.hidden = true; flushToasts(); }, toastQ.length ? 1800 : 3200);
}
function flushToasts() { if (toastQ.length && !modalOpen() && $('#toast').hidden) toast(toastQ.shift()); }

// ---------- לולאה
const clock = new THREE.Clock();
let acc = 0, fcount = 0, statT = 0, missionT = 0;
// מרחוק (כל העיר על המסך) מספרי התחנות של הקווים נערמים זה על זה — מסתירים אותם עד שמתקרבים
function farLabels() {
  const far = camera.position.distanceTo(controls.target) > FAR_LABELS;
  if (far === labelsFar || routeHi) return;
  labelsFar = far;
  for (const g of lineGroups.values()) g.children.forEach(c => { if (c.isSprite) c.visible = !far && !dview.on; });
}
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.25);
  if (G.manual) return;          // הקלטה פריים-אחר-פריים (G.advance)
  tick(dt);
}
// צעד אחד של המשחק והציור — גם להקלטת וידאו חלקה בזמן קבוע
G.advance = dt => tick(dt);
function tick(dt) {
  if (G.ready) {
    night.update();
    const simDt = sim.step(dt);
    buses.update(sim.lines, simDt, dt);
    // הולכים מהבית לתחנה ומהתחנה ליעד (commute.js) — לפני people.update, כי הוא קורא את אירועי הירידה של הפריים
    if (!homes && demand?.stops) homes = new Homes(city, demand.stops);
    (commuters || (commuters = new Commuters({ city, graph, sim, people, camera, demand, homes: () => homes, residents: () => residents }))).update(dt);
    // Only build extra seat batches while the driver's view can see the aisle.
    if(driverBus&&driverBus.type!=='mini'&&!fp?.on){
      const obj=buses.objectOf(driverBus);
      if(obj&&people.cabPassengers?.obj!==obj){

        people.cabPassengers=driverSeats(driverBus,obj,INSP_SEATS);
      }
    }else if(people.cabPassengers)people.cabPassengers=null;
    people.update(sim, city.stops, simDt, buses);
    paxUpdate();
    (strollers || (strollers = new Strollers(city, people, camera,sim))).update(dt);
    if (shift?.on && driverBus) shift.update(driverBus, sim.events);
    const cabinBus=driverBus||(fp?.on&&fp.bus);
    if(cabinBus&&sim.events.length)ride?.events?.(cabinBus,sim.events);
    sim.events.length = 0;
    cams.update(dt);
    if (fp?.on) fp.update(dt);
    if (sw) stepWait(dt);
    if (drive?.on) { const o = buses.objectOf(drive.bus); if (o && o !== drive.obj) drive.attach(drive.bus, o); drive.update(dt); }
    stopGauge();
    updatePins();
    stopView.update(camera, lines, dt);for(const layer of extraStops)layer.update(camera,lines,dt);
    $('#time').textContent = clockText(sim.time);
    updateMoneyChip();
    statT += dt; if (statT > 0.4) { statT = 0; if (form && !$('#lineForm').hidden && Math.round(bank.money) !== form.m0) renderFormCost(); updateStats(); updateDriverHud(); renderInsp(); realHeadways(); refreshDemandView(false); missionT++; if (missionT % 5 === 0) updateMissions(); dispUI?.update(); flushToasts(); if (modalOpen()) $('#toast').hidden = true; renderDispatch(); }
  }
  musicState(dt);
  touch.update(dt);
  stepCamAnim(dt);
  // שומרים את המצלמה מעל העיר (במבט נהג המצלמה צמודה לאוטובוס — בלי OrbitControls)
  if (cams?.current !== 'driver' && !fp?.on && !sw) {
    const t = controls.target, H = city ? city.meta.half : [3000, 3000];
    const cx = THREE.MathUtils.clamp(t.x, -H[0], H[0]) - t.x, cz = THREE.MathUtils.clamp(t.z, -H[1], H[1]) - t.z;
    t.x += cx; t.z += cz; camera.position.x += cx; camera.position.z += cz; t.y = Math.max(0, Math.min(t.y, 20));
    controls.update();
  }
  farLabels();
  placeGuideLabels();
  updateLook(look, camera, controls.target, sim?.time, !!sim?.rain,dt);
  buses?.cabLight(look.darkness||0,!!sim?.rain);
  ride?.(dt,cams?.current==="driver"?driverBus:null,fp?.on?people.onboard:null,!!(fp?.anim||fp?.cine));
  worldView?.updateStreetDetail?.(camera, controls.target,look.darkness);
  if (!viewHold) {
    sim?.traffic?.update(sim,camera,controls.target,dt);
    renderer.render(scene,camera);
  }
  if (dview.on && dlayer) dlayer.draw(camera);
  fcount++; acc += dt; G.frames++;
  if (G.manual) return;
  if (acc >= 1) {
    G.fps = fcount / acc; fcount = 0; acc = 0;
    // רזולוציה דינמית: במכשיר חלש מורידים רזולוציה כדי שהמשחק יישאר חלק
    if (G.ready && !params.has('fixedres')) {
      sim.traffic?.sampleFPS(G.fps);
      cams.economy=people.economy=!!sim.traffic?.lightweight;
      const pr = G.fps < 24 ? Math.max(isTouch ? 1 : 0.6, pixelRatio * 0.85) : G.fps > 50 ? Math.min(MAX_PR, pixelRatio * 1.1) : pixelRatio;
      // מכשיר חלש מאוד: כבר ברזולוציה הנמוכה ועדיין איטי 4 שניות ברצף — מוותרים על הצל (פעם אחת)
      slowSec = G.fps < 20 && pr <= (isTouch ? 1 : 0.6) + 0.01 ? slowSec + 1 : 0;
      if (slowSec >= 4 && look.sun.castShadow) { look.sun.castShadow = false; renderer.shadowMap.enabled = false; G.noShadow = true; }
      if (Math.abs(pr - pixelRatio) > 0.01) { pixelRatio = pr; renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); redraw(); }
      G.pixelRatio = pixelRatio;
    }
    if (!$('#fps').hidden) $('#fps').textContent = ` · ${G.fps.toFixed(0)} fps`;
  }
}
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight, false); dlayer?.resize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); redraw(); });
// שינוי גודל הקנבס מוחק את התמונה שבו. אם לא מציירים מיד, הדפדפן מציג פריים ריק (בטלפון — הבהוב לבן/בצבע הרקע),
// למשל כשהרזולוציה הדינמית משתנה אחרי הציור, או כשסרגל הכתובת בטלפון נפתח ונסגר
function redraw() { if (!glLost && G.ready) { renderer.render(scene, camera); if (dview.on && dlayer) dlayer.draw(camera); } }
frame();
init().catch(e => { console.error(e); $('#loadMsg').textContent = 'שגיאה בטעינה: ' + e.message; });
