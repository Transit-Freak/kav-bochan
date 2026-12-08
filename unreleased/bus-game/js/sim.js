// הסימולציה: שעון משחק, יציאת אוטובוסים לפי תדירות, נסיעה, עצירה בתחנות, עולים ויורדים, נוסעים ממתינים.
// אין כאן ציור — רק מצב ואירועים (events) שהתצוגה קוראת.
// אוטובוס יוצא רק אם לקו יש רכב פנוי (def.fleet) ורק בשעות הפעילות של הקו; הקיבולת לפי סוג הרכב;
// כסף נכנס בכל נסיעה (פעם אחת, גם עם מעבר) ומהסבסוד לכל ק"מ בשירות, ויוצא על ק"מ, שעות נהג וליסינג (fleet.js).
// הנוסעים באים ממודל הביקוש (demand.js): לכל אחד מוצא ויעד, ומסלול של קו אחד עד שלושה קווים.
import { TYPES, FARE, DEADHEAD_SPEED, LAYOVER, typeOf, dayOf } from './fleet.js';
import { Network, inHours, lineTimes } from './demand.js';
import { Ops, ROLE } from './ops.js';
import { dedupe, offsetRight, Polyline } from './graph.js';
import { LANE_OFFSET } from './lines.js';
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
const SAME_SLACK = 5 * 60;         // אותו קו באותה תחנה: עולים לאוטובוס שהגיע אם הוא מביא ליעד עד 5 דק' אחרי זה שאחריו

