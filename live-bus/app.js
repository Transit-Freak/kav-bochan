/* האוטובוס הבא — בזמן אמת.
   שיבוץ הרכבים מראש (כל החברות, עד שעתיים קדימה): השרת של הקו הבוחן api.kavbochan.app (unreleased/live-bus/server),
   ששואל את SIRI של משרד התחבורה על תחנת המוצא של הקו ושומר כל תשובה כמה דקות. השאר בדפדפן, בלי מפתחות:
   - Open Bus Stride (הסדנא לידע ציבורי): השרת החדש d2uqtzxw09mygh.cloudfront.net (איחור ~3 דק'),
     ואם הוא נופל — open-bus-stride-api.hasadna.org.il (איחור ~15 דק'). התשובות שמורות ב-CDN רבע שעה,
     ולכן כל בקשה מקבלת פרמטר חד-פעמי (_).
   - פרטי הרכב: fleet/data/fleet.json ו-fleet-official.json של צי הרכבים, ו-gov-details-N.json למושבים
     של רכבים שאינם במאגר "ציי רכב אוטובוסים" (רכבי קבלן).
   "יספיק?" — הערכה: כמה זמן לוקח בדרך כלל מהנקודה שבה האוטובוס נמצא עד סוף הנסיעה (לפי עד שש נסיעות
   שהסתיימו ביומיים האחרונים באותו קו ובאותו כיוון, הכי קרובות לשעה הנוכחית), מול שעת היציאה של הנסיעה
   הבאה שלו. */
'use strict';

const BASES = [
  { url: 'https://d2uqtzxw09mygh.cloudfront.net', name: 'Open Bus — השרת המהיר', lag: 3 },
  { url: 'https://open-bus-stride-api.hasadna.org.il', name: 'Open Bus — השרת הראשי (איטי יותר)', lag: 15 },
];
let BI = 0, BI_SINCE = 0;
const DEBUG = /debug/.test(location.search);
const MIN = 60000, HOUR = 3600000;
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = ms => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');
const hm = ms => new Date(ms).toLocaleTimeString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hour12: false });
const ilDay = ms => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const ilDate = (dd = 0) => ilDay(Date.now() + dd * 864e5);
const median = a => { const b = a.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); if (!b.length) return null; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const norm = p => String(p || '').replace(/\D/g, '').replace(/^0+/, '');
const T = s => Date.parse(s);
const chunks = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
const km = m => (m / 1000).toLocaleString('he-IL', { maximumFractionDigits: m < 10000 ? 1 : 0 });

class ApiErr extends Error {}

// ההגדרות מהאזור האישי (account/panels/live-bus.js, דרך my-place.js) — מצב הפתיחה בלבד
const TP = (() => { try { return window.KBToolPrefs ? KBToolPrefs('live-bus') : {}; } catch (e) { return {}; } })();
const MYCS = (() => { try { return TP.myc !== 'none' && window.KBMyCities ? KBMyCities('live-bus') : []; } catch (e) { return []; } })();

// רק דן בדרום (31) ודן באר שבע (32): רק הן משדרות מראש איזה רכב ייסע בכל נסיעה, וזה מה שהדף מוסיף על
// כל אפליקציה אחרת (שלמה 23.11). קווים, תחנות ורכבים של חברות אחרות — הודעה קצרה במקום תוצאות
// כל החברות (עד שהיה השרת — רק דן בדרום ודן באר שבע, שמשדרות את השיבוץ ל-Open Bus)
const ours = () => true;
const ONLY = '';

/* ---------- לוח הזמנים מהעותק היומי שלנו (gtfs/<יום>/) ----------
   כל שאלה על GTFS (קווים, נסיעות, תחנות) נענית קודם מהקבצים שנבנים כל ערב מה-GTFS של משרד התחבורה
   (tools/live_bus_gtfs.py), להיום ולמחר. השרת של Open Bus מקבל את הלוח של היום רק אחרי כמה שעות (18.12:
   "לפי קו או תחנה הפסיק לעבוד"). כשקובץ חסר, או ששואלים על משהו שאין בו — null, והשאלה עוברת ל-Open Bus כמו קודם. */
const LG = { day: {}, l: {}, s: {} };
async function gzGet(u) {
  const r = await fetch(u, { cache: 'no-cache' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b && window.DecompressionStream) return await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  return JSON.parse(new TextDecoder().decode(b));
}
const lgBase = () => 'gtfs/';
function lgDay(d) {
  if (!(d in LG.day)) LG.day[d] = gzGet(`${lgBase()}${d}/routes.json.gz`).then(j => {
    if (!j || j.d !== d) return null;
    const by = {}, sh = {};
    for (const R of j.r) { by[R[0]] = R; (sh[R[2]] = sh[R[2]] || []).push(R); }
    return { d, t0: j.t0, ag: j.ag, by, sh };
  }).catch(() => null);
  return LG.day[d];
}
const lgPart = (kind, d, i) => { const k = d + '/' + i; if (!(k in LG[kind])) LG[kind][k] = gzGet(`${lgBase()}${d}/${kind}/${i}.json.gz`); return LG[kind][k]; };
const dayAdd = (d, n) => ilDay(Date.parse(d + 'T12:00:00Z') + n * 864e5);
// הימים בטווח שיש להם קובץ. נסיעות של אתמול שנמשכות אחרי חצות שמורות בקובץ של היום, לכן "אתמול" נענה מהיום
async function lgDays(from, to) {
  const out = [];
  for (let d = dayAdd(from, -0), n = 0; d <= to && n < 4; d = dayAdd(d, 1), n++) {
    const D = (await lgDay(d)) || (d < ilDate(0) ? await lgDay(dayAdd(d, 1)) : null);
    if (D && !out.includes(D)) out.push(D);
  }
  return out;
}
const lgRoute = (R, D, date) => ({ id: R[0], date: date || D.d, line_ref: R[0], operator_ref: R[1], route_short_name: R[2], route_long_name: R[3], route_mkt: R[4], route_direction: R[5], route_alternative: R[6], agency_name: D.ag[String(R[1])] || '', route_type: R[7] });
const lgPre = (o, pre) => { const x = {}; for (const [k, v] of Object.entries(o)) x[pre + k] = v; return x; };
const svcDate = (D, dep) => dep < 0 ? dayAdd(D.d, -1) : D.d;
const rideId = (D, ref, tid, dep) => `L|${D.d}|${ref}|${tid}|${dep}`;
function lgRide(D, R, L, t) {
  const dep = D.t0 + t[1] * 1000, off = L.o[t[3]];
  return Object.assign({ id: rideId(D, R[0], t[0], t[1]), gtfs_route_id: R[0], journey_ref: String(t[0]), start_time: iso(dep), end_time: iso(dep + off[off.length - 1] * 1000) },
    lgPre(lgRoute(R, D, svcDate(D, t[1])), 'gtfs_route__'));
}
async function localGtfs(path, q) {
  const inR = (t, a, b) => (!a || t >= T(a)) && (!b || t <= T(b));
  if (path === '/gtfs_routes/list') {
    const days = await lgDays(q.date_from, q.date_to);
    if (!days.length) return null;
    const out = [];
    for (const D of days) {
      const list = q.route_short_name != null ? (D.sh[q.route_short_name] || []) : String(q.line_refs || '').split(',').map(r => D.by[r]).filter(Boolean);
      for (const R of list) out.push(lgRoute(R, D));
    }
    return out;
  }
  if (path === '/gtfs_rides/list') {
    const days = await lgDays(q.gtfs_route__date_from, q.gtfs_route__date_to);
    if (!days.length) return null;
    const refs = String(q.gtfs_route__line_refs || '').split(',').filter(Boolean), out = [], seen = new Set();
    for (const D of days) for (const ref of refs) {
      const R = D.by[ref]; if (!R) continue;
      const L = (await lgPart('l', D.d, +ref % 64))[ref]; if (!L) continue;
      for (const t of L.t) {
        const sd = svcDate(D, t[1]), dep = D.t0 + t[1] * 1000, k = ref + '|' + t[0] + '|' + dep;
        if (sd < q.gtfs_route__date_from || sd > q.gtfs_route__date_to || !inR(dep, q.start_time_from, q.start_time_to) || seen.has(k)) continue;
        seen.add(k); out.push(lgRide(D, R, L, t));
      }
    }
    return out;
  }
  if (path === '/gtfs_stops/list') {
    const D = await lgDay(q.date_from || ilDate(0)), code = String(q.code || '');
    if (!D || !/^\d+$/.test(code)) return null;
    const S = (await lgPart('s', D.d, +code % 256))[code];
    return S ? [{ id: 'S' + code, date: D.d, code: +code, lat: S.la, lon: S.lo, name: S.n, city: S.c }] : null;
  }
  if (path === '/gtfs_ride_stops/list' && q.gtfs_ride_ids) {
    const ids = String(q.gtfs_ride_ids).split(',');
    if (!ids.every(x => x.startsWith('L|'))) return null;
    const out = [];
    for (const id of ids) {
      const [, d, ref, tid, dep] = id.split('|'), D = await lgDay(d), R = D && D.by[ref];
      if (!R) return null;
      const L = (await lgPart('l', d, +ref % 64))[ref], t = L && L.t.find(x => String(x[0]) === tid && String(x[1]) === dep);
      if (!t) return null;
      const ride = lgRide(D, R, L, t), codes = L.p[t[2]], dist = L.d[t[2]], off = L.o[t[3]];
      codes.forEach((c, i) => {
        const at = D.t0 + (t[1] + off[i]) * 1000;
        if (!inR(at, q.arrival_time_from, q.arrival_time_to)) return;
        out.push(Object.assign({ gtfs_stop_id: 'S' + c, gtfs_ride_id: id, arrival_time: iso(at), departure_time: iso(at), stop_sequence: i + 1, shape_dist_traveled: dist[i],
          gtfs_stop__code: c, gtfs_ride__journey_ref: ride.journey_ref, gtfs_ride__start_time: ride.start_time, gtfs_ride__end_time: ride.end_time }, lgPre(lgRoute(R, D, ride.gtfs_route__date), 'gtfs_route__')));
      });
    }
    return out;
  }
  if (path === '/gtfs_ride_stops/list' && q.gtfs_stop_ids) {
    const ids = String(q.gtfs_stop_ids).split(',');
    if (!ids.every(x => /^S\d+$/.test(x))) return null;
    const a = T(q.arrival_time_from), b = T(q.arrival_time_to);
    const days = await lgDays(ilDay(a), ilDay(b));
    if (!days.length) return null;
    const out = [], seen = new Set();
    for (const D of days) for (const sid of ids) {
      const code = sid.slice(1), S = (await lgPart('s', D.d, +code % 256))[code];
      if (!S) continue;
      for (const [ref, tid, dep, arr, sdist] of S.x) {
        const at = D.t0 + arr * 1000, R = D.by[ref], k = ref + '|' + tid + '|' + dep + '|' + sid;
        if (!R || at < a || at > b || seen.has(k)) continue;
        seen.add(k);
        const st = D.t0 + dep * 1000;
        out.push(Object.assign({ gtfs_stop_id: sid, gtfs_ride_id: rideId(D, ref, tid, dep), arrival_time: iso(at), departure_time: iso(at), shape_dist_traveled: sdist,
          gtfs_stop__code: +code, gtfs_stop__name: S.n, gtfs_stop__city: S.c, gtfs_ride__journey_ref: String(tid), gtfs_ride__start_time: iso(st) }, lgPre(lgRoute(R, D, svcDate(D, dep)), 'gtfs_route__')));
      }
    }
    return out;
  }
  return null;
}

async function api(path, params, timeout = 35000) {
  if (path.startsWith('/gtfs_')) {
    try { const j = await localGtfs(path, params || {}); if (j) { if (DEBUG) console.warn('local', path, j.length); return j; } } catch (e) { /* Open Bus */ }
  }
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) if (v != null && v !== '') qs.set(k, v);
  qs.set('_', Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  // אחרי עשר דקות על השרת הגיבוי — מנסים שוב את המהיר
  if (BI > 0 && Date.now() - BI_SINCE > 10 * MIN) { BI = 0; showSrc(); }
  for (let tries = 0; tries < 2; tries++) {
    const bi = BI, b = BASES[bi];
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), timeout);
    try {
      const t0 = performance.now();
      const r = await fetch(b.url + path + '?' + qs, { signal: ctl.signal });
      clearTimeout(tm);
      if (DEBUG) console.warn('api', path, Math.round(performance.now() - t0) + 'ms', qs.toString().slice(0, 160));
      if (r.ok) {
        const j = await r.json();
        // השרת המהיר הוא עותק שלפעמים עוד לא קיבל את הלוח של היום — תשובה ריקה של GTFS נבדקת שוב בשרת הראשי
        if (bi === 0 && Array.isArray(j) && !j.length && path.startsWith('/gtfs_')) {
          try { const r2 = await fetch(BASES[1].url + path + '?' + qs); if (r2.ok) return await r2.json(); } catch (e2) { /* נשארים עם הריקה */ }
        }
        return j;
      }
      if (r.status >= 400 && r.status < 500) {
        const j = await r.json().catch(() => null);
        throw new ApiErr((j && j.detail && (typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail))) || 'HTTP ' + r.status);
      }
      throw new Error('HTTP ' + r.status);
    } catch (e) {
      clearTimeout(tm);
      if (e instanceof ApiErr) throw e;
      if (bi < BASES.length - 1 && tries === 0) { if (BI === bi) { BI = bi + 1; BI_SINCE = Date.now(); showSrc(); } continue; }
      throw e;
    }
  }
}

/* ---------- שיבוץ מראש — השרת של הקו הבוחן ----------
   /arrivals/<קוד תחנה>?minutes=120: הנסיעות שיגיעו לתחנה בשעתיים הקרובות, לכל אחת הרכבים שהחברה שיבצה (vehicles —
   לפעמים יותר מאחד). לכל תשובה — שתי דקות בדפדפן, והשרת עצמו שומר חמש. */
const LIVE = 'https://api.kavbochan.app';
const ARR = {};
function arrivals(code, minutes = 120) {
  const k = code + '|' + minutes, c = ARR[k];
  if (c && Date.now() - c.at < 2 * MIN) return c.p;
  const p = (async () => {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetch(`${LIVE}/arrivals/${encodeURIComponent(code)}?minutes=${minutes}`, { signal: ctl.signal });
      return r.ok ? await r.json() : null;
    } catch (e) { return null; } finally { clearTimeout(tm); }
  })();
  ARR[k] = { at: Date.now(), p };
  p.then(j => { if (!j && ARR[k]) ARR[k].at = 0; });
  return p;
}
// נסיעה מהשרת בצורה של נסיעת SIRI, כדי שכל השאר (יספיק? פרטי הרכב) יעבוד כרגיל
// מספר רכב שלא יכול להיות אמיתי (99999, 0000000, קצר מדי) — החברה דיווחה מספר זמני
const bogus = p => { const d = String(p || '').replace(/\D/g, ''); return d.length < 5 || /^(\d)\1+$/.test(d); };
const gzRide = x => { const all = x.vehicles || [], ok = all.filter(v => !bogus(v));
  return { id: 'gz' + x.journey, gz: true, journey_ref: x.journey, vehicle_ref: ok[0] || null, vehicles: ok, bad: ok.length ? null : all[0] || null,
  scheduled_start_time: x.departure, siri_route__line_ref: x.route_id, siri_route__operator_ref: x.agency_id }; };
const sameRide = (a, b) => !!a && !!b && (a.id === b.id || (String(a.siri_route__line_ref) === String(b.siri_route__line_ref) && T(a.scheduled_start_time) === T(b.scheduled_start_time)));
// תחנת המוצא של כל מסלול (line_ref -> קוד תחנה), מנסיעה אחת שלו היום
const ORIG = {}, LAST = {};
async function originCodes(refs) {
  const need = [...new Set(refs.map(String))].filter(r => !(r in ORIG));
  if (need.length) {
    try {
      let cut = false;
      const rides = (await Promise.all(chunks(need, 8).map(part => api('/gtfs_rides/list', { gtfs_route__line_refs: part.join(','), gtfs_route__date_from: ilDate(0), gtfs_route__date_to: ilDate(0), limit: 3000 }).then(x => { if ((x || []).length >= 3000) cut = true; return x; })))).flat();
      const one = {};
      for (const r of rides) if (!one[r.gtfs_route__line_ref]) one[r.gtfs_route__line_ref] = r.id;
      const ids = Object.values(one);
      const st = ids.length ? (await Promise.all(chunks(ids, 20).map(part => api('/gtfs_ride_stops/list', { gtfs_ride_ids: part.join(','), arrival_time_from: iso(Date.now() - 30 * HOUR), arrival_time_to: iso(Date.now() + 30 * HOUR), limit: 5000 })))).flat() : [];
      const first = {}, last = {};
      for (const x of st) {
        if (!first[x.gtfs_ride_id] || x.stop_sequence < first[x.gtfs_ride_id].stop_sequence) first[x.gtfs_ride_id] = x;
        if (!last[x.gtfs_ride_id] || x.stop_sequence > last[x.gtfs_ride_id].stop_sequence) last[x.gtfs_ride_id] = x;
      }
      for (const [ref, id] of Object.entries(one)) { if (first[id]) ORIG[ref] = String(first[id].gtfs_stop__code); if (last[id]) LAST[ref] = String(last[id].gtfs_stop__code); }
      // קו שלא נמצא בתשובה מלאה — אין לו נסיעות היום. תשובה שנחתכה במגבלה — ננסה שוב בפעם הבאה
      if (!cut) for (const r of need) if (!(r in ORIG)) ORIG[r] = null;
    } catch (e) { /* בפעם הבאה */ }
  }
  return refs.map(r => ORIG[String(r)] || null);
}
// הנסיעות של המסלולים האלה שיוצאות בשעתיים הקרובות, עם הרכבים המשובצים
// מתי הנסיעה הנוכחית של כל רכב תגיע לתחנה האחרונה, לפי משרד התחבורה (SIRI): שואלים על התחנה האחרונה של המסלול
async function motEnds(states) {
  const busy = states.filter(st => st && st.cur && !finished(st.cur, st.loc));
  if (!busy.length) return;
  const refs = [...new Set(busy.map(st => String(st.cur.siri_route__line_ref)))];
  await originCodes(refs);
  const codes = [...new Set(refs.map(r => LAST[r]).filter(Boolean))];
  const res = {};
  await Promise.all(codes.map(async c => { res[c] = await arrivals(c).catch(() => null); }));
  const now = Date.now();
  for (const st of busy) {
    const ref = String(st.cur.siri_route__line_ref), j = res[LAST[ref]];
    if (!j || !j.trips) continue;
    const x = j.trips.find(t => String(t.route_id) === ref && T(t.departure) === T(st.cur.scheduled_start_time));
    const a = x && T(x.arrival);
    if (a && a > now - 5 * MIN) st.motEnd = a;
  }
}
// CHK: לכל מסלול — 'ok' אם בדקנו את השיבוץ מראש, 'fail' אם הבדיקה לא הצליחה (אז "לא נטען" ולא "אין מידע")
const CHK = {};
async function plannedTrips(refs) {
  const oc = await originCodes(refs);
  const codes = [...new Set(oc.filter(Boolean))];
  const set = new Set(refs.map(String)), out = [], got = {};
  const res = await Promise.all(codes.map(c => arrivals(c)));
  codes.forEach((c, i) => { got[c] = !!res[i]; });
  refs.forEach((r, i) => { const c = oc[i], k = String(r); CHK[k] = c ? (got[c] ? 'ok' : 'fail') : (ORIG[k] === null ? 'ok' : 'fail'); });
  for (const j of res) if (j && j.trips) for (const x of j.trips) if (set.has(String(x.route_id))) out.push(x);
  return out;
}

/* ---------- גיל הנתונים ---------- */
let SNAP = null; // זמן התמונה האחרונה שנטענה (ms)
async function loadSnap() {
  try {
    for (let k = 0; k < 2; k++) {
      const r = await api('/siri_snapshots/list', { limit: 6, order_by: 'id desc' }, 15000);
      const s = (r || []).find(x => x.etl_status === 'loaded') || (r || [])[0];
      if (s) { const [y, mo, d, h, mi] = s.snapshot_id.split('/').map(Number); SNAP = Date.UTC(y, mo - 1, d, h, mi); }
      // השרת המהיר הוא עותק, ולפעמים הוא נתקע (23.12: שש שעות על 11:57) — עוברים לשרת הראשי
      if (BI !== 0 || !SNAP || Date.now() - SNAP < 20 * MIN) break;
      BI = 1; BI_SINCE = Date.now(); showSrc();
    }
  } catch (e) { /* לא קריטי */ }
  showAge();
}
function showAge() {
  const el = $('#age');
  if (BUSY || !SNAP) { el.innerHTML = `${DOTS}${SNAP ? 'מתעדכן…' : 'טוען…'}`; el.classList.add('busy'); return; }
  el.classList.remove('busy');
  const ago = Math.max(0, Math.round((Date.now() - SNAP) / MIN));
  el.innerHTML = `<span class="live${ago > 12 ? ' old' : ''}"></span>${ago <= 5 ? 'חי' : 'מעודכן'} · ${hm(SNAP)}${ago ? ` · לפני ${ago} דק׳` : ''}${BI > 0 ? ' · שרת גיבוי' : ''}`;
  el.title = 'השעה של תמונת המצב האחרונה מ-Open Bus';
  showSrc();
}
function showSrc() {
  const b = BASES[BI];
  $('#src').textContent = `שרת הנתונים כרגע: ${b.name} · ${b.url.replace('https://', '')}` + (SNAP ? ` · תמונת מצב אחרונה ${hm(SNAP)}` : '');
}
const freshCut = () => (SNAP || Date.now() - 3 * MIN) - 6 * MIN;

