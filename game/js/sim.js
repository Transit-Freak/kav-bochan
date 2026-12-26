// הסימולציה: שעון משחק, יציאת אוטובוסים לפי תדירות, נסיעה, עצירה בתחנות, עולים ויורדים, נוסעים ממתינים.
// אין כאן ציור — רק מצב ואירועים (events) שהתצוגה קוראת.
// אוטובוס יוצא רק אם לקו יש רכב פנוי (def.fleet) ורק בשעות הפעילות של הקו; הקיבולת לפי סוג הרכב;
// כסף נכנס בכל נסיעה (פעם אחת, גם עם מעבר) ומהסבסוד לכל ק"מ בשירות, ויוצא על ק"מ, שעות נהג וליסינג (fleet.js).
// הנוסעים באים ממודל הביקוש (demand.js): לכל אחד מוצא ויעד, ומסלול של קו אחד עד שלושה קווים.
import { advanceWalk } from './walkround.js';
import { activeChair, hasBay, rearDoor, startAccess, advanceAccess } from './access.js';
import { TYPES, FARE, DEADHEAD_SPEED, LAYOVER, typeOf, dayOf } from './fleet.js';
import { Network, inHours, hoursOf, lineTimes } from './demand.js';
import { Ops, ROLE } from './ops.js';
import { DRIVER_WAGE } from './sched.js';
import { dedupe, offsetRight, Polyline } from './graph.js';
import { obstacles, bayAt, bayShapes, lotPlan, offLane, resolveLots, busBox, boxHit } from './parkplan.js';
export const BUS = {
  capacity: 80,           // ברירת מחדל; הקיבולת האמיתית לפי סוג הרכב (fleet.js)
  doorTime: 1.1,          // פתיחה/סגירה (שנ')
  alightEvery: 0.9,       // יורד אחד כל ... (דלת אמצעית)
  boardEvery: 1.7,        // עולה אחד כל ... (דלת קדמית, תיקוף)
  minDwell: 3,
  doorS: 0,               // s של האוטובוס = מקום הדלת הקדמית
  gap: 18,                // מרחק מינימלי מהאוטובוס שלפניו באותו קו
};
export const PATIENCE = 30 * 60;   // מי שמחכה יותר מזה מוותר והולך (והכרטיס שלו הולך איתו)
const COMMON_WALK = 300, COMMON_SLACK = 5 * 60;   // קווים משותפים: יעד עד 300 מ' מהתחנה המתוכננת, ועד 5 דקות יותר מהקו המתוכנן
export const COMMUTE_LOOK = 240;   // כמה שניות לפני הנסיעה נקבע אם התושב ייסע (ואז הוא יוצא מהבית והולך לתחנה)
const SAME_SLACK = 5 * 60;         // אותו קו באותה תחנה: עולים לאוטובוס שהגיע אם הוא מביא ליעד עד 5 דק' אחרי זה שאחריו

// חניה במסוף: אחרי התחנה האחרונה האוטובוס ממשיך ברחוב שאחריה ונעמד בצד, מחוץ לנתיב (side מ' ימינה), עד הנסיעה הבאה.
// מקומות החניה: first מ' אחרי התחנה ועוד step לכל אוטובוס, עד n אוטובוסים לכל מסוף; ext — כמה רחוב ממשיכים (גם ליציאה).
// הכניסה לצד וחזרה לנתיב — לאורך ramp מ' (כל סרן בתורו, כך שהאוטובוס נוטה בפנייה ולא זז הצידה בבת אחת).
// ברחוב צר עם מקום על המדרכה — מפרץ, והאוטובוס כולו יוצא מהנתיב; ליד חניון מאושר — נכנסים אליו (parkplan.js)
const PARK = { side: 2.8, first: 26, step: 15, n: 6, ext: 200, wide: 2.6, tail: 25, ramp: 14, lane: 1.8 };
// אוטובוס לפני אוטובוס (האוטובוס של הנהג, ואוטובוס שנכנס לחניה או יוצא ממנה): רווח של gap מ' מהאחורי שלו; lat — כמה לצד עדיין "באותו נתיב"
const FOLLOW = { gap: 10, lat: 2.3, look: 50 };
const hourOf = t => Math.floor((t / 3600) % 24);
const DECEL = 1.2;       // בלימה (מ/ש²) — כמו בפרופיל המהירות
// מבט נהג (handDrive): תאוצה בגז מלא, בלימה בבלם מלא (מ/ש²), קצב שינוי התאוצה (מ/ש³), זחילה (מ/ש), האטה בלי דוושה,
// בלימה של המגביל, ותחום העצירה בתחנה (מטרים לפני / אחרי)
export const DRIVE = { acc: 1.4, accV: 5, brake: 4, jerkUp: 2, jerkDown: 3.5, creep: 1.4, coast: 0.25, auto: 2, before: 15, past: 5 };
const emptyToday = Z => ({ pot: new Float64Array(24), ride: new Float64Array(24), none: new Float64Array(24), declined: new Float64Array(24),
  pairNone: new Float64Array(Z * Z), xfer: new Map(), xferStop: new Map(), trips: 0, xferTrips: 0 });

let PID = 1, BID = 1;

export class Sim {
  constructor(stops, bank = null, time = null, demand = null) {
    this.time = time ?? 6.5 * 3600;   // 06:30 ביום הראשון
    this.bank = bank;
    this.speed = 5;
    this.lines = [];
    this.stops = stops;
    this.resetStops();
    this.events = [];
    this.rand = mulberry(7);
    this.demand = demand;
    this.net = demand ? new Network(demand, this) : null;
    this.today = emptyToday(demand?.Z || 1);
    this.pending = [];                 // נוסעים בדרך ברגל לקו הבא (מעבר)
    this.netT = -1e9; this.netKey = '';
    this.ops = new Ops(this);
    this.graph = null;                 // רשת הרחובות (main.js) — לחניה במסוף
    this.bays = new Map();             // מסוף (מזהה התחנה האחרונה) ← האוטובוסים שחונים בו, לפי מקום
    this.city = null; this.lotList = null;   // העיר והחניונים המאושרים (cityconf.js) — main.js; onBay — מפרץ חדש לציור
  }
  resetToday() { this.today = emptyToday(this.demand?.Z || 1); }
  resetStops() { this.stopStats = new Map(this.stops.map(s => [s.id, { board: 0, alight: 0, left: 0, gaveUp: 0, xfer: 0 }])); }
  addLine(line) {
    line.nextDispatch = this.time;
    this.lines.push(line);
    this.works?.include(line);
    this.net?.invalidate();
  }
  // הקו שבא במקום קו שנערך (או הקו עצמו)
  current(L) { while (L.next) L = L.next; return L; }
  // רכבים פנויים לקו: הצי, פחות מה שבדרך, פחות מה שחוזר ריק למסוף. null = בלי הגבלה (בלי צי)
  // (גם אוטובוסים שעוד מסיימים את המסלול הישן של קו שנערך)
  available(L) {
    if (L.def.fleet == null) return Infinity;
    let busy = L.returning.length;
    for (const K of this.lines) if (K === L || (K.retired && this.current(K) === L))
      for (const b of K.buses) if (b.state === 'drive' || b.state === 'dwell') busy++;
    return L.def.fleet - busy;
  }
  // תדירות בפועל (שנ'): ממוצע הפערים בין היציאות האחרונות, ואם מחכים עכשיו לרכב יותר מזה — ההמתנה הנוכחית
  realHeadway(L) {
    const d = L.dispatches; if (!d.length || L.off) return null;
    let avg = null;
    if (d.length >= 2) { const k = Math.min(4, d.length - 1); avg = (d[d.length - 1] - d[d.length - 1 - k]) / k; }
    const since = this.time - d[d.length - 1];
    if (L.short && (avg === null || since > avg)) return since;
    return avg;
  }
  removeLine(line) {
    this.lines = this.lines.filter(l => l !== line && !(l.retired && this.current(l) === line));
    this.works?.removed();
    this.pending = this.pending.filter(x => !x.p.legs.some(g => this.current(g.L) === line));
    this.net?.invalidate();
  }
  // מסלול חדש לקו (עריכה): הקו הישן ממשיך רק עם האוטובוסים שכבר בדרך, עד סוף המסלול הישן, ואז נעלם.
  // מי שמחכה בתחנה שנשארה בקו (והיעד שלו עדיין אחריה) — עובר לתור של הקו החדש באותו מקום; האחרים הולכים
  retire(old, neo) {
    old.retired = true; old.next = neo;
    neo.stats = old.stats; neo.returning = old.returning; old.returning = [];
    neo.dispatches = old.dispatches; neo.nextDispatch = old.nextDispatch; neo.visible = old.visible;
    this.lines.push(neo);
    this.works?.include(neo);
    old.queues.forEach((q, k) => {
      for (const p of q) {
        const g = this.mapLeg(p.legs[p.leg]);
        if (g) { p.legs[p.leg] = g; p.from = g.from; p.to = g.to; p.line = neo; neo.queues[g.from].push(p); }
        else this.events.push({ type: 'giveup', p, stop: old.stops[k] });
      }
      q.length = 0;
    });
    this.net?.invalidate();
  }
  // רגל של נסיעה בקו שנערך ← אותה רגל בקו החדש (לפי מזהי התחנות), או null אם אחת התחנות כבר לא בקו
  mapLeg(g) {
    if (!g.L.retired) return g;
    const L = this.current(g.L), a = g.L.stops[g.from].id, b = g.L.stops[g.to].id;
    if (!this.lines.includes(L)) return null;
    const from = L.stops.findIndex((s, k) => s.id === a && k < L.stops.length - 1); if (from < 0) return null;
    const to = L.stops.findIndex((s, k) => s.id === b && k > from); if (to < 0) return null;
    return { L, from, to };
  }

  step(realDt) {
    if (!this.speed) return 0;
    let dt = Math.min(realDt, 0.25) * this.speed;
    const total = dt;
    while (dt > 1e-6) { const h = Math.min(dt, 0.25); this.tick(h); dt -= h; }
    return total;
  }