// חניה במסוף: אחרי התחנה האחרונה האוטובוס ממשיך ברחוב שאחריה ונעמד בצד, מחוץ לנתיב (side מ' ימינה), עד הנסיעה הבאה.
// מקומות החניה: first מ' אחרי התחנה ועוד step לכל אוטובוס, עד n אוטובוסים לכל מסוף; ext — כמה רחוב ממשיכים (גם ליציאה).
// הכניסה לצד וחזרה לנתיב — לאורך ramp מ' (כל סרן בתורו, כך שהאוטובוס נוטה בפנייה ולא זז הצידה בבת אחת)
const PARK = { side: 2.8, first: 26, step: 26, n: 3, ext: 200, tail: 25, ramp: 14 };
// אוטובוס לפני אוטובוס (כל קו, וגם האוטובוס של הנהג): רווח של GAP מ' מהאחורי של זה שלפניו; LAT — כמה לצד עדיין "באותו נתיב"
const FOLLOW = { gap: 10, lat: 2.3, look: 50 };
const hourOf = t => Math.floor((t / 3600) % 24);
const DECEL = 1.2;       // בלימה (מ/ש²) — כמו בפרופיל המהירות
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
  }
  resetToday() { this.today = emptyToday(this.demand?.Z || 1); }
  resetStops() { this.stopStats = new Map(this.stops.map(s => [s.id, { board: 0, alight: 0, left: 0, gaveUp: 0, xfer: 0 }])); }
  addLine(line) {
    line.nextDispatch = this.time;
    this.lines.push(line);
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
    const d = L.dispatches; if (!d.length) return null;
    let avg = null;
    if (d.length >= 2) { const k = Math.min(4, d.length - 1); avg = (d[d.length - 1] - d[d.length - 1 - k]) / k; }
    const since = this.time - d[d.length - 1];
    if (L.short && (avg === null || since > avg)) return since;
    return avg;
  }
  removeLine(line) {
    this.lines = this.lines.filter(l => l !== line && !(l.retired && this.current(l) === line));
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
    this.bank?.accrue(this.lines, h);
    this.ops.tick(h); this.ops.spawnInspectors(h);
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
      L.off = !inHours(L.def, this.time);
      // מחוץ לשעות הפעילות לא יוצאים; כשהקו נפתח — היציאה הראשונה מיד, בלי "להשלים" את מה שהיה בלילה
      if (L.off) L.nextDispatch = Math.max(L.nextDispatch, this.time + 1);
      while (!L.off && this.time >= L.nextDispatch) {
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

  // רישום יציאה מהמסוף. יציאה באיחור גדול: הלוח מתחיל מחדש מעכשיו, כדי שלא ייצאו כמה אוטובוסים בבת אחת
  dispatched(L, cap) {
    const hw = L.def.headway * 60;
    L.dispatches.push(this.time); if (L.dispatches.length > 6) L.dispatches.shift();
    L.stats.trips++; L.stats.hCap[hourOf(this.time)] += cap;
    const late = this.time - L.nextDispatch;
    L.nextDispatch = late > hw / 2 ? this.time + hw : L.nextDispatch + hw;
    // האוטובוס שחנה במסוף וחיכה לנסיעה הזו — יוצא
    let pk = null;
    for (const K of this.lines) for (const o of K.buses) if (o.park && !o.park.leave && o.park.next === L && (!pk || o.park.t0 < pk.park.t0)) pk = o;
    if (pk) pk.park.until = this.time;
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
    for (; x > 0; x -= 1) {
      if (this.rand() >= Math.min(1, x)) continue;
      this.trip(tab, R ? D.sampleOther(this.time, this.rand) : D.sample(this.time, this.rand), null);
    }
    if (R) {
      const day = dayOf(this.time), t = this.time - (day - 1) * 86400;
      if (this.schedDay !== day) { this.schedDay = day; this.sched = R.schedule(day); this.si = 0; while (this.si < this.sched.length && this.sched[this.si][0] < t - 60) this.si++; }
      const S = this.sched;
      while (this.si < S.length && S[this.si][0] <= t) { const [, o, d, who] = S[this.si++]; this.trip(tab, o * N + d, who); }
    }
  }
  // נסיעה אחת (זוג מוצא-יעד k): יש מסלול? נוסעים? — ונכנסים לתור. who — מי זה (תושב קבוע / עובד מבחוץ / מבקר)
  trip(tab, k, who) {
    const D = this.demand, N = D.N, H = hourOf(this.time), T = this.today;
    T.pot[H]++;
    const legs = tab.legs[k];
    if (!legs) { T.none[H]++; T.pairNone[D.zoneOf[(k / N) | 0] * D.Z + D.zoneOf[k % N]]++; return; }
    if (this.rand() >= tab.p[k]) { T.declined[H]++; return; }
    T.ride[H]++; T.trips++; if (legs.length > 1) T.xferTrips++;
    const p = { id: PID++, legs: legs.map(g => ({ ...g })), leg: 0, t0: this.time, paid: false, o: k / N | 0, d: k % N };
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
    if (this.noWaitNext) return 0;                      // לבדיקות: בלי ההחלטה (כמו קודם)
    const load = b.pax.length / b.cap; if (load < 0.8) return 0;
    let eta = null;
    for (let i = 0; i < Q.length; i++) {
      const p = Q[i]; if (p.role) return i;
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
    if (b.holdNext || b.wcStop === k) return true;     // הסדרן ביקש להחזיק בתחנה הבאה; או שמחכה בה נוסע בכיסא גלגלים (wcboard.js)
    if (b.pax.length >= b.cap || b.express) return false;
    return L.queues[k].length > 0 || !!this.sameRider(L, b, k, false) || !!this.altRider(L, k, L.stops[k], false);
  }

  // נהיגה ידנית (מבט נהג, js/drivectl.js): b.ctl = { gas, brake, manual, front, mid, kneel, warn(txt) }.
  // בלי לגעת — הכל כרגיל (אוטומטי). גז: נוסעים לפי המסלול במהירות הדרך, בלי לעצור בתחנות (חוץ מהאחרונה).
  // בלם: האוטובוס נעצר; עצירה עד 15 מ' לפני תחנה — עצירה בתחנה. בתחנה, אחרי לחיצה על כפתור דלת — הדלתות בידי הנהג:
  // עולים רק בדלת הקדמית הפתוחה, יורדים בדלת פתוחה, ונוסעים רק כשהדלתות סגורות (אחרת — אזהרה)
  moveBus(L, b, ahead, h) {
    const c = b.ctl;
    // כריעה: רק בעמידה; בנסיעה האוטובוס עולה. b.wc — נוסע בכיסא גלגלים עולה עכשיו (js/wcboard.js): כורעים, הדלת האמצעית פתוחה, ומחכים
    if (c || b.kneel || b.wc) { const want = (c?.kneel || b.wc) && b.v < 0.1 ? 1 : 0; b.kneel = Math.max(0, Math.min(1, (b.kneel || 0) + Math.sign(want - (b.kneel || 0)) * h / 1.5)); }
    if (b.state === 'drive') {
      let target = L.stopS[b.next];
      // עוצרים רק כשצריך: מישהו יורד, או מישהו מחכה לקו ויש מקום. ההחלטה נקבעת כשמגיעים למרחק בלימה
      // (מי שמגיע לתחנה אחרי זה — מפספס). התחנה הראשונה והאחרונה — תמיד.
      if (b.decided !== b.next && (target - b.s <= b.v * b.v / (2 * DECEL) + 30)) {
        b.decided = b.next;
        b.stopHere = this.needStop(L, b, b.next);
      } else if (b.decided === b.next && !b.stopHere && target - b.s > b.v * b.v / (2 * 2.2) + 1 && ((b.recheck = (b.recheck || 0) + h) >= 1)) {
        // מישהו הגיע לתחנה אחרי ההחלטה: אם עוד אפשר לבלום בנחת — עוצרים בכל זאת
        b.recheck = 0;
        b.stopHere = this.needStop(L, b, b.next);
      }
      const lastStop = b.next === L.stops.length - 1;
      if ((b.decided === b.next && !b.stopHere || (c?.gas && !lastStop)) && b.s >= target - 0.05) {
        // חולפים על פני התחנה. אוטובוס מלא שמשאיר ממתינים — נספר כ"נשארו"
        const stop = L.stops[b.next], ss = this.stopStats.get(stop.id), left = L.queues[b.next].length;
        if (left && b.pax.length >= b.cap) { L.stats.left += left; ss.left += left; this.events.push({ type: 'full', bus: b, stop, n: left }); for (const p of L.queues[b.next]) p.skips = (p.skips || 0) + 1; }
        this.ops.onPass(L, b, b.next, left > 0);
        this.events.push({ type: 'pass', bus: b, stop });
        b.next++; target = L.stopS[b.next];
      }
      const stopping = (b.decided !== b.next || b.stopHere) && !(c?.gas && !lastStop);
      // תקלה או נהג מאחר: האוטובוס עומד
      if (this.ops.stalled(b)) { b.v = 0; return; }
      let v = Math.max(0.8, (L.profileFree || L.profile).get(b.s + 1.2)) * this.ops.speedK(L, b);
      if (stopping) v = Math.min(v, Math.sqrt(2 * DECEL * Math.max(0, target - b.s)) + 0.25);
      if (ahead && ahead.state !== 'done' && ahead.s - b.s < BUS.gap + 4) v = Math.min(v, Math.max(0, (ahead.s - b.s - BUS.gap) * 0.5));
      v = Math.min(v, this.clearAhead(b));
      if (c?.brake) v = 0;
      b.v += Math.max(-(c?.brake ? 3.2 : 2.5) * h, Math.min((c?.gas ? 1.6 : 1.2) * h, v - b.v));
      b.v = Math.max(0, Math.min(v, b.v + 0.0001));
      b.s += b.v * h;
      this.charge(L, b.type, b.v * h, 0);
      const braked = c?.brake && b.v < 0.05 && target - b.s < 15 && target - b.s >= -0.05;
      if (braked || (stopping && b.s >= target - 0.05)) {
        if (!braked) b.s = target; b.v = 0; b.state = 'dwell'; b.ph = 'open'; b.t = 0; b.dw = 0;
        b.ta = 0; b.tb = 0;
        this.events.push({ type: 'arrive', bus: b, stop: L.stops[b.next] });
        this.ops.onArrive(L, b, b.next);
      }
    } else if (b.state === 'dwell') {
      const k = b.next, last = k === L.stops.length - 1, stop = L.stops[k], ss = this.stopStats.get(stop.id);
      b.dw += h;
      const man = c?.manual;
      if (man) {        // הדלתות בידי הנהג: כל דלת לחוד
        const to = (v, open) => Math.max(0, Math.min(1, (v ?? b.door) + (open ? 1 : -1) * h / BUS.doorTime));
        b.dF = to(b.dF, c.front); b.dM = to(b.dM, c.mid || !!b.wc); b.door = Math.max(b.dF, b.dM);
        if (b.ph === 'open' || b.ph === 'close') b.ph = 'xchg';
      }
      if (b.ph === 'open') {
        b.door = Math.min(1, b.door + h / BUS.doorTime);
        if (b.door >= 1) b.ph = 'xchg';
      } else if (b.ph === 'xchg') {
        b.ta += h; b.tb += h;
        let busy = false;
        // קו מעגלי: בתחנה האחרונה האוטובוס ממשיך כנסיעה הבאה (או מחכה לה), ומי שעלה "מסביב" נשאר
        if (last && b.goOn === undefined) b.goOn = this.cyclic(L) && !L.retired && !L.off && !L.buses.some(o => o !== b && o.lay);
        const off = b.pax.findIndex(p => p.to === k || (last && !(p.wrap && b.goOn)));
        if (off >= 0 && man && b.dM < 1 && b.dF < 1) busy = true;       // יורדים רק כשדלת פתוחה
        else if (off >= 0) {
          busy = true;
          if (b.ta >= BUS.alightEvery) {
            b.ta = 0; const p = b.pax.splice(off, 1)[0];
            if (!p.role) { L.stats.alight++; ss.alight++; }       // פקח / מבקר: לא נוסע רגיל
            const ev = { type: 'alight', bus: b, p, stop }; this.events.push(ev);
            if (!p.role && !p.wrap && p.leg + 1 >= p.legs.length) this.ops.rate(p, L, b, k);
            if (p.role) { }
            else if (p.wrap) { p.wrap = false; p.legs[p.leg] = { L, from: 0, to: p.to }; this.joinQueue(p); }   // האוטובוס לא ממשיך: מחכים לבא
            else if (p.leg + 1 < p.legs.length) { const x = this.transfer(p, L, stop); if (x) { ev.xfer = x.to; ev.at = x.at; } }   // מעבר: התצוגה מראה אותו הולך לתחנה הבאה
          }
        }
        const qi = this.boarder(L, b, k);
        if (!last && !b.express && b.pax.length < b.cap && (!man || b.dF >= 1) && (qi >= 0 || this.sameRider(L, b, k, false) || this.altRider(L, k, stop, false))) {
          busy = true;
          if (b.tb >= BUS.boardEvery) {
            b.tb = 0; const p = (qi >= 0 ? L.queues[k].splice(qi, 1)[0] : null) || this.sameRider(L, b, k, true) || this.altRider(L, k, stop, true); p.tb = this.time; b.pax.push(p);
            p.wait = this.time - p.t0; p.load = b.pax.length / b.cap;
            if (!p.role) {
              L.stats.board++; L.stats.hBoard[hourOf(this.time)]++; ss.board++; L.stats.waitSum += this.time - p.t0; L.stats.waitN++;
              // מעבר בחינם (כמו "רב-קו": עד 90 דק') — משלמים רק בעלייה הראשונה. חלק מהנוסעים לא משלמים (ops.pays)
              if (!p.paid) { p.paid = true; if (this.ops.pays(L)) this.bank?.earn(FARE, L.id); else p.noTicket = true; } else L.stats.xferIn++;   // noTicket — לפקח (main.js)
            }
            this.ops.onLoad(b);
            this.events.push({ type: 'board', bus: b, p, stop });
          }
        }
        // מי שרץ לאוטובוס (מעבר, ומגיע תוך כמה שניות) — האוטובוס מחכה לו, עד דקה בתחנה
        if (!last && b.dw < 60 && this.pending.some(x => x.run && x.at - this.time < 12 && x.p.legs[x.p.leg]?.L === L && x.p.legs[x.p.leg].from === k)) busy = true;
        // הסדרן מחזיק את האוטובוס בתחנה
        if (b.hold > this.time) busy = true;
        // מחכים שכל מי שהולך לדלת (או יוצא ממנה) יסיים, כדי שאף אחד לא יישאר באמצע הכביש
        if ((b.walking || 0) > 0 && b.dw < 90) busy = true;
        if (b.wc && b.dw < 240) busy = true;
        if (!busy && !man && last && b.goOn && off < 0) {
          // קו מעגלי במסוף: כולם ירדו. יוצאים לנסיעה הבאה אם הגיע הזמן (או קצת לפני), ואם לא — מחכים עם דלתות פתוחות.
          // אוטובוס של הקו שמתקרב מאחור — יוצאים מיד, כדי לא לחסום אותו
          const W = Math.min(L.def.headway * 30, 300), behind = L.buses.some(o => o !== b && o.state === 'drive' && o.next === k && L.stopS[k] - o.s < 70) || this.lines.some(M => M.buses.some(o => o.blockBy === b));
          if (L.retired || L.off) { b.goOn = false; b.lay = false; return; }   // הקו נסגר: מי שעלה "מסביב" יורד, והאוטובוס נגמר
          else if (this.time >= L.nextDispatch - W || behind) { this.turnaround(L, b); return; }
          else { b.lay = true; return; }
        }
        if (man) {
          // הנהג סוגר את שתי הדלתות — נוסעים. גז עם דלת פתוחה — אזהרה, לא זזים
          if (b.dF <= 0 && b.dM <= 0) { b.door = 0; b.ph = 'close'; c.manual = false; }
          else if (c.gas) c.warn?.('סגרו את הדלתות לפני הנסיעה');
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
            if (L.def.fleet != null) this.current(L).returning.push(this.time + dead + LAYOVER);
            this.charge(L, b.type, L.poly.length, dead + LAYOVER, true);
            this.events.push({ type: 'done', bus: b });
            this.park(L, b);
          }
          else { b.state = 'drive'; b.next++; b.goOn = undefined; this.events.push({ type: 'depart', bus: b, stop }); }
          if (c) c.manual = false;
          b.dF = b.dM = undefined;
        }
      }
    } else if (b.state === 'done') {
      if (b.park) { this.parking(b, h); return; }
      b.t += h; b.fade = Math.max(0, 1 - b.t / 4);
      if (b.t > 4) b.state = 'gone';
    }
  }

  // ---------- חניה במסוף (PARK). בלי רשת רחובות, בקו שנערך או כשכל המקומות תפוסים — האוטובוס נעלם כמו קודם
  park(L, b) {
    if (L.retired || !this.graph) return;
    const P = this.layPath(L); if (!P) return;
    const z = L.stops[L.stops.length - 1], bay = this.bays.get(z.id) || [];
    this.bays.set(z.id, bay);
    const taken = o => o && o !== b && o.park && !o.park.leave && o.state === 'done' && this.lines.includes(o.line);
    let k = 0; while (taken(bay[k])) k++;
    const s1 = P.spots[k]; if (s1 == null) return;
    bay[k] = b;
    const nx = this.nextTrip(L);
    b.park = { poly: P.poly, s: P.s0, s1, k, side: 0, t0: this.time, next: nx.L, at: nx.at, until: nx.until, depot: nx.depot, home: L.stops[0], lane: false };
  }
  // הנסיעה הבאה: הכיוון החוזר של הקו (אותו מספר, מתחיל עד 150 מ' מהמסוף) — היציאה הבאה שלו שעוד לא "תפוסה";
  // אחרת אותו קו מהתחנה הראשונה (נוסע ריק, אחרי הפסקה קצרה). הקו לא פועל עכשיו — סיים לעבוד (L: null), ונוסע מהמסוף
  // אחרי 10 דק'; הנסיעה רחוקה משעתיים — נוסע לחניון (depot)
  nextTrip(L) {
    const z = L.stops[L.stops.length - 1];
    const K = this.lines.find(M => M !== L && !M.retired && M.def.number === L.def.number && M.stops[0] && Math.hypot(M.stops[0].x - z.x, M.stops[0].y - z.y) < 150);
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
  // הדרך לחניה: 25 המ' האחרונים של המסלול, ואחריהם הרחוב שממשיך הכי ישר מהתחנה האחרונה (בנתיב הימני)
  layPath(L) {
    if (L._lay !== undefined) return L._lay;
    const g = this.graph, z = L.stops[L.stops.length - 1], [a, b0] = g.edge(z.e), c = [g.stopPoint(z), g.xy(b0)];
    let prev = a, cur = b0, len = g.len(a, b0) * (1 - z.t);
    while (len < PARK.ext) {
      const [px, py] = g.xy(prev), [cx, cy] = g.xy(cur), h0 = Math.atan2(cy - py, cx - px);
      let nx = -1, bd = 2.2;
      for (const [w] of g.out[cur]) { if (w === prev) continue; const [wx, wy] = g.xy(w); let da = Math.abs(Math.atan2(wy - cy, wx - cx) - h0); if (da > Math.PI) da = 2 * Math.PI - da; if (da < bd) { bd = da; nx = w; } }
      if (nx < 0) break;
      len += g.len(cur, nx); prev = cur; cur = nx; c.push(g.xy(cur));
    }
    const lane = offsetRight(dedupe(c), LANE_OFFSET), Pm = L.poly, t0 = Math.max(0, Pm.length - PARK.tail);
    const head = [Pm.at(t0, [0, 0])]; for (let i = 0; i < Pm.pts.length; i++) if (Pm.cum[i] > t0 && Pm.cum[i] < Pm.length - 0.05) head.push(Pm.pts[i]);
    head.push(lane[0]);
    const pre = new Polyline(dedupe(head)), poly = new Polyline(dedupe([...head, ...lane.slice(1)])), s0 = pre.length;
    // מקומות החניה: רק בקטע ישר (האוטובוס כולו), ולא במקום שהדרך חוזרת אליו (כיכר, סיבוב סביב בלוק)
    const dirAt = x => { const a = atExt(poly, x - 1), c = atExt(poly, x + 1); return Math.atan2(c[1] - a[1], c[0] - a[0]); };
    const straight = x => { const h = dirAt(x - 6); return [x - 12, x - 3, x + 1].every(y => { let d = Math.abs(dirAt(y) - h); if (d > Math.PI) d = 2 * Math.PI - d; return d < 0.3; }); };
    const alone = x => { const c = atExt(poly, x - 5); for (let y = 0; y < poly.length; y += 3) if (Math.abs(y - (x - 5)) > 25) { const q = poly.at(y, [0, 0]); if (Math.hypot(q[0] - c[0], q[1] - c[1]) < 12) return false; } return true; };
    const spots = [];
    for (let x = s0 + PARK.first; x < poly.length - 30 && spots.length < PARK.n; x += 4) if (straight(x) && alone(x)) { spots.push(x); x += PARK.step - 4; }
    // אין מקום רחוק — מקום אחד קרוב יותר, מיד אחרי התחנה (רחוב קצר לפני כיכר)
    for (let x = s0 + PARK.ramp; !spots.length && x < s0 + PARK.first; x += 2) if (straight(x) && alone(x)) spots.push(x);
    return (L._lay = lane.length < 2 || !spots.length ? null : { poly, s0, spots });
  }
  // נסיעה למקום החניה ועמידה בצד; כשמגיע הזמן — חוזר לנתיב, נוסע ברחוב ונעלם בסופו
  parking(b, h) {
    const P = b.park;
    // הזמן עבר: חונה — יוצא; עוד בדרך למקום ולא התחיל לפנות לצד — ממשיך בנתיב; באמצע הכניסה לצד — קודם נעמד
    if (!P.leave && this.time >= P.until) {
      if (parkSide(P, P.s - 1.8) === 0) { P.leave = true; P.lane = true; }
      else if (P.s >= P.s1 - 0.05) P.leave = true;
    }
    // יוצא מהחניה: חוזר לנתיב רק כשאין אוטובוס לידו או מאחוריו בנתיב
    if (P.leave && !P.lane && P.s < P.s1 + 1 && this.laneBusy(b)) { b.v = 0; return; }
    const goal = P.leave ? P.poly.length : P.s1;
    let v = Math.min(P.leave ? 9 : 5, Math.sqrt(2 * DECEL * Math.max(0, goal - P.s)) + (P.leave ? 2 : 0.05));
    if (P.side < 2 || P.leave) v = Math.min(v, this.clearAhead(b));
    b.v += Math.max(-2.5 * h, Math.min(1.2 * h, v - b.v)); b.v = Math.max(0, b.v);
    P.s = Math.min(goal, P.s + b.v * h);
    P.side = Math.min(parkSide(P, P.s - 1.8), parkSide(P, P.s - 7.75));      // כמה האוטובוס כולו מחוץ לנתיב
    if (P.leave && P.s >= P.poly.length - 0.5) { b.park = null; b.state = 'gone'; }
  }
  // הדרך פנויה? המהירות המותרת לפי האוטובוס שלפניו בדרך (כל קו, גם האוטובוס של הנהג, וגם מי שחוצה בצומת).
  // בלימה נוחה (2 מ'/שנ²) עד GAP מ' מהאחורי שלו. שניים שמחכים זה לזה — הוותיק (id קטן) נוסע
  clearAhead(b) {
    const me = this.poseOf(b); let cap = Infinity, by = null;
    for (const M of this.lines) for (const o of M.buses) {
      if (o === b || o.state === 'gone' || (o.state === 'done' && (!o.park || o.park.side > 2.4))) continue;     // חונה בצד — לא בדרך
      const q = this.poseOf(o), cos = me.hx * q.hx + me.hy * q.hy;
      if (cos < -0.3 || (o.blockBy === b && b.id < o.id)) continue;           // ממול (בנתיב השני) — לא מפריע
      let gap = Infinity;
      for (let j = 0; j < 3; j++) {
        const dx = q.x[j] - me.x[2], dy = q.y[j] - me.y[2], al = dx * me.hx + dy * me.hy, lat = Math.abs(dx * me.hy - dy * me.hx);
        if (al > -1 && al < FOLLOW.look && lat < FOLLOW.lat) gap = Math.min(gap, al);
      }
      // האוטובוס של הנהג: לא נכנסים בו גם כשהוא לצידנו או נכנס לפנינו מהצד (בצומת)
      if (o.ctl) { const dx = q.x[1] - me.x[1], dy = q.y[1] - me.y[1], al = dx * me.hx + dy * me.hy; if (al > -6 && al < 14 && Math.abs(dx * me.hy - dy * me.hx) < 2.8) gap = Math.min(gap, 0); }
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
      if (o === b || o.blockBy === b || o.state === 'gone' || (o.state === 'done' && (!o.park || o.park.side > 1.5))) continue;
      const q = this.poseOf(o); if (me.hx * q.hx + me.hy * q.hy < 0.3) continue;
      const dx = q.x[1] - lx, dy = q.y[1] - ly, al = dx * me.hx + dy * me.hy;
      if (al > -25 && al < 12 && Math.abs(dx * me.hy - dy * me.hx) < FOLLOW.lat) return true;
    }
    return false;
  }
  // יש אוטובוס (של כל קו) במקום שבו האוטובוס החדש יופיע, בתחנה הראשונה
  spawnBlocked(L) {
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
    this._pc.set(b, p);
    return p;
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
  // קווים מקבילים: מי שמחכה לקו אחר, והאוטובוס הזה מגיע ישר לאותה תחנת ירידה — עולה גם הוא (לא מחכים דווקא לקו "שלהם").
  // take=false: רק בודקים אם יש כזה
  altRider(L, k, stop, take) {
    for (const M of this.lines) {
      if (M === L || M.retired) continue;
      for (let j = 0; j < M.stops.length - 1; j++) {
        if (M.stops[j] !== stop) continue;
        const Q = M.queues[j];
        for (let i = 0; i < Q.length; i++) {
          const p = Q[i], dest = M.stops[p.to];
          let t = -1; for (let x = k + 1; x < L.stops.length; x++) if (L.stops[x] === dest) { t = x; break; }
          if (t < 0) continue;
          if (!take) return true;
          Q.splice(i, 1);
          p.legs[p.leg] = { L, from: k, to: t }; p.line = L; p.from = k; p.to = t;
          return p;
        }
      }
    }
    return null;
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
    L.stats.km += m / 1000; L.stats.hours += sec / 3600;
    if (!this.bank || L.def.fleet == null) return;
    if (m) this.bank.spend('km', m / 1000 * T.km, L.id);
    if (m && !dead) this.bank.subsidize(m / 1000, L.id);
    if (sec) this.bank.spend('drivers', sec / 3600 * T.hour, L.id);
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
  if (P.lane) return 0;
  return PARK.side * (P.leave ? 1 - smooth((x - P.s1 + 1.8) / PARK.ramp) : smooth((x - (P.s1 - 8 - PARK.ramp)) / PARK.ramp));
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
