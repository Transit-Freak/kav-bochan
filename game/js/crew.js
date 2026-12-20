// הנהגים בעיני מי שמקיש על אוטובוס (main.js): שם בדוי לכל נהג בסידור, והיום של הרכב — הנסיעה עכשיו, הנסיעות הבאות שלו,
// מי נוהג, ומתי ואיפה הוא מתחלף. הכל מהסידור (sched.js); אוטובוס בלי סידור — רק מה שידוע, בלי להמציא.
// השם: שם פרטי נפוץ ואות ראשונה של שם משפחה, קבוע לפי המספר של הנהג בסידור (לא אדם אמיתי)
import { clock } from './sched.js';
import { ROLE } from './ops.js';
import { lineTimes } from './demand.js';

const FIRST = ['דני', 'מיכל', 'יוסי', 'רונית', 'אבי', 'שירה', 'משה', 'נועה', 'איתי', 'יעל', 'חיים', 'אורית', 'עומר', 'מאיה', 'אלי', 'דנה',
  'רוני', 'ליאת', 'שמעון', 'הילה', 'סמיר', 'רנא', 'מוחמד', 'סלים', 'דוד', 'אילנה', 'יגאל', 'סיגל', 'ניר', 'טלי', 'בוריס', 'אולגה',
  'גלית', 'עמית', 'מורן', 'אחמד', 'חנה', 'ציון', 'אסתר', 'יעקב', 'שרון', 'אריאל', 'לימור', 'קובי', 'ענבל', 'מרדכי', 'נטלי', 'פאדי',
  'אהרון', 'אברהם', 'יצחק', 'שלום', 'מאיר', 'רפאל', 'ברק', 'גיל', 'עידו', 'תומר', 'אסף', 'רועי', 'אלון', 'יונתן', 'נדב', 'אופיר',
  'שי', 'עוז', 'אביב', 'אליהו', 'נסים', 'מנחם', 'שמואל', 'ישראל', 'צחי', 'ערן', 'גדי', 'רמי', 'זאב', 'חזי', 'שגיא', 'ליאור',
  'שרה', 'רבקה', 'רחל', 'לאה', 'תמר', 'אביגיל', 'הדס', 'אפרת', 'קרן', 'מירב', 'רותם', 'סתיו', 'אורנה', 'ורד', 'שושנה', 'פנינה',
  'ציפי', 'מלכה', 'זהבה', 'אתי', 'חגית', 'נורית', 'יפית', 'מזל', 'שולה', 'עדי', 'אושרת', 'שני', 'ספיר', 'הודיה', 'רעות', 'עלי',
  'חסן', 'חוסיין', 'יוסף', 'עומאר', 'כרים', 'ראמי', 'באסם', "ג'מאל", "ח'אלד", 'מחמוד', 'ואיל', 'נביל', 'עאדל', 'זיאד', 'טארק', 'פאטמה',
  'עאישה', 'מרים', 'סמאח', 'רים', 'לינה', 'נור', 'אמל', 'הבה', 'סוהא', 'ראניה', 'דמיטרי', 'סרגיי', 'אלכסנדר', 'ולדימיר', 'יבגני', 'מקסים',
  'איגור', 'אנדריי', 'פאבל', 'ויקטור', 'סבטלנה', 'טטיאנה', 'אירינה', 'נטליה', 'יוליה', 'מרינה', 'אלנה', 'לודמילה', 'אנה', 'ויקטוריה', 'טספאי', 'אבבה',
  'יהודית', 'אלמז'];
const INIT = 'אבגדהוזחטיכלמנסעפצקרשת';
const mix = n => { let x = (n | 0) + 0x9e3779b9; x = Math.imul(x ^ (x >>> 16), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35); return (x ^ (x >>> 16)) >>> 0; };
export const hashN = mix;

// הפתעה: בכל משחק אחד הנהגים הוא שלמה הרטמן (מי שבנה את הקו הבוחן)
const SH = true; let shId = null;
export function driverName(d) {
  if (!d) return '';
  if (SH && (shId == null || shId === d.id)) { shId = d.id; return 'שלמה הרטמן'; }
  const h = mix(d.id * 7919 + 13);
  return FIRST[h % FIRST.length] + ' ' + INIT[(h >>> 9) % INIT.length] + '.';
}

// הנסיעות של הרכב היום (בלי מבוטלות ובלי כאלה שלא נספרו), לפי השעה
const tripsOf = v => v.trips.filter(y => !y.cancel && y.status !== 'skip' && y.status !== 'cancel').sort((a, b) => a.dep - b.dep);

