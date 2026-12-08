// הנהגים בעיני מי שמקיש על אוטובוס (main.js): שם בדוי לכל נהג בסידור, והיום של הרכב — הנסיעה עכשיו, הנסיעות הבאות שלו,
// מי נוהג, ומתי ואיפה הוא מתחלף. הכל מהסידור (sched.js); אוטובוס בלי סידור — רק מה שידוע, בלי להמציא.
// השם: שם פרטי נפוץ ואות ראשונה של שם משפחה, קבוע לפי המספר של הנהג בסידור (לא אדם אמיתי)
import { clock } from './sched.js';

const FIRST = ['דני', 'מיכל', 'יוסי', 'רונית', 'אבי', 'שירה', 'משה', 'נועה', 'איתי', 'יעל', 'חיים', 'אורית', 'עומר', 'מאיה', 'אלי', 'דנה',
  'רוני', 'ליאת', 'שמעון', 'הילה', 'סמיר', 'רנא', 'מוחמד', 'סלים', 'דוד', 'אילנה', 'יגאל', 'סיגל', 'ניר', 'טלי', 'בוריס', 'אולגה',
  'גלית', 'עמית', 'מורן', 'אחמד', 'חנה', 'ציון', 'אסתר', 'יעקב', 'שרון', 'אריאל', 'לימור', 'קובי', 'ענבל', 'מרדכי', 'נטלי', 'פאדי'];
const INIT = 'אבגדהוזחטיכלמנסעפצקרשת';
const mix = n => { let x = (n | 0) + 0x9e3779b9; x = Math.imul(x ^ (x >>> 16), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35); return (x ^ (x >>> 16)) >>> 0; };
export const hashN = mix;

export function driverName(d) {
  if (!d) return '';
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
  const done = b.park && !b.park.next && !D.next.length && !b.homePark;
  let who = `🧑‍✈️ ${esc(driverName(D.drv))}`;
  if (done) who += ' · סיים לעבוד';
  else if (D.swap) who += ` · מתחלף ב-${clock(D.swap.at)} ב${esc(D.swap.stop.name)} עם ${esc(driverName(D.swap.to))}`;
  else if (D.off?.other) who += ` · ב-${clock(D.off.at)} עובר לרכב אחר`;
  else if (D.off) who += D.off.at <= now ? ' · סיים לעבוד' : ` · מסיים את המשמרת ב-${clock(D.off.at)}`;
  rows.push(`<span class="op">${who}</span>`);
  return rows.join('');
}