  tick(h) {
    const day0 = dayOf(this.time);
    this.time += h;
    if (dayOf(this.time) !== day0) this.newDay();
    this.works?.tick();
    this.roster?.ensure(); this.roster?.pay(h);
    // ליסינג: רק משהאוטובוס הראשון של הקו יצא היום — לפני כן הקו לא "מפסיד" (שלמה 12.12)
    this.bank?.accrue(this.lines, h, L => { if (!inHours(L.def, this.time) || !L.stats.trips) return 0; const [a, b] = hoursOf(L.def), span = a < b ? b - a : 1440 - a + b; return 1440 / span; });
    this.ops.tick(h); this.ops.spawnInspectors(h);
    this.crew?.tick(h);
    if (this.demand) this.spawn(h);
    // מי שסיים ללכת לקו הבא (מעבר) נכנס לתור
    if (this.pending.length) {
      // ריצה לאוטובוס: מי שבדרך לקו הבא ורואה אותו עומד בתחנה (עוד פחות מחצי דקה הליכה) — רץ (מגיע מהר יותר)
      for (const x of this.pending) if (!x.run && x.at - this.time < 30) { const g = x.p.legs[x.p.leg]; if (g && g.L.buses.some(o => o.state === 'dwell' && o.next === g.from)) { x.run = true; this.runs = (this.runs || 0) + 1; x.at = this.time + (x.at - this.time) / 1.8; } }
      this.pending = this.pending.filter(x => x.at > this.time || (this.joinQueue(x.p), false));
    }
    const H = hourOf(this.time);
    for (const L of [...this.lines]) {
      const n = L.stops.length;
      if (L.retired) {
        for (const b of L.buses) if (b.state === 'drive' || b.state === 'dwell') this.charge(L, b.type, 0, h);
        L.buses.sort((a, b) => b.s - a.s);
        for (let i = 0; i < L.buses.length; i++) this.moveBus(L, L.buses[i], L.buses[i - 1], h);
        L.buses = L.buses.filter(b => b.state !== 'gone');
        if (!L.buses.length) this.lines = this.lines.filter(x => x !== L);
        continue;
      }
      // מי שחיכה יותר מדי מוותר. התור לפי סדר ההגעה, אז מספיק לבדוק את הראשונים
      for (let k = 0; k < n - 1; k++) {
        const q = L.queues[k];
        while (q.length && this.time - q[0].t0 > PATIENCE) {
          const p = q.shift(); L.stats.gaveUp++; this.stopStats.get(L.stops[k].id).gaveUp++;
          this.events.push({ type: 'giveup', p, stop: L.stops[k] });
        }
      }
      // רכבים שחזרו למסוף
      if (L.returning.length) L.returning = L.returning.filter(t => t > this.time);
      // יציאה מהמסוף — רק אם יש רכב פנוי. אין: היציאה מחכה, ויוצאת ברגע שרכב חוזר
      const hw = L.def.headway * 60;
      L.short = false;
      // הקו נסגר (סוף השעות): התדירות "בפועל" נמדדת מחדש מהיציאה הראשונה של הפעם הבאה — בלי הפער של הלילה
      const wasOff = L.off; L.off = !inHours(L.def, this.time); if (L.off && !wasOff) L.dispatches.length = 0;
      // מחוץ לשעות הפעילות לא יוצאים; כשהקו נפתח — היציאה הראשונה מיד, בלי "להשלים" את מה שהיה בלילה
      if (this.roster?.managed(L)) this.dispatchSched(L);
      else if (L.off) L.nextDispatch = Math.max(L.nextDispatch, this.time + 1);
      while (!this.roster?.managed(L) && !L.off && this.time >= L.nextDispatch) {
        // קו מעגלי: אוטובוס שמחכה במסוף (הגיע לתחנה האחרונה, שהיא גם הראשונה) יוצא לנסיעה הבאה
        const lay = L.buses.find(o => o.lay);
        if (lay) { this.turnaround(L, lay); continue; }
        if (this.available(L) <= 0 || L.buses.length >= 30) { L.short = true; break; }
        if (this.spawnBlocked(L)) break;          // אוטובוס אחר עומד עכשיו בתחנה הראשונה — יוצאים כשהוא מפנה אותה
        const type = typeOf(L.def), T = TYPES[type];
        const b = { id: BID++, line: L, type, cap: T.cap, s: 0, v: 0, next: 0, state: 'drive', pax: [], door: 0, t: 0, ph: null, born: this.time, fade: 1 };
        L.buses.push(b); this.events.push({ type: 'bus', bus: b });
        this.dispatched(L, T.cap);
        this.ops.onDispatch(L, b);
      }
      // תפוסה ממוצעת, ושעות נהג לכל אוטובוס בדרך
      for (const b of L.buses) if (b.state === 'drive' || b.state === 'dwell') {
        L.stats.loadSum += b.pax.length / b.cap * h; L.stats.loadT += h;
        this.charge(L, b.type, 0, h);
      }
      // אוטובוסים: מהראשון (הכי רחוק) לאחרון
      L.buses.sort((a, b) => b.s - a.s);
      for (let i = 0; i < L.buses.length; i++) this.moveBus(L, L.buses[i], L.buses[i - 1], h);
      L.buses = L.buses.filter(b => b.state !== 'gone');
    }
  }

  // יציאות לפי הסידור (sched.js): כל נסיעה שהגיע זמנה — יוצאת ברכב שלה, או מבוטלת עם סיבה.
  // הרכב עוד לא חזר מהנסיעה הקודמת — מחכים לו (הקו "חסר רכב"), ואחרי 20 דק' הנסיעה מבוטלת
  dispatchSched(L) {
    const S = this.roster;
    // קו מעגלי: אוטובוס שמחכה במסוף, והנסיעה הבאה לא שלו (בוטלה / רכב אחר) — מסיים כאן
    for (const o of L.buses) if (o.lay) { const n = S.nextOf(L); if (!n || n.cancel || n.veh !== o.veh) { o.lay = false; o.goOn = false; } }
    for (let x = S.nextOf(L); x && x.dep <= this.time; x = S.nextOf(L)) {
      if (x.cancel) { S.cancel(x, x.reason); continue; }
      const v = x.veh;
      const lay = L.buses.find(o => o.lay);
      if (lay && lay.veh === v) { if (lay.trip) { lay.trip.status = 'done'; lay.trip.end = this.time; } this.turnaround(L, lay); lay.trip = x; lay.sdep = x.dep; v.bus = lay; x.status = 'run'; x.actual = this.time; continue; }
      if (!S.vehReady(v, x) || L.buses.length >= 30) {
        if (this.time > x.dep + 1200) { S.cancel(x, 'הרכב לא חזר בזמן'); continue; }
        L.short = true; break;
      }
      // הרכב בא מהבית (homeOut): כשהגיע לתחנה הראשונה — האוטובוס של הנסיעה מחליף אותו באותו מקום. עוד בדרך — מחכים לו עד 3 דק'
      const ap = v.approach;
      if (ap) { if (ap.park?.homeOut && ap.park.s < ap.park.poly.length - 1 && this.time < x.dep + 180) { L.short = true; break; }
        if (ap.park) { ap.park = null; ap.state = 'gone'; } v.approach = null; }
      if (this.spawnBlocked(L)) break;
      // נסיעה ריקה מהמסוף שבו הרכב עמד (ק"מ ושעות, בלי סבסוד)
      if (v.endAt != null) { const dh = S.dh(v.at, x.from); if (dh > 0) this.charge(L, v.type, dh * DEADHEAD_SPEED, dh, true); }
      if (v.endAt != null) this.charge(L, v.type, 0, LAYOVER, true);
      const T = TYPES[v.type];
      const b = { id: BID++, line: L, type: v.type, cap: T.cap, s: 0, v: 0, next: 0, state: 'drive', pax: [], door: 0, t: 0, ph: null, born: this.time, fade: 1, trip: x, veh: v, sdep: x.dep };
      v.bus = b; x.status = 'run'; x.actual = this.time;
      this.unpark(x);
      L.buses.push(b); this.events.push({ type: 'bus', bus: b });
      this.dispatched(L, T.cap);
      this.ops.onDispatch(L, b);
    }
    const n = S.nextOf(L);
    L.nextDispatch = n ? n.dep : this.time + 86400;
  }
  // הקו פועל (לחישובי ביקוש וכיסוי): לפי הסידור, ובלי סידור — אם יש לו רכבים
  inService(L) { return !L.retired && (this.roster?.managed(L) ? this.roster.serves(L) : L.def.fleet > 0); }
  // רישום יציאה מהמסוף. יציאה באיחור גדול: הלוח מתחיל מחדש מעכשיו, כדי שלא ייצאו כמה אוטובוסים בבת אחת
  dispatched(L, cap) {
    const hw = L.def.headway * 60;
    L.dispatches.push(this.time); if (L.dispatches.length > 6) L.dispatches.shift();
    L.stats.trips++; L.stats.hCap[hourOf(this.time)] += cap;
    const late = this.time - L.nextDispatch;
    L.nextDispatch = late > hw / 2 ? this.time + hw : L.nextDispatch + hw;
    if (!this.roster?.managed(L)) this.unpark(L);
  }
  // קו מעגלי (התחנה האחרונה היא גם הראשונה): האוטובוס שהגיע לסוף לא נעלם — ממשיך מאותו מקום כנסיעה הבאה,
  // והדלתות נשארות פתוחות כדי שהממתינים יעלו. מי שעלה "מסביב" (wrap) ממשיך לנסוע
  turnaround(L, b) {
    this.ops.onDone(L, b); b.born = this.time; b.express = false;
    b.lay = false; b.goOn = undefined; b.s = L.stopS[0]; b.next = 0; b.dw = 0; b.ta = 0; b.tb = 0; b.v = 0;
    b.state = 'dwell'; if (b.ph !== 'open') b.ph = b.door >= 1 ? 'xchg' : 'open';
    b.decided = 0; b.stopHere = true;
    for (const p of b.pax) p.wrap = false;
    this.dispatched(L, b.cap);
  }
  // האם הקו מעגלי: התחנה האחרונה היא הראשונה, וההתחלה והסוף באותה נקודה (בלי קפיצה)
  cyclic(L) {
    if (L._cyc === undefined) {
      const n = L.stops.length, a = L.poly.pts[0], z = L.poly.pts[L.poly.pts.length - 1];
      L._cyc = n > 2 && L.stops[0] === L.stops[n - 1] && Math.hypot(a[0] - z[0], a[1] - z[1]) < 1.5;
    }
    return L._cyc;
  }

  // נוסעים חדשים לפי מודל הביקוש. כל מי ש"רוצה לנסוע" נספר; נוסע רק מי שיש לו מסלול בקווים שפועלים עכשיו,
  // ובסיכוי שתלוי בזמן הכולל (תדירות בפועל, הליכה, מעברים)
  spawn(h) {
    const D = this.demand, N = D.N;
    // הטבלה מתעדכנת כשקו נפתח/נסגר, ופעם ב-10 דקות משחק (התדירות בפועל משתנה)
    if (this.time - this.netT > 600) { this.netT = this.time; this.net.refresh(); }
    const tab = this.net.table(this.time), R = this.residents;
    // עם תושבים קבועים (residents.js): אקראי — רק קניות ושונות; עבודה, לימודים ומבקרים — לפי לוח הנסיעות של היום
    let x = (R ? D.rateAtOther(this.time) : D.rateAt(this.time)) / 3600 * h;
    if(this.eventUntil>this.time) x*=this.eventFactor;
    for (; x > 0; x -= 1) {
      if (this.rand() >= Math.min(1, x)) continue;
      this.trip(tab, R ? D.sampleOther(this.time, this.rand) : D.sample(this.time, this.rand), null);
    }
    if (R) {
      const day = dayOf(this.time), t = this.time - (day - 1) * 86400;
      if (this.schedDay !== day) { this.schedDay = day; this.sched = R.schedule(day); this.si = 0; while (this.si < this.sched.length && this.sched[this.si][0] < t - 60) this.si++; this.pi = this.si; }
      const S = this.sched;
      // הגרלה מראש, COMMUTE_LOOK שניות לפני הנסיעה: ההחלטה אם התושב ייסע (e[4]) והמזהה של הנוסע (e[5]) נקבעים כבר כשהוא
      // יוצא מהבית, כדי שאפשר יהיה להראות אותו הולך לתחנה (commute.js). זה נעשה לכל הנסיעות, בלי קשר למצלמה — הסימולציה
      // זהה בכל מבט; הנוסע נכנס לתור באותו רגע כמו קודם
      if (this.pi == null || this.pi < this.si) this.pi = this.si;
      while (this.pi < S.length && S[this.pi][0] <= t + COMMUTE_LOOK) { const e = S[this.pi++]; e[4] = this.rand(); e[5] = PID++; }
      while (this.si < S.length && S[this.si][0] <= t) { const e = S[this.si++]; this.trip(tab, e[1] * N + e[2], e[3], e); }
    }
  }
  // נסיעה אחת (זוג מוצא-יעד k): יש מסלול? נוסעים? — ונכנסים לתור. who — מי זה (תושב קבוע / עובד מבחוץ / מבקר)
  // הנסיעות הקרובות שכבר הוגרלו (commute.js): הלוח של היום, מאיזה אינדקס עד איזה, ותחילת היום בשניות
  upcoming() { return this.sched ? { S: this.sched, from: this.si, to: this.pi ?? this.si, base: (this.schedDay - 1) * 86400 } : null; }
  // האם הנסיעה הזו תצא לדרך (יש מסלול, וההגרלה שלה עברה) — המסלול, או null
  preview(e) { const D = this.demand, k = e[1] * D.N + e[2], tab = this.net.table(this.time), legs = tab.legs[k]; return legs && e[4] != null && e[4] < tab.p[k] ? legs : null; }
  trip(tab, k, who, pre) {
    const D = this.demand, N = D.N, H = hourOf(this.time), T = this.today;
    T.pot[H]++;
    const legs = tab.legs[k];
    if (!legs) { T.none[H]++; T.pairNone[D.zoneOf[(k / N) | 0] * D.Z + D.zoneOf[k % N]]++; return; }
    if ((pre && pre[4] != null ? pre[4] : this.rand()) >= tab.p[k]) { T.declined[H]++; return; }
    T.ride[H]++; T.trips++; if (legs.length > 1) T.xferTrips++;
    const p = { id: pre && pre[5] != null ? pre[5] : PID++, legs: legs.map(g => ({ ...g })), leg: 0, t0: this.time, paid: false, o: k / N | 0, d: k % N };
    if (activeChair(p.id,p.legs)) p.wheelchair = true;
    if (who != null) p.who = who;
    for (const g of legs) g.L.stats.hWant[H]++;
    this.joinQueue(p);
  }
  // פקח או מבקר סמוי: נוסע מיוחד בתור (לא נספר בסטטיסטיקה ולא משלם)
  makeRider(L, from, to, role) {
    if (!L || from < 0 || to <= from || to >= L.stops.length) return null;
    const p = { id: PID++, legs: [{ L, from, to }], leg: 0, t0: this.time, paid: true, role, from, to, line: L, o: -1, d: -1 };
    ROLE.set(p.id, role); if (ROLE.size > 400) ROLE.delete(ROLE.keys().next().value);
    L.queues[from].push(p); this.events.push({ type: 'spawn', p, stop: L.stops[from] });
    return p;
  }
  joinQueue(p) {
    const g = this.mapLeg(p.legs[p.leg]);
    if (!g || !this.lines.includes(g.L)) return;          // הקו נמחק בינתיים
    p.legs[p.leg] = g; p.line = g.L; p.from = g.from; p.to = g.to; p.t0 = this.time;
    g.L.queues[g.from].push(p);
    this.events.push({ type: 'spawn', p, stop: g.L.stops[g.from] });
  }