// מי נוהג עכשיו באוטובוס b: אחרי החלפה במסוף — הנהג החדש (b.drvNow), אחרת הנהג של הנסיעה
export function driverOf(b) { return b.drvNow || b.trip?.drv || null; }

// היום של האוטובוס b לפי הסידור: { trip, next: [נסיעות], drv, swap: { at, stop, to } | null, off: { at, other } | null, idle }
// null — אין סידור לאוטובוס הזה
export function busDay(b) {
  const v = b.veh, x = b.trip; if (!v || !x || !x.drv) return null;
  const T = tripsOf(v), i = T.indexOf(x), drv = driverOf(b);
  const next = (i >= 0 ? T.slice(i + 1) : T.filter(y => y.dep > x.dep)).filter(y => y.status === 'plan');
  if (b.park?.homeOut) next.unshift(x);
  // מאיפה הנהג הנוכחי נוהג: הנסיעה הזו, או (אחרי החלפה בסופה) הבאה
  let j = i >= 0 ? i : 0; if (drv !== x.drv) { j = T.findIndex(y => y.dep > x.dep && y.drv === drv); if (j < 0) j = i; }
  while (j + 1 < T.length && T[j + 1].drv === drv) j++;
  const out = { trip: x, next, drv, swap: null, off: null };
  if (j + 1 < T.length && T[j].drv === drv) out.swap = { at: T[j].arr, stop: T[j].to, to: T[j + 1].drv, trip: T[j], nextTrip: T[j + 1] };
  else if (drv) {
    const last = T[j] && T[j].drv === drv ? T[j] : x, more = drv.trips.some(y => y.dep > last.dep && !y.cancel && y.status === 'plan' && y.veh !== v);
    out.off = { at: more ? last.arr : drv.end ?? last.arr + 300, other: more, stop: last.to };
  }
  return out;
}

