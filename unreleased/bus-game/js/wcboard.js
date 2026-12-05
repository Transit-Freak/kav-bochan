// עלייה של נוסע בכיסא גלגלים לאוטובוס, בעזרת הנהג — כמו באוטובוס עירוני אמיתי:
// האוטובוס כורע והדלת האמצעית נפתחת; הנהג קם, יוצא מהתא, הולך במעבר אל הדלת האמצעית, מתכופף ומושך ברצועה את הרמפה
// (לוח על ציר בסף הדלת) — הלוח מתרומם, מתהפך ונופל אל המדרכה; הנוסע דוחף את עצמו במעלה הרמפה (הגלגלים מסתובבים לפי הדרך,
// הידיים דוחפות את החישוקים), מסתובב במעבר ונכנס אחורה אל המקום לכיסא גלגלים; הנהג מקפל את הרמפה, חוזר לתא ומתיישב.
// הכל במערכת הצירים של האוטובוס (‎+z קדימה, הדלתות ב-‎-x, הרצפה 0.675), וכפונקציה של הזמן שעבר (t) — כך זה נראה אותו דבר בכל מהירות משחק.
// רצף אחד בכל פעם בכל העיר. sim.js: b.wc (האוטובוס כורע, הדלת האמצעית פתוחה והוא מחכה), b.wcStop (לעצור בתחנה שבה מחכה כיסא).
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { turn, twoBone, DRIVER_RIG, driverMaterial, personPart } from './driver.js';
import { WC, WC_BUS, RAMP, wheelchairLive, rampObject, riderRig } from './wheelchair.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z), D2R = Math.PI / 180, UP = V3(0, 1, 0);
const c01 = v => Math.max(0, Math.min(1, v)), ease = k => { k = c01(k); return k * k * (3 - 2 * k); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), lerpA = (a, b, k) => a + wrap(b - a) * k;
// תנועה מהמקום ועד עצירה: מאיצים, הולכים במהירות v ומאיטים. מחזיר [הדרך שעברה, משך התנועה כולה]
function trap(t, L, v, a) {
  const ta = Math.min(v / a, Math.sqrt(L / a)), vm = a * ta, T = 2 * ta + (L - vm * ta) / vm;
  if (t <= 0) return [0, T]; if (t >= T) return [L, T];
  return [t < ta ? 0.5 * a * t * t : t > T - ta ? L - 0.5 * a * (T - t) ** 2 : 0.5 * a * ta * ta + vm * (t - ta), T];
}
// מסלול הליכה (x, z) עם פינות מעוגלות
function makePath(pts) {
  const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = L[L.length - 1];
  const raw = s => { s = Math.max(0, Math.min(len, s)); let i = 1; while (i < pts.length - 1 && L[i] < s) i++; const k = (s - L[i - 1]) / (L[i] - L[i - 1] || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]; };
  const pos = s => { const a = raw(s - 0.16), b = raw(s), c = raw(s + 0.16); return [(a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4]; };
  return { len, pos, yaw: s => { const a = pos(s - 0.12), b = pos(s + 0.12); return Math.atan2(b[0] - a[0], b[1] - a[1]); } };
}

// ---------- הנהג ההולך: עותק עם שלד של הנהג היושב (DRIVER_RIG), בדיוק מאותה תנוחה
const CAB = { out: [0.1, 4.62], yawOut: -Math.PI / 2, door: 1.57 };       // איפה הוא עומד כשיצא מהתא, ולאן הוא פונה; זווית הדלת הפתוחה
const AISLE = [[0.1, 4.62], [0, 4.25], [0, 0.35], [-0.85, 0.2], [-0.95, 0.95]];   // מהתא אל ליד הרמפה: דרך פתח הדלת (מעל הרמפה המקופלת), רחוק מהעמודים
function makeDriver() {
  const rig = DRIVER_RIG; if (!rig) return null;
  const clipW = rig.gltf.animations.find(a => /walk/i.test(a.name)), clipI = rig.gltf.animations.find(a => /idle/i.test(a.name)); if (!clipW || !clipI) return null;
  const FL = WC_BUS.y, inner = SkeletonUtils.clone(rig.gltf.scene), body = new THREE.Group(), holder = new THREE.Group();
  holder.name = 'DriverWalking'; holder.matrixAutoUpdate = false; body.add(inner); holder.add(body);
  const cache = new Map(), bones = [];
  inner.traverse(o => { if (o.isBone) bones.push(o); if (!o.isMesh) return; const kind = personPart(o.material.name + ' ' + o.name);
    let m = cache.get(o.material); if (!m) cache.set(o.material, m = driverMaterial(o.material, kind)); o.material = m; o.frustumCulled = false; o.castShadow = true; });
  const B = n => inner.getObjectByName(n), W = o => o.getWorldPosition(V3()), hips = B('Hips'), lb = B('LowerBack'), sp = B('Spine1') || B('Spine'), nk = B('Neck'), head = B('Head');
  const legs = ['Right', 'Left'].map(s => ({ up: B(s + 'UpLeg'), knee: B(s + 'Leg'), foot: B(s + 'Foot') }));
  if (!hips || !lb || legs.some(l => !l.up || !l.knee || !l.foot)) return null;
  const mixer = new THREE.AnimationMixer(inner), wa = mixer.clipAction(clipW), ia = mixer.clipAction(clipI);
  // תנוחת העמידה (idle) ותנוחת הישיבה (מהנהג האפוי)
  ia.play(); mixer.setTime(0); holder.updateMatrixWorld(true);
  const idleQ = bones.map(b => b.quaternion.clone()), idleP = hips.position.clone(), seatQ = bones.map(b => rig.quats.get(b.name) || b.quaternion.clone());
  const h0 = W(hips), hipY = h0.y, footL = legs.map(l => W(l.foot).sub(V3(h0.x, 0, h0.z)));    // הקרסוליים ביחס לנקודת העמידה
  const arms = {};
  for (const s of ['Left', 'Right']) { const a = { arm: B(s + 'Arm'), fore: B(s + 'ForeArm'), hd: B(s + 'Hand'), fb: B(s + 'FingerBase'), f1: B(s + 'HandFinger1') }; if (!a.hd) continue;
    a.len = W(a.arm).distanceTo(W(a.fore)) + W(a.fore).distanceTo(W(a.hd));
    // כיוון כף היד בצירים של עצם היד: בעמידה הכפות פונות אל הגוף (כמו ב-driver.js)
    const inw = V3(Math.sign(h0.x - W(a.hd).x), 0, 0), wq = a.hd.getWorldQuaternion(new THREE.Quaternion()); let bd = 0;
    for (const ax of [V3(1, 0, 0), V3(0, 0, 1)]) { const d = ax.clone().applyQuaternion(wq).dot(inw); if (Math.abs(d) > Math.abs(bd)) { bd = d; a.palm = ax.clone().multiplyScalar(Math.sign(d)); } }
    arms[s] = a; }
  ia.stop(); wa.play();
  const seatHip = rig.hip.clone(), seatA = rig.feet.map(f => f[0].clone()), T = V3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion();
  const fwdOf = yaw => V3(Math.sin(yaw), 0, Math.cos(yaw)), rightAxis = yaw => V3(Math.cos(yaw), 0, -Math.sin(yaw));
  // st: { x, z, yaw, s — הדרך שהלך (למחזור הצעדים), walk: 0..1, e: 0 יושב .. 1 עומד, squat (מ'), lean (מעלות), reach: { side, p, w }, look: נקודה, M }
  const pose = st => {
    holder.matrix.identity(); body.position.set(0, 0, 0); body.rotation.set(0, 0, 0); inner.position.set(0, 0, 0);
    mixer.setTime(((st.s || 0) / 1.35 + 0.31) % clipW.duration);
    const w = st.walk || 0, e = st.e ?? 1, k = ease(e);
    if (e < 1) bones.forEach((b, i) => b.quaternion.copy(seatQ[i]).slerp(idleQ[i], k));
    else if (w < 1) bones.forEach((b, i) => b.quaternion.slerp(idleQ[i], 1 - w));
    if (w < 1 || e < 1) hips.position.lerp(idleP, e < 1 ? 1 : 1 - w);
    holder.updateMatrixWorld(true);
    W(hips); inner.position.set(-T.copy(W(hips)).x, 0, -T.z);
    let yaw = st.yaw; body.position.set(st.x, FL, st.z);
    if (e < 1) {
      // יוצא מהמושב הצידה אל פתח התא (או חוזר אליו): האגן עובר מהמושב אל העמידה, והרגליים — אחת אחרי השנייה
      yaw = st.yaw * k; body.rotation.y = yaw; holder.updateMatrixWorld(true);
      const tgt = seatHip.clone().lerp(V3(st.x, FL + hipY, st.z), k); tgt.y += 0.03 * Math.sin(Math.PI * k);
      body.position.add(tgt.sub(W(hips))); holder.updateMatrixWorld(true);
      turn(lb, rightAxis(yaw), 20 * Math.sin(Math.PI * e));
      const f = fwdOf(yaw).add(V3(0, 0.35, 0));
      legs.forEach((l, i) => { const ki = ease((e - (i ? 0.38 : 0.06)) / 0.56), st1 = footL[i].clone().applyAxisAngle(UP, st.yaw).add(V3(st.x, FL, st.z));
        const a = seatA[i].clone().lerp(st1, ki); a.y += 0.09 * Math.sin(Math.PI * ki); twoBone(l.up, l.knee, l.foot, a, f); });
    } else body.rotation.y = yaw;
    holder.updateMatrixWorld(true);
    const X = rightAxis(yaw), F = fwdOf(yaw);
    if (st.squat > 0.002) {
      // כריעה: האגן יורד, כפות הרגליים נשארות במקום ושטוחות
      const keep = legs.map(l => [W(l.foot), l.foot.getWorldQuaternion(new THREE.Quaternion())]);
      body.position.y -= st.squat; body.position.addScaledVector(F, -st.squat * 0.2); holder.updateMatrixWorld(true);
      legs.forEach((l, i) => { twoBone(l.up, l.knee, l.foot, keep[i][0], F.clone().add(V3(0, 0.2, 0)));
        l.foot.quaternion.copy(l.foot.parent.getWorldQuaternion(Q).invert()).multiply(keep[i][1]); l.foot.updateWorldMatrix(false, true); });
    }
    if (st.lean) { turn(lb, X, st.lean * 0.6); if (sp) turn(sp, X, st.lean * 0.4); if (nk) turn(nk, X, -st.lean * 0.45); }
    const R = st.reach, a = R && R.w > 0.001 && arms[R.side];
    if (a) {
      holder.updateMatrixWorld(true);
      const goal = W(a.hd).lerp(R.p, R.w);
      // הגו נוטה אל מה שהיד צריכה להגיע אליו, עד שהזרוע מגיעה בלי להתיישר לגמרי
      for (let it = 0; it < 5; it++) { const sh = W(a.arm), d = sh.distanceTo(goal); if (d <= 0.9 * a.len) break;
        const dir = goal.clone().sub(sh); dir.y = 0; if (dir.lengthSq() < 1e-6) break; turn(lb, UP.clone().cross(dir.normalize()), Math.min(12, (d - 0.9 * a.len) * 80)); }
      const sx = R.side === 'Left' ? 1 : -1;
      twoBone(a.arm, a.fore, a.hd, goal, V3(0, -1, 0).addScaledVector(F, -0.6).addScaledVector(X, sx * 0.4));
      // האצבעות נסגרות על הרצועה
      const P = a.palm.clone().applyQuaternion(a.hd.getWorldQuaternion(Q2));
      for (const [bn, deg] of [[a.fb, 30], [a.f1, 72]]) if (bn) turn(bn, V3(0, 1, 0).applyQuaternion(bn.getWorldQuaternion(Q)).cross(P), deg * R.w);
    }
    if (st.look && nk) { holder.updateMatrixWorld(true); const hp = W(head || nk), d = THREE.MathUtils.clamp(wrap(Math.atan2(st.look.x - hp.x, st.look.z - hp.z) - yaw), -1.05, 1.05) / D2R * (st.lookW ?? 1);
      turn(nk, UP, d * 0.5); if (head) turn(head, UP, d * 0.4); }
    holder.matrix.copy(st.M); holder.updateMatrixWorld(true);
  };
  return { holder, pose, hand: s => W(arms[s].hd) };
}

// ---------- רצף אחד: אוטובוס, תחנה ונוסע
class Seq {
  // S0 — מטריצת הכיסא שמחכה בתחנה (בעולם); kn — זווית הכריעה המלאה (רדיאנים) ו-far (actors.js: KNEEL)
  constructor(bus, obj, stop, id, S0, KN) {
    this.bus = bus; this.obj = obj; this.stop = stop; this.id = id; this.t = 0; this.started = false;
    const FL = WC_BUS.y, kn = KN.th, { len: RL, t: RT } = RAMP;
    obj.updateMatrixWorld(true);
    // המדרכה (0.12 בעולם) במערכת של האוטובוס הכורע — משופעת מעט
    this.pavK = (x, a) => (0.12 + a * KN.far - x * Math.sin(a)) / Math.cos(a); const pav = x => this.pavK(x, kn);
    // זווית הרמפה הפתוחה: הקצה נוגע במדרכה
    let lo = Math.PI * 0.6, hi = Math.PI * 1.45; const hy = FL + RT;
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (hy + RL * Math.sin(m) > pav(RAMP.x + RL * Math.cos(m)) + RT + 0.002) lo = m; else hi = m; }
    this.thD = lo; const tipX = this.tipX = RAMP.x + RL * Math.cos(lo), tipY = pav(tipX) + RT + 0.004;
    // גובה הקרקע מתחת לגלגל שנמצא ב-x (על קו העלייה): מדרכה, רמפה, רצפה
    this.G = x => x < tipX ? pav(x) : x < RAMP.x ? tipY + (FL + 0.008 - tipY) * (x - tipX) / (RAMP.x - tipX) : FL;
    // ----- הכיסא: רשימת תנועות { t0, dur, ds — הדרך קדימה (שלילי — אחורה), dth — הסיבוב, n — מספר הדחיפות }
    const inv = obj.matrixWorld.clone().invert(), p0 = V3().setFromMatrixPosition(S0).applyMatrix4(inv), f0 = V3(0, 0, 1).transformDirection(S0).transformDirection(inv);
    const slope = -0.08 / 1.2, thC = Math.atan(slope), zAt = x => 0.08 + slope * x, xM = tipX - 0.81, zM = zAt(xM);
    this.c0 = { x: p0.x, z: p0.z, th: Math.atan2(f0.z, f0.x) };
    const mv = this.mv = []; let cur = { ...this.c0 }, tt = 1.0;
    const add = (ds, dth, v, stroke, o = {}) => {
      const far = Math.max(Math.abs(ds + WC.wx * dth), Math.abs(ds - WC.wx * dth)); if (far < 0.01) return;
      const n = Math.max(1, Math.round(far / stroke)), dur = far / v + 0.25, m = { t0: tt, dur, ds, dth, n, ...cur, ...o };
      // ההתקדמות בתוך התנועה: מהירות שעולה בכל דחיפה ויורדת בין הדחיפות, ומתחילה ונגמרת באפס
      const N = 24 * n, tab = m.tab = new Float32Array(N + 1); let acc = 0;
      for (let i = 1; i <= N; i++) { const u = (i - 0.5) / N; acc += Math.min(1, u / 0.1, (1 - u) / 0.1) * (1 - (o.surge ?? 0.55) * Math.cos(2 * Math.PI * n * u)); tab[i] = acc; }
      for (let i = 1; i <= N; i++) tab[i] /= acc;
      const end = this.at(m, 1); cur = { x: end.x, z: end.z, th: end.th }; tt += dur + (o.gap ?? 0.25); mv.push(m); return m;
    };
    const dM = Math.hypot(xM - cur.x, zM - cur.z);
    add(0, wrap(Math.atan2(zM - cur.z, xM - cur.x) - cur.th), 0.34, 0.3, { out: 1 });           // פונה אל המקום שמול הרמפה
    add(dM, 0, 0.8, 0.6, { out: 1 });
    add(0, wrap(thC - cur.th), 0.34, 0.3, { out: 1 });                                          // פונה אל הרמפה
    this.tArr = tt; this.iClimb = mv.length;
    // ----- הנהג
    const pa = this.pathA = makePath(AISLE), pb = this.pathB = makePath([...AISLE].reverse());
    const D = this.D = { rise: 0.5, riseDur: 1.7, vWalk: 1.25 };
    D.walkA = D.rise + D.riseDur; D.TA = trap(0, pa.len, D.vWalk, 2)[1]; D.unfold = D.walkA + D.TA + 0.2; D.down = D.unfold + 3.25;
    // ----- העלייה: כשהרמפה מונחת
    tt = Math.max(tt, D.down + 0.45);
    const x1 = RAMP.x + 0.22, c = Math.cos(thC);
    add((x1 - cur.x) / c, 0, 0.36, 0.33, { surge: 0.8, gap: 0.5 });                               // במעלה הרמפה: דחיפות קצרות וחזקות
    this.tIn = tt;
    add((0 - cur.x) / c, 0, 0.6, 0.55);
    // מסתובב קצת יותר מחצי סיבוב, נוסע אחורה ומסיים בקשת רחבה — כך הגלגל האחורי לא נוגע בדופן
    const rho = 0.2, xf = WC_BUS.x, fz = d => cur.z + Math.tan(d) * (xf - cur.x - rho * (1 + Math.sin(d))) - rho * Math.cos(d);
    let d0 = 0, d1 = 0.35; for (let i = 0; i < 30; i++) { const m = (d0 + d1) / 2; if (fz(m) < 0) d0 = m; else d1 = m; }
    const back = (xf - cur.x - rho * (1 + Math.sin(d0))) / Math.cos(d0);
    add(0, Math.PI + d0 - cur.th, 0.36, 0.32);                                                  // מסתובב במעבר: הפנים אל הדלת
    D.fold = Math.max(tt + 0.2, D.down + 1.2);
    add(-back, 0, 0.42, 0.4);                                               // אחורה אל המקום
    add(-rho * (Math.PI / 2 + d0), -(Math.PI / 2 + d0), 0.3, 0.3);                                            // ואחורה בקשת — הגב אל המשענת
    this.tPark = tt; this.tRest = tt + 0.9;
    D.walkB = D.fold + 4.0; D.TB = trap(0, pb.len, D.vWalk, 2)[1]; D.sit = D.walkB + D.TB + 0.15; D.yawIn = pb.yaw(pb.len);
    this.tEnd = Math.max(D.sit + D.riseDur + 0.9, this.tRest + 0.3);
    this.Pd = AISLE[AISLE.length - 1]; this.yawD = Math.atan2(-1.22 - this.Pd[0], 0.52 - this.Pd[1]);
  }
  // מצב הכיסא בחלק k (0..1) של תנועה m
  at(m, k) {
    const th = m.th + m.dth * k, o = { th };
    if (Math.abs(m.dth) < 1e-6) { o.x = m.x + Math.cos(m.th) * m.ds * k; o.z = m.z + Math.sin(m.th) * m.ds * k; }
    else { const r = m.ds / m.dth; o.x = m.x + r * (Math.sin(th) - Math.sin(m.th)); o.z = m.z - r * (Math.cos(th) - Math.cos(m.th)); }
    return o;
  }
  prog(m, tau) { const N = m.tab.length - 1, f = c01(tau) * N, i = Math.min(N - 1, Math.floor(f)); return m.tab[i] + (m.tab[i + 1] - m.tab[i]) * (f - i); }
  // הכיסא בזמן t: מקום, כיוון, הדרך שעבר כל גלגל, והידיים
  chair(t) {
    const mv = this.mv, wx = WC.wx, o = { ...this.c0, wl: 0, wr: 0, phi: [8, 8], lift: [0, 0], push: 0, i: -1 };
    for (let i = 0; i < mv.length; i++) {
      const m = mv[i], dl = m.ds + wx * m.dth, dr = m.ds - wx * m.dth, tau = (t - m.t0) / m.dur;
      // לפני התנועה: הידיים עוברות אל נקודת ההתחלה של הדחיפה
      const start = d => Math.abs(d) < 0.02 ? 8 : d > 0 ? -24 : 20, nx = mv[i + 1], soon = nx && nx.t0 - m.t0 - m.dur < 1.2;
      // אחרי הדחיפה האחרונה: אל תחילת התנועה הבאה אם היא מיד, ואם לא — הידיים נחות על החישוקים
      const after = s => soon ? start(s ? nx.ds - wx * nx.dth : nx.ds + wx * nx.dth) : 8;
      if (tau <= 0) { const k = ease((t - (m.t0 - 0.45)) / 0.4); [dl, dr].forEach((d, s) => { const a = o.phi[s], b = start(d); if (Math.abs(b - a) > 1) { o.phi[s] = a + (b - a) * k; o.lift[s] = Math.sin(Math.PI * k); } }); break; }
      const k = this.prog(m, tau), e = this.at(m, k); Object.assign(o, e); o.i = i; o.m = m;
      o.wl += dl * k; o.wr += dr * k;
      if (tau >= 1) { o.phi = [after(0), after(1)]; o.lift = [0, 0]; continue; }
      // בתוך התנועה: בחצי הראשון של כל דחיפה היד על החישוק וזזה איתו; בחצי השני היא חוזרת באוויר
      const f = tau * m.n, j = Math.floor(f), u = f - j, kA = this.prog(m, j / m.n), kB = this.prog(m, (j + 0.5) / m.n), last = j + 1 >= m.n;
      [dl, dr].forEach((d, s) => {
        const a0 = start(d), deg = (kk) => a0 + d * (kk - kA) / WC.R / D2R;
        if (Math.abs(d) < 0.02) { o.phi[s] = 8; o.lift[s] = 0; return; }
        if (u < 0.5) { o.phi[s] = deg(k); o.lift[s] = 0; }
        else { const r = ease((u - 0.5) / 0.5), to = last ? after(s) : a0; o.phi[s] = deg(kB) + (to - deg(kB)) * r; o.lift[s] = Math.sin(Math.PI * r); }
        o.phi[s] = THREE.MathUtils.clamp(o.phi[s], -40, 46);
      });
      o.push = u < 0.5 ? Math.sin(Math.PI * u / 0.5) : 0;
      break;
    }
    return o;
  }
  // הרמפה והרצועה בזמן u מתחילת הפעולה של הנהג (dir: 1 — פותח, ‎-1 — מקפל). מחזיר { th, hold: 0..1, hand, bend }
  rampAct(u, dir) {
    const thD = this.thD, top = dir > 0 ? 100 * D2R : 80 * D2R, from = dir > 0 ? 0 : thD, to = dir > 0 ? thD : 0, tP = 0.9, tD = dir > 0 ? 2.5 : 2.6, dD = dir > 0 ? 0.72 : 0.6;
    let th = from;
    if (u > tP) th = from + (top - from) * ease((u - tP) / (tD - tP));
    if (u > tD) { const k = c01((u - tD) / dD); th = top + (to - top) * k * k; }
    if (u > tD + dD) { const v = c01((u - tD - dD) / 0.5); th = to - dir * 2.6 * D2R * Math.abs(Math.sin(2 * Math.PI * v)) * (1 - v) * (1 - v); }
    const bend = u < tP ? ease(u / tP) : u < tD ? 1 - 0.8 * ease((u - tP) / (tD - tP)) : 0.2 * (1 - ease((u - tD) / 0.7));
    const hold = u < tP ? ease(u / (tP - 0.05)) : u < tD + 0.1 ? 1 : 1 - ease((u - tD - 0.1) / 0.5);
    return { th, bend, hold, held: u > tP - 0.12 && u < tD + 0.1, fall: c01((u - tD - 0.1) / 0.35), pull: ease((u - tP) / 0.55) };
  }
}