  // מי בתור עולה לאוטובוס הזה: האוטובוס כמעט מלא, והבא של אותו קו מגיע תוך 8 דק' — חלק מהממתינים מעדיפים לחכות לו
  // (ההחלטה פעם אחת לכל אוטובוס; נספר ב-L.stats.waitNext). מחזיר את המקום בתור, או ‎-1
  boarder(L, b, k) {
    const Q = L.queues[k]; if (!Q.length) return -1;
    const load = b.pax.length / b.cap;
    let eta = null;
    for (let i = 0; i < Q.length; i++) {
      const p = Q[i];
      if (p.wheelchair && (!hasBay(b.type) || b.chair || b.access || (b.ctl?.drv && !(b.dM>=1)))) continue;
      if (p.role || p.wheelchair || this.noWaitNext || load < .8) return i;
      if (p.skipBus === b.id) continue;
      if (p.decBus !== b.id) {
        p.decBus = b.id;
        if (eta == null) { const nx = L.buses.filter(o => o !== b && (o.state === 'drive' || o.state === 'dwell') && o.s < L.stopS[k]).sort((a, c) => c.s - a.s)[0];
          eta = nx ? (L.stopS[k] - nx.s) / 7 + 20 : (L.nextDispatch - this.time) + L.stopS[k] / 7; }
        if (eta < 480 && Math.random() < Math.min(0.7, (load - 0.8) / 0.2 * 0.7)) { p.skipBus = b.id; L.stats.waitNext = (L.stats.waitNext || 0) + 1; continue; }
      }
      return i;
    }
    return -1;
  }
  // בעוד כמה שניות האוטובוס הבא של הקו מגיע לתחנה k (הערכה גסה כמו ב-boarder: 7 מ'/שנ' ועוד 20 שנ' לעצירות).
  // אין אוטובוס בדרך — מהיציאה הבאה מהמסוף; הקו לא פועל עכשיו — Infinity
  eta(L, k) {
    if (!L?.stopS || k == null) return 0;
    let o = null;
    for (const x of L.buses) if ((x.state === 'drive' || x.state === 'dwell') && x.next <= k && (!o || x.s > o.s)) o = x;
    if (o) return o.state === 'dwell' && o.next === k ? 0 : Math.max(0, L.stopS[k] - o.s) / 7 + 20;
    if (L.off) return Infinity;
    return Math.max(0, L.nextDispatch - this.time) + L.stopS[k] / 7;
  }
  // האם האוטובוס צריך לעצור בתחנה k
  needStop(L, b, k) {
    if (k === 0 || k === L.stops.length - 1) return true;
    if (b.pax.some(p => p.to === k)) return true;
    if (b.holdNext) return true;                       // הסדרן ביקש להחזיק בתחנה הבאה
    if (b.inspStop === k) return true;                 // פקח מחכה בתחנה הזו (main.js: startWait)
    if (b.pax.length >= b.cap || b.express) return false;
    return L.queues[k].length > 0 || !!this.sameRider(L, b, k, false) || !!this.altRider(L, k, L.stops[k], false);
  }