/* ---------- האינדקס הקטן ----------
   live-bus/index.json נבנה בכל פריסה (tools/live_bus_index.py) ומחזיק רק מה שהדף צריך מצי הרכבים, מהקו בזמן
   ומהנסועה של משרד התחבורה — כ-260KB מכווץ, במקום כ-1.5MB של fleet.json, fleet-official.json ו-lines.json
   (ועוד gov-details-N.json). כשאין אינדקס, או שחסר בו חלק — אותו חלק נטען מהקבצים הגדולים, כמו קודם. */
let idxP = null;
function loadIndex() {
  if (!idxP) idxP = (async () => {
    const urls = ['index.json'];
    if (!/kavbochan\.app$/.test(location.hostname)) urls.push('https://kavbochan.app/live-bus/index.json');
    for (const u of urls) {
      try { const r = await fetch(u, { cache: 'no-cache' }); if (r.ok) { const j = await r.json(); if (j && j.v === 1) return j; } } catch (e) { /* הבא */ }
    }
    return null;
  })();
  return idxP;
}

/* ---------- צי הרכבים ---------- */
const TNAMES = { 'צבורי עירוני': 'אוטובוס עירוני', 'צבורי בין-עירוני': 'אוטובוס בין-עירוני', 'צבורי להסע מיוחד': 'אוטובוס הסעות',
  'זעצ הסעות מיוחדות': 'מיניבוס הסעות', 'זעיר צבורי': 'מיניבוס', 'זעיר צבורי סיור': 'מיניבוס תיור', 'צבורי עיר מפרק': 'אוטובוס מפרקי',
  'צבורי בע קומתים': 'אוטובוס דו-קומתי', 'עירוני קומותיים': 'אוטובוס דו-קומתי עירוני', 'צבורי לסיור': 'אוטובוס תיור', 'פרטי': 'אוטובוס פרטי' };