// כרטיס של אוטובוס (HTML). parkTxt — השורה של אוטובוס שחונה (main.js parkText), esc — ניקוי טקסט
export function busCardHTML(b, { esc, parkTxt, now, managed }) {
  const L = b.line, n = L.stops.length, dest = L.stops[n - 1]?.name || '';
  const chip = K => `<span class="num sm" style="background:${K.color}">${esc(K.def.number)}</span>`;
  const rows = [];
  if (b.park) rows.push(parkTxt(b));
  else {
    rows.push(`<b>${chip(L)} אל ${esc(dest)}</b>`);
    const k = Math.min(b.next, n - 1), st = L.stops[k]?.name || '';
    const where = b.state === 'dwell' ? (k === n - 1 ? `במסוף ${esc(st)}` : `עומד בתחנה ${esc(st)}`) : `בדרך לתחנה ${esc(st)}`;
    const np = b.pax.filter(p => !p.role).length;
    rows.push(`<span>${where} · ${np ? `${np} נוסעים` : 'בלי נוסעים'}</span>`);
  }
  const D = busDay(b);
  if (!D) {
    // בלי סידור: רק מה שידוע — הקו והתדירות שלו
    if (!b.park) rows.push(`<span class="lmeta">${managed ? 'האוטובוס הזה לא בסידור של היום' : `לקו הזה אין סידור רכבים ונהגים${L.def.headway ? ` · יוצא כל ${L.def.headway} דק'` : ''}`}</span>`);
    return rows.join('');
  }
  const x = D.trip;
  if (!b.park) {
    const late = x.actual != null ? Math.round((x.actual - x.dep) / 60) : 0;
    rows.push(`<span>נסיעה <bdi dir="ltr">${clock(x.dep)}–${clock(x.arr)}</bdi>${late >= 2 ? ` · יצאה באיחור של ${late} דק'` : ''}</span>`);
  }
  const nx = D.next.slice(0, 4).map(y => `<span class="bt">${clock(y.dep)} ${chip(y.L)}</span>`).join('');
  rows.push(D.next.length ? `<span class="bnext">אחר כך: ${nx}${D.next.length > 4 ? `<span class="bt">ועוד ${D.next.length - 4}</span>` : ''}</span>` : `<span class="lmeta">אין לרכב הזה עוד נסיעות היום</span>`);
  // הנהג
  const done = b.park && !b.park.next && !D.next.length;
  let who = `🧑‍✈️ ${esc(driverName(D.drv))}`;
  if (done) who += ' · סיים לעבוד';
  else if (D.swap) who += ` · מתחלף ב-${clock(D.swap.at)} ב${esc(D.swap.stop.name)} עם ${esc(driverName(D.swap.to))}`;
  else if (D.off?.other) who += ` · ב-${clock(D.off.at)} עובר לרכב אחר`;
  else if (D.off) who += D.off.at <= now ? ' · סיים לעבוד' : ` · מסיים את המשמרת ב-${clock(D.off.at)}`;
  rows.push(`<span class="op">${who}</span>`);
  return rows.join('');
}

// ---------- החלפת נהגים בדרך (sim.js קורא לכאן)
// כשהסידור מחליף נהג ברכב (הנסיעה הבאה של הרכב עם נהג אחר), ההחלפה במסוף שבו נגמרת הנסיעה: אחרי שכל הנוסעים ירדו, הנהג
// יורד מהדלת הקדמית (הולך שיורד), והנהג החדש — שמחכה בתחנה — עולה. בערך דקה. לא באוטובוס שהשחקן נוהג בו, ולא באוטובוס שהפקח
// נמצא בתוכו (noSwap — main.js): שם ההחלפה רק נרשמת, בלי הולכים.
// הנהג החדש מגיע 10–20 דק' לפני ההחלפה כנוסע (role 'drv' — לא נספר ולא משלם, כמו פקח) בקו שעוצר במסוף או ליד (עד 60 מ'),
// יורד ומחכה בתחנה. אין קו כזה (או שלא יגיע בזמן) — הולך ברגל מהרחוב שליד, ומגיע כמה דקות לפני
// רכב שישן ליד הבית של הנהג: בערך אחד מכל חמישה (לפי מספר הרכב), כשהבית עד 3 ק"מ נסיעה מהתחנה הראשונה שלו
export const HOME = { every: 5, near: 250, far: 1500, maxLen: 3000, maxIn: 6000, speed: 7, early: 150 };
export const SWAP = { off: 12, min: 55, max: 150, near: 60, walkAt: 240 };
const DRV_ID = 5e8;                  // המזהה של נהג בתור הולך: גדול מכל מזהה של נוסע
export class Crew {
  constructor(sim) { this.sim = sim; this.wait = []; this.plans = new Map(); this.t = 0; this.done = new Set(); this.noSwap = null; this.walks = []; this.n = { swaps: 0, silent: 0, rode: 0, walked: 0, appeared: 0, arrived: 0 }; }
  // הנהג כהולך: לפי הנהג בסידור (אותו נהג — אותה דמות)
  person(d, extra) {
    const p = { id: DRV_ID + d.id, role: 'drv', door: 'front', drv: d, legs: null, o: -1, d: -1, paid: true, ...extra };
    ROLE.set(p.id, 'drv'); return p;
  }
  // הנסיעה הבאה של הרכב אחרי x (לא מבוטלת)
  nextOf(v, x) { let n = null; for (const y of v.trips) if (y.dep > x.dep && !y.cancel && y.status !== 'cancel' && y.status !== 'skip' && (!n || y.dep < n.dep)) n = y; return n; }
  // האוטובוס b עומד במסוף האחרון של L וכל הנוסעים ירדו: האם עכשיו מחליפים נהג (true — עדיין באמצע, האוטובוס מחכה)
  swap(L, b) {
    const x = b.trip, S = b.swapSt;
    if (!S) {
      if (!x || !b.veh || !x.drv || b.swapDone === x) return false;
      b.swapDone = x;
      const nx = this.nextOf(b.veh, x), from = b.drvNow || x.drv;
      if (!nx?.drv || nx.drv === from) return false;
      const key = x.key + '>' + nx.drv.id; this.done.add(key);
      const w = this.wait.find(w => w.p.drv === nx.drv) || null;      // נשאר לעמוד בתחנה עד שהוא עולה
      if (b.ctl?.drv || this.noSwap?.(b)) { this.drop(w); b.drvNow = nx.drv; this.n.silent++; return false; }
      const stop = L.stops[L.stops.length - 1];
      b.swapSt = { t0: this.sim.time, from, to: nx.drv, ph: 0, stop, w };
      b.noDrv = true;
      this.sim.events.push({ type: 'alight', bus: b, p: this.person(from), stop, drv: true });
      return true;
    }
    const t = this.sim.time - S.t0;
    // (הנהג החדש עוד בדרך לתחנה — מחכים לו עד דקה וחצי)
    if (S.ph === 0 && t >= SWAP.off && !(b.walking > 0) && (!S.w || S.w.at <= this.sim.time || t > 90)) {
      // הנהג החדש עולה: מי שמחכה בתחנה, ואם לא הגיע — מופיע בתחנה ועולה
      S.ph = 1;
      const p = S.w && S.w.at <= this.sim.time ? S.w.p : this.person(S.to);
      if (!(S.w && S.w.at <= this.sim.time)) this.n.appeared++;
      this.drop(S.w);
      this.sim.events.push({ type: 'board', bus: b, p, stop: S.w?.at <= this.sim.time ? S.w.stop : S.stop, drv: true });
    }
    if ((S.ph === 1 && t >= SWAP.min && !(b.walking > 0)) || t > SWAP.max) {
      b.noDrv = false; b.drvNow = S.to; b.swapSt = null; this.n.swaps++;
      return false;
    }
    return true;
  }
  // הנהג שחיכה עולה לאוטובוס: כבר לא בתחנה
  drop(w) { const i = w ? this.wait.indexOf(w) : -1; if (i >= 0) this.wait.splice(i, 1); }
  // נהג שנסע כנוסע ירד (sim.js): הולך לתחנת ההחלפה (ev.xfer — כמו מעבר) ומחכה שם
  arrived(p, stop, ev) {
    const pl = this.plans.get(p.key); if (pl) pl.p = null;
    if (this.done.has(p.key)) return;                 // ההחלפה כבר הייתה (הגיע מאוחר) — הולך הביתה
    const to = p.swapStop, walk = Math.hypot(to.x - stop.x, to.y - stop.y) * 1.2 / 1.3 + 12;
    this.wait.push({ p, stop: to, at: this.sim.time + walk, key: p.key });
    ev.xfer = to; ev.at = this.sim.time + walk; this.n.arrived++;
  }
  // הבית של הנהג של רכב v (או null): בניין מגורים (homes.js) ליד תחנת ביקוש ב-250–1500 מ' מהתחנה הראשונה של הרכב היום, והמקום
  // לחנות — ברחוב הקרוב לבניין. אותו רכב באותו סידור — אותו בית (key), כך שהאוטובוס שחנה שם בלילה יוצא משם בבוקר
  homeOf(v) {
    const C = this.homeC || (this.homeC = new WeakMap()); if (C.has(v)) return C.get(v);
    let H = null;
    try {
      const T = v.trips.filter(y => !y.cancel), f = T[0], Hs = this.homes?.(), g = this.sim.graph;
      if (f && !v.reserve && Hs && g && mix(v.id * 13 + 5) % HOME.every === 0) {
        const o = f.from, cand = [];
        Hs.stops.forEach((s, i) => { const d = Math.hypot(s.x - o.x, s.y - o.y); if (d > HOME.near && d < HOME.far) cand.push(i); });
        const si = cand.length ? cand[mix(v.id * 7 + 3) % cand.length] : -1, B = si >= 0 ? Hs.homeOf(mix(v.id * 11 + 1), si) : null;
        let spot = B && g.nearEdge(B.x, B.y);
        if (spot) { const q = g.stopPoint(spot); if (g.inRing?.(q[0], q[1], 14)) spot = null; }      // לא חונים בכיכר
        if (spot) { const r = g.route(spot, o); let len = 0; if (r) for (let i = 1; i < r.length; i++) len += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]);
          if (r && len > 60 && len < HOME.maxLen) H = { spot, len, street: B.street, key: o.id + '|' + Math.round(B.x) + ',' + Math.round(B.y), maxLen: HOME.maxIn }; }
      }
    } catch (e) { H = null; }
    C.set(v, H); return H;
  }
  // בוקר: רכבים שישנו ליד הבית יוצאים לתחנה הראשונה (sim.homeOut), כך שיגיעו קצת לפני הנסיעה הראשונה
  homeTick(P, now) {
    for (const v of P.vehicles) {
      if (v.homeDone) continue;
      const f = v.trips.filter(y => !y.cancel).sort((a, b) => a.dep - b.dep)[0];
      if (!f || f.status !== 'plan') { v.homeDone = true; continue; }
      const H = this.homeOf(v); if (!H) { v.homeDone = true; continue; }
      if (now < f.dep - H.len / HOME.speed - HOME.early) continue;
      v.homeDone = true;
      if (now < f.dep - 30 && this.sim.homeOut(v, f, H)) this.n.homeOut = (this.n.homeOut || 0) + 1;
    }
    // אוטובוס שחנה ליד בית מאתמול ואף רכב לא יוצא משם היום (הסידור השתנה) — נעלם לפני הבוקר
    const tod = now % 86400;
    if (tod > 4 * 3600 && this.cleanDay !== P.day) {
      this.cleanDay = P.day; const keys = new Set(P.vehicles.map(v => this.homeOf(v)?.key).filter(Boolean));
      for (const L of this.sim.lines) for (const b of L.buses) if (b.park?.homeIn && b.park.t0 < now - tod && !keys.has(b.park.homeKey)) { b.park = null; b.state = 'gone'; }
    }
  }
  // מי שמחכה עכשיו בתחנות (לציור — actors.js)
  waiting() { const t = this.sim.time; return this.wait.filter(w => w.at <= t); }
  // כל כמה שניות: ההחלפות של 20 הדקות הקרובות — הנהג החדש יוצא לדרך
  tick(h) {
    if ((this.t += h) < 5) return; this.t = 0;
    const S = this.sim, P = S.roster?.plan, now = S.time; if (!P) return;
    if (this.day !== P.day) { this.day = P.day; this.plans.clear(); this.done.clear(); this.wait.length = 0; this.walks.length = 0; }
    // מי שהולך ברגל ממש לפני ההחלפה — יוצא עכשיו
    this.walks = this.walks.filter(x => { if (x.at > now) return true; if (this.done.has(x.key)) return false;
      this.wait.push({ p: x.p, stop: x.stop, at: now + x.dur, key: x.key }); S.events.push({ type: 'drvWalk', p: x.p, stop: x.stop, dur: x.dur }); return false; });
    this.homeTick(P, now);
    // מי שחיכה יותר מחצי שעה אחרי הזמן — הולך (ההחלפה כבר לא תהיה)
    this.wait = this.wait.filter(w => !(w.p.swapAt < now - 1800));
    for (const v of P.vehicles) {
      const T = v.trips.filter(y => !y.cancel && y.status !== 'cancel' && y.status !== 'skip');
      for (let i = 0; i + 1 < T.length; i++) {
        const a = T[i], c = T[i + 1]; if (!a.drv || !c.drv || a.drv === c.drv || c.status !== 'plan' || a.status === 'done') continue;
        const key = a.key + '>' + c.drv.id; if (this.plans.has(key) || this.done.has(key)) continue;
        const at = Math.max(a.arr, now), lead = (10 + (mix(c.drv.id * 31 + a.dep) % 11)) * 60;
        if (at - now > lead) continue;
        this.plans.set(key, this.send(a, c, at, key));
      }
    }
  }
  // הנהג החדש יוצא: בקו שעוצר ליד המסוף (הנסיעה הכי ארוכה שעוד מגיעה בזמן, עד רבע שעה), אחרת ברגל
  send(a, c, at, key) {
    const S = this.sim, now = S.time, stop = a.to, info = { swapAt: at, swapStop: stop, swapLine: a.L, key };
    let best = null;
    for (const M of S.lines) {
      if (M.retired || M.off || M === a.L || !M.stopS || !M.queues || M.stops.length < 2) continue;
      const n = M.stops.length; let to = -1;
      for (let k = 1; k < n; k++) { const s = M.stops[k]; if (s === stop || Math.hypot(s.x - stop.x, s.y - stop.y) < SWAP.near) { to = k; break; } }
      if (to < 1) continue;
      const T = lineTimes(M);
      for (let j = to - 1; j >= 0; j--) {
        const ride = T[to] - T[j]; if (ride > 900) break;
        const eta = S.eta(M, j); if (!isFinite(eta) || now + eta + ride > at - 60 || ride < 90) continue;
        if (!best || ride > best.ride) best = { M, j, to, ride };
      }
    }
    if (best) {
      const p = S.makeRider(best.M, best.j, best.to, 'drv');
      if (p) { Object.assign(p, info, { drv: c.drv, door: 'front' }); p.id !== undefined && ROLE.set(p.id, 'drv'); this.n.rode++; return { p, by: best.M, from: best.M.stops[best.j] }; }
    }
    // ברגל: מתחיל ללכת כמה דקות לפני ההחלפה מהרחוב שליד המסוף (actors.js מצייר את ההליכה)
    const p = this.person(c.drv, info);
    this.walks.push({ p, stop, at: Math.max(now, at - SWAP.walkAt), dur: 70 / 1.35, key });
    this.n.walked++;
    return { p, walk: true };
  }
}