  // מבט נהג (js/drivectl.js): b.ctl = { drv: true, hands, gas, brake (0–1), front, mid, arrive, kneel, warn(txt) }.
  // הדלתות תמיד בידי הנהג: נפתחות רק בלחיצה על כפתור הדלת, ורק כשעומדים בתחנה. עולים רק בדלת הקדמית הפתוחה,
  // יורדים בדלת פתוחה; דלתות סגורות — אף אחד לא עולה. נסיעה עם דלת פתוחה — אזהרה, והדלתות נסגרות.
  // מהירות: עד שנוגעים בדוושה האוטובוס נוסע לבד ועוצר בתחנות (handDrive — אחרי הנגיעה הראשונה הכל בידי הנהג).
  // בלי b.ctl (כל האוטובוסים האחרים) — הכל כרגיל.
  moveBus(L, b, ahead, h) {
    const c = b.ctl?.drv ? b.ctl : null;      // (b.ctl של אוטובוס עם מבקר סמוי הוא הנוסע — ops.js — לא שליטה)
    // בנהיגה ידנית הכפתור נשאר בידי הנהג. בעירוני אוטומטי המתלים
    // יורדים עם פתיחת הדלתות וחוזרים לגובה הנסיעה בזמן הסגירה.
    if(b.walkround && b.state==='dwell' && !b.access){
      b.dw+=h; b.v=0; b.a=0;
      advanceWalk(b,h);
      return;
    }
    if (b.access && b.state === 'dwell') {
      // Keep the door fully open and suspension fixed even on manual
      // throttle or a driver change. No other walker can start across it.
      b.dw += h; b.v = 0;
      b.door = 1;
      if (c) { b.dM = 1; c.mid = true; }
      else if (b.dM != null) b.dM = 1;
      advanceAccess(b,h);
      return;
    }
    const autoLower = !c && b.type !== 'coach' && b.state === 'dwell' && b.ph !== 'close';
    if (c || b.kneel || autoLower) {
      const lower = b.v < 0.1 && (c ? c.kneel : autoLower);
      const step = h / (c ? 1.5 : BUS.doorTime);
      b.kneel = Math.max(0, Math.min(1, (b.kneel || 0) + (lower ? step : -step)));
    }
    if (b.state === 'drive' && c?.hands) { this.handDrive(L, b, ahead, h, c); return; }
    if (b.state === 'drive') {
      let target = L.stopS[b.next];
      // עוצרים רק כשצריך: מישהו יורד, או מישהו מחכה לקו ויש מקום. ההחלטה נקבעת כשמגיעים למרחק בלימה
      // (מי שמגיע לתחנה אחרי זה — מפספס). התחנה הראשונה והאחרונה — תמיד.
      const grip=this.rain ? .78 : 1;
      if (b.decided !== b.next && (target - b.s <= b.v * b.v / (2 * DECEL * grip) + 30)) {
        b.decided = b.next;
        b.stopHere = this.needStop(L, b, b.next);
      } else if (b.decided === b.next && !b.stopHere && target - b.s > b.v * b.v / (2 * 2.2) + 1 && ((b.recheck = (b.recheck || 0) + h) >= 1)) {
        // מישהו הגיע לתחנה אחרי ההחלטה: אם עוד אפשר לבלום בנחת — עוצרים בכל זאת
        b.recheck = 0;
        b.stopHere = this.needStop(L, b, b.next);
      }
      if (b.decided === b.next && !b.stopHere && b.s >= target - 0.05) {
        // חולפים על פני התחנה. אוטובוס מלא שמשאיר ממתינים — נספר כ"נשארו"
        const stop = L.stops[b.next], ss = this.stopStats.get(stop.id), left = L.queues[b.next].length;
        if (left && b.pax.length >= b.cap) { L.stats.left += left; ss.left += left; this.events.push({ type: 'full', bus: b, stop, n: left }); for (const p of L.queues[b.next]) p.skips = (p.skips || 0) + 1; }
        this.ops.onPass(L, b, b.next, left > 0);
        this.events.push({ type: 'pass', bus: b, stop });
        b.next++; target = L.stopS[b.next];
      }
      const stopping = b.decided !== b.next || b.stopHere;
      // תקלה או נהג מאחר: האוטובוס עומד
      if (this.ops.stalled(b)) { b.v = 0; return; }
      const v0 = b.v;
      let v = Math.max(0.8, (L.profileFree || L.profile).get(b.s + 1.2)) * this.ops.speedK(L, b) * (this.rain ? .85 : 1);
      if (stopping) v = Math.min(v, Math.sqrt(2 * DECEL * grip * Math.max(0, target - b.s)) + 0.25);
      if (ahead && ahead.state !== 'done' && ahead.s - b.s < BUS.gap + 4) v = Math.min(v, Math.max(0, (ahead.s - b.s - BUS.gap) * 0.5));
      const signalGap=this.traffic?.gap(L.poly,b.s,this.time) ?? Infinity;
      v = Math.min(v, this.clearAhead(b, false),Math.sqrt(2*DECEL * grip*signalGap),signalGap/h);
      b.v += Math.max(-2.5 * grip * h, Math.min(1.2 * h, v - b.v));
      b.v = Math.max(0, Math.min(v, b.v + 0.0001));
      b.s += b.v * h;
      this.charge(L, b.type, b.v * h, 0);
      if (c) b.a = (b.v - v0) / h;
      if (stopping && b.s >= target - 0.05) { b.s = target; this.arrive(L, b, c); }
    } else if (b.state === 'dwell') {
      const k = b.next, last = k === L.stops.length - 1, stop = L.stops[k], ss = this.stopStats.get(stop.id);
      b.dw += h;
      const man = !!c, crossing=b.walking>0;
      if (man) {        // הדלתות בידי הנהג: כל דלת לחוד, ונפתחות רק כשהוא לוחץ
        const to = (v, open) => Math.max(0, Math.min(1, (v ?? b.door) + (open ? 1 : -1) * h / BUS.doorTime));
        b.dF = to(b.dF, c.front||crossing&&b.dF>=1); b.dM = to(b.dM, c.mid||crossing&&b.dM>=1); b.door = Math.max(b.dF, b.dM);
        if (b.door >= 0.5) b.opened = true;
        if (b.ph === 'open') b.ph = 'xchg';
      }
      if (b.ph === 'open') {
        b.door = Math.min(1, b.door + h / BUS.doorTime);
        if (b.door >= 1) b.ph = 'xchg';
      } else if (b.ph === 'xchg') {
        b.ta += h; b.tb += h;
        let busy = false;
        // קו מעגלי: בתחנה האחרונה האוטובוס ממשיך כנסיעה הבאה (או מחכה לה), ומי שעלה "מסביב" נשאר
        if (last && b.goOn === undefined) b.goOn = this.cyclic(L) && !L.retired && !L.off && !L.buses.some(o => o !== b && o.lay)
          && (!b.trip || (() => { const n = this.roster?.nextOf(L); return !!n && !n.cancel && n.veh === b.veh && b.veh?.bus === b; })());
        const off = b.pax.findIndex(p => p.to === k || (last && !(p.wrap && b.goOn)));
        const rearOpen = !man || b.dM >= 1;
        const rearClear = !(b.walking > 0) && !(b.rearUntil > this.time);
        const chairOff = off >= 0 && b.pax[off].wheelchair;
        if (chairOff && (!rearOpen || !rearClear)) busy = true;
        else if (off >= 0 && man && !(c.mid&&b.dM>=1) && !(c.front&&b.dF>=1)) busy = true;       // יורדים רק כשדלת פתוחה
        else if (off >= 0) {
          busy = true;
          if (b.ta >= BUS.alightEvery) {
            b.ta = 0; const p = b.pax.splice(off, 1)[0];
            if (!p.role) { L.stats.alight++; ss.alight++; }       // פקח / מבקר: לא נוסע רגיל
            if (p.wheelchair) startAccess(b,p,true);
            else b.rearUntil=this.time+2;
            const ev = { type: 'alight', bus: b, p, stop, door:man&&!rearOpen?'front':undefined }; this.events.push(ev);
            if (!p.role && !p.wrap && p.leg + 1 >= p.legs.length) this.ops.rate(p, L, b, k);
            if (p.role) { if (p.role === 'drv') this.crew?.arrived(p, stop, ev); }   // נהג שבא להחליף נהג אחר (crew.js)
            else if (p.wrap) { p.wrap = false; p.legs[p.leg] = { L, from: 0, to: p.to }; this.joinQueue(p); }   // האוטובוס לא ממשיך: מחכים לבא
            else if (p.leg + 1 < p.legs.length) { const x = this.transfer(p, L, stop); if (x) { ev.xfer = x.to; ev.at = x.at; } }   // מעבר: התצוגה מראה אותו הולך לתחנה הבאה
          }
        }
        if (b.access || chairOff) return;
        const q = L.queues[k];
        let qi = this.boarder(L, b, k);
        // The back door can serve the chair even with the front shut.
        if (man && rearOpen && b.dF < 1 && !b.chair && hasBay(b.type))
          qi = q.findIndex(p => p.wheelchair);
        const chairIn = qi >= 0 && q[qi].wheelchair;
        if (!last && !b.express && b.pax.length < b.cap && (chairIn ? rearOpen : !man || c.front && b.dF >= 1 && (rearOpen || off < 0 && !(b.rearUntil>this.time))) && (qi >= 0 || this.sameRider(L, b, k, false) || this.altRider(L, k, stop, false))) {
          busy = true;
          if (b.tb >= BUS.boardEvery && (!chairIn || (off < 0 && rearClear))) {
            b.tb = 0; const p = (qi >= 0 ? L.queues[k].splice(qi, 1)[0] : null) || this.sameRider(L, b, k, true) || this.altRider(L, k, stop, true); p.tb = this.time; b.pax.push(p);
            p.wait = this.time - p.t0; p.load = b.pax.length / b.cap;
            if (!p.role) {
              L.stats.board++; L.stats.hBoard[hourOf(this.time)]++; ss.board++; L.stats.waitSum += this.time - p.t0; L.stats.waitN++;
              // מעבר בחינם (כמו "רב-קו": עד 90 דק') — משלמים רק בעלייה הראשונה. חלק מהנוסעים לא משלמים (ops.pays)
              if (!p.paid) { p.paid = true; if (this.ops.pays(L)) this.bank?.earn(FARE, L.id); else p.noTicket = true; } else L.stats.xferIn++;   // noTicket — לפקח (main.js)
            }
            if (p.wheelchair) { p.door = rearDoor(b.type); startAccess(b,p,false); }
            else if (p.door && p.door !== 'front') b.rearUntil = this.time + 2;
            this.ops.onLoad(b);
            this.events.push({ type: 'board', bus: b, p, stop });
          }
        }
        if (b.access) return;
        // מי שרץ לאוטובוס (מעבר, ומגיע תוך כמה שניות) — האוטובוס מחכה לו, עד דקה בתחנה
        if (!last && b.dw < 60 && this.pending.some(x => x.run && x.at - this.time < 12 && x.p.legs[x.p.leg]?.L === L && x.p.legs[x.p.leg].from === k)) busy = true;
        // הסדרן מחזיק את האוטובוס בתחנה
        if (b.hold > this.time) busy = true;
        // מחכים שכל מי שהולך לדלת (או יוצא ממנה) יסיים, כדי שאף אחד לא יישאר באמצע הכביש
        if ((b.walking || 0) > 0 && b.dw < 90) busy = true;
        // החלפת נהג במסוף (crew.js): אחרי שכולם ירדו — הנהג יורד והנהג החדש עולה, ובינתיים האוטובוס מחכה
        if (!busy && last && off < 0 && (b.swapSt || b.trip && b.swapDone !== b.trip) && this.crew?.swap(L, b)) busy = true;
        if (!busy && !man && last && b.goOn && off < 0) {
          // קו מעגלי במסוף: כולם ירדו. יוצאים לנסיעה הבאה אם הגיע הזמן (או קצת לפני), ואם לא — מחכים עם דלתות פתוחות.
          // אוטובוס של הקו שמתקרב מאחור — יוצאים מיד, כדי לא לחסום אותו
          const W = Math.min(L.def.headway * 30, 300), behind = L.buses.some(o => o !== b && o.state === 'drive' && o.next === k && L.stopS[k] - o.s < 70) || this.lines.some(M => M.buses.some(o => o.blockBy === b));
          if (L.retired || L.off) { b.goOn = false; b.lay = false; return; }   // הקו נסגר: מי שעלה "מסביב" יורד, והאוטובוס נגמר
          else if (b.trip) { b.lay = true; return; }                          // לפי הסידור: הנסיעה הבאה יוצאת בזמן שלה (dispatchSched)
          else if (this.time >= L.nextDispatch - W || behind) { this.turnaround(L, b); return; }
          else { b.lay = true; return; }
        }
        if (man) {
          // גז עם דלת פתוחה — אזהרה (וניקוד), והדלתות נסגרות; האוטובוס יוצא כשהן סגורות.
          // יוצאים מהתחנה: בגז כשהדלתות סגורות; בנהיגה לבד (בלי נגיעה בדוושה) — כשהנהג סגר את הדלתות אחרי שפתח;
          // בתחנה האחרונה — כשכולם ירדו והדלתות סגורות
          const shut = b.dF <= 0 && b.dM <= 0;
          if (!shut && c.gas > 0.05) { if (c.front || c.mid) c.warn?.('נסיעה עם דלת פתוחה — הדלתות נסגרות'); c.front = c.mid = false; }
          if (shut && !crossing && (last ? off < 0 && (b.opened || c.gas > 0.05) : c.hands ? c.gas > 0.05 : b.opened)) { b.door = 0; b.ph = 'close'; }
        } else if (!busy && b.dw >= BUS.minDwell + BUS.doorTime) b.ph = 'close';
      } else if (b.ph === 'close') {
        b.door = Math.max(0, b.door - h / BUS.doorTime);
        if (b.door <= 0) {
          // אוטובוס מלא נוסע ומשאיר אנשים בתחנה
          const left = last ? 0 : L.queues[k].length;
          if (left && b.pax.length >= b.cap) { L.stats.left += left; ss.left += left; this.events.push({ type: 'full', bus: b, stop, n: left }); for (const p of L.queues[k]) p.skips = (p.skips || 0) + 1; }
          if (last) {
            this.ops.onDone(L, b);
            b.state = 'done'; b.t = 0; b.doneAt = this.time;
            // הרכב נוסע ריק חזרה לתחנה הראשונה ונח במסוף; רק אז הוא פנוי שוב (את הנסיעה הזו לא מציירים)
            const dead = L.poly.length / DEADHEAD_SPEED;
            if (b.trip) this.roster?.done(b, L);          // לפי הסידור: הרכב עומד במסוף האחרון; הנסיעה הריקה נרשמת כשהוא יוצא שוב
            else {
              if (L.def.fleet != null) this.current(L).returning.push(this.time + dead + LAYOVER);
              this.charge(L, b.type, L.poly.length, dead + LAYOVER, true);
            }
            this.events.push({ type: 'done', bus: b });
            this.park(L, b);
          }
          else { b.state = 'drive'; b.next++; b.goOn = undefined; this.events.push({ type: 'depart', bus: b, stop }); }
          if (c) c.front = c.mid = false;
          b.dF = b.dM = undefined; b.opened = false;
        }
      }
    } else if (b.state === 'done') {
      if (b.park) { this.parking(b, h); return; }
      b.t += h; b.fade = Math.max(0, 1 - b.t / 4);
      if (b.t > 4) b.state = 'gone';
    }
  }