// ---------- השכבה: מתי מתחילים, ומה מציירים בכל פריים
export class Boarding {
  constructor(layer) { this.layer = layer; this.seq = null; this.M = new THREE.Matrix4(); }
  // הרמפה המקופלת — בכל אוטובוס
  rampOf(obj) { let r = obj.userData.wcRamp; if (!r) { r = obj.userData.wcRamp = rampObject(this.layer.people.scene.userData.envMap); obj.add(r); } return r; }
  update(sim, busLayer, dt) {
    const Ly = this.layer, pl = Ly.people; if (!pl.fromGlb || !busLayer) return;
    const q = this.seq;
    if (q) {
      const b = q.bus, v = busLayer.map.get(b.id);
      if (!v || v.obj !== q.obj || b.state !== 'dwell' || !v.obj.visible) return this.end(q, sim);
      if (!q.started && (b.dM ?? b.door) >= 0.9) q.started = true;
      if (q.started) q.t += dt;
      this.draw(q);
      if (q.t >= q.tEnd) this.end(q, sim);
    }
    for (const L of sim.lines) {
      if (L.visible === false) continue;
      for (const b of L.buses) {
        const v = busLayer.map.get(b.id); if (v?.obj.visible && v.anchors?.mid) this.rampOf(v.obj);
        const k = b.next, s = L.stops[k], can = !!s && !this.seq && k < L.stops.length - 1 && !Ly.inBus(b) && Ly.canBoard(s);
        if (b.state === 'drive') { b.wcStop = can && !b.ctl ? k : -1; continue; }
        if (!can || b.state !== 'dwell' || !v?.obj.visible || !v.anchors?.mid) continue;
        // לא כששני אוטובוסים עומדים באותו מקום (במסוף הם מצוירים זה בתוך זה)
        if (sim.lines.some(K => K.buses.some(o => o !== b && busLayer.map.get(o.id)?.obj.visible && busLayer.map.get(o.id).obj.position.distanceTo(v.obj.position) < 14))) continue;
        // אוטובוס רגיל: מיד כשנעצר. במבט נהג: כשהנהג הכריע את האוטובוס ופתח את הדלת האמצעית
        if (b.ctl ? (b.kneel || 0) > 0.95 && (b.dM ?? b.door) >= 0.99 : b.ph !== 'close' && b.dw < 4) this.start(b, v, s, sim);
      }
    }
  }
  start(b, v, s, sim) {
    const Ly = this.layer, pl = Ly.people, c = Ly.stopChair(s); if (!c) return;
    const R = Ly.rider(pl.variantOf(c.id), 'rims'), Rr = Ly.rider(pl.variantOf(c.id), 'rest'); if (!R || !Rr || !DRIVER_RIG) return;
    this.F = this.F || makeDriver(); if (!this.F) return;
    const q = this.seq = new Seq(b, v.obj, s, c.id, c.M, Ly.tools.kneel);
    b.wc = true; q.fp = () => !!b.ctl;
    // הכיסא והיושב החיים
    if (!this.live) { const h = new THREE.Group(); h.name = 'WheelchairBoarding'; h.matrixAutoUpdate = false; this.live = { h, chair: wheelchairLive(pl.scene.userData.envMap) }; h.add(this.live.chair);
      this.strap = new THREE.Mesh(new THREE.BoxGeometry(1, 0.005, 0.03).translate(0.5, 0, 0), new THREE.MeshLambertMaterial({ color: 0xb3261e })); this.strap.frustumCulled = false; this.F.holder.add(this.strap); }
    const root = R.S.root; q.root = root; q.origin = R.S.origin.clone(); q.rootPos = root.position.clone(); root.position.sub(q.origin);
    if (!root.userData.wcMats) { const cache = new Map(), mats = root.userData.wcMats = [];
      root.traverse(o => { if (!o.isMesh) return; const kind = personPart(o.material.name + ' ' + o.name); let m = cache.get(o.material);
        if (!m) { m = Ly.tools.material(o.material, kind); cache.set(o.material, m); mats.push([m, kind, m.color.clone()]); } o.material = m; o.frustumCulled = false; o.castShadow = true; }); }
    for (const [m, k, base] of root.userData.wcMats) { pl.tint(c.id, k, false, pl.tmpC); if (pl.tmpC.r > 9.5) m.color.copy(pl.tmpC); else m.color.copy(base).multiply(pl.tmpC); }
    this.live.h.add(root); q.rig = riderRig(root, R.arms, Rr.S.root); q.arms0 = R.arms;
    pl.group.add(this.live.h); pl.group.add(this.F.holder);
    q.ramp = this.rampOf(v.obj); q.cab = v.obj.getObjectByName('CabDoor'); q.baked = v.obj.getObjectByName('Driver');
    this.draw(q);
  }
  end(q, sim) {
    const Ly = this.layer, pl = Ly.people, b = q.bus;
    b.wc = null;
    if (q.t >= q.tIn) { Ly.aboard.set(b.id, q.id); Ly.taken.set(q.stop.id, sim.time + 1500); Ly.gen.set(q.stop.id, (Ly.gen.get(q.stop.id) || 0) + 1); }
    q.rig.pose(); this.live.h.remove(q.root); q.root.position.copy(q.rootPos);
    pl.group.remove(this.live.h); pl.group.remove(this.F.holder);
    q.ramp.rotation.z = 0; q.ramp.getObjectByName('Ramp_strap').visible = true;
    if (q.cab) q.cab.rotation.y = 0; if (q.baked) q.baked.visible = true;
    this.seq = null;
  }
  draw(q) {
    const t = q.t, D = q.D, F = this.F, FL = WC_BUS.y, obj = q.obj; obj.updateMatrixWorld(true);
    const MW = obj.matrixWorld;
    // ----- הכיסא והנוסע
    const c = q.chair(t), h = this.live.h, G = q.G, m = c.m;
    const Qy = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2 - c.th), pos = V3(c.x, 0, c.z); let lean = 0;
    if (c.i < q.iClimb) { const a = (q.bus.kneel || 0) * this.layer.tools.kneel.th; pos.y = q.pavK(c.x, a); Qy.premultiply(new THREE.Quaternion().setFromAxisAngle(V3(0, 0, 1), -a)); }      // על המדרכה: ישר בעולם
    else { const yr = G(c.x), yc = G(c.x + WC.casterZ * Math.cos(c.th)), pitch = Math.asin(THREE.MathUtils.clamp((yc - yr) / WC.casterZ, -0.6, 0.6));
      pos.y = yr; Qy.multiply(new THREE.Quaternion().setFromAxisAngle(V3(1, 0, 0), -pitch)); lean = Math.max(0, pitch / D2R) * 0.75; }
    h.matrix.identity(); h.updateMatrixWorld(true);
    const rest = q.arms0 === 'rest' ? 1 - ease((t - 0.3) / 0.6) : 0;
    q.rig.pose({ phi: c.phi, lift: c.lift, lean: lean + 5 * c.push, rest: Math.max(rest, ease((t - q.tPark) / 0.85)) });
    this.live.chair.userData.spin(0, c.wl / WC.R); this.live.chair.userData.spin(1, c.wr / WC.R);
    h.matrix.compose(pos, Qy, V3(1, 1, 1)).premultiply(MW); h.updateMatrixWorld(true);
    // ----- הרמפה והרצועה
    const un = q.rampAct(t - D.unfold, 1), fo = t >= D.fold ? q.rampAct(t - D.fold, -1) : null, A = fo || un, th = A.th;
    q.ramp.rotation.z = th;
    const anchor = V3(RAMP.x + RAMP.strapR * Math.cos(th), FL + RAMP.t / 2 + RAMP.strapR * Math.sin(th), RAMP.z + RAMP.w / 2 + 0.02), along = V3(-Math.cos(th), -Math.sin(th), 0);
    const restEnd = anchor.clone().addScaledVector(along, RAMP.strapL), chest = V3(q.Pd[0] - 0.02, FL + 1.22, q.Pd[1] - 0.02);
    const hand = anchor.clone().addScaledVector(along.clone().lerp(chest.clone().sub(anchor).normalize(), A.pull).normalize(), RAMP.strapL);
    const acting = t >= D.unfold && (fo ? t < D.fold + 3.9 : t < D.unfold + 3.9), stH = this.strap, free = A.held ? hand : hand.clone().lerp(restEnd, A.fall);
    stH.visible = acting && (A.held || A.fall < 1) && t - (fo ? D.fold : D.unfold) > 0.78; q.ramp.getObjectByName('Ramp_strap').visible = !stH.visible;
    if (stH.visible) { stH.position.copy(anchor); stH.scale.set(Math.max(0.05, anchor.distanceTo(free)), 1, 1); stH.quaternion.setFromUnitVectors(V3(1, 0, 0), free.clone().sub(anchor).normalize()); }
    // ----- הנהג
    const st = { M: MW, x: CAB.out[0], z: CAB.out[1], yaw: CAB.yawOut, e: 1, walk: 0, s: 0 };
    const tSit = t - D.sit;
    if (t < D.walkA) st.e = c01((t - D.rise) / D.riseDur);
    else if (t < D.unfold) { const [s, T] = trap(t - D.walkA, q.pathA.len, D.vWalk, 2), p = q.pathA.pos(s); st.x = p[0]; st.z = p[1]; st.s = s;
      st.yaw = lerpA(lerpA(CAB.yawOut, q.pathA.yaw(s), ease(s / 0.45)), q.yawD, ease((s - q.pathA.len + 0.8) / 0.8)); st.walk = Math.min(1, (t - D.walkA) / 0.3, Math.max(0, (D.walkA + T - t) / 0.3)); }
    else if (t < D.walkB) { st.x = q.Pd[0]; st.z = q.Pd[1]; st.yaw = q.yawD;
      if (acting) { st.squat = 0.3 * A.bend; st.lean = 46 * A.bend; st.reach = { side: 'Right', p: t - (fo ? D.fold : D.unfold) < 0.9 ? restEnd : hand, w: A.hold }; st.look = anchor; st.lookW = Math.min(1, A.hold * 2); }
      else { st.look = V3(c.x, FL + 1.1, c.z); st.lookW = ease((t - D.unfold - 3.9) / 0.5) * (fo ? 0 : 1); } }
    else if (tSit < 0) { const [s, T] = trap(t - D.walkB, q.pathB.len, D.vWalk, 2), p = q.pathB.pos(s); st.x = p[0]; st.z = p[1]; st.s = s;
      st.yaw = lerpA(q.yawD, q.pathB.yaw(s), ease(s / 0.45)); st.walk = Math.min(1, (t - D.walkB) / 0.3, Math.max(0, (D.walkB + T - t) / 0.3)); }
    else { st.yaw = D.yawIn; st.e = 1 - c01(tSit / D.riseDur); }
    F.pose(st);
    const inCab = st.e < 1 || t < D.walkA + 0.25 || t > D.sit - 0.25, away = t > D.rise && t < D.sit + D.riseDur;
    F.holder.visible = away && !(q.fp() && inCab); if (q.baked) q.baked.visible = !away;
    if (q.cab) q.cab.rotation.y = CAB.door * (ease((t - 0.1) / 0.7) - ease((t - D.sit - D.riseDur + 0.1) / 0.7));
  }
}