const fixT = t => { if (!t) return ''; const c = t.replace(/["״]/g, '').replace(/\s+/g, ' ').trim().replace(/^אוטובוס /, ''); return TNAMES[c] || t.replace('צבורי', 'ציבורי'); };
const kabType = t => !!t && /הסע|מיוחד|סיור|טיולית|פרטי|תיור/.test(t);
// veh/vs/nocov — מהאינדקס; idx/ofc/cov/gov — מהקבצים הגדולים (כשאין אינדקס). ready — אחד מהם נטען
const FLEET = { ready: false, veh: null, vs: null, nocov: null, hasOfc: false, idx: null, ofc: null, ops: {}, cov: {}, gov: {}, updated: null, failed: false };
async function getJSON(rel) {
  const urls = [rel, 'https://kavbochan.app/' + rel.replace(/^(\.\.\/)+/, '')];
  for (const u of urls) {
    try { const r = await fetch(u, { cache: 'no-cache' }); if (r.ok) return await r.json(); } catch (e) { /* הבא */ }
  }
  return null;
}
let fleetP = null;
function loadFleet() {
  if (fleetP) return fleetP;
  fleetP = (async () => {
    const ix = await loadIndex();
    if (ix && ix.veh) {
      Object.assign(FLEET, { veh: ix.veh, vs: ix.vs || [''], ops: ix.ops || {}, nocov: new Set(ix.nocov || []), hasOfc: !!ix.ofc, updated: ix.fleet_updated, ready: true });
      return;
    }
    const [f, o] = await Promise.all([getJSON('../fleet/data/fleet.json'), getJSON('../fleet/data/fleet-official.json')]);
    if (!f) { FLEET.failed = true; return; }
    const off = f.v === 2 ? 1 : 0, idx = {};
    FLEET.updated = f.updated;
    FLEET.ofc = o && o.of ? o.of : null;
    for (const op of f.operators) {
      FLEET.ops[op.ref] = op.name;
      let inOfc = 0;
      for (const v of op.vehicles) {
        const p = norm(v[0]);
        if (FLEET.ofc && FLEET.ofc[p]) inOfc++;
        const rec = { op: op.ref, opName: op.name, last: v[2], year: v[3 + off], model: v[4 + off], type: v[6 + off] };
        if (!idx[p] || idx[p].last < rec.last) idx[p] = rec;
      }
      // חברה שהמאגר לא מכסה בכלל — לא קובעים "קבלן" רק כי הרכב לא במאגר (כמו בצי הרכבים)
      FLEET.cov[op.ref] = !(FLEET.ofc && !inOfc && op.vehicles.length >= 10);
    }
    FLEET.idx = idx;
    FLEET.hasOfc = !!FLEET.ofc;
    FLEET.ready = true;
  })();
  return fleetP;
}
const SHARDS = {};
function shard(d) {
  if (!SHARDS[d]) SHARDS[d] = getJSON(`../fleet/data/gov-details-${d}.json`).then(j => j || {});
  return SHARDS[d];
}
// מושבים לרכבים שאינם במאגר הרשמי (בעיקר קבלן) — מהרישוי, בעצלתיים
async function ensureSeats(plates) {
  await loadFleet();
  if (FLEET.veh || !FLEET.idx) return; // באינדקס המושבים כבר בפנים
  const need = plates.map(norm).filter(p => p && !(FLEET.ofc && FLEET.ofc[p] && FLEET.ofc[p][1]) && !(p in FLEET.gov));
  const ds = [...new Set(need.map(p => p.slice(-1)))].slice(0, 4);
  await Promise.all(ds.map(async d => {
    const s = await shard(d);
    for (const p of need) if (p.slice(-1) === d) { const g = s[p]; FLEET.gov[p] = g ? (+g.mispar_moshavim || +g.mispar_mekomot || null) : null; }
  }));
}
function sizeLbl(o5, type) {
  const t = type || '';
  if (/קומ/.test(t)) return 'דו-קומתי';
  if (o5) {
    if (o5.startsWith('מפרקי')) return 'מפרקי (אקורדיון)';
    if (o5 === 'מיניבוס' || o5 === 'מידיבוס') return o5;
    if (o5 === 'אוטובוס') return 'אוטובוס רגיל';
  }
  if (/זעיר|מיניבוס/.test(t)) return 'מיניבוס';
  if (/מפרק/.test(t)) return 'מפרקי (אקורדיון)';
  return t ? 'אוטובוס רגיל' : '';
}
// רשומת רכב אחידה — מהאינדקס (tools/live_bus_index.py, אותו חישוב) או מהקבצים הגדולים.
// fop: החברה שבצי הרכבים (null — לא בצי), inOfc: במאגר "ציי רכב אוטובוסים", kt: סוג רכב של הסעות/תיור
function vrec(p) {
  if (FLEET.veh) {
    const r = FLEET.veh[p];
    if (!r) return null;
    const s = i => FLEET.vs[i || 0] || '';
    return { fop: r[0] != null ? r[0] : null, inOfc: !!(r[1] & 2), kt: !!(r[1] & 1), kty: !!(r[1] & 4), seats: r[2] || null, size: s(r[3]), year: r[4], model: s(r[5]), kind: s(r[6]), prop: s(r[7]) };
  }
  const f = FLEET.idx && FLEET.idx[p], o = FLEET.ofc && FLEET.ofc[p];
  if (!f && !o) return null;
  const type = f ? fixT(f.type) : '';
  return { fop: f ? f.op : null, inOfc: !!o, kt: !!f && kabType(type), kty: !!type, seats: (o && +o[1]) || FLEET.gov[p] || null, size: sizeLbl(o && o[5], type),
    year: f && f.year, model: f && f.model, kind: o && o[4] && o[4] !== 'לא ידוע' ? o[4] : '', prop: o && o[3] && o[3] !== 'לא ידוע' ? o[3] : '' };
}
// חברה שהמאגר הרשמי לא מכסה בכלל
const noCov = op => FLEET.nocov ? FLEET.nocov.has(String(op)) : FLEET.cov[op] === false;
function vinfo(plate, opRef) {
  const p = norm(plate), r = vrec(p);
  const inFleet = !!(r && r.fop != null);
  const op = opRef != null ? opRef : r && r.fop;
  let kab = null;
  // רכב קבלן (שלמה 14.12): רק לפי סוג הרכב שרשום במאגר — הסעות, תיור או פרטי. בלי סוג רשום — לא ידוע
  if (FLEET.ready && r) kab = r.kt ? true : r.kty ? false : null;
  return {
    plate: p, known: !!r, opName: (op != null && FLEET.ops[op]) || (inFleet && FLEET.ops[r.fop]) || '',
    model: r && r.model, year: r && r.year, kab, seats: r ? r.seats : null,
    size: r ? r.size : '', kind: r ? r.kind : '', prop: r ? r.prop : '',
    other: inFleet && op != null && r.fop !== op ? FLEET.ops[r.fop] || '' : '',
  };
}
// רכב קבלן (true), של החברה (false) או לא ידוע (null) — לצבע של לוחית הרישוי ושל הסמן במפה
const vkab = (plate, op) => { const v = vinfo(plate, op); return v.known && v.kab != null ? v.kab : null; };
const isKab = (plate, op) => vkab(plate, op) === true;
/* ---------- קווים ושמות ---------- */
const ROUTES = {}; // line_ref -> מסלול GTFS (או null)
async function routesFor(refs) {
  const miss = [...new Set(refs)].filter(l => l != null && !(l in ROUTES));
  await Promise.all(chunks(miss, 60).map(async part => {
    try {
      const r = await api('/gtfs_routes/list', { line_refs: part.join(','), date_from: ilDate(-1), date_to: ilDate(0), limit: 400 });
      for (const x of r) if (!ROUTES[x.line_ref] || ROUTES[x.line_ref].date < x.date) ROUTES[x.line_ref] = x;
    } catch (e) { /* בלי שם */ }
    for (const l of part) if (!(l in ROUTES)) ROUTES[l] = null;
  }));
}
function rparts(r) {
  const s = (r && r.route_long_name) || '';
  const [a, b = ''] = s.split('<->');
  const sp = x => { const i = x.lastIndexOf('-'); return i > 0 ? { stop: x.slice(0, i).trim(), city: x.slice(i + 1).trim() } : { stop: x.trim(), city: '' }; };
  return { o: sp(a), d: sp(b.replace(/-[^-]*$/, '')) };
}
/* ---------- שם הקו כמו בהקו בזמן ----------
   הפונקציות הועתקו מ-line-history/src/08-search.jsx: setKnownCities (שורה 165), fullCity (171), hsParts (181),
   routeTitle (196) — שם הן קובעות את כותרת הקו בתוצאות החיפוש (line-history/src/13-app.jsx:310).
   הנתונים: line-history/data/lines.json, לכל קו וכיוון: dest (התיאור הרשמי, "תחנה-עיר<->תחנה-עיר-כיוון"),
   hs (היעד לפרסום — מה שכתוב על השלט, "עיר_תחנה") ו-hso (השלט במוצא: היעד לפרסום של הכיוון ההפוך),
   שנבנים ב-tools/linehistory.py (בסביבת שורה 1033). routeParts היא routeTitle עצמה, רק מחזירה את החלקים
   (מוצא, יעד, עיר) במקום מחרוזת אחת — כדי להציג "ל<יעד>" גדול ו"מ<מוצא>" קטן. */
let KNOWN_CITIES = null;
function setKnownCities(lines) {
  const c = new Set();
  (lines || []).forEach((l) => String(l.dest || "").replace(/-\d+[#א-ת]?$/, "").split("<->").forEach((x) => {
    const p = x.split("-"); if (p.length > 1) { const t = p[p.length - 1].trim(); if (t) c.add(t); } }));
  KNOWN_CITIES = [...c];
}
function fullCity(city, other) {
  if (!city) return city;
  if (other && other !== city && other.startsWith(city)) return other;
  if (!KNOWN_CITIES || KNOWN_CITIES.includes(city)) return city;
  const m = KNOWN_CITIES.filter((k) => k.length > city.length && k.startsWith(city));
  if (!m.length) return city;
  const best = m.reduce((a, b) => (a.length >= b.length ? a : b));
  return m.every((k) => best.startsWith(k)) ? best : city;
}
function hsParts(h) {
  const t = String(h || "").trim();
  if (!t || /^\d+$/.test(t)) return null;
  const i = t.indexOf("_");
  if (i > 0) return { city: t.slice(0, i).trim(), stop: t.slice(i + 1).trim() };
  return KNOWN_CITIES && KNOWN_CITIES.includes(t) ? { city: t, stop: "" } : { city: "", stop: t };
}
function routeParts(dest, m) {
  if (!dest) return null;
  const sides = String(dest).replace(/-\d+[#א-ת]?$/, "").split("<->").map((x) => { const p = x.split("-"); return { stop: (p.length > 1 ? p.slice(0, -1) : p).join("-").trim(), city: p.length > 1 ? p[p.length - 1].trim() : "" }; });
  const a = sides[0], b = sides[sides.length - 1];
  if (!b || a === b) return { single: a.stop || a.city };
  a.city = fullCity(a.city, b.city); b.city = fullCity(b.city, a.city);
  const to = hsParts(m && m.hs), fr = hsParts(m && m.hso);
  const toCity = (to && to.city) || b.city, frCity = (fr && fr.city) || a.city;
  if (frCity && toCity && frCity !== toCity) {
    const side = (city, h) => city + (h && h.stop ? ", " + h.stop : "");
    return { fr: side(frCity, fr && (!fr.city || fr.city === frCity) ? fr : null), to: side(toCity, to && (!to.city || to.city === toCity) ? to : null) };
  }
  const city = toCity || frCity;
  const from = (fr && fr.stop) || a.stop, to2 = (to && to.stop) || b.stop;
  const base = (x) => String(x || "").split("/")[0].trim();
  if (from && (from === to2 || (base(from).length > 3 && base(from) === base(to2))))
    return { city, fr: from === to2 ? from : base(from), circ: true };
  return { city, fr: from, to: to2 };
}
// routeTitle כמו בהקו בזמן — לכותרת המלאה (title של הכרטיס)
function routeTitle(dest, m) {
  const p = routeParts(dest, m);
  if (!p) return "";
  if (p.single != null) return p.single;
  if (p.circ) return (p.city ? p.city + ", " : "") + p.fr + " (מעגלי)";
  return (p.city ? p.city + ": " : "") + p.fr + " – " + p.to;
}
// אינדקס הקווים של הקו בזמן — לפי מק"ט-כיוון-חלופה, ולפי מק"ט-כיוון לחלופה הראשית.
// מהאינדקס הקטן (הקווים הפעילים וערי היעד), ובלעדיו מ-lines.json (‎1.1MB מכווץ)
const LH = {};
let lhP = null;
function addLH(l) {
  const q = String(l.rd).split('-');
  if (q.length < 3 || !/^\d+$/.test(q[0])) return;
  LH[l.rd] = l;
  const k = q[0] + '-' + q[1];
  if (!LH[k] || q[2] === '#' || q[2] === '0') LH[k] = l;
}
function loadLH() {
  if (!lhP) lhP = loadIndex().then(ix => {
    if (ix && ix.lines && ix.cities) {
      KNOWN_CITIES = ix.cities;
      const term = ix.term || {};
      for (const [rd, dest, hs, hso] of ix.lines) addLH({ rd, dest, hs, hso, term: term[rd] });
      return;
    }
    return getJSON('../line-history/data/lines.json').then(j => {
      const L = (j && j.lines) || [];
      setKnownCities(L);
      for (const l of L) if (!(l.historicalOnly || l.observationOnly || l.lk === 'removed')) addLH(l);
    });
  }).catch(() => {});
  return lhP;
}
/* ---------- נוסעים בקו — כמו בקו פח (kavpach/src/05-shared-ui.jsx, RidershipBlock) ----------
   מהמאגר "נסועה בקווי אוטובוס" של משרד התחבורה (kavpach-ridership.json, tools/kavpach_ridership.py):
   נוסעים בשבוע ברבעון האחרון שיש לו נתונים, כל הכיוונים יחד. ממוצע לנסיעה — רק כשבמאגר יש גם מספר נסיעות. */
const QHE = ['', 'א', 'ב', 'ג', 'ד'];
let RIDE = null, rideP = null;
function loadRide() {
  if (!rideP) rideP = loadIndex().then(async ix => {
    if (ix && ix.ride && ix.rq) { RIDE = { q: ix.rq, m: ix.ride }; return; }
    const d = await getJSON('../kavpach-ridership.json');
    if (!d || !d.m || !d.q) return;
    const m = {};
    for (const [mk, e] of Object.entries(d.m)) {
      const w = e.w || [];
      let i = w.length - 1;
      while (i >= 0 && w[i] == null) i--;
      if (i >= 0 && i < d.q.length) m[String(mk).replace(/^0+/, '')] = e.r ? [w[i], i, e.r] : [w[i], i];
    }
    RIDE = { q: d.q, m };
  }).catch(() => {});
  return rideP;
}
function rideHTML(mkt) {
  const e = RIDE && RIDE.m[String(mkt || '').replace(/^0+/, '')];
  if (!e || !(e[0] > 0)) return '';
  const q = RIDE.q[e[1]] || '', lab = q ? `רבעון ${QHE[+q.slice(-1)] || ''}׳ ${q.slice(0, 4)}` : '';
  const per = e[2] > 0 ? Math.round(e[0] / e[2]) : null;
  return `<span class="ride" title='מקור: "נסועה בקווי אוטובוס", משרד התחבורה · כל הכיוונים יחד'>כ-${Math.round(e[0]).toLocaleString('he-IL')} נוסעים בשבוע${per != null ? ` · כ-${per.toLocaleString('he-IL')} בממוצע בנסיעה` : ''}${lab ? ` (${lab})` : ''}</span>`;
}
// מוצא ויעד של מסלול GTFS, לפי הקו בזמן; בלי האינדקס — מהתיאור הרשמי בלבד (אותה פונקציה, בלי שלטים)
function ends(r) {
  if (!r) return { fr: '', to: '' };
  const m = LH[r.route_mkt + '-' + r.route_direction + '-' + r.route_alternative] || LH[r.route_mkt + '-' + r.route_direction] || null;
  const dest = (m && m.dest) || r.route_long_name;
  const p = routeParts(dest, m) || { single: '' };
  if (p.single != null) return { fr: '', to: p.single, title: p.single };
  return { ...p, title: routeTitle(dest, m) };
}
// "לבאר שבע", "מתמר"; לפני מספר, גרש או אות לועזית — עם מקף
const pre = (p, x) => x ? (/^[א-ת][א-ת]*[\s/,-]|^[א-ת]+$/.test(x) ? p + x : p + '-' + x) : '';
function toLabel(r) { const e = ends(r); return e.circ ? 'קו מעגלי' : pre('ל', e.to); }
// היעד (כמו על השלט) גדול, המוצא קטן מתחתיו
const endsHTML = e => e.circ ? `<span class="e1">${esc(e.fr)} (מעגלי)</span>`
  : `<span class="e1">${esc(pre('ל', e.to))}</span>${e.fr ? `<span class="e2">${esc(pre('מ', e.fr))}</span>` : ''}`;
const lineName = ref => { const r = ROUTES[ref]; return r ? r.route_short_name : '?'; };

/* ---------- משך נסיעה ("פרופיל" לכל קו וכיוון) ---------- */
const PROF = {}; // line_ref -> {samples, medDur, L, apiDur}
const PROFP = {};
// לא יותר מארבע בקשות כבדות במקביל — שלא נעמיס על השרת של הסדנא
let RUNNING = 0;
const QUEUE = [];
function limited(fn) {
  return new Promise((res, rej) => {
    const run = () => { RUNNING++; fn().then(res, rej).finally(() => { RUNNING--; const n = QUEUE.shift(); if (n) n(); }); };
    if (RUNNING < 4) run(); else QUEUE.push(run);
  });
}
function buildSample(locs) {
  const pts = locs.filter(x => x.distance_from_journey_start != null).map(x => [x.distance_from_journey_start, T(x.recorded_at_time)]).sort((a, b) => a[1] - b[1]);
  if (pts.length < 6) return null;
  const L = Math.max(...pts.map(p => p[0]));
  if (L < 800) return null;
  const si = pts.findIndex(p => p[0] > 150);
  const ei = pts.findIndex(p => p[0] >= L - Math.max(300, L * 0.02));
  if (si < 0 || ei <= si) return null;
  const tS = pts[si][1] - 30000, tE = pts[ei][1];
  if (tE - tS < 3 * MIN || tE - tS > 5 * HOUR) return null;
  const prof = [[0, tS]];
  let md = 0;
  for (let i = si; i <= ei; i++) if (pts[i][0] > md) { md = pts[i][0]; prof.push([md, pts[i][1]]); }
  return { L, tS, tE, dur: tE - tS, prof };
}
function remainingFrom(s, d) {
  if (d >= s.L) return 0;
  const p = s.prof;
  for (let i = 1; i < p.length; i++) {
    if (p[i][0] >= d) {
      const [d0, t0] = p[i - 1], [d1, t1] = p[i];
      const t = d1 > d0 ? t0 + (t1 - t0) * (d - d0) / (d1 - d0) : t1;
      return s.tE - t;
    }
  }
  return 0;
}
function ensureProfiles(refs) {
  const now = Date.now();
  const miss = [...new Set(refs)].filter(l => l != null && !PROFP[l]);
  if (miss.length) {
    const p = (async () => {
      let rides = [];
      try {
        rides = await api('/siri_rides/list', { siri_route__line_refs: miss.join(','), scheduled_start_time_from: iso(now - 2 * 864e5), scheduled_start_time_to: iso(now - 2 * HOUR), limit: 4000 });
      } catch (e) { rides = []; }
      const tod = ms => (ms + 2 * HOUR) % 864e5; // שעה ביום (בערך, לפי ישראל)
      const tn = tod(now);
      await Promise.all(miss.map(async l => {
        const mine = rides.filter(r => r.siri_route__line_ref === l && r.duration_minutes && r.last_vehicle_location_id);
        const apiDur = median(mine.map(r => r.duration_minutes)) ;
        const pick = mine.map(r => { const d = Math.abs(tod(T(r.scheduled_start_time)) - tn); return [Math.min(d, 864e5 - d), r]; })
          .sort((a, b) => a[0] - b[0]).slice(0, 6).map(x => x[1]);
        const out = { samples: [], medDur: null, L: null, apiDur: apiDur ? apiDur * MIN : null, n: mine.length };
        if (pick.length) {
          try {
            const locs = await limited(() => api('/siri_vehicle_locations/list', { siri_rides__ids: pick.map(r => r.id).join(','), order_by: 'recorded_at_time asc', limit: 2500 }));
            const by = {};
            for (const x of locs) (by[x.siri_ride__id] = by[x.siri_ride__id] || []).push(x);
            for (const id in by) { const s = buildSample(by[id]); if (s) out.samples.push(s); }
          } catch (e) { /* נשארים עם הממוצע מה-API */ }
        }
        if (out.samples.length) { out.medDur = median(out.samples.map(s => s.dur)); out.L = median(out.samples.map(s => s.L)); }
        PROF[l] = out;
      }));
    })();
    for (const l of miss) PROFP[l] = p;
  }
  return Promise.all([...new Set(refs)].filter(l => l != null).map(l => PROFP[l]));
}
// מתי צפוי להסתיים הנסיעה הנוכחית
function estEnd(ride, loc) {
  const P = PROF[ride.siri_route__line_ref];
  const sched = T(ride.scheduled_start_time);
  const d = loc ? loc.distance_from_journey_start || 0 : 0;
  const t = loc ? T(loc.recorded_at_time) : Date.now();
  if (P && P.samples.length) {
    if (d < 150) return { end: Math.max(sched, t) + P.medDur, frac: 0, L: P.L, how: 'p' };
    const rem = median(P.samples.map(s => remainingFrom(s, Math.min(d, s.L))));
    return { end: t + rem, frac: Math.min(1, d / P.L), L: P.L, d, how: 'p' };
  }
  if (P && P.apiDur) return { end: Math.max(sched + P.apiDur, t), frac: null, how: 'a' };
  return null;
}
function fullDur(ref) { const P = PROF[ref]; return P ? P.medDur || P.apiDur : null; }
function verdict(endMs, nextSched) {
  const slack = Math.round((nextSched - endMs) / MIN);
  if (slack >= 5) return { cls: 'v-ok', txt: `יספיק · יגיע כ-${slack} דק׳ לפני` };
  if (slack >= -2) return { cls: 'v-warn', txt: slack >= 0 ? `על הגבול · מרווח של ${slack} דק׳` : `על הגבול · איחור של כ-${-slack} דק׳` };
  return { cls: 'v-bad', txt: `לא יספיק · איחור של כ-${-slack} דק׳` };
}

/* ---------- מה כל רכב עושה עכשיו ---------- */
// לכל רכב: הנסיעות שלו (5 שעות אחורה, 4 קדימה), הנסיעה שבה הוא נמצא עכשיו והמיקום האחרון
async function vehiclesNow(plates) {
  const now = Date.now(), out = {};
  plates = [...new Set(plates.map(norm).filter(Boolean))];
  if (!plates.length) return out;
  const rides = (await Promise.all(chunks(plates, 40).map(part =>
    api('/siri_rides/list', { vehicle_refs: part.join(','), scheduled_start_time_from: iso(now - 5 * HOUR), scheduled_start_time_to: iso(now + 4 * HOUR), limit: 2000 })))).flat();
  for (const p of plates) out[p] = { rides: [], cur: null, loc: null, last: null };
  for (const r of rides) { const p = norm(r.vehicle_ref); if (out[p]) out[p].rides.push(r); }
  for (const p of plates) out[p].rides.sort((a, b) => T(a.scheduled_start_time) - T(b.scheduled_start_time));
  await markUnmatched(rides);
  const cand = rides.filter(r => T(r.scheduled_start_time) <= now + 15 * MIN && T(r.scheduled_start_time) >= now - 4 * HOUR);
  const locs = await latestLocs(cand.map(r => r.id));
  for (const p of plates) {
    const st = out[p];
    let best = null;
    for (const r of st.rides) { const l = locs[r.id]; if (l && (!best || T(l.recorded_at_time) > T(best[1].recorded_at_time))) best = [r, l]; }
    if (best && T(best[1].recorded_at_time) >= freshCut()) { st.cur = best[0]; st.loc = best[1]; }
    else if (best) st.last = best;
  }
  return out;
}
/* ---------- נסיעה שלא בלוח הזמנים הרשמי ----------
   לנסיעה ב-SIRI יש journey_ref — מזהה הנסיעה בלוח הזמנים ("2026-11-24-584762569"). הרבה נסיעות שהחברות משדרות מראש
   מגיעות עם journey_ref שנגמר ב-"-0" (24.11: בדן באר שבע קו 7 משודר כל 9 דק' מול כל 10 דק' בלוח הזמנים; בשתי החברות
   כ-1,000 מתוך כ-1,900 כאלה בשבע שעות לא מתאימות לנסיעה בלוח הזמנים). נסיעה כזאת שאין במסלול שלה באותו יום נסיעה
   בלוח הזמנים (GTFS) באותה שעת יציאה (±דקה) מסומנת unm. לא בוחרים בין שיבוצים (שלמה 24.11: "זה ניחוש"): מציגים כל
   נסיעה שהחברה שידרה, לפי הסדר, ורק מוסיפים תגית אפורה "לא בלוח הזמנים הרשמי". */
const zeroJ = r => /-0$/.test(String(r.journey_ref || ''));
// כשיש ברשימה רכב ש"לא יספיק" (שלמה 24.11, אפשרות ב): שורה אחת ניטרלית בראש הרשימה
const SWAP_NOTE = '<div class="swapn">החברה משבצת רכבים מראש, והשיבוץ משתנה במהלך היום. רכב שמסומן \'לא יספיק\' כנראה יוחלף.</div>';
const OFF_TAG = '<span class="offt">לא בלוח הזמנים הרשמי</span>';
const DBL_TAG = '<span class="offt dbl">שיבוץ כפול</span>';
const dblOf = d => !!(d.ride && d.ride.vehicles && d.ride.vehicles.length > 1);
/* תגבור: כמה אוטובוסים יוצאים באותה דקה באותו קו. בלוח הזמנים (GTFS) יש רק נסיעה אחת, אבל כל אוטובוס מגיע ב-SIRI
   ובשרת עם מזהה נסיעה משלו (19.12: 967 ב-00:30 — 8 נסיעות ו-8 רכבים, כמו ברישוי). כל נסיעה — שורה משלה */
const EXT_TAG = '<span class="offt">תגבור</span>';
const jid = r => String((r && r.journey_ref) || '').split('-').pop();   // מזהה הנסיעה בלוח, בלי התאריך
async function markUnmatched(rides) {
  const z = rides.filter(zeroJ);
  if (!z.length) return;
  const ts = z.map(r => T(r.scheduled_start_time)), t0 = Math.min(...ts) - MIN, t1 = Math.max(...ts) + MIN;
  const refs = [...new Set(z.map(r => r.siri_route__line_ref))];
  let planned;
  try {
    planned = (await Promise.all(chunks(refs, 60).map(part => api('/gtfs_rides/list', { gtfs_route__line_refs: part.join(','),
      gtfs_route__date_from: ilDay(t0 - 864e5), gtfs_route__date_to: ilDay(t1), start_time_from: iso(t0), start_time_to: iso(t1), limit: 2000 })))).flat();
  } catch (e) { return; } // בלי לוח הזמנים — לא מסמנים כלום (כמו קודם)
  for (const r of z) {
    const t = T(r.scheduled_start_time);
    r.unm = !planned.some(p => p.gtfs_route__line_ref === r.siri_route__line_ref && Math.abs(T(p.start_time) - t) <= MIN);
  }
}
async function latestLocs(ids) {
  const res = {};
  const parts = await Promise.all(chunks([...new Set(ids)], 120).map(part =>
    api('/siri_vehicle_locations/list', { siri_rides__ids: part.join(','), recorded_at_time_from: iso(Date.now() - 20 * MIN), order_by: 'recorded_at_time desc', limit: 5000 })));
  for (const r of parts) for (const x of r) if (!res[x.siri_ride__id]) res[x.siri_ride__id] = x;
  return res;
}
// האם הנסיעה הנוכחית כבר הסתיימה (הגיע לסוף המסלול)
function finished(ride, loc) {
  const P = PROF[ride.siri_route__line_ref];
  return !!(P && P.L && loc && loc.distance_from_journey_start >= P.L - Math.max(300, P.L * 0.02));
}
/* ---------- נסיעה ריקה בין מסופים ----------
   כשהנסיעה הבאה מתחילה במקום אחר (לא איפה שהקודמת הסתיימה), האוטובוס צריך לנסוע לשם ריק. הזמן — הערכה לפי המרחק,
   כמו במדד האמינות (tools/bus_reliability.py, deadhead_sec): עד DH_NEAR_KM — אותו מסוף, בלי נסיעה ריקה; הדרך בכביש
   ארוכה מהקו האווירי פי DH_ROAD. המהירות: DH_KMH (30 קמ"ש, כמו במדד) ל-DH_CITY_KM הק"מ הראשונים — היציאה מהעיר —
   ומעבר לזה DH_KMH_FAR. 30 קמ"ש לכל הדרך מתאים לקפיצות בתוך העיר, אבל בין ערים הנסיעה הריקה היא בכביש בין-עירוני:
   קרית גת–קרית מלאכי (כ-15 ק"מ באוויר) הייתה יוצאת 40 דק', ובפועל כ-25. החישוב רציף — מרחק גדול יותר לא נותן פחות זמן.
   המיקומים: תחנת המוצא והתחנה האחרונה של כל מסלול (term באינדקס, מהקו בזמן). בלי האינדקס — בלי נסיעה ריקה. */
const DH_NEAR_KM = 1.5, DH_ROAD = 1.3, DH_KMH = 30, DH_CITY_KM = 5, DH_KMH_FAR = 60;
function distKm(a, b) {
  const R = 6371, rad = Math.PI / 180, dLa = (b.lat - a.lat) * rad, dLo = (b.lon - a.lon) * rad;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const dhMin = kmA => kmA <= DH_NEAR_KM ? 0 : DH_ROAD * (Math.min(kmA, DH_CITY_KM) / DH_KMH + Math.max(0, kmA - DH_CITY_KM) / DH_KMH_FAR) * 60;
// מוצא וסוף של המסלול של נסיעה (רוחב/אורך ועיר), או null
function terms(ride) {
  const r = ride && ROUTES[ride.siri_route__line_ref];
  if (!r) return null;
  const m = LH[r.route_mkt + '-' + r.route_direction + '-' + r.route_alternative] || LH[r.route_mkt + '-' + r.route_direction];
  if (!m || !m.term) return null;
  const { o, d } = rparts(r);
  return { o: { lat: m.term[0], lon: m.term[1], city: fullCity(o.city), stop: o.stop }, e: { lat: m.term[2], lon: m.term[3], city: fullCity(d.city), stop: d.stop } };
}
// נסיעה ריקה ממקום (pos) לתחנת המוצא של ride: { km (בכביש, משוער), ms, to } או null (אותו מסוף, או שלא ידוע)
function deadhead(pos, ride) {
  const t = terms(ride);
  if (!pos || !t) return null;
  const k = distKm(pos, t.o), m = dhMin(k);
  if (!m) return null;
  const other = !!(t.o.city && pos.city && t.o.city !== pos.city);
  const to = other || !pos.city ? t.o.city || t.o.stop : t.o.stop || t.o.city;
  return { km: k * DH_ROAD, air: k, ms: m * MIN, to, city: t.o.city, other };
}
// הנסיעה הבאה יוצאת רחוק מסוף הנסיעה הנוכחית והרכב לא יספיק (שלמה 24.11): הערה ניטרלית בכתום, וההערכה כמו שחושבה.
// מתחת — הנסיעה ששודרה אחריה, כמו שהחברה שידרה (בלי לבחור ביניהן)
function oddNote(p, target, st) {
  const dh = p && p.dh;
  if (!dh || p.ready == null || p.ready - T(target.scheduled_start_time) <= 2 * MIN) return '';
  const tt = T(target.scheduled_start_time);
  const after = st && st.rides.find(r => r.id !== target.id && T(r.scheduled_start_time) > tt);
  let h = `<div class="odd">⚠ יוצאת ${esc(pre('מ', dh.other ? dh.city : dh.to))}, כ-${Math.round(dh.km)} ק״מ מסוף הנסיעה הנוכחית</div>`;
  if (after) {
    const o = rparts(ROUTES[after.siri_route__line_ref]).o;
    h += `<div class="aft">אחריה, לפי שידור החברה: <b>${hm(T(after.scheduled_start_time))}</b> · קו ${esc(lineName(after.siri_route__line_ref))} ${esc(toLabel(ROUTES[after.siri_route__line_ref]))}${o.stop ? ` (${esc(pre('מ', o.stop))})` : ''}${after.unm ? ' ' + OFF_TAG : ''}</div>`;
  }
  return h;
}
const dhText = dh => `נסיעה ריקה ${esc(pre('ל', dh.to))} (כ-${Math.max(1, Math.round(dh.km))} ק״מ, כ-${Math.max(1, Math.round(dh.ms / MIN))} דק׳)`;

// מה הרכב עושה + מתי יתפנה ל-target (ride) — עובר על הנסיעות שלפניו, כולל נסיעה ריקה לפני כל אחת
function plan(st, target) {
  const now = Date.now();
  const res = { state: 'unknown', text: '', free: null, chain: [] };
  if (!st) return res;
  const curDone = st.cur && finished(st.cur, st.loc);
  if (st.cur && !curDone && (!target || !sameRide(st.cur, target))) {
    let e = estEnd(st.cur, st.loc);
    if (st.motEnd) e = { ...(e || {}), end: st.motEnd, mot: true };
    res.state = 'busy'; res.ride = st.cur; res.loc = st.loc; res.est = e; res.free = e ? e.end : null;
  } else if (st.cur && curDone) {
    res.state = 'done'; res.ride = st.cur; res.free = T(st.loc.recorded_at_time);
  } else if (!st.cur) {
    res.state = st.last ? 'idle-after' : 'idle'; res.free = Math.min(now, (SNAP || now) + MIN);
    if (st.last) res.ride = st.last[0];
  }
  if (target && res.free != null) {
    // איפה הרכב יהיה כשיתפנה: סוף המסלול של הנסיעה הנוכחית, או המיקום האחרון שלו
    const ll = l => l && l.lat != null ? { lat: l.lat, lon: l.lon } : null;
    const endCity = r => { const x = terms(r); return x ? x.e.city : ''; };
    let pos = null;
    if (res.state === 'busy') { const x = terms(st.cur); pos = x && x.e; }
    else if (res.state === 'done') pos = ll(st.loc) && { ...ll(st.loc), city: endCity(st.cur) };
    // רכב שלא משדר עכשיו — לא יודעים איפה הוא (אולי בחניון), אז בלי נסיעה ריקה לפני הנסיעה הראשונה
    // נסיעות נוספות של הרכב לפני הנסיעה המבוקשת
    const from = st.cur ? T(st.cur.scheduled_start_time) : now - 10 * MIN;
    let t = res.free, ok = true;
    res.dhs = [];
    for (const r of st.rides) {
      const s = T(r.scheduled_start_time);
      // נסיעה שזמנה עבר ולא נראתה — כנראה הועברה לרכב אחר; לא סופרים אותה
      if (sameRide(r, target) || s <= from || s < now - 5 * MIN || (st.cur && r.id === st.cur.id)) continue;
      if (s >= T(target.scheduled_start_time)) break;
      const fd = fullDur(r.siri_route__line_ref);
      res.chain.push(r);
      if (!fd) { ok = false; break; }
      const dh = deadhead(pos, r);
      if (dh) { res.dhs.push(dh); t += dh.ms; }
      t = Math.max(t, s) + fd;
      const x = terms(r);
      pos = x ? x.e : null;
    }
    // והנסיעה הריקה לתחנת המוצא של הנסיעה המבוקשת
    if (ok) { res.dh = deadhead(pos, target); if (res.dh) t += res.dh.ms; }
    res.ready = ok ? t : null;
  }
  return res;
}

/* ---------- מצב ותצוגה ---------- */
let MODE = null, VIEW = null, TOKEN = 0, MAP = null, LAYER = null, DIRF = 'all', MAPDATA = null;
const OPEN = new Set(); // כרטיסים פתוחים — נשארים פתוחים ברענון
const lineLike = q => /^\d{1,3}[א-ת]?$/.test(q);
// שם עיר להשוואה: בלי גרשיים ומקפים, קריית = קרית, "ק. גת" = "קרית גת"
// באנגלית (?lang=en) מחפשים גם בשמות האנגליים מ-GTFS (names-en.json) ובשמות החברות באנגלית,
// בלי הבדל בין אותיות גדולות וקטנות ובין כתיבים נפוצים: Kiriyat = Kiryat = Qiryat, Be'er = Beer
const KBEN = () => (window.KBI18N && KBI18N.en ? KBI18N : null);
const enName = s => { const I = KBEN(); if (!I || !s) return ''; const k = String(s).trim(); return (I.OPS && I.OPS[k]) || I.name(k) || ''; };
const enReady = () => { const I = KBEN(); return !I || !!I.name('ירושלים'); };
const enNorm = t => KBEN() ? t.toLowerCase().replace(/[’‘]/g, '').replace(/q/g, 'k').replace(/iy/g, 'y').replace(/([a-z])\1/g, '$1') : t;
const cityNorm = t => ' ' + enNorm(String(t || '').replace(/["'׳״`]/g, '').replace(/קריית/g, 'קרית').replace(/(^|\s)ק\.\s*/g, '$1קרית ')
  .replace(/[-_.,/:()]/g, ' ').replace(/\s+/g, ' ').trim()) + ' ';
// "4 קרית גת" / "קרית גת 4" → { num, city }
function parseLineCity(q) {
  const t = String(q || '').trim().split(/\s+/);
  if (t.length < 2) return null;
  let num, rest;
  if (lineLike(t[0]) && !lineLike(t[t.length - 1])) { num = t[0]; rest = t.slice(1); }
  else if (lineLike(t[t.length - 1]) && !lineLike(t[0])) { num = t[t.length - 1]; rest = t.slice(0, -1); }
  else return null;
  const city = rest.join(' ');
  return /[א-ת]/.test(city) || (KBEN() && /[a-z]/i.test(city)) ? { num, city } : null;
}
// כל שמות הערים והתחנות של קבוצת קו — מהתיאור הרשמי ומהיעד לפרסום (הקו בזמן)
function groupHay(g) {
  if (g.hay) return g.hay;
  const parts = [g.agency];
  for (const r of g.routes) {
    const { o, d } = rparts(r);
    parts.push(o.city, d.city, fullCity(o.city), fullCity(d.city));
    const e = ends(r);
    parts.push(e.fr, e.to, e.city);
  }
  const all = KBEN() ? parts.concat(parts.map(enName)) : parts, hay = all.filter(Boolean).map(cityNorm).join('|');
  if (enReady()) g.hay = hay;
  return hay;
}
const hayHas = (hay, q) => hay.includes(cityNorm(q).trimEnd());
function setMode(m, keepQ) {
  MODE = m;
  document.querySelectorAll('.big').forEach(b => { const on = b.dataset.m === m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('#f').hidden = !m;
  $('#q').placeholder = m === 'veh' ? 'מספר רכב, למשל 62261203' : 'מספר קו, קו ועיר (4 קרית גת), תחנה או שם תחנה';
  $('#q').inputMode = m === 'veh' ? 'numeric' : 'text';
  if (!keepQ) $('#q').value = '';
  hideSugg();
}
// מחוון טעינה: שלוש נקודות שמופיעות ונעלמות, ושורה קצרה של מה נטען עכשיו
const DOTS = '<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>';
function loading(text) { $('#out').innerHTML = `<div class="loading" role="status" aria-live="polite">${DOTS}<span class="lt">${esc(text)}</span></div>`; dropMap(); }
// מעדכן את השורה רק כשהמחוון עדיין מוצג ושייך לטעינה הנוכחית
function stage(tok, text) { const el = $('#out .loading .lt'); if (el && tok === TOKEN) el.textContent = text; }
let BUSY = 0;
function busy(on) { BUSY = Math.max(0, BUSY + (on ? 1 : -1)); showAge(); }
function msg(html, err) { $('#out').innerHTML = `<div class="msg${err ? ' err' : ''}">${html}</div>`; dropMap(); }
function dropMap() { if (MAP) { MAP.remove(); MAP = null; LAYER = null; } dropCardMaps(); }
function go(hash) { if (location.hash !== hash) location.hash = hash; else route(); }
function route() {
  const h = new URLSearchParams(location.hash.slice(1));
  OPEN.clear();
  if (h.get('v')) { setMode('veh', true); $('#q').value = h.get('v'); VIEW = { t: 'veh', plate: norm(h.get('v')) }; }
  else if (h.get('l')) { setMode('ls', true); $('#q').value = h.get('l') + (h.get('c') ? ' ' + (enName(h.get('c')) || h.get('c')) : ''); VIEW = { t: 'line', num: h.get('l').trim(), g: h.get('g') || null, d: h.get('d') || null, city: h.get('c') || null }; }
  else if (h.get('s')) { setMode('ls', true); VIEW = { t: 'stop', code: norm(h.get('s')) }; }
  else if (h.has('m')) { setMode('ls', true); VIEW = { t: 'list', items: listParse(h.get('m')) }; }
  else { VIEW = null; homeOut(); return; }
  load(false);
}
let QUIET = false, CUR_G = null;
async function load(silent) {
  const tok = ++TOKEN;
  QUIET = !!silent;
  if (!silent) loading('טוען נתונים חיים מ-Open Bus…'); else busy(true);
  try {
    if (VIEW.t === 'line') await loadLine(tok);
    else if (VIEW.t === 'stop') await loadStop(tok);
    else if (VIEW.t === 'list') await loadList(tok);
    else await loadVeh(tok);
  } catch (e) {
    if (tok !== TOKEN) return;
    console.error(e);
    if (!silent) msg(`לא הצלחנו לקבל נתונים מ-Open Bus (${esc(e.message || e)}). נסו שוב בעוד דקה.`, true);
  } finally { if (silent) busy(false); }
}

/* ---------- רכבים משובצים: מה כל אחד עושה, ומתי יתפנה ---------- */
// dl: יציאות {ref, t, ride}. מחזיר vs ומשלים פרופילים — קודם מה שמהיר, ואז render שני עם ההערכות
// קודם מציגים את היציאות עצמן (render(true) — בלי "מה הרכב עושה"), ואז משלימים. wait — עוד הבטחה שצריך
// לחכות לה לפני ההצגה הסופית (פרופיל משך הנסיעה של הקו עצמו)
async function enrich(tok, dl, extraPlates, render0, wait) {
  // ברענון השקט מחליפים את הכול בבת אחת: בלי תצוגות ביניים
  // שיבוץ כפול: בוחרים מחדש בכל הצגה, כי ההערכה משתפרת כשמגיע משך הנסיעה של הקווים
  const quiet = QUIET, render = p => { for (const d of dl) if (d.dblVs) { pickDbl(d, d.dblVs); d.st = d.dblVs[norm(d.ride.vehicle_ref)] || d.st; } if (!(quiet && p)) render0(p); };
  const now = Date.now();
  const assigned = dl.filter(d => d.ride && d.ride.vehicle_ref && !d.active).flatMap(d => dblOf(d) ? d.ride.vehicles : [d.ride.vehicle_ref]);
  render(true);
  // צי הרכבים (לצבע של רכבי הקבלן) — כשמגיע, מציגים שוב בלי לחכות ל-Open Bus
  let vsDone = false;
  loadFleet().then(() => { if (tok === TOKEN && !vsDone) render(true); });
  const vs = await vehiclesNow(assigned);
  vsDone = true;
  if (tok !== TOKEN) return;
  const more = [], names = [];
  for (const d of dl) {
    d.stDone = true;
    if (dblOf(d) && !d.active) { d.dblVs = vs; pickDbl(d, vs); }
    const st = d.ride && d.ride.vehicle_ref && !d.active ? vs[norm(d.ride.vehicle_ref)] : null;
    if (!st) continue;
    d.st = st;
    if (st.cur) more.push(st.cur.siri_route__line_ref);
    const from = st.cur ? T(st.cur.scheduled_start_time) : now - 10 * MIN;
    for (const r of st.rides) { const t = T(r.scheduled_start_time); if (t > from && t < d.t) more.push(r.siri_route__line_ref); }
  }
  for (const p in vs) for (const r of vs[p].rides) names.push(r.siri_route__line_ref);
  const profMore = Promise.all([ensureProfiles(more), wait, motEnds(Object.values(vs)).catch(() => {})]);
  await Promise.all([routesFor(names), loadFleet().then(() => ensureSeats(assigned.concat(extraPlates)))]);
  if (tok !== TOKEN) return;
  render(true);
  await profMore;
  if (tok !== TOKEN) return;
  render(false);
}
// שיבוץ כפול: בודקים כל אחד מהרכבים ובוחרים את מי שיכול לצאת הכי קרוב לזמן (מי שכבר משדר את הנסיעה — קודם כול)
function pickDbl(d, vs) {
  const r = d.ride, first = r.vehicles[0];
  const score = v => {
    const st = vs[norm(v)];
    if (!st) return d.t + 30 * MIN;
    if (st.cur && sameRide(st.cur, { ...r, vehicle_ref: v })) return -Infinity;
    const p = plan(st, { ...r, vehicle_ref: v });
    if (p.ready != null) return Math.max(p.ready, d.t);
    return d.t + (p.state === 'busy' ? MIN : st.loc ? 0 : 5 * MIN);
  };
  const sc = r.vehicles.map(v => [v, score(v)]);
  const best = sc.reduce((a, b) => (b[1] < a[1] ? b : a));
  r.vehicle_ref = best[0];
  r.dblWhy = best[0] !== first ? (sc.find(x => x[0] === first)[1] > d.t ? 'late' : 'free') : '';
}
// מצב יציאה אחת שעוד לא יצאה: טקסט קצר, צבע ופירוט
function depState(d, pending) {
  const now = Date.now(), r = d.ride, plate = r && r.vehicle_ref;
  if (d.active) {
    const e = d.est;
    return { cls: 'v-run', short: e && e.L ? `בדרך · ${km(Math.min(d.loc.distance_from_journey_start || 0, e.L))} מתוך ${km(e.L)} ק״מ` : 'בדרך', long: '' };
  }
  if (!plate) {
    return { cls: '', unk: true, short: d.t < now ? 'לא נראה רכב בנסיעה הזאת' : '', long: d.t < now ? 'בנתונים לא נראה רכב שיצא לנסיעה הזאת (הנתונים מגיעים באיחור של כמה דקות).' : (CHK[String(d.ref)] === 'fail' ? 'לא הצלחנו לבדוק עכשיו איזה רכב משובץ. הדף ינסה שוב ברענון הבא (כל דקה).' : 'עוד אין שיבוץ רכב לנסיעה הזאת. בדרך כלל השיבוץ מופיע עד שעתיים לפני היציאה.') };
  }
  // עוד לא ידוע מה הרכב עושה עכשיו (הבקשה ל-Open Bus בדרך)
  if (!d.st && pending && !d.stDone) return { cls: '', short: 'בודק מה האוטובוס עושה עכשיו…', long: 'בודק מה האוטובוס עושה עכשיו…', verdict: { cls: '', txt: 'מחשב הערכה…' } };
  const st = d.st, p = plan(st, r);
  if (st && st.cur && sameRide(st.cur, r)) return { cls: 'v-ok', short: 'ממתין בתחנת המוצא', long: 'האוטובוס כבר משדר את הנסיעה הזאת ועומד בתחנת המוצא.', verdict: { cls: 'v-ok', txt: 'מוכן ליציאה' } };
  // לפי הנתונים: הרכב ששובץ כבר יצא לנסיעה שמתחילה אחרי הנסיעה הזאת
  if (st && st.cur && T(st.cur.scheduled_start_time) > d.t)
    return { cls: 'p-unk', short: `כבר יצא לקו ${lineName(st.cur.siri_route__line_ref)} של ${hm(T(st.cur.scheduled_start_time))}`, long: curText(p, pending) + '<br>הרכב ששובץ לנסיעה הזאת כבר יצא לנסיעה מאוחרת יותר.', verdict: { cls: 'p-unk', txt: 'בנסיעה אחרת' } };
  let v = null;
  if (p.ready != null) v = verdict(p.ready, d.t);
  if (v && v.cls === 'v-ok' && p.state !== 'busy' && !p.chain.length) v.txt = 'פנוי · יספיק';
  const dhs = (p.dhs || []).reduce((a, x) => a + x.ms, 0);
  const chain = p.chain.length ? `<br>לפני כן ייסע גם ב-${p.chain.length === 1 ? 'נסיעה נוספת' : p.chain.length + ' נסיעות נוספות'}: ${p.chain.map(c => 'קו ' + esc(lineName(c.siri_route__line_ref)) + ' ב-' + hm(T(c.scheduled_start_time))).join(', ')}${dhs ? ` (וביניהן נסיעות ריקות של כ-${Math.round(dhs / MIN)} דק׳)` : ''}.` : '';
  const dhLine = p.dh ? `<br>ואז ${dhText(p.dh)} — לתחנת המוצא של הנסיעה הזאת.` : '';
  let short;
  if (p.state === 'busy') short = `עכשיו בנסיעה של ${hm(T(p.ride.scheduled_start_time))}, קו ${lineName(p.ride.siri_route__line_ref)}`;
  else if (p.state === 'done') short = 'סיים נסיעה · פנוי';
  else short = 'לא בנסיעה כרגע';
  if (p.chain.length) short += ` · עוד ${p.chain.length === 1 ? 'נסיעה' : p.chain.length + ' נסיעות'} לפני`;
  if (p.dh) short += ` · נסיעה ריקה כ-${Math.max(1, Math.round(p.dh.ms / MIN))} דק׳`;
  return { cls: v ? v.cls : '', short, long: curText(p, pending) + chain + dhLine + oddNote(p, r, st), verdict: v || { cls: '', txt: pending ? 'מחשב הערכה…' : 'אין מספיק נתונים להערכה' } };
}
function curText(p, pending) {
  if (p.state === 'busy') {
    const r = p.ride, e = p.est;
    const pos = e && e.frac != null && e.L ? ` · ${km(Math.min(e.d || 0, e.L))} מתוך ${km(e.L)} ק״מ` : '';
    return `עכשיו בנסיעה בקו <b>${esc(lineName(r.siri_route__line_ref))}</b> ${esc(toLabel(ROUTES[r.siri_route__line_ref]))} (יצא ב-${hm(T(r.scheduled_start_time))})${pos}` +
      (e ? ' · ' + (e.mot ? `מגיע לתחנה האחרונה ב-<b>${hm(e.end)}</b> (לפי משרד התחבורה)` : `צפוי לסיים בסביבות <b>${hm(e.end)}</b> (הערכה בלבד)`) : pending ? ' · מחשב מתי יסיים…' : ' · אין מספיק נתונים כדי להעריך מתי יסיים');
  }
  if (p.state === 'done') return `סיים נסיעה בקו ${esc(lineName(p.ride.siri_route__line_ref))} ב-${hm(p.free)} — פנוי.`;
  if (p.state === 'idle-after') return `לא בנסיעה כרגע (נסיעה אחרונה שנראתה: קו ${esc(lineName(p.ride.siri_route__line_ref))}, ${hm(T(p.ride.scheduled_start_time))}).`;
  return 'לא בנסיעה כרגע (הרכב לא משדר מיקום עכשיו).';
}
function fleetGrid(plate, opRef) {
  const v = vinfo(plate, opRef);
  if (!FLEET.ready) return FLEET.failed ? '<div class="why">פרטי הרכב לא נטענו.</div>' : `<div class="loading sm">${DOTS}<span class="lt">טוען את נתוני צי הרכבים…</span></div>`;
  if (!v.known) return `<div class="odd">הרכב ${esc(norm(plate))} לא קיים במאגר צי הרכבים של משרד התחבורה. ייתכן שהמספר שגוי, או שזה רכב חדש שעוד לא נרשם.</div>`;
  const chips = [v.opName, v.kab === true ? 'רכב קבלן' : v.kab === false ? 'רכב של החברה' : '', [v.size, v.kind].filter(Boolean).join(' · '), v.seats ? v.seats + ' מושבים' : '', v.prop]
    .filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('');
  return `<div class="veh"><div class="vh"><span class="plate sm">${esc(norm(plate))}</span><b>${esc(v.model || 'רכב')}</b>${v.year ? `<em>${esc(v.year)}</em>` : ''}</div><div class="vc">${chips}</div>
    ${v.other ? `<div class="why">בצי הרכבים רשום אצל ${esc(v.other)}.</div>` : ''}${v.kab ? '<div class="why">רכב קבלן = רשום במאגר הרישוי כרכב הסעות, תיור או פרטי.</div>' : ''}</div>`;
}
// התווית הצבעונית הקטנה בשורה הסגורה
function pillOf(s, pending) {
  if (s.cls === 'v-run') return { cls: 'v-run', txt: 'בדרך' };
  if (s.unk) return null;
  if (!s.verdict) return { cls: 'p-unk', txt: 'לא ידוע' };
  const c = s.verdict.cls;
  if (c === 'v-ok') return { cls: c, txt: s.short === 'ממתין בתחנת המוצא' ? 'מוכן' : 'יספיק' };
  if (c === 'v-warn') return { cls: c, txt: 'על הגבול' };
  if (c === 'v-bad') return { cls: c, txt: 'לא יספיק' };
  if (c === 'p-unk') return { cls: c, txt: s.verdict.txt };
  return { cls: 'p-unk', txt: pending ? 'מחשב…' : 'אין הערכה' };
}
const ICON_STOP = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 22V11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="6" y="2" width="12" height="9" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.5 6.5h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M8 22h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const CHEV = '<svg class="arr" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// כרטיס קומפקטי: שורה אחת סגורה, והפרטים בפנים
function card(id, { time, was, sub, line, dst, plate, kab, off, dbl, ext, short, pill, body, bad, nof, chk }) {
  const open = OPEN.has(id) ? ' open' : '';
  return `<details class="card c" data-id="${esc(id)}"${open}><summary>
    <span class="t">${was ? `<s class="was">${was}</s>` : ''}<b>${time}</b>${sub ? `<small>${sub}</small>` : ''}</span>
    <span class="mid"><span class="r1">${line ? `<span class="lchip">${esc(line)}</span>` : ''}${!plate && bad ? `<span class="plate bad" title="מספר רכב שלא קיים במאגר">${esc(bad)}</span><span class="ktag bad">לא במאגר</span>` : ''}${plate && nof ? '<span class="ktag bad" title="המספר לא נמצא בצי הרכבים של משרד התחבורה">לא במאגר</span>' : ''}${plate ? `<span class="plate${kab ? ' kab' : ''}"${kab ? ' title="רכב קבלן"' : ''}>${esc(plate)}</span>${kab ? '<span class="ktag">קבלן</span>' : ''}` : (chk === 'fail' ? '<span class="plate none" title="הבדיקה לא הצליחה; ננסה שוב ברענון">לא נטען</span>' : '<span class="plate none">אין מידע</span>')}${pill ? `<span class="pill ${pill.cls}">${pill.txt}</span>` : ''}${off ? OFF_TAG : ''}${ext ? EXT_TAG : ''}${dbl ? DBL_TAG : ''}</span>
      ${dst ? `<span class="dst">${dst}</span>` : ''}${short ? `<span class="short">${short}</span>` : ''}</span>${CHEV}</summary><div class="inner">${body}</div></details>`;
}
// הנסיעות האחרות שהרכב משובץ אליהן באותה רשימה (sib): לפני הנסיעה הזאת, וחפיפה (אותו רכב בשתי נסיעות באותו זמן)
const notInFleet = p => !!p && FLEET.ready && !vinfo(p).known;
const platesOf = d => d.ride ? (d.ride.vehicles && d.ride.vehicles.length ? d.ride.vehicles : [d.ride.vehicle_ref]).filter(Boolean).map(norm) : [];
function relNotes(d, sib) {
  if (!sib || d.active) return '';
  const now = Date.now(), mine = new Set(platesOf(d).filter(p => !notInFleet(p)));
  let h = '';
  // אותו קו באותה שעה פעמיים בלוח הזמנים (שתי חלופות של המסלול)
  const twin = sib.filter(x => x !== d && !x.active && x.t === d.t && lineName(x.ref) === lineName(d.ref) && x.ref !== d.ref && (ROUTES[x.ref] || {}).route_direction === (ROUTES[d.ref] || {}).route_direction);
  if (twin.length) h += `<div class="odd">בלוח הזמנים מופיעות ${twin.length + 1} נסיעות של קו ${esc(lineName(d.ref))} באותה שעה (${hm(d.t)}). כנראה זו אותה נסיעה שמוגדרת פעמיים.</div>`;
  if (!mine.size) return h;
  const same = sib.filter(x => x !== d && platesOf(x).some(p => mine.has(p)));
  const dur = fullDur(d.ref) || 40 * MIN;
  const clash = same.filter(x => !x.active && x.t !== d.t && Math.abs(x.t - d.t) < (x.t < d.t ? (fullDur(x.ref) || 40 * MIN) : dur));
  const sameT = same.filter(x => !x.active && x.t === d.t);
  if (sameT.length) h += `<div class="odd">הרכב משובץ גם ל${sameT.map(x => 'קו ' + esc(lineName(x.ref)) + ' ' + esc(toLabel(ROUTES[x.ref]))).join(', ')} באותה שעה. הוא לא יכול לנסוע בשתיהן.</div>`;
  if (clash.length) h += `<div class="odd">הרכב משובץ גם לנסיעה שחופפת לזאת: ${clash.map(x => 'קו ' + esc(lineName(x.ref)) + ' ב-' + hm(x.t)).join(', ')}. הוא לא יספיק את שתיהן.</div>`;
  const before = same.filter(x => !x.active && x.t < d.t && x.t >= now - 20 * MIN && !clash.includes(x)).sort((a, b) => a.t - b.t);
  if (before.length) h += `<div class="aft">לפני כן משובץ גם ל: ${before.map(x => '<b>' + hm(x.t) + '</b> קו ' + esc(lineName(x.ref)) + ' ' + esc(toLabel(ROUTES[x.ref]))).join(' · ')}</div>`;
  return h;
}
// הנסיעה הקודמת של הרכב (לפי Open Bus): האחרונה שיצאה לפני עכשיו, חוץ מהנוכחית ומהנסיעה הזאת
function prevRide(d) {
  const st = d.st, now = Date.now();
  if (!st || !st.rides) return null;
  return st.rides.filter(r => T(r.scheduled_start_time) < now && !sameRide(r, d.ride) && !(st.cur && sameRide(r, st.cur))).pop() || null;
}
// שעת יציאה חדשה כשהרכב המשובץ לא יספיק לצאת בזמן (לפי ההערכה); אחרת null
function lateDep(d) {
  if (d.active || !d.st || !d.ride) return null;
  const p = plan(d.st, d.ride);
  return p.ready != null && p.ready - d.t >= 2 * MIN ? Math.ceil(p.ready / MIN) * MIN : null;
}
const rideTxt = r => `קו <b>${esc(lineName(r.siri_route__line_ref))}</b> ${esc(toLabel(ROUTES[r.siri_route__line_ref]))}`;
// ציר הזמן של הרכב עד הנסיעה הזאת: נסיעה קודמת ← עכשיו ← נסיעות לפני ← נסיעה ריקה ← הנסיעה הזאת
function timeline(d) {
  const st = d.st;
  if (!st || d.active) return '';
  const p = plan(st, d.ride), rows = [], prev = prevRide(d);
  if (prev) rows.push(['past', hm(T(prev.scheduled_start_time)), rideTxt(prev), 'נסיעה קודמת']);
  if (p.state === 'busy') { const e = p.est; rows.push(['now', hm(T(p.ride.scheduled_start_time)), rideTxt(p.ride), 'בדרך עכשיו · ' + (e ? (e.mot ? `מגיע לתחנה האחרונה ב-<b>${hm(e.end)}</b> (לפי משרד התחבורה)` : `צפוי לסיים בסביבות <b>${hm(e.end)}</b> (הערכה בלבד)`) : 'עוד לא ידוע מתי יסיים')]); }
  else if (p.state === 'done') rows.push(['now', 'עכשיו', 'סיים נסיעה · פנוי', `בקו ${esc(lineName(p.ride.siri_route__line_ref))}, ב-${hm(p.free)}`]);
  else rows.push(['now', 'עכשיו', 'לא בנסיעה', st.loc ? '' : st.last ? `לא משדר מיקום · נראה לאחרונה ב-${hm(T(st.last[1].recorded_at_time))}` : 'הרכב לא משדר מיקום עכשיו']);
  for (const c of p.chain) rows.push(['next', hm(T(c.scheduled_start_time)), rideTxt(c), 'נסיעה נוספת לפני']);
  if (p.dh) rows.push(['dh', '', 'נסיעה ריקה', `כ-${Math.max(1, Math.round(p.dh.km))} ק״מ, כ-${Math.max(1, Math.round(p.dh.ms / MIN))} דק׳ ${esc(pre('ל', p.dh.to))}`]);
  const o = (terms(d.ride) || {}).o;
  rows.push(['this', hm(d.t), '<b>הנסיעה הזאת</b>', o && (o.stop || o.city) ? 'יוצאת ' + esc(pre('מ', o.stop || o.city)) : '']);
  return `<ol class="tl">${rows.map(([k, t, a, b]) => `<li class="${k}"><span class="tt">${t}</span><span class="tx">${a}${b ? `<small>${b}</small>` : ''}</span></li>`).join('')}</ol>` + oddNote(p, d.ride, st);
}
// מפה קטנה בכרטיס: איפה הרכב עכשיו (או איפה נראה לאחרונה), ותחנת המוצא של הנסיעה
function vmapHTML(d) {
  const st = d.st;
  let loc, o, fresh;
  if (d.active) {
    // אוטובוס שבדרך: המיקום שלו, והתחנה שמחכים בה (בחיפוש לפי תחנה)
    loc = d.loc; fresh = true;
    o = d.stopPt || null;
  } else {
    if (!st) return '';
    loc = st.loc || (st.last && st.last[1]);
    const t = terms(d.ride); o = t && t.o;
    // "הרכב" רק כשהוא באמצע נסיעה ומשדר; אחרת — איפה נראה לאחרונה ומתי
    fresh = !!(st.loc && st.cur && !finished(st.cur, st.loc));
  }
  if (!loc || loc.lat == null) return '';
  return `<div class="vmap" data-lat="${loc.lat}" data-lon="${loc.lon}" data-fresh="${fresh ? 1 : 0}" data-at="${esc(hm(T(loc.recorded_at_time)))}"${o ? ` data-olat="${o.lat}" data-olon="${o.lon}" data-on="${esc(o.stop || o.city || '')}"` : ''}></div>
    <div class="why">${fresh ? 'מיקום הרכב' : 'המיקום האחרון שנראה'} מ-${hm(T(loc.recorded_at_time))}${o ? (d.active ? ' · בירוק: התחנה' : ' · בירוק: תחנת המוצא של הנסיעה') : ''}</div>`;
}
const CMAPS = [];
function dropCardMaps() { while (CMAPS.length) { try { CMAPS.pop().remove(); } catch (e) { /* כבר לא בדף */ } } }
function drawCardMaps() {
  if (!window.L) return;
  document.querySelectorAll('#out details[open] .vmap:not(.on)').forEach(el => {
    if (!el.offsetParent) return;
    el.classList.add('on');
    const m = L.map(el, { zoomControl: false, attributionControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    const b = [+el.dataset.lat, +el.dataset.lon], pts = [b];
    L.circleMarker(b, { radius: 8, color: '#fff', weight: 2, fillColor: el.dataset.fresh === '1' ? '#10172A' : '#8B93A7', fillOpacity: 1 }).addTo(m)
      .bindTooltip(el.dataset.fresh === '1' ? 'הרכב' : 'נראה לאחרונה ' + el.dataset.at, { direction: 'top', offset: [0, -8], permanent: true });
    if (el.dataset.olat) {
      const o = [+el.dataset.olat, +el.dataset.olon];
      pts.push(o);
      L.circleMarker(o, { radius: 7, color: '#fff', weight: 2, fillColor: '#16A34A', fillOpacity: 1 }).addTo(m).bindTooltip(el.dataset.on || 'תחנת המוצא', { direction: 'top', offset: [0, -8] });
    }
    if (pts.length > 1 && (pts[0][0] !== pts[1][0] || pts[0][1] !== pts[1][1])) m.fitBounds(pts, { padding: [28, 28], maxZoom: 15 }); else m.setView(b, 14);
    CMAPS.push(m);
  });
}
function depBody(d, s, opRef, sib) {
  const plate = d.ride && d.ride.vehicle_ref;
  let h = '';
  if (!plate && d.ride && d.ride.bad) h += `<div class="odd">החברה דיווחה לנסיעה הזאת את מספר הרכב ${esc(d.ride.bad)}, אבל רכב כזה לא קיים במאגר הרכבים. כנראה זה מספר זמני, ולכן עוד לא ידוע איזה רכב ייסע.</div>`;
  if (dblOf(d)) h += `<div class="odd">החברה שיבצה לנסיעה הזאת ${d.ride.vehicles.length} רכבים: ${d.ride.vehicles.map(v => esc(norm(v))).join(', ')}. כנראה רק אחד מהם ייסע. ההערכה כאן היא ל-${esc(norm(d.ride.vehicle_ref))}${d.ride.dblWhy === 'late' ? `, כי ${esc(norm(d.ride.vehicles[0]))} לא יספיק להגיע בזמן` : d.ride.dblWhy ? ', כי הוא יכול לצאת בזמן' : ''}.</div>`;
  if (s.verdict) h += `<div class="vline ${s.verdict.cls ? 't-' + s.verdict.cls : ''}"><b>${s.verdict.txt}</b>${/^v-/.test(s.verdict.cls || '') ? '<span class="why">· הערכה בלבד</span>' : ''}</div>`;
  const tl = plate && !d.active && s.verdict && s.verdict.cls !== 'p-unk' && s.short !== 'ממתין בתחנת המוצא' ? timeline(d) : '';
  if (tl) h += tl; else if (s.long) h += `<div class="now">${s.long}</div>`;
  h += relNotes(d, sib);
  if (plate) h += vmapHTML(d);
  if (plate) h += fleetGrid(plate, opRef) + `<button class="more" data-v="${esc(norm(plate))}">כל הנסיעות של הרכב ←</button>`;
  return h;
}

/* ===== חיפוש לפי קו ===== */
const PLANNED = {};
const GROUPS = {}; // מספר קו -> קבוצות (חברה + מק"ט)
async function lineGroups(num) {
  if (GROUPS[num]) return GROUPS[num];
  const r = await api('/gtfs_routes/list', { route_short_name: num, date_from: ilDate(0), date_to: ilDate(0), limit: 300 });
  const g = {};
  for (const x of r) {
    ROUTES[x.line_ref] = x;
    if (x.route_type && x.route_type !== '3') continue; // רק אוטובוסים (בלי רכבת קלה)
    const k = x.operator_ref + '-' + x.route_mkt;
    (g[k] = g[k] || { key: k, op: x.operator_ref, agency: x.agency_name, mkt: x.route_mkt, routes: [] }).routes.push(x);
  }
  const all = Object.values(g), list = all.filter(x => ours(x.op)).sort((a, b) => a.agency.localeCompare(b.agency, 'he') || a.mkt.localeCompare(b.mkt));
  list.others = all.filter(x => !ours(x.op)); // קווים בשם הזה של חברות אחרות
  for (const G of list) {
    G.routes.sort((a, b) => a.route_direction.localeCompare(b.route_direction) || a.route_alternative.localeCompare(b.route_alternative));
    G.dirs = [...new Set(G.routes.map(r => r.route_direction))];
    // לכל כיוון — החלופה הראשית קובעת את המוצא והיעד
    G.dmain = {};
    for (const dr of G.dirs) {
      const rs = G.routes.filter(r => r.route_direction === dr);
      G.dmain[dr] = rs.find(r => r.route_alternative === '#' || r.route_alternative === '0') || rs[0];
    }
  }
  return (GROUPS[num] = list);
}
async function loadLine(tok) {
  const num = VIEW.num;
  if (!/^[0-9א-ת]{1,5}$/.test(num)) { msg('מספר קו לא תקין.', true); return; }
  stage(tok, `מחפש את קו ${num}…`);
  // היעדים (הקו בזמן) והנוסעים נטענים ברקע; מחכים להם רק כשצריך אותם להצגה
  const lhP = loadLH();
  const waitLH = async () => {
    const lhWait = setTimeout(() => stage(tok, 'טוען את רשימת הקווים והיעדים (פעם אחת)…'), 1500);
    await lhP;
    clearTimeout(lhWait);
  };
  const groups = await lineGroups(num);
  if (tok !== TOKEN) return;
  if (!groups.length) { msg(`לא נמצא קו ${esc(num)} שפועל היום.${/^\d+$/.test(num) ? ` <a href="#s=${esc(num)}">לחפש תחנה שהקוד שלה ${esc(num)}?</a>` : ''}`, true); return; }
  // קו ועיר ("4 קרית גת") — רק הקווים שעוברים בעיר הזאת
  let gs = groups;
  if (VIEW.city) {
    await waitLH();
    if (tok !== TOKEN) return;
    gs = groups.filter(g => hayHas(groupHay(g), VIEW.city));
    if (!gs.length) {
      const cs = [...new Set(groups.flatMap(g => { const e = ends(g.dmain[g.dirs[0]]); return e.city ? [e.city] : [e.fr, e.to].map(x => String(x || '').split(',')[0].trim()); }).filter(Boolean))];
      msg(`לא נמצא היום קו ${esc(num)} ב${esc(VIEW.city)}.${cs.length ? `<div class="why">קו ${esc(num)} נוסע ב: ${esc(cs.slice(0, 12).join(', '))}${cs.length > 12 ? ' ועוד' : ''}</div>` : ''}<div class="why"><a href="#l=${encodeURIComponent(num)}">לכל הקווים ${esc(num)}</a> · <a href="#" id="asStop">לחפש תחנה בשם הזה</a></div>`, true);
      const a = $('#asStop');
      if (a) a.addEventListener('click', e => { e.preventDefault(); $('#q').value = VIEW.city + ' ' + num; suggest(true); });
      return;
    }
  }
  const G = gs.find(g => g.key === VIEW.g) || (gs.length === 1 ? gs[0] : null);
  if (!G) { await waitLH(); if (tok === TOKEN) renderPicker(gs, num, VIEW.city); return; }
  CUR_G = G;   // הקו שמוצג (גם כשנבחר לבד לפי העיר) — לכפתורים "לרשימה שלי" ו"החלף כיוון"
  DIRF = G.dirs.includes(VIEW.d) ? VIEW.d : G.dirs[0];
  const picker = groups.length > 1;

  stage(tok, 'טוען את הנסיעות ומיקומי האוטובוסים…');
  const refs = G.routes.map(r => r.line_ref);
  const now = Date.now();
  // כל הבקשות יוצאות יחד: הנסיעות ב-SIRI, לוח הזמנים ומשך הנסיעה הרגיל (לא מחכים לו להצגה הראשונה)
  const profP = ensureProfiles(refs);
  const gzP = plannedTrips(refs).catch(() => []);
  // לוח הזמנים (GTFS) — נשמר עשר דקות. עם תאריך הקו (gtfs_route__date) השרת עונה בעשירית שנייה במקום כמה שניות
  const pk = G.key;
  if (!PLANNED[pk] || now - PLANNED[pk].at > 10 * MIN) {
    PLANNED[pk] = { at: now, p: api('/gtfs_rides/list', { gtfs_route__line_refs: refs.join(','), gtfs_route__date_from: ilDate(-1), gtfs_route__date_to: ilDay(now + 125 * MIN), start_time_from: iso(now - 25 * MIN), start_time_to: iso(now + 125 * MIN), limit: 800 }).catch(() => { PLANNED[pk].at = 0; return []; }) };
  }
  const plannedP = PLANNED[pk].p;
  const siri = await api('/siri_rides/list', { siri_route__line_refs: refs.join(','), scheduled_start_time_from: iso(now - 4 * HOUR), scheduled_start_time_to: iso(now + 125 * MIN), limit: 3000 });
  if (tok !== TOKEN) return;
  const started = siri.filter(r => T(r.scheduled_start_time) <= now + 10 * MIN);
  const [locs, planned0, gz] = await Promise.all([latestLocs(started.map(r => r.id)), plannedP, gzP, waitLH()]);
  if (tok !== TOKEN) return;
  const planned = planned0.filter(p => T(p.start_time) >= now - 20 * MIN && T(p.start_time) <= now + 120 * MIN);

  // היציאות: לוח הזמנים (GTFS), מותאם לנסיעות שב-SIRI לפי קו ושעה
  const sKey = r => r.siri_route__line_ref + '|' + T(r.scheduled_start_time);
  const sBy = {};
  // אותה נסיעה פעמיים (שובץ רכב אחר) — החדשה (id גבוה יותר) גוברת. נסיעות שונות באותה שעה (תגבור) — כל אחת לחוד
  const sByJ = {};
  for (const r of siri) { const k = sKey(r) + '|' + jid(r); if (!sByJ[k] || sByJ[k].id < r.id) sByJ[k] = r; }
  for (const r of Object.values(sByJ)) (sBy[sKey(r)] = sBy[sKey(r)] || []).push(r);
  const deps = [], seen = new Set(), usedR = new Set();
  for (const p of planned) {
    const k = p.gtfs_route__line_ref + '|' + T(p.start_time);
    if (seen.has(k)) continue;
    seen.add(k);
    const pj = String(p.journey_ref || '').split('_')[0], c = sBy[k] || [];
    const r = c.find(x => jid(x) === pj) || c.find(x => zeroJ(x)) || (c.length === 1 ? c[0] : null);
    if (r) usedR.add(r.id);
    deps.push({ ref: p.gtfs_route__line_ref, t: T(p.start_time), ride: r || null, pj });
  }
  for (const r of Object.values(sByJ)) {
    const t = T(r.scheduled_start_time);
    // נסיעה ששודרה בלי נסיעה בלוח הזמנים באותה שעה — שורה משלה, עם תגית "לא בלוח הזמנים הרשמי"
    if (zeroJ(r) && planned0.length && !planned0.some(p => p.gtfs_route__line_ref === r.siri_route__line_ref && Math.abs(T(p.start_time) - t) <= MIN)) r.unm = true;
    if (usedR.has(r.id) || t < now - 20 * MIN) continue;
    if (seen.has(sKey(r)) && zeroJ(r)) continue;   // "-0" באותה שעה כמו נסיעה בלוח — אותה נסיעה, לא תגבור
    deps.push({ ref: r.siri_route__line_ref, t, ride: r, ext: seen.has(sKey(r)) });
    seen.add(sKey(r));
  }
  // השיבוץ מראש מהשרת: לנסיעה בלי רכב — הרכב המשובץ; נסיעה שאין בלוח הזמנים של Open Bus — שורה חדשה.
  // נסיעה שכבר משודרת ב-SIRI נשארת כמו שהיא (זה הרכב שבאמת יצא)
  // לפי מזהה הנסיעה; נסיעה אחרת באותו קו ובאותה שעה — תגבור, שורה משלה
  const gzJ = new Set(gz.map(x => x.route_id + '|' + T(x.departure) + '|' + x.journey));
  const jOf = d => d.ride && !d.ride.gz ? jid(d.ride) : d.gzj || d.pj || '';
  for (const x of gz) {
    const t = T(x.departure), k = x.route_id + '|' + t, j = String(x.journey || '');
    if (!isFinite(t) || t < now - 20 * MIN) continue;
    const same = deps.filter(d => d.ref + '|' + d.t === k);
    const d = same.find(d => jOf(d) === j) || same.find(d => !d.ride && !d.gzj && !(d.pj && gzJ.has(k + '|' + d.pj)));
    if (d) { d.gzj = j; if (!d.ride && x.vehicles && x.vehicles.length) d.ride = gzRide(x); }
    else deps.push({ ref: x.route_id, t, gzj: j, ext: same.length > 0, ride: x.vehicles && x.vehicles.length ? gzRide(x) : null });
  }
  deps.sort((a, b) => a.t - b.t);
  // מה בדרך ומה עוד לא יצא — מחושב מחדש בכל הצגה, כי "הסתיים" תלוי במשך הנסיעה (שמגיע אחר כך)
  const split = () => {
    const fc = freshCut();
    const active = started.filter(r => locs[r.id] && T(locs[r.id].recorded_at_time) >= fc && !finished(r, locs[r.id]) && (locs[r.id].distance_from_journey_start || 0) > 150);
    const activeIds = new Set(active.map(r => r.id));
    const upcoming = deps.filter(d => !(d.ride && activeIds.has(d.ride.id)) && !(d.ride && locs[d.ride.id] && finished(d.ride, locs[d.ride.id])));
    const act = active.map(r => ({ ref: r.siri_route__line_ref, t: T(r.scheduled_start_time), ride: r, active: true, loc: locs[r.id], est: estEnd(r, locs[r.id]) }));
    return { upcoming, act, active };
  };
  const first = split();
  await enrich(tok, first.upcoming, first.active.map(r => r.vehicle_ref), pending => { const x = split(); renderLine({ G, picker, act: x.act, upcoming: x.upcoming, num }, pending); }, profP);
}
// בחירת קו: כרטיס לכל חברה וכיוון — מוצא ← יעד, כמו בהקו בזמן. שלוש שורות, והשאר מאחורי "עוד"
function renderPicker(groups, num, city) {
  const cards = [];
  for (const g of groups) for (const dr of g.dirs) cards.push({ g, dr, e: ends(g.dmain[dr]) });
  // קווים מהערים שלי ראשונים (האזור האישי; sort יציב — שאר הסדר נשמר)
  if (MYCS.length) { for (const c of cards) c.my = MYCS.some(x => hayHas(groupHay(c.g), x)); cards.sort((a, b) => (b.my ? 1 : 0) - (a.my ? 1 : 0)); }
  const per = matchMedia('(min-width:560px)').matches ? 3 : 2, lim = per * 3;
  const hid = cards.length > lim + 1 ? cards.length - lim : 0;
  const cardsHTML = cards.map((c, i) => `<button class="pick${hid && i >= lim ? ' x' : ''}" data-hay="${esc(groupHay(c.g))}" title="${esc(c.e.title || '')}" data-g="${esc(c.g.key)}" data-d="${esc(c.dr)}">
      <span class="pop">${esc(c.g.agency)}${c.e.city ? ` · <b>${esc(c.e.city)}</b>` : ''}${c.my && window.KBMyCityTag ? KBMyCityTag() : ''}</span>${endsHTML(c.e)}</button>`).join('');
  $('#out').innerHTML = `<div class="rhead"><span class="lchip lg">${esc(num)}</span><span><b>${city ? `קו ${esc(num)} ב${esc(city)}` : `${groups.length} קווים בשם הזה`}</b><small>${city ? `${groups.length} קווים · ` : ''}בחרו לאן</small></span></div>
    ${cards.length > lim ? `<input id="pf" class="pf" type="search" placeholder="סינון לפי עיר, תחנה או חברה (למשל קרית גת)" aria-label="סינון הקווים">` : ''}
    <div class="picks">${cardsHTML}</div><div id="pnone" class="msg" hidden>אין קו כזה ברשימה.</div>${hid ? `<button class="pmore" id="pmore">עוד ${hid} ▾</button>` : ''}`;
  dropMap();
  bindOut();
  const m = $('#pmore'), f = $('#pf');
  if (m) m.addEventListener('click', () => { document.querySelectorAll('.pick.x').forEach(b => b.classList.remove('x')); m.remove(); });
  if (f) f.addEventListener('input', () => {
    // אותה השוואה כמו בחיפוש: קריית/קרית, גרשיים, "ק. גת"; מספר הקו עצמו לא מסנן
    const w = cityNorm(f.value).trim().split(' ').filter(x => x && x !== num);
    let n = 0;
    document.querySelectorAll('.pick').forEach(b => {
      const hay = cityNorm(b.textContent) + '|' + b.dataset.hay;
      const ok = w.every(x => hay.includes(x));
      b.hidden = !ok; if (ok) n++;
      if (w.length) b.classList.remove('x');
    });
    if (w.length && m) m.hidden = true; else if (m) { m.hidden = false; document.querySelectorAll('.pick').forEach((b, i) => b.classList.toggle('x', i >= lim)); }
    $('#pnone').hidden = n > 0;
  });
}
/* ===== הרשימה שלי: כמה קווים יחד, לשעתיים הקרובות, להדפסה ===== */
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* בלי שמירה */ } } };
const okItems = a => (Array.isArray(a) ? a : []).filter(x => x && typeof x.n === 'string' && x.n && typeof x.k === 'string' && x.k).slice(0, 40).map(x => ({ n: x.n, k: x.k, d: String(x.d || '') }));
// עוד רשימות בשם ("בוקר", "תחנה 23060") — עד 20 רשימות של עד 40 קווים
const okLists = a => (Array.isArray(a) ? a : []).filter(x => x && typeof x.name === 'string' && x.name.trim()).slice(0, 20).map(x => ({ name: x.name.trim().slice(0, 40), items: okItems(x.items) }));
/* ההדפסה (נחמיה 20.12): רגילה או צפופה; אילו עמודות; כותרת משלי. ברירת המחדל מהאזור האישי; tpat — מתי הוחלה הגדרה משם */
const okHide = h => (Array.isArray(h) ? h : []).filter(x => x === 'to' || x === 'ag');
const okPrint = v => (v && typeof v === 'object' ? { d: v.d === true, hide: okHide(v.hide), t: typeof v.t === 'string' ? v.t.slice(0, 80) : '', tpat: +v.tpat || 0 } : null);
const okSeen = a => (Array.isArray(a) ? a.map(String).slice(-200) : []);
let LIST = okItems(LS.get('lb-list', []));
let LISTS = okLists(LS.get('lb-lists', []));
let PR = okPrint(LS.get('lb-print', null)) || { d: TP.pdense === true, hide: okHide(TP.phide), t: '', tpat: 0 };
/* הרשימות, ההדפסה והקווים שכבר נכנסו (seen) נשמרים גם בחשבון (user_metadata.lbl), כדי שיופיעו בכל מכשיר ובאזור האישי.
   בלי חשבון — רק בדפדפן. lb-owner: של איזה חשבון מה שבדפדפן (משתמש אחר — לא מאחדים). lb-dirty: שדות ששונו כאן ועוד
   לא נשמרו בחשבון — רק הם נשלחים, אחרי קריאה טרייה מהשרת, ושאר השדות נשארים כמו בחשבון. בלי שינוי מקומי — החשבון קובע */
const FIELDS = { list: () => LIST, lists: () => LISTS, print: () => PR, seen: () => okSeen(LS.get('lb-myl-seen', [])) };
let accTimer = 0, accBusy = Promise.resolve();
const accUser = () => (window.KBAccount && KBAccount.user()) || null;
const freshMeta = () => KBAccount.client().then(c => c.auth.getUser()).then(r => (r && r.data && r.data.user) || null);
function markDirty(f) {
  const u = accUser(), d = LS.get('lb-dirty', {});
  d[f] = 1; LS.set('lb-dirty', d);
  if (u && !LS.get('lb-owner', '')) LS.set('lb-owner', u.id);
  accPush();
}
function listSave() { LS.set('lb-list', LIST); markDirty('list'); }
function listsSave() { LS.set('lb-lists', LISTS); markDirty('lists'); }
function prSave() { LS.set('lb-print', PR); markDirty('print'); }
function accPush() {
  if (!accUser()) return;
  clearTimeout(accTimer);
  accTimer = setTimeout(() => { accBusy = accBusy.then(pushNow, pushNow); }, 300);
}
async function pushNow() {
  const u0 = accUser(); if (!u0) return;
  const owner = LS.get('lb-owner', '');
  if (owner && owner !== u0.id) return;   // מה שבדפדפן שייך לחשבון אחר
  const dirty = LS.get('lb-dirty', {}), fs = Object.keys(dirty).filter(f => FIELDS[f]);
  if (!fs.length) return;
  try {
    const u = await freshMeta(); if (!u || u.id !== u0.id) return;
    const cur = (u.user_metadata || {}).lbl, out = cur && typeof cur === 'object' ? { ...cur } : {};
    for (const f of fs) out[f] = f === 'seen' ? [...new Set(okSeen(out.seen).concat(FIELDS.seen()))].slice(-200) : FIELDS[f]();
    await KBAccount.setMeta({ lbl: out });
    const now = LS.get('lb-dirty', {}); for (const f of fs) if (JSON.stringify(FIELDS[f]()) === JSON.stringify(out[f]) || f === 'seen') delete now[f];
    LS.set('lb-dirty', now); LS.set('lb-owner', u.id);
  } catch (e) { /* נשאר מסומן, וננסה שוב בפעם הבאה */ }
}
/* קריאה מהחשבון: בטעינה, וכשחוזרים ללשונית. שדה ששונה כאן ועוד לא נשמר (dirty) — מאחדים ושולחים; אחר — מהחשבון */
async function accSync() {
  if (!window.KBAccount) return false;
  const u0 = await KBAccount.ready().catch(() => null);
  if (!u0) return false;
  const u = await freshMeta().catch(() => u0) || u0;
  const owner = LS.get('lb-owner', ''), mine = !owner || owner === u.id;
  const a = (u.user_metadata || {}).lbl || {}, dirty = mine ? LS.get('lb-dirty', {}) : {};
  // דפדפן שעוד לא חובר לחשבון: מה שכבר נשמר בו נחשב שינוי מקומי, כדי שיתאחד עם החשבון ולא יימחק
  if (!owner) { if (LIST.length) dirty.list = 1; if (LISTS.length) dirty.lists = 1; if (LS.get('lb-print', null)) dirty.print = 1; LS.set('lb-dirty', dirty); }
  const before = JSON.stringify([LIST, LISTS, PR]);
  const al = okItems(a.list), als = okLists(a.lists), ap = okPrint(a.print);
  if (dirty.list) LIST = LIST.concat(al.filter(x => !LIST.some(y => y.k === x.k && y.d === x.d))).slice(0, 40); else LIST = al;
  if (dirty.lists) LISTS = LISTS.concat(als.filter(x => !LISTS.some(y => y.name === x.name))).slice(0, 20); else LISTS = als;
  if (!dirty.print && ap) PR = ap;
  const seen = [...new Set(okSeen(a.seen).concat(mine ? FIELDS.seen() : []))].slice(-200);
  LS.set('lb-list', LIST); LS.set('lb-lists', LISTS); LS.set('lb-print', PR); LS.set('lb-myl-seen', seen);
  if (!mine) LS.set('lb-dirty', {});
  LS.set('lb-owner', u.id);
  if (Object.keys(dirty).length || okSeen(a.seen).length !== seen.length) { const d = LS.get('lb-dirty', {}); if (okSeen(a.seen).length !== seen.length) d.seen = 1; LS.set('lb-dirty', d); accPush(); }
  return JSON.stringify([LIST, LISTS, PR]) !== before;
}
// לכמה זמן קדימה הרשימה (האזור האישי): 2 או 4 שעות, או עד סוף היום. מספר הרישוי מגיע רק כשעתיים מראש
function listMinutes() {
  if (TP.hours === 4) return 240;
  if (TP.hours === 'day') { const [h, m] = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Jerusalem', hour12: false }).split(':').map(Number); return Math.max(120, 24 * 60 - (h * 60 + m)); }
  return 120;
}
const spanText = mins => mins === 120 ? 'בשעתיים הקרובות' : mins === 240 ? 'ב-4 השעות הקרובות' : 'עד סוף היום';
/* הקווים שלי (האזור האישי) נכנסים לרשימה שלי, בשני הכיוונים. כל קו נכנס פעם אחת (lb-myl-seen),
   כך שקו שהורד מהרשימה בתוך הכלי לא חוזר */
async function mergeMyLines() {
  const mine = window.KBMyLines ? KBMyLines() : [];
  if (!TP.myl || !mine.length) return false;
  const seen = okSeen(LS.get('lb-myl-seen', [])), n0 = seen.length;
  let added = false;
  for (const l of mine.filter(x => !seen.includes(String(x.m)))) {
    const G = (await lineGroups(String(l.n)).catch(() => [])).find(g => String(g.mkt) === String(l.m));
    if (!G) continue;   // לא פועל היום — ננסה בכניסה הבאה
    for (const d of G.dirs) if (!inList(G.key, d)) { LIST.push({ n: String(l.n), k: G.key, d }); added = true; }
    seen.push(String(l.m));
  }
  if (seen.length !== n0) { LS.set('lb-myl-seen', seen); markDirty('seen'); }
  if (added) listSave();
  return added;
}
const inList = (k, d) => LIST.some(x => x.k === k && x.d === d);
const listHash = items => '#m=' + items.map(x => [x.n, x.k, x.d].map(encodeURIComponent).join('~')).join(',');
function listParse(v) { return String(v || '').split(',').map(p => p.split('~').map(decodeURIComponent)).filter(a => a.length === 3 && a[0] && a[1]).map(([n, k, d]) => ({ n, k, d })); }
async function loadList(tok) {
  const items = VIEW.items;
  if (!items.length) { msg('הרשימה ריקה. חפשו קו ולחצו "+ לרשימה שלי" — אפשר להוסיף כמה קווים, ולקבל את כל היציאות שלהם בטבלה אחת להדפסה.'); return; }
  stage(tok, 'טוען את הקווים ברשימה…');
  const parts = [];
  for (const it of items) {
    const G = (await lineGroups(it.n)).find(g => g.key === it.k);
    if (!G) { parts.push({ it, G: null, refs: [] }); continue; }
    parts.push({ it, G, refs: G.routes.filter(r => r.route_direction === it.d).map(r => r.line_ref) });
  }
  if (tok !== TOKEN) return;
  const refs = parts.flatMap(x => x.refs), opOf = {}, itOf = {};
  for (const x of parts) for (const r of x.refs) { opOf[r] = x.G.op; itOf[r] = x; }
  const now = Date.now(), span = listMinutes();
  stage(tok, 'טוען את הנסיעות והרכבים המשובצים…');
  const [planned, siri, gz] = await Promise.all([
    refs.length ? Promise.all(chunks(refs, 30).map(c => api('/gtfs_rides/list', { gtfs_route__line_refs: c.join(','), gtfs_route__date_from: ilDate(-1), gtfs_route__date_to: ilDay(now + (span + 5) * MIN), start_time_from: iso(now - 10 * MIN), start_time_to: iso(now + span * MIN), limit: 5000 }))).then(a => a.flat()) : [],
    refs.length ? Promise.all(chunks(refs, 30).map(c => api('/siri_rides/list', { siri_route__line_refs: c.join(','), scheduled_start_time_from: iso(now - 10 * MIN), scheduled_start_time_to: iso(now + span * MIN), limit: 3000 }))).then(a => a.flat()) : [],
    plannedTrips(refs).catch(() => []),
    loadLH(), loadFleet(),
  ]);
  if (tok !== TOKEN) return;
  // שורה לכל נסיעה (מזהה הנסיעה): בתגבור כמה אוטובוסים באותו קו ובאותה שעה — כל אחד בשורה משלו
  const rows = {}, key = (ref, t, j) => ref + '|' + t + '|' + (j || '');
  const row = (ref, t, j) => {
    const k = key(ref, t, j); if (rows[k]) return rows[k];
    // נסיעה שבלוח בלי רכב עדיין (בלי מזהה, או עם מזהה שלא הגיע מהשרת) — מקבלת את הנסיעה הראשונה באותה שעה
    const free = Object.values(rows).find(r => r.ref === String(ref) && r.t === t && !r.plates.length && !r.claim);
    if (free) { free.claim = true; rows[k] = free; return free; }
    const ext = Object.values(rows).some(r => r.ref === String(ref) && r.t === t);
    return (rows[k] = { ref: String(ref), t, plates: [], ext, claim: true });
  };
  for (const p of planned) { const t = T(p.start_time); if (t >= now - 10 * MIN) rows[key(p.gtfs_route__line_ref, t, String(p.journey_ref || '').split('_')[0])] = { ref: String(p.gtfs_route__line_ref), t, plates: [] }; }
  for (const x of gz) {
    const t = T(x.departure); if (!isFinite(t) || t < now - 10 * MIN) continue;
    const r = row(x.route_id, t, String(x.journey || ''));
    for (const v of x.vehicles || []) { const g = gzRide({ ...x, vehicles: [v] }); if (g.vehicle_ref && !r.plates.includes(norm(g.vehicle_ref))) r.plates.push(norm(g.vehicle_ref)); }
  }
  // מה שכבר משודר ב-SIRI גובר: זה הרכב שבאמת יוצא
  for (const s of siri) {
    const t = T(s.scheduled_start_time);
    if (!s.vehicle_ref || t < now - 10 * MIN) continue;
    row(s.siri_route__line_ref, t, zeroJ(s) ? '' : jid(s)).plates = [norm(s.vehicle_ref)];
  }
  const list = [...new Set(Object.values(rows))].filter(r => itOf[r.ref]).sort((a, b) => a.t - b.t || (a.ext ? 1 : 0) - (b.ext ? 1 : 0));
  renderList(parts, list, opOf, itOf, span);
}
let LASTL = null;
function renderList(parts, list, opOf, itOf, span = 120, at = Date.now()) {
  const list0 = list;
  const chips = parts.map((x, i) => `<span class="lchipx"><span class="lchip">${esc(x.it.n)}</span>${x.G ? esc(toLabel(x.G.dmain[x.it.d] || x.G.routes[0])) + ' · ' + esc(x.G.agency) : 'לא פועל היום'}${VIEW.items === LIST || listHash(VIEW.items) === listHash(LIST) ? `<button class="lx" data-lx="${i}" aria-label="להוריד את קו ${esc(x.it.n)} מהרשימה">×</button>` : ''}</span>`).join('');
  const mine = listHash(VIEW.items) === listHash(LIST);
  const plateTd = (r) => r.plates.length ? r.plates.map(p => `<span class="plate${isKab(p, opOf[r.ref]) ? ' kab' : ''}">${esc(p)}</span>${notInFleet(p) ? '<small class="nof">לא במאגר</small>' : ''}`).join(' ') + ((r.dense ? r.dbl : r.plates.length > 1) ? '<small class="nof">שיבוץ כפול</small>' : '') + (r.dense && r.miss ? `<small class="unk"> + ${r.miss} בלי רכב ידוע</small>` : '') : (CHK[r.ref] === 'fail' ? '<span class="unk">לא נטען</span>' : '<span class="unk">אין מידע</span>');
  // צפופה: כל האוטובוסים של אותו קו באותה דקה (תגבור) בשורה אחת, ×N ליד הקו
  if (PR.d) {
    const m = new Map();
    for (const r of list) {
      const k = r.ref + '|' + r.t, x = m.get(k) || m.set(k, { ref: r.ref, t: r.t, plates: [], n: 0, miss: 0, dbl: false, dense: true }).get(k);
      x.n++; if (!r.plates.length) x.miss++; if (r.plates.length > 1) x.dbl = true;
      for (const p of r.plates) if (!x.plates.includes(p)) x.plates.push(p);
    }
    list = [...m.values()];
  }
  const known = PR.d ? list0.filter(r => r.plates.length).length : list.filter(r => r.plates.length).length, total = list0.length;
  const showTo = !PR.hide.includes('to'), showAg = !PR.hide.includes('ag');
  const trOf = r => `<tr><td class="tm">${hm(r.t)}</td><td><span class="lchip">${esc(itOf[r.ref].it.n)}</span>${r.dense ? (r.n > 1 ? ` <b class="xn">×${r.n}</b>` : '') : (r.ext ? ' ' + EXT_TAG : '')}</td>${showTo ? `<td class="to">${esc(toLabel(ROUTES[r.ref] || itOf[r.ref].G.dmain[itOf[r.ref].it.d]))}</td>` : ''}${showAg ? `<td class="ag">${esc(itOf[r.ref].G.agency)}</td>` : ''}<td class="pl">${plateTd(r)}</td></tr>`;
  const THEAD = `<thead><tr><th>יציאה</th><th>קו</th>${showTo ? '<th>יעד</th>' : ''}${showAg ? '<th>חברה</th>' : ''}<th>מספר רישוי</th></tr></thead>`;
  // תצוגה (האזור האישי): טבלה אחת לפי השעה, או טבלה לכל קו
  const tables = TP.playout === 'line'
    ? parts.map(x => list.filter(r => itOf[r.ref] === x)).filter(rs => rs.length).map(rs => `<div class="ltw"><table class="ltab${PR.d ? ' dense' : ''}">${THEAD}<tbody>${rs.map(trOf).join('')}</tbody></table></div>`).join('')
    : `<div class="ltw"><table class="ltab${PR.d ? ' dense' : ''}">${THEAD}<tbody>${list.map(trOf).join('')}</tbody></table></div>`;
  const named = LISTS.findIndex(x => listHash(x.items) === listHash(VIEW.items));
  const saved = LISTS.map((x, i) => `<span class="lchipx"><a href="${listHash(x.items)}">${esc(x.name)} (${x.items.length})</a><button class="lx" data-lsdel="${i}" aria-label="למחוק את הרשימה ${esc(x.name)}">×</button></span>`).join('');
  const pbar = `<div class="pbar noprint" role="group" aria-label="הגדרות ההדפסה"><small class="why">הדפסה:</small>
      <span class="seg"><button type="button" data-pd="0" class="${PR.d ? '' : 'on'}" aria-pressed="${!PR.d}">רגילה</button><button type="button" data-pd="1" class="${PR.d ? 'on' : ''}" aria-pressed="${PR.d}">צפופה</button></span>
      <label><input type="checkbox" data-ph="to"${showTo ? ' checked' : ''}> יעד</label><label><input type="checkbox" data-ph="ag"${showAg ? ' checked' : ''}> חברה</label>
      <input type="text" id="ptitle" maxlength="80" placeholder="כותרת להדפסה (לא חובה)" value="${esc(PR.t)}" aria-label="כותרת להדפסה"></div>`;
  $('#out').innerHTML = `${PR.t ? `<h2 class="ptitle">${esc(PR.t)}</h2>` : ''}<div class="rhead${PR.d ? ' dense' : ''}"><span><b>${named >= 0 && !mine ? esc(LISTS[named].name) : 'הרשימה שלי'} · ${parts.length} קווים</b><small>יציאות מתחנת המוצא ${spanText(span)} · רכב ידוע ל-${known} מתוך ${total} · עודכן ב-${hm(at)}</small></span></div>
    <div class="lchips">${chips}</div>
    <div class="acts noprint"><button class="act" id="lprint">הדפסה</button>${mine ? '' : `<button class="act" id="lmine">לשמור כרשימה שלי</button>`}<button class="act" id="lname">${named >= 0 ? 'שמירה בשם אחר' : 'שמירה כרשימה בשם…'}</button><a class="act" href="#">+ להוסיף קו (חיפוש)</a></div>
    ${pbar}
    ${saved ? `<div class="lchips noprint"><small class="why">הרשימות שלי:</small>${LIST.length ? `<span class="lchipx"><a href="${listHash(LIST)}">הרשימה שלי (${LIST.length})</a></span>` : ''}${saved}</div>` : ''}
    ${list.length ? tables : `<div class="msg">אין יציאות ${spanText(span)}.</div>`}
    <div class="why${PR.d ? ' noprint' : ''}">מספר הרישוי מגיע עד שעתיים לפני היציאה, רק אחרי שהחברה שיבצה רכב. "לא במאגר" — מספר שלא נמצא בצי הרכבים של משרד התחבורה.</div>`;
  LASTL = [parts, list0, opOf, itOf, span, at];
  dropMap();
  bindOut();
}
function renderLine({ G, picker, act, upcoming, num }, pending) {
  const now = Date.now();
  const dirOf = ref => (ROUTES[ref] || {}).route_direction;
  const dirRoute = dir => G.routes.find(r => r.route_direction === dir);
  const other = G.dirs.find(d => d !== DIRF);
  const e = ends(G.dmain[DIRF] || dirRoute(DIRF));
  const acts0 = (other ? `<button class="act" data-dir="${esc(other)}"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7 7h11l-3-3M17 17H6l3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>החלף כיוון</button>` : '') +
    (picker ? `<button class="act" data-pick="1">קו ${esc(num)} אחר</button>` : '') +
    (inList(G.key, DIRF) ? `<button class="act on" data-lrm="1">✓ ברשימה שלי</button>` : `<button class="act" data-ladd="1">+ לרשימה שלי</button>`) +
    (LIST.length ? `<a class="act" href="${listHash(LIST)}">הרשימה שלי (${LIST.length})</a>` : '');
  const fd = x => dirOf(x) === DIRF;
  const up = upcoming.filter(d => fd(d.ref));
  let bad = false;
  const ups = up.map(d => {
    const s = depState(d, pending), plate = d.ride && d.ride.vehicle_ref;
    if (plate && s.verdict && s.verdict.cls === 'v-bad') bad = true;
    const dirT = '';
    return card('d' + d.ref + '-' + d.t + (d.ext ? '-' + (d.gzj || jid(d.ride)) : ''), {
      ...(nt => ({ time: hm(nt || d.t), was: nt ? hm(d.t) : '', sub: nt ? 'יציאה באיחור' : d.t < now ? 'היה אמור לצאת' : 'בעוד ' + Math.max(0, Math.round((d.t - now) / MIN)) + ' דק׳' }))(lateDep(d)),
      plate: plate ? norm(plate) : '', bad: d.ride && d.ride.bad, nof: notInFleet(plate), kab: plate && isKab(plate, G.op), off: d.ride && d.ride.unm, dbl: dblOf(d), ext: d.ext, chk: CHK[String(d.ref)], short: esc(s.short), pill: pillOf(s, pending), body: dirT + depBody(d, s, G.op, upcoming),
    });
  }).join('');
  const a = act.filter(d => fd(d.ref)).sort((x, y) => x.t - y.t);
  const acts = a.map(d => {
    const e = d.est, l = d.loc;
    const body = `<div class="now">${esc(toLabel(ROUTES[d.ref]))} · יצא ב-${hm(d.t)}${e ? ` · צפוי לסיים בסביבות <b>${hm(e.end)}</b>` : ''}</div>
      ${e && e.frac != null ? `<div class="prog"><i style="width:${Math.round(e.frac * 100)}%"></i></div>` : ''}
      ${vmapHTML(d) || `<div class="why">מיקום מ-${hm(T(l.recorded_at_time))}</div>`}${l.velocity != null ? `<div class="why">${l.velocity} קמ״ש</div>` : ''}
      ${fleetGrid(d.ride.vehicle_ref, G.op)}<button class="more" data-v="${esc(norm(d.ride.vehicle_ref))}">כל הנסיעות של הרכב ←</button>`;
    return card('a' + d.ride.id, { time: hm(d.t), sub: 'יצא', plate: norm(d.ride.vehicle_ref), kab: isKab(d.ride.vehicle_ref, G.op), short: esc(depState(d).short.replace(/^בדרך · /, '')), pill: { cls: 'v-run', txt: 'בדרך' }, body });
  }).join('');
  const known = up.filter(d => d.ride && d.ride.vehicle_ref).length;
  $('#out').innerHTML = `<div class="rhead"><span class="lchip lg">${esc(num)}</span><span class="rt" title="${esc(e.title || '')}"><span class="pop">${esc(G.agency)}${e.city ? ` · <b>${esc(e.city)}</b>` : ''}</span><span class="ends">${endsHTML(e)}</span></span></div>
    ${acts0 ? `<div class="acts">${acts0}</div>` : ''}
    <h2 class="sec">הנסיעות של הקו ${up.length ? `<span class="frac" title="לכמה יציאות כבר ידוע איזה רכב ייסע"><i style="width:${Math.round(known / up.length * 100)}%"></i><em>רכב ידוע ל-${known} מתוך ${up.length}</em></span>` : ''}</h2>${bad ? SWAP_NOTE : ''}${pending ? `<div class="loading sm" role="status">${DOTS}<span class="lt">מחשב אם האוטובוסים יספיקו…</span></div>` : ''}
    ${a.length ? `<div class="grp">בדרך עכשיו · ${a.length}</div>${acts}` : ''}
    <div class="grp">יוצאים בשעתיים הקרובות</div>
    ${ups || '<div class="msg">אין יציאות בשעתיים הקרובות.</div>'}`;
  MAPDATA = { points: a.map(d => ({ loc: d.loc, plate: norm(d.ride.vehicle_ref), label: norm(d.ride.vehicle_ref), kab: vkab(d.ride.vehicle_ref, G.op) })) };
  bindOut();
}

/* ===== חיפוש לפי תחנה ===== */
let STOPS = null, stopsP = null;
let STOPSET = null; // התחנות שבמסלולי הקווים של החברות (מהאינדקס); בלעדיו — כל התחנות
function loadStops() {
  if (!stopsP) stopsP = Promise.all([getJSON('../fares/data/stops.json'), loadIndex()]).then(([j, ix]) => {
    STOPS = (j && j.stops) || {};
  });
  return stopsP;
}
const STOPEN = new Map();
const stopHayEn = (code, s) => { let h = STOPEN.get(code); if (h == null) { h = enNorm((s[0] + ' ' + s[1] + ' ' + enName(s[0]) + ' ' + enName(s[1])).replace(/["'׳״]/g, '')); if (enReady()) STOPEN.set(code, h); } return h; };
function findStops(q) {
  const w = enNorm(q.replace(/["'׳״]/g, '')).split(/[\s,/]+/).filter(Boolean);
  const out = [];
  for (const [code, s] of Object.entries(STOPS || {})) {
    if (STOPSET && !STOPSET.has(code)) continue;
    const hay = KBEN() ? stopHayEn(code, s) : (s[0] + ' ' + s[1]).replace(/["'׳״]/g, '');
    if (w.every(x => hay.includes(x))) out.push([code, s, hay.startsWith(w[0]) || (KBEN() && enNorm(enName(s[0])).startsWith(w[0])) ? 0 : 1]);
    if (out.length > 400) break;
  }
  return out.sort((a, b) => a[2] - b[2] || a[1][0].localeCompare(b[1][0], 'he')).slice(0, 12);
}
function hideSugg() { const s = $('#sugg'); if (s) { s.hidden = true; s.innerHTML = ''; } }
async function suggest(force) {
  const q = $('#q').value.trim();
  if (MODE !== 'ls' || q.length < 2 || /^\d+[א-ת]?$/.test(q) || (!force && parseLineCity(q))) { hideSugg(); return; }
  await loadStops();
  if ($('#q').value.trim() !== q) return;
  const res = findStops(q), el = $('#sugg');
  el.innerHTML = res.length ? res.map(([c, s]) => `<button type="button" data-s="${c}"><b>${esc(s[0])}</b><small>${esc(s[1])} · תחנה ${c}</small></button>`).join('') : '<div class="none">לא נמצאה תחנה בשם הזה</div>';
  el.hidden = false;
  el.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => { hideSugg(); go('#s=' + b.dataset.s); }));
}
const STOPID = {};
async function loadStop(tok) {
  const code = VIEW.code, now = Date.now();
  stage(tok, 'טוען את הנסיעות בתחנה…');

  if (!STOPID[code]) {
    const r = await api('/gtfs_stops/list', { code, date_from: ilDate(0), date_to: ilDate(0), limit: 5 });
    if (!r.length) { if (tok === TOKEN) msg(`לא נמצאה תחנה שהקוד שלה ${esc(code)}.`, true); return; }
    STOPID[code] = r[0];
  }
  const S = STOPID[code];
  $('#q').value = enName(S.name) || S.name;   // באנגלית — השם מ-GTFS (תיבת החיפוש לא מתורגמת)
  const [rs, gzj] = await Promise.all([
    api('/gtfs_ride_stops/list', { gtfs_stop_ids: S.id, arrival_time_from: iso(now - 15 * MIN), arrival_time_to: iso(now + 60 * MIN), limit: 400 }).catch(e => { if (e instanceof ApiErr) throw e; return []; }),
    arrivals(code)]);
  if (tok !== TOKEN) return;
  const deps = [];
  for (const x of rs) {
    if (x.gtfs_route__route_type && x.gtfs_route__route_type !== '3') continue; // רק אוטובוסים
    if (!ours(x.gtfs_route__operator_ref)) continue;
    if (!ROUTES[x.gtfs_route__line_ref]) ROUTES[x.gtfs_route__line_ref] = { line_ref: x.gtfs_route__line_ref, route_short_name: x.gtfs_route__route_short_name, route_long_name: x.gtfs_route__route_long_name, route_mkt: x.gtfs_route__route_mkt, route_alternative: x.gtfs_route__route_alternative, route_direction: x.gtfs_route__route_direction, agency_name: x.gtfs_route__agency_name, operator_ref: x.gtfs_route__operator_ref, date: x.gtfs_route__date };
    deps.push({ ref: x.gtfs_route__line_ref, t: T(x.gtfs_ride__start_time), at: T(x.arrival_time), sd: x.shape_dist_traveled, op: x.gtfs_route__operator_ref, jr: String(x.gtfs_ride__journey_ref || '').split('_')[0] });
  }
  // השיבוץ מראש מהשרת: משלים רכב ושעת יציאה (כשאין ב-Open Bus), ומוסיף נסיעות שחסרות שם
  const gzt = (gzj && gzj.trips) || [];
  for (const x of gzt) {
    const t = T(x.departure), at = T(x.arrival);
    if (!isFinite(at) || at > now + 60 * MIN) continue;
    // קודם לפי מזהה הנסיעה (trip_id בלוח הזמנים = journey ב-SIRI), ואחר כך לפי קו ושעה
    // נסיעה אחרת באותו קו ובאותה שעה (תגבור) — לא נדבקת לנסיעה שכבר יש לה מזהה משלה
    const near = d => String(d.ref) === String(x.route_id) && (isFinite(d.t) ? Math.abs(d.t - t) <= MIN : Math.abs(d.at - at) <= 2 * MIN);
    const d = deps.find(d => d.jr && d.jr === String(x.journey)) || deps.find(d => near(d) && !d.gz && !(d.jr && gzt.some(y => String(y.journey) === d.jr)));
    if (d) { if (!isFinite(d.t)) d.t = t; d.gz = x; }
    else {
      // נסיעה שאין ב-Open Bus: השעה בתחנה היא הצפי של משרד התחבורה, לא הלו"ז. בתגבור — כמו בנסיעה שבלוח באותה שעה
      const tw = deps.find(near);
      deps.push(tw ? { ref: x.route_id, t: tw.t, at: tw.at, sd: tw.sd, op: tw.op, gz: x, ext: true } : { ref: x.route_id, t, at, atExp: true, sd: null, op: x.agency_id, gz: x });
    }
  }
  await routesFor(deps.filter(d => !ROUTES[d.ref]).map(d => d.ref));
  if (tok !== TOKEN) return;
  for (let i = deps.length - 1; i >= 0; i--) if (!isFinite(deps[i].t) || !isFinite(deps[i].at) || !ROUTES[deps[i].ref]) deps.splice(i, 1);
  const refs = [...new Set(deps.map(d => d.ref))];
  let siri = [];
  if (deps.length) {
    const t0 = Math.min(...deps.map(d => d.t)), t1 = Math.max(...deps.map(d => d.t));
    siri = (await Promise.all(chunks(refs, 50).map(part =>
      api('/siri_rides/list', { siri_route__line_refs: part.join(','), scheduled_start_time_from: iso(t0), scheduled_start_time_to: iso(t1 + 1000), limit: 3000 })))).flat();
  }
  if (tok !== TOKEN) return;
  const sBy = {}, sByJ = {};
  for (const r of siri) { const k = r.siri_route__line_ref + '|' + T(r.scheduled_start_time) + '|' + jid(r); if (!sByJ[k] || sByJ[k].id < r.id) sByJ[k] = r; }
  for (const r of Object.values(sByJ)) { const k = r.siri_route__line_ref + '|' + T(r.scheduled_start_time); if (!sBy[k] || zeroJ(sBy[k])) sBy[k] = r; }
  // לפי מזהה הנסיעה; בלי מזהה — הנסיעה של אותו קו ואותה שעה (רק לנסיעה שבלוח, לא לתגבור)
  for (const d of deps) { const j = d.jr || (d.gz && String(d.gz.journey)) || '';
    d.ride = (j && sByJ[d.ref + '|' + d.t + '|' + j]) || (!d.ext && sBy[d.ref + '|' + d.t]) || (d.gz && d.gz.vehicles && d.gz.vehicles.length ? gzRide(d.gz) : null);
    if (d.ride && !d.ride.gz && d.ext && deps.some(o => o !== d && o.ride === d.ride)) d.ride = d.gz && d.gz.vehicles && d.gz.vehicles.length ? gzRide(d.gz) : null; }
  // נסיעות ששודרו בלי נסיעה בלוח הזמנים — שורה משלהן. השעה בתחנה: שעת היציאה ששודרה + הזמן מהמוצא עד התחנה
  // בנסיעה של אותו מסלול בלוח הזמנים (מאותה שאילתה)
  const used = new Set(deps.filter(d => d.ride && !d.ride.gz).map(d => d.ride.id)), proto = {};
  for (const d of deps) if (!proto[d.ref]) proto[d.ref] = d;
  for (const r of Object.values(sByJ)) {
    const q = proto[r.siri_route__line_ref], t = T(r.scheduled_start_time);
    if (used.has(r.id) || !q || !zeroJ(r) || deps.some(d => d.ref === q.ref && Math.abs(d.t - t) <= MIN)) continue;
    r.unm = true;
    deps.push({ ref: q.ref, t, at: t + (q.at - q.t), sd: q.sd, op: q.op, ride: r });
  }
  const started = deps.filter(d => d.ride && !d.ride.gz && d.t <= now + 10 * MIN).map(d => d.ride);
  // משך הנסיעה הרגיל (לזמן ההגעה של אוטובוס שבדרך) — ברקע; קודם מציגים לפי הלו"ז
  const profP = ensureProfiles(refs.filter(l => deps.some(d => d.ref === l && d.ride && d.t <= now)));
  const [locs] = await Promise.all([latestLocs(started.map(r => r.id)), loadLH()]);
  if (tok !== TOKEN) return;
  const fc = freshCut();
  const list = [];
  const stopPt = S.lat != null ? { lat: S.lat, lon: S.lon, stop: S.name } : null;
  for (const d of deps) d.stopPt = stopPt;
  for (const d of deps) {
    const l = d.ride && locs[d.ride.id];
    if (l && T(l.recorded_at_time) >= fc && (l.distance_from_journey_start || 0) > 150) {
      if (d.sd != null && l.distance_from_journey_start > d.sd + 100) continue; // כבר עבר בתחנה
      d.active = true; d.loc = l;
    } else if (d.at < now - 3 * MIN) continue; // זמנה עבר ולא נראה בדרך
    list.push(d);
  }
  // זמן ההגעה — לפי הלו"ז, ולאוטובוס שבדרך לפי המיקום שלו (כשמשך הנסיעה כבר ידוע)
  const calc = () => {
    for (const d of list) {
      d.eta = d.at; d.etaHow = d.atExp ? 'exp' : 'plan';
      if (!d.active) continue;
      const l = d.loc, dist = l.distance_from_journey_start;
      d.est = estEnd(d.ride, l);
      const P = PROF[d.ref];
      if (P && P.samples.length && d.sd != null) {
        const toStop = median(P.samples.map(s => remainingFrom(s, Math.min(dist, s.L)) - remainingFrom(s, Math.min(d.sd, s.L))));
        if (toStop != null) { d.eta = T(l.recorded_at_time) + Math.max(0, toStop); d.etaHow = 'live'; }
      }
    }
  };
  await enrich(tok, list, list.filter(d => d.active).map(d => d.ride.vehicle_ref), pending => { calc(); renderStop(S, list, pending); }, profP);
}
function renderStop(S, list, pending) {
  const now = Date.now();
  for (const d of list) if (!d.active && !d.atExp && d.st) { const p = plan(d.st, d.ride); if (p.ready != null && p.ready > d.t) { d.eta = d.at + (p.ready - d.t); d.etaHow = 'late'; } }
  list.sort((a, b) => a.eta - b.eta);
  let bad = false;
  const rows = list.slice(0, 40).map(d => {
    const s = depState(d, pending), plate = d.ride && d.ride.vehicle_ref;
    if (plate && !d.active && s.verdict && s.verdict.cls === 'v-bad') bad = true;
    // הגדול: ההגעה לתחנה הזאת. כשהשעה השתנתה (איחור צפוי, או לפי מיקום האוטובוס) — שעת הלו"ז קטנה ומחוקה מעליה.
    // היציאה מתחנת המוצא — בפרטים
    const mins = Math.round((d.eta - now) / MIN), nt = lateDep(d);
    const moved = (d.etaHow === 'late' || d.etaHow === 'live') && Math.abs(d.eta - d.at) >= 2 * MIN;
    const sub = d.etaHow === 'live' ? (mins <= 0 ? 'מגיע עכשיו' : `בעוד ${mins} דק׳`) : d.etaHow === 'late' ? 'צפוי באיחור' : d.etaHow === 'exp' ? 'זמן משוער' : 'לפי הלו״ז';
    const dep = `<div class="arrv">${d.active ? 'יצא מתחנת המוצא' : 'יציאה מתחנת המוצא'} ${nt ? `<s>${hm(d.t)}</s> <b>${hm(nt)}</b> <span>משוער, באיחור</span>` : `<b>${hm(d.t)}</b>`}</div>`;
    const why = dep + `<div class="why">${esc((ROUTES[d.ref] || {}).agency_name || '')}${d.etaHow === 'live' ? ' · זמן ההגעה לפי מיקום האוטובוס' : ''}</div>`;
    return card('st' + d.ref + '-' + d.t + (d.ext ? '-' + (d.gz ? d.gz.journey : jid(d.ride)) : ''), { ext: d.ext, chk: CHK[String(d.ref)], time: hm(d.eta), was: moved ? hm(d.at) : '', sub, line: lineName(d.ref), dst: esc(toLabel(ROUTES[d.ref])), plate: plate ? norm(plate) : '', bad: d.ride && d.ride.bad, nof: notInFleet(plate), kab: plate && isKab(plate, d.op), off: d.ride && d.ride.unm, dbl: dblOf(d), short: esc(d.active ? (s.short.replace(/^בדרך( · )?/, '') || 'בדרך לתחנה') : s.short), pill: d.active ? { cls: 'v-run', txt: 'בדרך' } : pillOf(s, pending), body: why + depBody(d, s, d.op, list) });
  }).join('');
  $('#out').innerHTML = `<div class="rhead"><span class="sicon" aria-hidden="true">${ICON_STOP}</span><span><b>${esc(S.name)}</b><small>${esc(S.city)} · תחנה ${esc(S.code)}</small></span></div>
    <h2 class="sec">מגיעים בשעה הקרובה</h2>${bad ? SWAP_NOTE : ''}${pending ? `<div class="loading sm" role="status">${DOTS}<span class="lt">מחשב אם האוטובוסים יספיקו…</span></div>` : ''}${rows || '<div class="msg">אין נסיעות בתחנה בשעה הקרובה.</div>'}`;
  MAPDATA = null;
  bindOut();
}

/* ===== חיפוש לפי רכב ===== */
async function loadVeh(tok) {
  const plate = VIEW.plate;
  if (!plate || plate.length < 4) { msg('מספר רכב לא תקין.', true); return; }
  const fw = setTimeout(() => stage(tok, 'טוען את נתוני צי הרכבים…'), 2000);
  // רכב שבצי של חברה אחרת — עונים מיד, בלי לחכות ל-Open Bus (בלי אינדקס: מהצי המלא)
  const vsP = vehiclesNow([plate]);
  vsP.catch(() => {});
  await loadFleet();
  if (tok !== TOKEN) return;
  const r0 = vrec(plate), mine = !!(r0 && r0.fop != null && ours(r0.fop));
  const notOurs = () => { clearTimeout(fw); msg(`לא נמצאו נסיעות של הרכב ${esc(plate)} בשעות האחרונות ובשעות הקרובות.`); };
  if (r0 && r0.fop != null && !mine) { notOurs(); return; }
  const [vs] = await Promise.all([vsP, ensureSeats([plate])]);
  clearTimeout(fw);
  if (tok !== TOKEN) return;
  if (!mine && !vs[plate].rides.some(r => ours(r.siri_route__operator_ref))) { notOurs(); return; }
  stage(tok, 'טוען את מסלול הנסיעה…');
  if (tok !== TOKEN) return;
  const st = vs[plate];
  const refs = st.rides.map(r => r.siri_route__line_ref);
  // משך הנסיעה ומסלול הנסיעה הנוכחית — במקביל; קודם מציגים את הרכב ואת הנסיעות שלו
  const profP = ensureProfiles(st.cur ? [st.cur.siri_route__line_ref] : []);
  const trailP = st.cur ? api('/siri_vehicle_locations/list', { siri_rides__ids: st.cur.id, order_by: 'recorded_at_time asc', limit: 600 }).catch(() => []) : Promise.resolve([]);
  await Promise.all([routesFor(refs), loadLH()]);
  if (tok !== TOKEN) return;
  const gzP = Promise.all([vehPlanned(plate, st), motEnds([st])]).catch(() => {});
  const curP = st.cur && !(st.cur.siri_route__line_ref in PROF);
  if (!QUIET) renderVeh(plate, st, [], curP);
  const [, trail] = await Promise.all([profP, trailP, gzP]);
  if (tok !== TOKEN) return;
  renderVeh(plate, st, trail, false);
}
// הנסיעות הבאות של הרכב מהשיבוץ מראש: שואלים על תחנות המוצא של הקווים שהרכב נסע בהם היום (אותה חברה ואותו מק״ט, בשני הכיוונים)
async function vehPlanned(plate, st) {
  const now = Date.now(), found = [];
  // מה שהשרת כבר ראה על הרכב הזה בתשובות לחיפושים אחרים (בלי פנייה נוספת לגינזבורג)
  const seenP = (async () => {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 15000);
    try { const r = await fetch(`${LIVE}/vehicle/${encodeURIComponent(plate)}`, { signal: ctl.signal }); return r.ok ? await r.json() : null; }
    catch (e) { return null; } finally { clearTimeout(tm); }
  })();
  const recent = st.rides.slice(-4).map(r => ROUTES[r.siri_route__line_ref]).filter(Boolean);
  await vehAround(plate, recent, now, found);
  const seen = await seenP;
  for (const x of (seen && seen.trips) || []) if (T(x.departure) >= now - 5 * MIN) found.push(x);
  await routesFor(found.map(x => x.route_id));
  for (const x of found) {
    const g = gzRide(x);
    if (!st.rides.some(r => sameRide(r, g))) st.rides.push(g);
  }
  st.rides.sort((a, b) => T(a.scheduled_start_time) - T(b.scheduled_start_time));
}
async function vehAround(plate, recent, now, found) {
  if (!recent.length) return;
  const ops = new Set(recent.map(r => String(r.operator_ref))), mkts = new Set(recent.map(r => r.route_mkt));
  const names = [...new Set(recent.map(r => r.route_short_name))].slice(0, 3);
  const gs = (await Promise.all(names.map(n => lineGroups(n).catch(() => [])))).flat();
  const refs = gs.filter(G => ops.has(String(G.op)) && mkts.has(G.mkt)).flatMap(G => G.routes.map(r => r.line_ref));
  if (!refs.length) return;
  // כל הנסיעות שיוצאות מתחנות המוצא של הקווים האלה (בשני הכיוונים) — לא רק של הקווים עצמם: בתחנה מרכזית
  // הרכב יוצא לפעמים לקו אחר (הגיע ב-470 לירושלים, יוצא משם ב-460). ובנוסף — התחנה האחרונה של הנסיעה הנוכחית
  await plannedTrips(refs).catch(() => []);
  const codes = [...new Set([...refs.map(r => ORIG[String(r)]), ...recent.map(r => LAST[String(r.line_ref)])].filter(Boolean))].slice(0, 8);
  for (const j of await Promise.all(codes.map(c => arrivals(c))))
    for (const x of (j && j.trips) || [])
      if ((x.vehicles || []).some(v => norm(v) === plate) && T(x.departure) >= now - 5 * MIN) found.push(x);
}
function renderVeh(plate, st, trail, pending) {
  const now = Date.now();
  const op = st.cur ? st.cur.siri_route__operator_ref : st.rides.length ? st.rides[st.rides.length - 1].siri_route__operator_ref : null;
  const v = vinfo(plate, op);
  const p = plan(st, null);
  const after = st.cur ? T(st.cur.scheduled_start_time) : now - 5 * MIN;
  // נסיעה שזמנה עבר ולא נראתה — כנראה עברה לרכב אחר
  const nexts = st.rides.filter(r => T(r.scheduled_start_time) > after && T(r.scheduled_start_time) >= now - 5 * MIN && (!st.cur || r.id !== st.cur.id));
  const next = nexts[0];
  const nowLine = p.state === 'busy'
    ? `<span class="lchip" title="קו">${esc(lineName(p.ride.siri_route__line_ref))}</span> ${esc(toLabel(ROUTES[p.ride.siri_route__line_ref]))} · יצא ב-${hm(T(p.ride.scheduled_start_time))}${p.est ? ` · ${p.est.mot ? `מגיע לתחנה האחרונה ב-${hm(p.est.end)}` : `מסיים בסביבות ${hm(p.est.end)} (הערכה)`}` : ''}`
    : p.state === 'done' ? `סיים נסיעה בקו ${esc(lineName(p.ride.siri_route__line_ref))} · פנוי` : st.rides.length ? 'לא בנסיעה כרגע' : 'לא נמצאו נסיעות ב-5 השעות האחרונות';
  let vd = null, pn = null;
  if (next) {
    pn = plan(st, next);
    vd = pn.ready != null ? verdict(pn.ready, T(next.scheduled_start_time)) : { cls: '', txt: pending ? 'מחשב הערכה…' : 'אין מספיק נתונים להערכה' };
    if (vd.cls === 'v-ok' && p.state !== 'busy') vd.txt = 'פנוי · יספיק';
  }
  const nextLine = next ? `<b class="ntm">${hm(T(next.scheduled_start_time))}</b> <span class="lchip" title="קו">${esc(lineName(next.siri_route__line_ref))}</span> ${esc(toLabel(ROUTES[next.siri_route__line_ref]))}${next.unm ? ' ' + OFF_TAG : ''}` : 'עוד לא ידוע';
  // עוד נסיעות שהרכב משובץ אליהן אחרי הבאה (עד 3), כל אחת עם הערכה משלה
  const moreNext = nexts.slice(1, 4).map(n => {
    const q = plan(st, n), w = q.ready != null ? verdict(q.ready, T(n.scheduled_start_time)) : null;
    return `<div class="nx"><b class="ntm">${hm(T(n.scheduled_start_time))}</b> <span class="lchip" title="קו">${esc(lineName(n.siri_route__line_ref))}</span> ${esc(toLabel(ROUTES[n.siri_route__line_ref]))}${w ? ` <span class="pill sm ${w.cls || 'p-unk'}">${w.cls === 'v-ok' ? 'יספיק' : w.cls === 'v-warn' ? 'על הגבול' : w.cls === 'v-bad' ? 'לא יספיק' : esc(w.txt)}</span>` : ''}</div>`;
  }).join('') + (nexts.length > 4 ? `<div class="why">ועוד ${nexts.length - 4} ברשימת הנסיעות למטה</div>` : '');
  const rows = st.rides.map(r => {
    const s = T(r.scheduled_start_time), isCur = st.cur && r.id === st.cur.id;
    const cls = isCur ? 'cur' : s < after ? 'past' : '';
    const stt = isCur ? (p.state === 'done' ? 'הסתיימה' : 'עכשיו') : s < after ? '' : s < now - 5 * MIN ? 'לא נראתה' : 'מתוכננת';
    return `<li class="${cls}"><span class="tm">${hm(s)}</span><span><span class="lchip" title="קו">${esc(lineName(r.siri_route__line_ref))}</span> ${esc(toLabel(ROUTES[r.siri_route__line_ref]))}${r.unm ? ' ' + OFF_TAG : ''}</span><span class="st">${stt}</span></li>`;
  }).join('');
  const prog = p.state === 'busy' && p.est && p.est.frac != null ? `<div class="prog"><i style="width:${Math.round(p.est.frac * 100)}%"></i></div>` : '';
  const detail = (id, title, body) => `<details class="fold" data-id="${id}"${OPEN.has(id) ? ' open' : ''}><summary><span>${title}</span>${CHEV}</summary><div class="fin">${body}</div></details>`;
  $('#out').innerHTML = `<div class="card vcard"><div class="vhead"><span class="plate big-plate${v.known && v.kab ? ' kab' : ''}">${esc(plate)}</span><span class="vop">${esc(v.opName || '')}</span>${v.kab ? '<span class="pill kab">קבלן</span>' : ''}</div>
      <div class="kv"><span class="k">עכשיו</span><span>${nowLine}${prog}</span></div>
      <div class="kv"><span class="k">${nexts.length > 1 ? 'הנסיעות הבאות' : 'הנסיעה הבאה'}</span><span>${nextLine}${vd ? `<span class="kvp"><span class="pill ${vd.cls || 'p-unk'}">${vd.txt}</span></span>` : ''}${next ? oddNote(pn, next, st) : ''}${moreNext}</span></div>
    </div>
    ${detail('v-why', 'הסבר ומיקום', `<div class="now">${st.rides.length || st.cur ? curText(p, pending) : 'לא נמצאו נסיעות של הרכב הזה ב-5 השעות האחרונות.'}</div>
      ${st.loc ? `<div class="why">מיקום מ-${hm(T(st.loc.recorded_at_time))}${st.loc.velocity != null ? ` · ${st.loc.velocity} קמ״ש` : ''}</div><div id="map"></div>` : ''}
      ${next ? `<div class="why">${p.state === 'busy' && p.free ? `ההערכה: הנסיעה הנוכחית תסתיים בסביבות ${hm(p.free)}${p.est && p.est.how === 'a' ? ' (לפי משך הנסיעה הממוצע בלבד)' : ''}${pn && pn.dh ? `, ואז ${dhText(pn.dh)}` : ''}, מול יציאה ב-${hm(T(next.scheduled_start_time))}.` : pn && pn.dh ? `לפני הנסיעה הבאה: ${dhText(pn.dh)}.` : ''}</div>`
        : '<div class="why">החברה עוד לא שידרה את הנסיעה הבאה של הרכב.</div>'}`)}
    ${detail('v-fleet', 'פרטי הרכב', fleetGrid(plate, op))}
    ${rows ? detail('v-trips', `הנסיעות שלו היום · ${st.rides.length}`, `<ul class="trips">${rows}</ul>`) : ''}`;
  MAPDATA = st.loc ? { points: [{ loc: st.loc, plate, label: `${plate} · קו ${lineName(st.cur.siri_route__line_ref)}`, kab: v.known ? v.kab : null }], trail } : null;
  bindOut();
}

/* ---------- מפה (נפתחת רק כשפותחים את החלק שלה) ---------- */
// צבע הסמן לפי השייכות של הרכב (vkab): קבלן — כתום, של החברה — כהה, לא ידוע — אפור
const MK = { true: { c: '#EA580C', t: 'רכב קבלן' }, false: { c: '#10172A', t: 'רכב של החברה' }, null: { c: '#8B93A7', t: 'לא ידוע' } };
function drawMap() {
  const el = $('#map');
  if (MAP) { MAP.remove(); MAP = null; LAYER = null; }
  if (!el || !window.L || !MAPDATA || !MAPDATA.points.length || !el.offsetParent) return;
  const { points, trail } = MAPDATA;
  MAP = L.map(el, { zoomControl: true, attributionControl: true });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(MAP);
  LAYER = L.layerGroup().addTo(MAP);
  const ll = [];
  if (trail && trail.length > 1) {
    const line = trail.map(x => [x.lat, x.lon]);
    L.polyline(line, { color: '#1E5BC6', weight: 4, opacity: .55 }).addTo(LAYER);
    ll.push(...line);
  }
  const seen = new Set();
  for (const p of points) {
    if (!p.loc) continue;
    const k = MK[String(p.kab == null ? null : p.kab)];
    seen.add(k);
    const m = L.circleMarker([p.loc.lat, p.loc.lon], { radius: 8, color: '#fff', weight: 2, fillColor: k.c, fillOpacity: 1 }).addTo(LAYER);
    m.bindTooltip(esc(p.label) + (p.kab ? ' · קבלן' : ''), { direction: 'top', offset: [0, -8], permanent: points.length <= 6, className: p.kab ? 'tt-kab' : '' });
    m.on('click', () => go('#v=' + p.plate));
    ll.push([p.loc.lat, p.loc.lon]);
  }
  // מקרא: רק הסוגים שמופיעים במפה
  const leg = L.control({ position: 'bottomleft' });
  leg.onAdd = () => {
    const d = L.DomUtil.create('div', 'mleg');
    d.innerHTML = Object.values(MK).filter(k => seen.has(k)).map(k => `<span><i style="background:${k.c}"></i>${k.t}</span>`).join('');
    return d;
  };
  if (seen.size) leg.addTo(MAP);
  if (ll.length === 1) MAP.setView(ll[0], 14);
  else if (ll.length) MAP.fitBounds(ll, { padding: [30, 30], maxZoom: 15 });
}

function bindOut() {
  const out = $('#out');
  out.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', e => { e.preventDefault(); go('#v=' + b.dataset.v); }));
  const lh = (g, d) => '#l=' + encodeURIComponent(VIEW.num) + (g ? '&g=' + encodeURIComponent(g) : '') + (d ? '&d=' + encodeURIComponent(d) : '');
  out.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', () => go(lh(b.dataset.g, b.dataset.d))));
  out.querySelectorAll('[data-dir]').forEach(b => b.addEventListener('click', () => { history.replaceState(null, '', lh(VIEW.g || (CUR_G && CUR_G.key) || (GROUPS[VIEW.num] || [])[0]?.key, b.dataset.dir)); VIEW.d = b.dataset.dir; OPEN.clear(); load(); }));
  out.querySelectorAll('[data-ladd],[data-lrm]').forEach(b => b.addEventListener('click', () => {
    const G = (GROUPS[VIEW.num] || []).find(g => g.key === VIEW.g) || CUR_G || (GROUPS[VIEW.num] || [])[0];
    if (!G) return;
    if (b.dataset.ladd) LIST.push({ n: VIEW.num, k: G.key, d: DIRF }); else LIST = LIST.filter(x => !(x.k === G.key && x.d === DIRF));
    listSave(); load(true);
  }));
  out.querySelectorAll('[data-lx]').forEach(b => b.addEventListener('click', () => {
    LIST = LIST.filter((x, i) => String(i) !== b.dataset.lx); listSave(); go(LIST.length ? listHash(LIST) : '#');
  }));
  const pr = out.querySelector('#lprint'); if (pr) pr.addEventListener('click', () => window.print());
  const reList = () => { if (LASTL) renderList(...LASTL); };
  out.querySelectorAll('[data-pd]').forEach(b => b.addEventListener('click', () => { PR = { ...PR, d: b.dataset.pd === '1' }; prSave(); reList(); }));
  out.querySelectorAll('[data-ph]').forEach(c => c.addEventListener('change', () => { const h = PR.hide.filter(x => x !== c.dataset.ph); if (!c.checked) h.push(c.dataset.ph); PR = { ...PR, hide: h }; prSave(); reList(); }));
  // הכותרת: נשמרת תוך כדי הקלדה ומתעדכנת במקום, בלי לבנות מחדש את הדף (כך לחיצה על "הדפסה" אחרי ההקלדה עובדת)
  const pt = out.querySelector('#ptitle'); if (pt) pt.addEventListener('input', () => {
    PR = { ...PR, t: pt.value.trim().slice(0, 80) }; LS.set('lb-print', PR); markDirty('print');
    let h = out.querySelector('.ptitle');
    if (PR.t && !h) { h = document.createElement('h2'); h.className = 'ptitle'; out.prepend(h); }
    if (h) { if (PR.t) h.textContent = PR.t; else h.remove(); }
  });
  const sh = out.querySelector('#lmine'); if (sh) sh.addEventListener('click', () => { LIST = VIEW.items.slice(); listSave(); load(true); });
  const ln = out.querySelector('#lname'); if (ln) ln.addEventListener('click', () => {
    const name = (prompt('שם לרשימה (למשל: בוקר)') || '').trim(); if (!name) return;
    LISTS = LISTS.filter(x => x.name !== name).concat([{ name, items: VIEW.items.slice() }]); listsSave(); load(true);
  });
  out.querySelectorAll('[data-lsdel]').forEach(b => b.addEventListener('click', () => {
    const x = LISTS[+b.dataset.lsdel]; if (!x || !confirm('למחוק את הרשימה "' + x.name + '"?')) return;
    LISTS = LISTS.filter(y => y !== x); listsSave(); if (VIEW && VIEW.t === 'list') load(true); else route();
  }));
  out.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => go('#l=' + encodeURIComponent(VIEW.num))));
  out.querySelectorAll('details[data-id]').forEach(d => d.addEventListener('toggle', () => {
    if (d.open) OPEN.add(d.dataset.id); else OPEN.delete(d.dataset.id);
    if (d.querySelector('#map')) drawMap();
    if (d.open && d.querySelector('.vmap')) drawCardMaps();
  }));
  drawMap();
  dropCardMaps();
  drawCardMaps();
}

/* מסך הפתיחה: גישה מהירה לרשימות, לתחנות ולרכבים ששמרתי (התחנות והרכבים — מהאזור האישי) */
function homeOut() {
  const pat = (v, re) => (Array.isArray(v) ? v : []).map(String).filter(x => re.test(x));
  const stops = pat(TP.stops, /^\d{3,6}$/), plates = pat(TP.plates, /^[\d-]{5,10}$/);
  const lists = (LIST.length ? [`<a class="act" href="${listHash(LIST)}">הרשימה שלי (${LIST.length})</a>`] : [])
    .concat(LISTS.map(x => `<a class="act" href="${listHash(x.items)}">${esc(x.name)} (${x.items.length})</a>`));
  const row = (t, a) => a.length ? `<div class="quick"><small class="why">${t}</small><div class="acts">${a.join('')}</div></div>` : '';
  $('#out').innerHTML = row('הרשימות שלי', lists) + row('התחנות שלי', stops.map(c => `<a class="act" href="#s=${esc(c)}">תחנה ${esc(c)}</a>`)) +
    row('הרכבים שלי', plates.map(p => `<a class="act" href="#v=${esc(norm(p))}">רכב ${esc(p)}</a>`));
  dropMap();
}

/* ---------- אתחול ---------- */
document.querySelectorAll('.big').forEach(b => b.addEventListener('click', () => {
  setMode(b.dataset.m);
  if (location.hash) history.pushState(null, '', location.pathname + location.search);
  VIEW = null; homeOut();
  $('#q').focus();
}));
$('#f').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('#q').value.trim();
  if (!q) return;
  hideSugg();
  if (MODE === 'veh') { go('#v=' + norm(q)); return; }
  const lc = parseLineCity(q);
  if (lc) go('#l=' + encodeURIComponent(lc.num) + '&c=' + encodeURIComponent(lc.city));
  else if (lineLike(q)) go('#l=' + encodeURIComponent(q));
  else if (/^\d{4,6}$/.test(q)) go('#s=' + q);
  else { await suggest(); const first = $('#sugg [data-s]'); if (first && $('#sugg').querySelectorAll('[data-s]').length === 1) go('#s=' + first.dataset.s); }
});
let sT = 0;
$('#q').addEventListener('input', () => { clearTimeout(sT); sT = setTimeout(suggest, 200); });
document.addEventListener('click', e => { if (!e.target.closest('.search')) hideSugg(); });
window.addEventListener('hashchange', route);
loadSnap();
loadFleet();
loadLH();
route();
(async () => {
  // הרשימות מהחשבון (אם נכנסו), אחר כך הקווים שלי נכנסים לרשימה (אם ביקשו), ואז מצב הפתיחה מהאזור האישי — רק כשאין בכתובת מסך מסוים
  let synced = await accSync().catch(() => false);
  // שינוי בהגדרות ההדפסה באזור האישי (TP.at חדש ממה שכבר הוחל) גובר פעם אחת על מה שנבחר בכלי
  if (TP.at && TP.at > (PR.tpat || 0) && ('pdense' in TP || 'phide' in TP || PR.tpat)) {
    PR = { ...PR, d: TP.pdense === true, hide: okHide(TP.phide), tpat: TP.at };
    prSave(); synced = true;
  }
  if (synced && (!VIEW || VIEW.t === 'list')) route();
  const added = await mergeMyLines().catch(() => false);
  if (location.hash) return;
  if (TP.open === 'list' && LIST.length) { history.replaceState(null, '', location.pathname + location.search + listHash(LIST)); route(); }
  else if (TP.mode === 'ls' || TP.mode === 'veh') setMode(TP.mode);
  else if (added) route();
})();
// חוזרים ללשונית: הרשימות מהחשבון (אולי השתנו במכשיר אחר או באזור האישי)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !accUser()) return;
  accSync().then(ch => { if (ch && (!VIEW || VIEW.t === 'list')) route(); }).catch(() => {});
});
// רענון פעם בדקה, רק כשהלשונית גלויה
setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  loadSnap();
  if (VIEW) load(true);
}, 60000);
setInterval(showAge, 15000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && SNAP && Date.now() - SNAP > 5 * MIN) { loadSnap(); if (VIEW) load(true); } });