  // ---------- חניה במסוף (PARK). בלי רשת רחובות, בקו שנסגר או כשכל המקומות תפוסים — האוטובוס נעלם כמו קודם
  park(L, b) {
    if (L.retired || !this.graph) return;
    // רכב שישן ליד הבית של הנהג (crew.js): בסוף היום נוסע לשם, ולא לחניה במסוף
    if (b.veh && !b.ctl?.drv && this.crew && this.homeIn(L, b)) return;
    const P = this.layPath(L); if (!P || this.works?.blocks(P.poly)) return;
    // ליד חניון: לא חונים ברחוב (שם יוצאים מהחניון). החניון מלא או באמצע תמרון — האוטובוס לא חונה (יוצא מהמשחק, כמו במסוף בלי מקום)
    if (P.lot && !b.ctl?.drv) { this.toLot(L, b, P.lot); return; }
    const z = L.stops[L.stops.length - 1], bay = this.bays.get(z.id) || [];
    this.bays.set(z.id, bay);
    const taken = o => o && o !== b && o.park && (!o.park.leave || o.park.s < o.park.s1 + 14) && o.state === 'done' && this.lines.includes(o.line);
    // מקום שאוטובוס אחר כבר חונה בו (או בדרך אליו, או עוד לא יצא ממנו) — גם של קו אחר שהמסוף שלו קרוב ומשתמש באותו רחוב
    const spotXY = (Q, x) => atExt(Q.poly, x - 5), near = (x) => { const c = spotXY(P, x);
      for (const M of this.lines) for (const o of M.buses) if (o !== b && o.park && !o.park.lot && (!o.park.leave || o.park.s < o.park.s1 + 14) && o.state === 'done') { const d = spotXY(o.park, o.park.s1); if (Math.hypot(d[0] - c[0], d[1] - c[1]) < 14) return true; }
      return false; };
    let k = 0; while (k < P.spots.length && (taken(bay[k]) || near(P.spots[k]))) k++;
    const s1 = P.spots[k]; if (s1 == null) return;
    bay[k] = b;
    const nx = this.nextTrip(L, b);
    const cut = P.cut[k] && !b.ctl?.drv;        // הנהג (מבט נהג) חונה כמו קודם
    b.park = { poly: P.poly, s: P.s0, s1, sd: cut ? P.sides[k] : P.side0[k], bay: cut, k, side: 0, t0: this.time, next: nx.L, at: nx.at, until: nx.until, depot: nx.depot, away: nx.away, key: nx.key, home: L.stops[0], lane: false };
  }
  // סוף היום של רכב שישן ליד הבית (crew.js homeOf): אין לו עוד נסיעות היום — נוסע ריק מהמסוף לרחוב ליד הבית וחונה שם בצד
  // עד הבוקר (homeOut). הדרך: 25 המ' האחרונים של המסלול, ואחריהם הדרך ברשת (בנתיב הימני) עד המקום
  homeIn(L, b) {
    const H = this.crew.homeOf(b.veh); if (!H || b.veh.trips.some(y => y.dep > b.trip.dep && y.status === 'plan' && !y.cancel)) return false;
    const g = this.graph, z = L.stops[L.stops.length - 1], r = g.route(z, H.spot, this.works?.closed); if (!r || r.length < 2) return false;
    const lane = offsetRight(dedupe(r), PARK.lane), Pm = L.poly, t0 = Math.max(0, Pm.length - PARK.tail);
    const head = [Pm.at(t0, [0, 0])]; for (let i = 0; i < Pm.pts.length; i++) if (Pm.cum[i] > t0 && Pm.cum[i] < Pm.length - 0.05) head.push(Pm.pts[i]);
    head.push(lane[0]);
    const pre = new Polyline(dedupe(head)), poly = new Polyline(dedupe([...head, ...lane.slice(1)]));
    if (poly.length - pre.length < 40 || poly.length - pre.length > H.maxLen) return false;
    const s1 = poly.length - 1;
    { const q = poly.at(s1, [0, 0]); if (g.inRing(q[0], q[1], 14)) return false; }      // לא חונים בכיכר
    b.park = { poly, s: pre.length, s1, sd: this.sideOn(poly, s1), k: -1, side: 0, t0: this.time, next: null, at: null, until: Infinity, home: L.stops[0], lane: false, homeIn: true, homeKey: H.key, street: H.street };
    b.homeVeh = null;
    return true;
  }
  // בבוקר (crew.js): הרכב יוצא מהרחוב ליד הבית ונוסע ריק לתחנה הראשונה של הנסיעה הראשונה שלו (x), ומחכה שם עד שהיא יוצאת.
  // הוא יוצא מאותו מקום שבו חנה אתמול בערב (אותו רכב בסידור — אותו בית)
  homeOut(v, x, H) {
    const L = x.L, g = this.graph; if (!g || !L.poly || L.retired) return null;
    const r = g.route(H.spot, x.from, this.works?.closed); if (!r || r.length < 2) return null;
    const lane = offsetRight(dedupe(r), PARK.lane), P0 = new Polyline(lane), end = P0.project(...L.poly.at(0, [0, 0]));
    const pts = []; for (let i = 0; i < P0.pts.length; i++) if (P0.cum[i] < end - 0.5) pts.push(P0.pts[i]);
    pts.push(L.poly.at(0, [0, 0]));
    const poly = new Polyline(dedupe(pts)); if (poly.length < 20) return null;
    // האוטובוס שחנה שם מאתמול מפנה את מקומו לאוטובוס של הקו של היום (באותו מקום, כדי שהתגית תהיה של הקו הנכון)
    for (const M of this.lines) for (const o of M.buses) if (o.park?.homeIn && o.park.homeKey === H.key && o.state === 'done') { o.park = null; o.state = 'gone'; }
    let b = null;
    const P = { poly, s: 0, s1: 0, sd: this.sideOn(poly, 6), k: -1, side: 0, t0: this.time, next: L, at: x.dep, until: this.time, key: x.key, home: L.stops[0], lane: false, leave: true, homeOut: true, homeKey: H.key, street: H.street };
    P.side = P.sd;
    { const T = TYPES[v.type]; b = { id: BID++, line: L, type: v.type, cap: T.cap, s: 0, v: 0, next: 0, state: 'done', pax: [], door: 0, t: 0, ph: null, born: this.time, fade: 1 }; L.buses.push(b); }
    b.park = P; b.homeVeh = v; b.trip = x; b.veh = v; b.drvNow = null; v.approach = b;
    return b;
  }
  // כמה לצד אפשר לחנות בנקודה x על הדרך (כמו בחניה במסוף): עד שהאוטובוס כולו על האספלט, ולפחות 1.6 מ'
  sideOn(poly, x) {
    const W = this.graph.walkNet(), a = atExt(poly, x - 8), c = atExt(poly, x - 2), l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, h = W.half(c[0], c[1], (c[0] - a[0]) / l, (c[1] - a[1]) / l);
    return Math.max(1.6, Math.min(PARK.side, (h || 4) - 2.2));
  }
  // הנסיעה הבאה של הרכב. לפי הסידור (sched.js) — הנסיעה הבאה שלו היום: יוצאת ליד המסוף (עד 150 מ') — מחכה לה בחניה;
  // רחוק — נוסע לשם ריק אחרי הפסקה קצרה. בלי סידור: הכיוון החוזר של הקו (אותו מספר, מתחיל ליד המסוף), או אותו קו
  // מהתחנה הראשונה (נוסע ריק). אין נסיעה (הקו לא פועל עכשיו) — סיים לעבוד (L: null), ונוסע מהמסוף אחרי 10 דק';
  // הנסיעה רחוקה משעתיים — נוסע לחניון (depot)
  nextTrip(L, b) {
    const z = L.stops[L.stops.length - 1], near = s => !!s && Math.hypot(s.x - z.x, s.y - z.y) < 150;
    if (b.trip && b.veh) {
      const x = b.veh.trips.find(y => y.dep > b.trip.dep && y.status === 'plan' && !y.cancel);
      if (!x) return { L: null, at: null, until: this.time + 600 };
      if (x.dep - this.time > 7200) return { L: null, at: x.dep, until: this.time + 600, depot: true };
      if (near(x.from)) return { L: x.L, at: x.dep, until: x.dep + 60, key: x.key };
      return { L: x.L, at: x.dep, until: this.time + Math.min(LAYOVER, 120), key: x.key, away: true };
    }
    const K = this.lines.find(M => M !== L && !M.retired && M.def.number === L.def.number && near(M.stops[0]) && !this.roster?.managed(M));
    if (K && !K.off) {
      let wait = 0; for (const M of this.lines) for (const o of M.buses) if (o.park && !o.park.leave && o.park.next === K) wait++;
      const at = Math.max(K.nextDispatch ?? this.time, this.time) + wait * (K.def.headway || 20) * 60;
      if (at - this.time < 7200) return { L: K, at, until: at + 60 };
    } else if (!K && !L.off) {
      const back = this.time + L.poly.length / DEADHEAD_SPEED + LAYOVER;
      return { L, at: Math.max(back, L.nextDispatch), until: this.time + Math.min(LAYOVER, 120) };
    }
    return { L: null, at: null, until: this.time + 600, depot: !!K && !K.off };
  }
  // הנסיעה שהאוטובוס החונה חיכה לה יוצאת עכשיו (x — נסיעה בסידור, או קו בלי סידור) — הוא יוצא מהחניה
  unpark(x) {
    let pk = null;
    for (const K of this.lines) for (const o of K.buses) if (o.park && !o.park.leave && (x.key ? o.park.key === x.key : o.park.next === x && !o.park.key) && (!pk || o.park.t0 < pk.park.t0)) pk = o;
    if (pk) pk.park.until = Math.min(pk.park.until, this.time);
  }
  // הדרך לחניה: 25 המ' האחרונים של המסלול, ואחריהם הרחוב שממשיך הכי ישר מהתחנה האחרונה (בנתיב הימני)
  layPath(L) {
    if (L._lay !== undefined) return L._lay;
    const g = this.graph, z = L.stops[L.stops.length - 1], [a, b0] = g.edge(z.e), c = [g.stopPoint(z), g.xy(b0)];
    let prev = a, cur = b0, len = g.len(a, b0) * (1 - z.t);
    const vis = new Set([a, b0]), RN = g.ringNode || [], ang = (p, q) => { let d = Math.abs(p - q); return d > Math.PI ? 2 * Math.PI - d : d; };
    let hIn = null, pIn = null;          // בכיכר: הכיוון שבו נכנסו — יוצאים ביציאה שממשיכה בערך ישר, לא מקיפים וחוזרים
    while (len < PARK.ext) {
      const [px, py] = g.xy(prev), [cx, cy] = g.xy(cur), h0 = Math.atan2(cy - py, cx - px);
      let nx = -1, bd = 2.2;
      if (RN[cur]) {
        if (hIn == null) { hIn = h0; pIn = [px, py]; }
        // יציאה מהכיכר: הכי ישרה, ולא זו שחוזרת אל הכביש שממנו נכנסו (המסלול השני של השדרה)
        let ex = -1, eb = 2.6, ring = -1;
        for (const [w] of g.out[cur]) { if (vis.has(w)) continue; const [wx, wy] = g.xy(w);
          if (RN[w] === RN[cur]) ring = w; else if (Math.hypot(wx - pIn[0], wy - pIn[1]) > 14) { const d = ang(Math.atan2(wy - cy, wx - cx), hIn); if (d < eb) { eb = d; ex = w; } } }
        nx = ex >= 0 ? ex : ring;
      } else {
        hIn = null;
        for (const [w] of g.out[cur]) { if (w === prev || vis.has(w)) continue; const [wx, wy] = g.xy(w); const da = ang(Math.atan2(wy - cy, wx - cx), h0); if (da < bd) { bd = da; nx = w; } }
      }
      if (nx < 0) break;
      vis.add(nx);
      len += g.len(cur, nx); prev = cur; cur = nx; c.push(g.xy(cur));
    }
    const lane = offsetRight(dedupe(c), PARK.lane), Pm = L.poly, t0 = Math.max(0, Pm.length - PARK.tail);
    const head = [Pm.at(t0, [0, 0])]; for (let i = 0; i < Pm.pts.length; i++) if (Pm.cum[i] > t0 && Pm.cum[i] < Pm.length - 0.05) head.push(Pm.pts[i]);
    head.push(lane[0]);
    const pre = new Polyline(dedupe(head)), poly = new Polyline(dedupe([...head, ...lane.slice(1)])), s0 = pre.length;
    // מקומות החניה: רק בקטע ישר (האוטובוס כולו), ולא במקום שהדרך חוזרת אליו (כיכר, סיבוב סביב בלוק)
    const dirAt = x => { const a = atExt(poly, x - 1), c = atExt(poly, x + 1); return Math.atan2(c[1] - a[1], c[0] - a[0]); };
    const straight = x => { const h = dirAt(x - 6); return [x - 12, x - 3, x + 1].every(y => { let d = Math.abs(dirAt(y) - h); if (d > Math.PI) d = 2 * Math.PI - d; return d < 0.3; }); };
    const alone = x => { const c = atExt(poly, x - 5); for (let y = 0; y < poly.length; y += 3) if (Math.abs(y - (x - 5)) > 25) { const q = poly.at(y, [0, 0]); if (Math.hypot(q[0] - c[0], q[1] - c[1]) < 12) return false; } return true; };
    // ולא ליד תחנה (גם לא של הכיוון השני) — לא חוסמים אותה ולא עומדים על הסככה
    // ולא בכיכר או בכניסה אליה (graph.js, findRings)
    // (התחנה האחרונה עצמה — מותר 12 מ' אחריה; תחנה בצד השני של הכביש — לא חוסמים אותה)
    const free = x => { const c = atExt(poly, x - 5), e = atExt(poly, x - 11), f = atExt(poly, x + 1), dx = f[0] - e[0], dy = f[1] - e[1];
      const block = t => { const d = Math.hypot(t.x - c[0], t.y - c[1]); if (d >= 22) return false; if (t === z) return d < 12;
        const left = dx * (t.y - c[1]) - dy * (t.x - c[0]) > 0; return !left; };
      return !this.stops.some(block) && ![c, e, f].some(q => g.inRing(q[0], q[1], 6)); };
    // כמה לצד: עד שהאוטובוס כולו על האספלט (רחוב רחב), ובכל מקרה לפחות 1.6 מ' (ברחוב צר — קצת על המדרכה)
    const W = g.walkNet(), sideAt = x => { const a = atExt(poly, x - 8), c = atExt(poly, x - 2), l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, h = W.half(c[0], c[1], (c[0] - a[0]) / l, (c[1] - a[1]) / l);
      return Math.max(1.6, Math.min(PARK.side, (h || 4) - 2.2)); };
    const spots = [], sides = [];
    // קודם רחוב רחב, שהאוטובוס כולו יוצא בו מהנתיב; אין — גם ברחוב צר (ומי שעובר לידו עוקף אותו — actors.js, passShift)
    for (const wide of [true, false]) {
      for (let x = s0 + PARK.first; x < poly.length - 30 && spots.length < PARK.n; x += 4) if (straight(x) && alone(x) && free(x)) { const sd = sideAt(x); if (wide && sd < PARK.wide) continue; spots.push(x); sides.push(sd); x += PARK.step - 4; }
      if (spots.length) break;
    }
    // אין מקום רחוק — מקום אחד קרוב יותר, מיד אחרי התחנה (רחוב קצר לפני כיכר)
    if (!spots.length) for (let x = s0 + PARK.ramp; x < s0 + PARK.first && spots.length < PARK.n; x += 2) if (straight(x) && alone(x) && free(x)) { spots.push(x); sides.push(sideAt(x)); x += PARK.step - 2; }
    const lot = lane.length < 2 ? null : this.lotFor(L, lane);
    // ליד חניון: לא חונים ברחוב בקטע שבו האוטובוס נוסע קדימה ואחורה בדרך לחניון (מהתחנה עד אחרי הצומת)
    if (lot) { const { lp, sS, stalls } = lot.plan, hi = Math.max(...stalls.map(t => t.sJ)) + 16, on = x => lp.project(...atExt(poly, x));
      for (let k = spots.length - 1; k >= 0; k--) if (on(spots[k] + 0.85) > sS - 14 && on(spots[k] - 11.15) < hi) { spots.splice(k, 1); sides.splice(k, 1); } }
    const side0 = sides.slice(), cut = spots.map(() => false);
    if (lane.length < 2 || (!spots.length && !lot)) return (L._lay = null);
    // בלי חניון: ברחוב צר — מפרץ במדרכה, אם יש מקום (parkplan.js, bayAt); האוטובוס באמצע המפרץ, כולו מחוץ לנתיב
    const ob = !lot && this.city && this.obst();
    if (ob) {
      let kind = 1;
      const moved = []; spots.forEach((x, k) => { if (sides[k] >= PARK.wide) return; const B = bayAt(poly, x, W, ob, this.stops.filter(t => t !== z)); if (B) { sides[k] = B.sd; cut[k] = true; kind = B.kind; for (const i of B.trees) { ob.gone.add(i); moved.push(i); } } });
      if (cut.some(Boolean)) for (const B of bayShapes(poly, spots.filter((_, k) => cut[k]), W, kind)) { B.trees = moved; this.addBay(B); }
    }
    // מקומות עם מפרץ — ראשונים (שם האוטובוס לא מפריע לתנועה)
    const o = spots.map((_, k) => k).sort((a, b) => cut[b] - cut[a] || a - b), by = A => o.map(k => A[k]);
    return (L._lay = { poly, s0, spots: by(spots), sides: by(sides), side0: by(side0), cut: by(cut), lot });
  }
  // מפרץ חדש: הולכי הרגל עוקפים אותו (graph.aroundBays), והתצוגה מציירת אותו (onBay). אותו מפרץ משני קווים — פעם אחת
  addBay(B) {
    const g = this.graph; g.bays = g.bays || [];
    const key = B.pts.map(p => Math.round(p[0]) + ',' + Math.round(p[1])).join(' ');
    if (g.bays.some(o => o.key === key)) return;
    const xs = B.pts.map(p => p[0]), ys = B.pts.map(p => p[1]), m = 6;
    g.bays.push(Object.assign(B, { key, x0: Math.min(...xs) - m, x1: Math.max(...xs) + m, y0: Math.min(...ys) - m, y1: Math.max(...ys) + m }));
    this.onBay?.(B);
  }
  obst() { return this._ob || (this._ob = obstacles(this.city)); }
  // חניון מאושר ליד המסוף (parkplan.js, lotPlan): הנתיב מ-80 מ' לפני התחנה האחרונה ועד סוף הרחוב שאחריה (lane).
  // התכנון נשמר לכל מסוף ולכל דרך הגעה (קווים שמגיעים מאותו כיוון — אותו תכנון)
  lotFor(L, lane) {
    if (!this.city || !this.lotList?.length) return null;
    this.lots = this.lots || resolveLots(this.city, this.lotList);
    const Pm = L.poly, t0 = Math.max(0, Pm.length - 80), head = [Pm.at(t0, [0, 0])];
    for (let i = 0; i < Pm.pts.length; i++) if (Pm.cum[i] > t0 && Pm.cum[i] < Pm.length - 0.05) head.push(Pm.pts[i]);
    head.push(lane[0]);
    const z = L.stops[L.stops.length - 1], key = z.id + '|' + head.map(p => Math.round(p[0] * 2) + ',' + Math.round(p[1] * 2)).join(' ');
    for (const lot of this.lots) {
      if (Math.min(...lot.A.map(p => Math.hypot(p[0] - z.x, p[1] - z.y))) > 400) continue;
      if (!lot.plans.has(key)) {
        const lp = new Polyline(dedupe([...head, ...lane.slice(1)])), plan = lotPlan(lot.A, lp, new Polyline(dedupe(head)).length, this.obst(), this.graph.walkNet(), this.city.roads);
        if (plan) for (const st of plan.stalls) { st.key = Math.round(st.c.x * 2) + ',' + Math.round(st.c.y * 2); st.off = offLane(st.Q, st.qJ, lp); }
        lot.plans.set(key, plan);
        if (plan) { const g = this.graph; g.blocks = g.blocks || [];
          for (const R of plan.rows) { const ext = Math.hypot(R.hr, R.hf) + 1; if (!g.blocks.some(o => Math.hypot(o.x - R.x, o.y - R.y) < 1)) g.blocks.push({ ...R, x0: R.x - ext, x1: R.x + ext, y0: R.y - ext, y1: R.y + ext }); }
          this.onBay?.(); }
      }
      const plan = lot.plans.get(key); if (plan) return { lot, plan };
    }
    return null;
  }
  // לחניון: מקום פנוי, אף אוטובוס לא נכנס או יוצא עכשיו, והנתיב מאחור פנוי (אחרת — חונה ברחוב כרגיל)
  toLot(L, b, { lot, plan }) {
    if (this.lotLive(lot, lot.busy)) return false;
    lot.busy = null;
    const st = plan.stalls.find(s => !this.lotLive(lot, lot.taken.get(s.key)));
    if (!st || this.laneTaken(b, plan.lp, Math.min(st.sJ, plan.sS - 11.15) - 50, plan.sS + 13)) return false;
    lot.taken.set(st.key, b); lot.busy = b;
    const nx = this.nextTrip(L, b);
    b.park = { lot, plan, st, poly: st.fwd ? plan.lp : st.Q, s: st.fwd ? plan.sS : st.qJ + plan.sS - st.sJ, s1: st.s1, sd: 9, side: 0, ph: st.fwd ? 'fwd' : 'rev',
      t0: this.time, next: nx.L, at: nx.at, until: nx.until, depot: nx.depot, away: nx.away, key: nx.key, home: L.stops[0], lane: false };
    return true;
  }
  lotLive(lot, o) { return !!o && o.state === 'done' && o.park?.lot === lot && this.lines.includes(o.line); }
  // אוטובוס בנתיב lp בין a ל-z (ובאותו כיוון)?
  laneTaken(b, lp, a, z) {
    for (const M of this.lines) for (const o of M.buses) {
      if (o === b || o.state === 'gone' || (o.state === 'done' && (!o.park || o.park.side > 2.4))) continue;
      const q = this.poseOf(o), x = lp.project(q.x[1], q.y[1]); if (x < a || x > z) continue;
      const p = lp.at(x, [0, 0]), c = lp.at(x + 1, [0, 0]), l = Math.hypot(c[0] - p[0], c[1] - p[1]) || 1;
      if (Math.hypot(q.x[1] - p[0], q.y[1] - p[1]) < 2.6 && (q.hx * (c[0] - p[0]) + q.hy * (c[1] - p[1])) / l > 0.3) return true;
    }
    return false;
  }
  // אוטובוס (גם חונה ברחוב) על הדרך poly בין a ל-z?
  pathTaken(b, poly, a, z) {
    const os = [];
    for (const M of this.lines) for (const o of M.buses) if (o !== b && o.state !== 'gone' && !(o.state === 'done' && !o.park)) { const q = this.poseOf(o); os.push({ x: q.x[1], y: q.y[1], ux: q.hx, uy: q.hy, a: 6, b: 1.28 }); }
    for (let s = a; s <= z; s += 2) { const B = busBox(poly, s); if (os.some(o => boxHit(B, o, 0.3))) return true; }
    return false;
  }
  // בחניון: fwd — קדימה בנתיב עד שהאוטובוס כולו עבר את הצומת; rev — ברוורס עד המקום (נעצר אם יש אוטובוס מאחוריו);
  // in — חונה עד הנסיעה הבאה; out — קדימה החוצה לנתיב, ברחוב ונעלם בסופו (כמו בחניה ברחוב)
  parkingLot(b, h) {
    const P = b.park, st = P.st, lot = P.lot, step = w => { b.v += Math.max(-2.5 * h, Math.min(1.2 * h, w - b.v)); b.v = Math.max(0, b.v); P.s += b.v * h; };
    if (P.ph === 'fwd') {
      const goal = st.sJ + 12.5;
      step(Math.min(5, Math.sqrt(2 * DECEL * Math.max(0, goal - P.s)) + 0.05, this.clearAhead(b)));
      if (P.s >= goal - 0.02) { P.poly = st.Q; P.s = st.qJ + (P.s - st.sJ); P.ph = 'rev'; b.v = 0; }
    } else if (P.ph === 'rev') {
      let w = Math.min(2.2, Math.sqrt(2 * DECEL * Math.max(0, P.s - P.s1)) + 0.05), cur = -b.v || 0;
      const B = busBox(P.poly, P.s - 2.5);
      for (const M of this.lines) for (const o of M.buses) {
        if (o === b || o.state === 'gone' || (o.state === 'done' && !o.park)) continue;
        const q = this.poseOf(o); if (boxHit(B, { x: q.x[1], y: q.y[1], ux: q.hx, uy: q.hy, a: 6, b: 1.28 }, 0.25)) w = 0;
      }
      cur += Math.max(-2.5 * h, Math.min(1.2 * h, w - cur)); cur = Math.max(0, cur); b.v = -cur;
      P.s = Math.max(P.s1, P.s - cur * h);
      if (P.s <= P.s1 + 0.02) { P.s = P.s1; P.ph = 'in'; b.v = 0; if (lot.busy === b) lot.busy = null; }
    } else if (P.ph === 'in') {
      b.v = 0;
      if (this.time >= P.until && !(this.lotLive(lot, lot.busy) && lot.busy !== b) && !this.laneTaken(b, P.plan.lp, st.sJ - 90, st.sJ + 14) && !this.pathTaken(b, P.poly, P.s1 + 4, st.qJ + 25)) {
        P.ph = 'out'; P.leave = true; lot.busy = b; lot.taken.delete(st.key);
      }
    } else {
      const free = P.s > st.qJ + 25 || !this.pathTaken(b, P.poly, P.s + 1, P.s + 10);        // בקשת היציאה: גם מה שבצד (תחנה) לפני החרטום
      step(free ? Math.min(P.s < st.qJ + 12 ? 4 : 9, Math.sqrt(2 * DECEL * Math.max(0, P.poly.length - P.s)) + 2, this.clearAhead(b)) : 0);
      if (lot.busy === b && P.s - 11.15 > st.qJ + 1) lot.busy = null;
      if (P.s >= P.poly.length - 0.5) { if (lot.busy === b) lot.busy = null; b.park = null; b.state = 'gone'; return; }
    }
    P.side = P.ph === 'fwd' ? 0 : Math.min(st.off(P.s + 0.85), st.off(P.s - 5), st.off(P.s - 11.15));
  }
  // נסיעה למקום החניה ועמידה בצד; כשמגיע הזמן — חוזר לנתיב, נוסע ברחוב ונעלם בסופו
  parking(b, h) {
    const P = b.park;
    if (P.lot) { this.parkingLot(b, h); return; }
    // הזמן עבר: חונה — יוצא; עוד בדרך למקום ולא התחיל לפנות לצד — ממשיך בנתיב; באמצע הכניסה לצד — קודם נעמד
    if (!P.leave && this.time >= P.until) {
      if (parkSide(P, P.s - 1.8) === 0) { P.leave = true; P.lane = true; }
      else if (P.s >= P.s1 - 0.05) P.leave = true;
    }
    // יוצא מהחניה: חוזר לנתיב רק כשאין אוטובוס לידו או מאחוריו בנתיב
    if (P.leave && !P.lane && P.s < P.s1 + 1 && this.laneBusy(b)) { b.v = 0; return; }
    // בבוקר: הגיע לתחנה הראשונה — עומד ומחכה שהנסיעה תצא (dispatchSched)
    if (P.homeOut && P.s >= P.poly.length - 0.3) { b.v = 0; return; }
    const goal = P.leave ? P.poly.length : P.s1;
    let v = Math.min(P.leave || (P.homeIn && P.s < P.s1 - 40) ? 9 : 5, Math.sqrt(2 * DECEL * Math.max(0, goal - P.s)) + (P.leave ? 2 : 0.05));
    if (P.side < P.sd - 0.3 || P.leave) v = Math.min(v, this.clearAhead(b));
    b.v += Math.max(-2.5 * h, Math.min(1.2 * h, v - b.v)); b.v = Math.max(0, b.v);
    P.s = Math.min(goal, P.s + b.v * h);
    P.side = Math.min(parkSide(P, P.s - 1.8), parkSide(P, P.s - 7.75));      // כמה האוטובוס כולו מחוץ לנתיב
    if (P.leave && !P.homeOut && P.s >= P.poly.length - 0.5) { b.park = null; b.state = 'gone'; }
  }
  // הדרך פנויה? המהירות המותרת לפי האוטובוס שלפניו בדרך (גם מי שחוצה בצומת): בלימה נוחה (2 מ'/שנ²) עד gap מ' מהאחורי שלו.
  // few — אוטובוס רגיל: רק האוטובוס של הנהג, ואוטובוס שנכנס לחניה או יוצא ממנה (מול אוטובוסים אחרים — כמו קודם, לפי הקו).
  // שניים שמחכים זה לזה — הוותיק (id קטן) נוסע
  clearAhead(b, few) {
    let cap = Infinity, by = null, me = null;
    for (const M of this.lines) for (const o of M.buses) {
      if (o === b || o.state === 'gone' || (o.state === 'done' && (!o.park || o.park.side > Math.min(2.4, o.park.sd - 0.1)))) continue;     // חונה בצד — לא בדרך
      if (few && !o.ctl?.drv && !o.park) continue;
      me = me || this.poseOf(b);
      const q = this.poseOf(o), cos = me.hx * q.hx + me.hy * q.hy;
      if (Math.abs(q.x[1] - me.x[1]) > 70 || Math.abs(q.y[1] - me.y[1]) > 70) continue;
      if (cos < -0.3 || (o.blockBy === b && b.id < o.id)) continue;           // ממול (בנתיב השני) — לא מפריע
      let gap = Infinity;
      for (let j = 0; j < 3; j++) {
        const dx = q.x[j] - me.x[2], dy = q.y[j] - me.y[2], al = dx * me.hx + dy * me.hy, lat = Math.abs(dx * me.hy - dy * me.hx);
        if (al > -1 && al < FOLLOW.look && lat < FOLLOW.lat) gap = Math.min(gap, al);
      }
      // האוטובוס של הנהג: לא נכנסים בו גם כשהוא לצידנו או נכנס לפנינו מהצד (בצומת)
      if (o.ctl?.drv) { const dx = q.x[1] - me.x[1], dy = q.y[1] - me.y[1], al = dx * me.hx + dy * me.hy; if (al > -6 && al < 14 && Math.abs(dx * me.hy - dy * me.hx) < 2.8) gap = Math.min(gap, 0); }
      if (gap === Infinity) continue;
      const g = gap - FOLLOW.gap, vo = Math.max(0, (o.v || 0) * cos), c = g <= 0 ? 0 : Math.sqrt(4 * g + vo * vo);
      if (c < cap) { cap = c; by = o; }
    }
    b.blockBy = cap < 0.5 ? by : null;
    return cap;
  }
  // אוטובוס בנתיב ליד החונה b (מ-25 מ' מאחוריו עד 12 מ' לפניו)
  laneBusy(b) {
    const me = this.poseOf(b), sd = b.park.side, lx = me.x[1] - me.hy * sd, ly = me.y[1] + me.hx * sd;
    for (const M of this.lines) for (const o of M.buses) {
      if (o === b || o.blockBy === b || o.state === 'gone' || (o.state === 'done' && (!o.park || o.park.side > Math.min(1.5, o.park.sd - 0.1)))) continue;
      const q = this.poseOf(o); if (me.hx * q.hx + me.hy * q.hy < 0.3) continue;
      const dx = q.x[1] - lx, dy = q.y[1] - ly, al = dx * me.hx + dy * me.hy;
      if (al > -25 && al < 12 && Math.abs(dx * me.hy - dy * me.hx) < FOLLOW.lat) return true;
    }
    return false;
  }
  // יש אוטובוס (של כל קו) במקום שבו האוטובוס החדש יופיע, בתחנה הראשונה
  spawnBlocked(L) {
    if (!L.poly) return false;
    const me = this.poseOf({ line: L, s: 0 });
    for (const M of this.lines) for (const o of M.buses) {
      if (o.state === 'gone' || (o.state === 'done' && !o.park)) continue;
      const q = this.poseOf(o), dx = q.x[1] - me.x[1], dy = q.y[1] - me.y[1];
      if (Math.abs(dx * me.hx + dy * me.hy) < 13 && Math.abs(dx * me.hy - dy * me.hx) < FOLLOW.lat) return true;
    }
    return false;
  }
  // המקום של האוטובוס במפה: אחורי, מרכז וקדמי (x[0..2], y[0..2]) והכיוון. s — הדלת הקדמית; האוטובוס 12 מ'
  poseOf(b) {
    if (this._pt !== this.time) { this._pt = this.time; this._pc = new Map(); }
    let p = this._pc.get(b); if (p) return p;
    let F, R;
    if (b.park) {     // מהסרנים (parkAxles): הקדמי 1.8 מ' מאחורי הדלת הקדמית, האחורי 7.75; החזית 0.85 מ' לפני הדלת, האחור 11.15 מאחוריה
      const [fx, fy, rx, ry] = parkAxles(b.park), L = Math.hypot(fx - rx, fy - ry) || 1, ux = (fx - rx) / L, uy = (fy - ry) / L;
      F = [fx + ux * 2.65, fy + uy * 2.65]; R = [rx - ux * 3.4, ry - uy * 3.4];
    } else { F = atExt(b.line.poly, b.s + 0.85); R = atExt(b.line.poly, b.s - 11.15); }
    let hx = F[0] - R[0], hy = F[1] - R[1]; const n = Math.hypot(hx, hy) || 1; hx /= n; hy /= n;
    p = { x: [R[0], (R[0] + F[0]) / 2, F[0]], y: [R[1], (R[1] + F[1]) / 2, F[1]], hx, hy };
    if (b.id != null) this._pc.set(b, p);
    return p;
  }

  // הגעה לתחנה. במבט נהג — הדלתות נשארות סגורות עד שהנהג לוחץ
  arrive(L, b, c) {
    b.v = 0; b.a = 0; b.state = 'dwell'; b.t = 0; b.dw = 0; b.ta = 0; b.tb = 0;
    if (c) { b.ph = 'xchg'; b.door = 0; b.dF = b.dM = 0; b.opened = false; c.arrive = false; }
    else b.ph = 'open';
    this.events.push({ type: 'arrive', bus: b, stop: L.stops[b.next] });
    this.ops.onArrive(L, b, b.next);
  }
  // נהיגה בידי הנהג: תאוצה ובלימה לפי עומק הדוושה (0–1), עם שינוי הדרגתי של התאוצה (jerk) כמו באוטובוס עירוני.
  // בלי דוושה: מתחת ל-5 קמ"ש האוטובוס זוחל (תיבה אוטומטית), מעל — מאט לאט; כשעומד — נשאר במקום (בלם עצירה).
  // המהירות לא עולה על מהירות הדרך (מגביל), ולא מתקרבים לאוטובוס שלפנים. עוצרים עד 15 מ' לפני התחנה (או 5 מ' אחריה)
  // ולוחצים על דלת — זו עצירה בתחנה. מי שעובר 5 מ' אחרי התחנה — חלף עליה. בתחנה האחרונה האוטובוס נעצר בכל מקרה.
  handDrive(L, b, ahead, h, c) {
    let k = b.next, target = L.stopS[k];
    const last = k === L.stops.length - 1;
    if (!last && b.s > target + DRIVE.past) {
      const stop = L.stops[k], ss = this.stopStats.get(stop.id), left = L.queues[k].length;
      if (left && b.pax.length >= b.cap) { L.stats.left += left; ss.left += left; this.events.push({ type: 'full', bus: b, stop, n: left }); for (const p of L.queues[k]) p.skips = (p.skips || 0) + 1; }
      this.ops.onPass(L, b, k, left > 0);
      this.events.push({ type: 'pass', bus: b, stop });
      b.next = ++k; target = L.stopS[k];
    }
    if (this.ops.stalled(b)) { b.v = 0; b.a = 0; return; }
    const gas = c.gas || 0, brake = c.brake || 0;
    let want;
    if (brake > 0.01) want = -DRIVE.brake * brake * (this.rain ? .78 : 1);
    else if (gas > 0.01) want = DRIVE.acc * gas * Math.min(1, DRIVE.accV / Math.max(b.v, 0.1));   // בגז מלא: מעל ~18 קמ"ש התאוצה יורדת (הספק המנוע)
    else if (b.v < 0.05) want = 0;                                   // עומד: נשאר במקום
    else if (b.v < DRIVE.creep) want = Math.min(0.5, (DRIVE.creep - b.v) * 0.6);   // זחילה
    else want = -DRIVE.coast;
    // מגביל: מהירות הדרך (עם תנועה), מרחק מהאוטובוס שלפנים, ועצירה בסוף הקו
    let vmax = Math.max(0.8, (L.profileFree || L.profile).get(b.s + 1.2)) * this.ops.speedK(L, b) * (this.rain ? .85 : 1);
    const signalGap=this.traffic?.gap(L.poly,b.s,this.time) ?? Infinity;
    vmax=Math.min(vmax,Math.sqrt(2*DRIVE.auto*signalGap));
    if (last) vmax = Math.min(vmax, Math.sqrt(2 * DRIVE.auto * Math.max(0, target - b.s)));
    if (ahead && ahead.state !== 'done') vmax = Math.min(vmax, Math.max(0, (ahead.s - b.s - BUS.gap) * 0.5));
    if (b.v > vmax) want = Math.min(want, Math.max(-DRIVE.auto, (vmax - b.v) * 1.5));
    else if (want > 0) want = Math.min(want, (vmax - b.v) * 1.5);
    const a0 = b.a || 0, J = want < a0 ? DRIVE.jerkDown : DRIVE.jerkUp;
    b.a = a0 + Math.max(-J * h, Math.min(J * h, want - a0));
    if (b.v > vmax + 1.5 && b.a > -DRIVE.auto) b.a = Math.min(b.a, -DRIVE.auto * 0.5);   // נכנסים מהר מדי לעיקול — בולמים בכל זאת
    b.v = Math.min(b.v+b.a*h,signalGap/h);
    if (b.v <= 0) { b.v = 0; if (b.a < 0) b.a = 0; }
    b.s += b.v * h;
    if (ahead && ahead.state !== 'done' && b.s > ahead.s - BUS.gap) { b.s = Math.max(b.s - b.v * h, ahead.s - BUS.gap); b.v = Math.min(b.v, ahead.v || 0); }
    if (last && b.s > target) { b.s = target; b.v = 0; b.a = 0; }
    this.charge(L, b.type, b.v * h, 0);
    // עצירה בתחנה: עומדים בטווח, והנהג לחץ על דלת
    const d = target - b.s;
    if (c.arrive) { c.arrive = false; if (b.v < 0.05 && d <= DRIVE.before && d >= -DRIVE.past) this.arrive(L, b, c); }
  }

  // אותו קו עובר באותה תחנה פעמיים (הלוך וחזור דרך אותן תחנות, או קו מעגלי): מי שמחכה לפעם האחרת עולה כבר עכשיו,
  // אם האוטובוס הזה הוא הראשון שיגיע אליו (אין אוטובוס של הקו לפניו בדרך) — כך הוא מגיע ליעד באותו זמן, ולא נשאר בתחנה
  // כשהאוטובוס של הקו שלו עוצר מולו. היעד אחרי התחנה הזו בנסיעה הנוכחית, או (בקו מעגלי) בנסיעה הבאה — "מסביב".
  sameRider(L, b, k, take) {
    const stop = L.stops[k], n = L.stops.length;
    let T = null;
    for (let j = 0; j < n - 1; j++) {
      if (j === k || L.stops[j] !== stop || !L.queues[j].length) continue;
      T = T || lineTimes(L);
      // האוטובוס הראשון של הקו שיגיע לממתין בפעם האחרת (j), ובכמה זמן הוא יביא אותו ליעד
      let first = null;
      for (const o of L.buses) if (o !== b && (o.state === 'drive' || o.state === 'dwell') && o.s > b.s && (j < k || o.s <= L.stopS[j]) && (!first || (j > k ? o.s > first.s : o.s < first.s))) first = o;
      const Q = L.queues[j];
      for (let i = 0; i < Q.length; i++) {
        const p = Q[i], dest = L.stops[p.to];
        if (p.wheelchair) continue;
        let t = -1;
        for (let x = k + 1; x < n; x++) if (L.stops[x] === dest) { t = x; break; }
        const wrap = t < 0 && j < k && this.cyclic(L) && !L.retired;      // מסביב: יורד בנסיעה הבאה, ב-p.to
        if (t < 0 && !wrap) continue;
        // הזמן עד היעד באוטובוס הזה, לעומת האוטובוס שלפניו. עולים אם זה לא מאחר ביותר מ-5 דקות
        const mine = wrap ? T[n - 1] - T[k] + T[p.to] : T[t] - T[k];
        const theirs = !first ? Infinity : j > k ? T[p.to] - T[Math.min(first.next, j)] : T[n - 1] - T[Math.min(first.next, n - 1)] + T[p.to];
        if (mine - theirs > SAME_SLACK) continue;
        if (!take) return true;
        Q.splice(i, 1);
        if (wrap) { p.wrap = true; p.from = k; }
        else { p.legs[p.leg] = { L, from: k, to: t }; p.from = k; p.to = t; }
        return p;
      }
    }
    return null;
  }
  // קווים משותפים: מי שמחכה בתחנה לקו אחר עולה גם לאוטובוס הזה, אם הוא מביא אותו לתחנת היעד שלו או לתחנה במרחק הליכה
  // ממנה (עד COMMON_WALK), ולא מאחר בהרבה לעומת הקו שתוכנן לו (עד COMMON_SLACK, כולל ההליכה וההמתנה הצפויה לקו שלו).
  // מי שתוכנן עם החלפה עולה לקו ישיר ליעד הסופי, ושאר ההחלפות מתבטלות. take=false: רק בודקים אם יש כזה.
  // (קודם: רק אותה תחנת ירידה בדיוק, רק לקטע הנוכחי, ובלי בדיקת זמן. this.noCommon — ההתנהגות הקודמת, להשוואה)
  reach(L, k, dest) {
    let best = -1, bd = this.noCommon ? 0.5 : COMMON_WALK;
    for (let x = k + 1; x < L.stops.length; x++) { const s = L.stops[x]; if (s === dest) return [x, 0]; const d = Math.hypot(s.x - dest.x, s.y - dest.y); if (d < bd) { bd = d; best = x; } }
    return best < 0 ? null : [best, bd];
  }
  altRider(L, k, stop, take) {
    let T = null;
    for (const M of this.lines) {
      if (M === L || M.retired) continue;
      for (let j = 0; j < M.stops.length - 1; j++) {
        if (M.stops[j] !== stop) continue;
        const Q = M.queues[j];
        for (let i = 0; i < Q.length; i++) {
          const p = Q[i]; if (p.role || p.wheelchair) continue;
          const legs = p.legs, lastLeg = legs && legs[legs.length - 1], more = !this.noCommon && legs && p.leg < legs.length - 1 && lastLeg?.L;
          // קודם — ישר ליעד הסופי (בלי ההחלפות שנשארו); אם לא — לתחנת הירידה של הקטע הנוכחי
          let direct = false, r = more ? this.reach(L, k, lastLeg.L.stops[lastLeg.to]) : null;
          if (r) direct = true; else r = this.reach(L, k, M.stops[p.to]);
          if (!r) continue;
          if (!this.noCommon) {
            T = T || lineTimes(L);
            const mine = T[r[0]] - T[k] + r[1] / 1.3, wait = l => (l.def.headway || 20) * 30, TM = lineTimes(M);
            let plan = wait(M) + TM[p.to] - TM[j];
            if (direct) for (let q = p.leg + 1; q < legs.length; q++) { const g = legs[q], TG = g.L.stopS ? lineTimes(g.L) : null; if (TG) plan += wait(g.L) + TG[g.to] - TG[g.from]; }
            if (mine - plan > COMMON_SLACK) continue;
          }
          if (!take) return true;
          Q.splice(i, 1);
          if (direct) { legs.length = p.leg + 1; }
          p.legs[p.leg] = { L, from: k, to: r[0] }; p.line = L; p.from = k; p.to = r[0];
          this.altN = (this.altN || 0) + 1; if (direct) this.altDirect = (this.altDirect || 0) + 1;
          return p;
        }
      }
    }
    return null;
  }
  // הקווים שמתאימים לנוסע שמחכה (הקו שלו, וכל קו אחר בתחנה שמביא אותו ליעד) — לתדירות המשולבת בדעה שלו (main.js)
  commonLines(p) {
    const g = p.legs?.[p.leg]; if (!g) return [];
    const stop = g.L.stops[g.from], dest = g.L.stops[g.to], out = [g.L];
    for (const M of this.lines) { if (M === g.L || M.retired || M.off) continue; const k = M.stops.indexOf(stop); if (k >= 0 && k < M.stops.length - 1 && this.reach(M, k, dest)) out.push(M); }
    return out;
  }
  // ירד באמצע הדרך כדי לעלות לקו הבא: הולך לתחנה של הקו הבא (אם היא אחרת — עד 400 מ') ומחכה שם
  transfer(p, L, stop) {
    const next = this.mapLeg(p.legs[p.leg + 1]);
    if (!next) return;
    p.leg++; p.legs[p.leg] = next;
    const to = next.L.stops[next.from];
    const walk = Math.hypot(to.x - stop.x, to.y - stop.y) * 1.2 / 1.3, x = { p, at: this.time + 15 + walk, to };
    this.pending.push(x);
    const key = this.current(L).id + '>' + next.L.id, T = this.today;
    T.xfer.set(key, (T.xfer.get(key) || 0) + 1);
    T.xferStop.set(stop.id, (T.xferStop.get(stop.id) || 0) + 1);
    this.stopStats.get(stop.id).xfer++;
    return x;
  }

  // עלות: מטרים ושניות של רכב מסוג type. dead — חזרה ריקה למסוף (בלי סבסוד)
  charge(L, type, m, sec, dead = false) {
    const T = TYPES[type];
    if(m && (type==='elec'||type==='emini')){
      const range=type==='elec'?250000:180000;
      L.battery=Math.max(0,(L.battery??1)-m/(range*Math.max(1,L.def.fleet||1)));
    }
    L.stats.km += m / 1000; L.stats.hours += sec / 3600;
    if (!this.bank || L.def.fleet == null) return;
    if (m) this.bank.spend('km', m / 1000 * T.km, L.id);
    if (m && !dead) this.bank.subsidize(m / 1000, L.id);
    // לפי הסידור: הנהגים מקבלים שכר לשעת משמרת (sched.js pay), וכאן רק החלק של הרכב (תחזוקה)
    if (sec) { if (this.roster?.managed(L)) this.bank.spend('km', sec / 3600 * Math.max(0, T.hour - DRIVER_WAGE), L.id); else this.bank.spend('drivers', sec / 3600 * T.hour, L.id); }
  }
  // חצות: סיכום היום בקופה, והמונים של הקווים והתחנות מתאפסים
  newDay() {
    this.bank?.roll(this.time); this.ops.roll();
    // תושבים: מעברי דירה ועבודה של היום שהתחיל — ליומן "מה חדש בעיר"
    if (this.residents && this.bank) { const day = dayOf(this.time); for (const t of this.residents.catchUp(day + 1).slice(0, 6)) this.bank.cityNews.unshift({ day, t }); this.bank.cityNews.length = Math.min(this.bank.cityNews.length, 40); }
    for (const L of this.lines) if (!L.retired) L.resetStats();
    this.resetStops();
    this.yesterday = this.today; this.resetToday();
  }

  // סיכום לתחנה: ממתינים לפי קו
  stopSummary(stopId) {
    const per = [];
    for (const L of this.lines) {
      if (L.retired) continue;
      L.stops.forEach((s, k) => { if (s.id === stopId && k < L.stops.length - 1) per.push({ line: L, waiting: L.queues[k].length }); });
    }
    return { per, ...this.stopStats.get(stopId), waiting: per.reduce((a, x) => a + x.waiting, 0) };
  }
}

// נקודה על קו שבור, וגם לפני ההתחלה ואחרי הסוף (בהמשך הקטע הראשון/האחרון) — כמו busPose ב-actors.js
function atExt(P, s) {
  if (s >= 0 && s <= P.length) return P.at(s, [0, 0]);
  const n = P.pts.length, [a, b] = s < 0 ? [P.pts[0], P.pts[1]] : [P.pts[n - 2], P.pts[n - 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const base = s < 0 ? P.pts[0] : P.pts[n - 1], d = s < 0 ? s : s - P.length;
  return [base[0] + (b[0] - a[0]) / L * d, base[1] + (b[1] - a[1]) / L * d];
}
// כמה מטרים ימינה מהנתיב נמצאת נקודה x על דרך החניה (P — b.park): נכנסים לצד עד שהסרן האחורי (7.75 מ' מאחורי s1) במקום,
// ויוצאים מהמקום קדימה. lane — יצא עוד לפני שפנה לצד
export function parkSide(P, x) {
  if (P.lane || P.lot) return 0;
  return (P.sd || PARK.side) * (P.leave ? 1 - smooth((x - P.s1 + 1.8) / PARK.ramp) : smooth((x - (P.s1 - 8 - PARK.ramp)) / PARK.ramp));
}
// הסרנים של אוטובוס שחונה: [קדמי x,y, אחורי x,y], כל אחד מוזז לצד לפי parkSide
export function parkAxles(P) {
  const at = x => { const p = atExt(P.poly, x), a = atExt(P.poly, x - 0.6), c = atExt(P.poly, x + 0.6), l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, sd = parkSide(P, x);
    return [p[0] + (c[1] - a[1]) / l * sd, p[1] - (c[0] - a[0]) / l * sd]; };
  return [...at(P.s - 1.8), ...at(P.s - 7.75)];
}
const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
export function clockText(t) {
  const m = Math.floor(t / 60) % (24 * 60);
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}
function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
