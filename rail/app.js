// מדד אמינות הרכבת — הלוגיקה של העמוד. העיצוב (צבעים, סוג ה-hero, אריחי מפה)
// מגיע מ-window.RAIL_THEME של העמוד המארח; כך חמשת כיווני העיצוב חולקים קוד אחד.
(function(){
'use strict';

const BUCKETS = ['בזמן (עד 5 דק׳)', 'איחור 5–10 דק׳', 'איחור 10–20 דק׳', 'איחור מעל 20 דק׳'];
const T = Object.assign({data: 'data/', hero: 'board', tiles: 'dark', c: {}}, window.RAIL_THEME || {});
// הרכבת הקלה (light-rail/, שלמה 28.11): אותו דף, נתונים אחרים — T.light ו-T.opName ממעטפת הדף
const OPN = T.opName || 'רכבת ישראל';
const C = Object.assign({ok: '#3DD68C', warn: '#F6B93B', late: '#FB8A4B', bad: '#F26D6D', grid: '#24324A', axis: '#6B7D96', bg: '#0C131D', line: '#6CA8FF', accent: '#F6B93B', none: '#5B6C85', seg: '#F6B93B', dash: '#8FA1B6'}, T.c);
const BCOL = [C.ok, C.warn, C.late, C.bad];
// הרכבת הקלה (שלמה 27.12): "הקדימו" — יותר מ-3 דק׳ לפני הלו״ז (e בנתונים). נספרות גם בתוך "בזמן", כמו קודם
const EARLY = 3, ECOL = C.early || '#6366F1';
const epct = (e, n) => n ? pct(e || 0, n) : '—';     // n — en (ההגעות שנספרו בהן הקדמות)
const GRID = C.grid, AXIS = C.axis, BG = C.bg;
const DAYNAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
let IDX = null, ST = {}, SEG = {}, DAYS = [], HIST = [], TODAY = null, period = '30', dayD = null, dayData = null, dayCache = {};
let sortL = {k: 'rides', dir: -1}, sortS = {k: 'rides', dir: -1}, rq = '', rfilter = 'all', showAll = false;
const $ = (s, el) => (el || document).querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pct = (a, b) => b ? Math.round(100 * a / b) + '%' : '—';
const fmt1 = v => v == null ? '—' : (Math.round(v * 10) / 10).toLocaleString('he-IL', {minimumFractionDigits: 1, maximumFractionDigits: 1});
const num = v => v == null ? '—' : Number(v).toLocaleString('he-IL');
const heDate = d => { if (TODAY && d === TODAY.d) return `היום (עד ${TODAY.until})`; const [y, m, dd] = d.split('-'); return `${DAYNAMES[new Date(+y, m - 1, +dd).getDay()]}, ${+dd}.${+m}.${y}`; };
const shortDate = d => { const [, m, dd] = d.split('-'); return `${+dd}.${+m}`; };
const hhmm = m => m == null ? '—' : `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const bucketOf = v => v == null ? -1 : v <= 5 ? 0 : v <= 10 ? 1 : v <= 20 ? 2 : 3;
const delayTxt = v => v == null ? '—' : v > 0.05 ? `+${fmt1(v)}` : v < -0.05 ? `−${fmt1(-v)}` : '0.0';
const dcls = v => v == null ? 'dn' : T.light && v < -EARLY ? 'de' : 'd' + bucketOf(v);
let RAILPTS = null;
function railPts() {   // כל נקודות קטעי המסילה (לבדיקת שידורי GPS שגויים)
  if (RAILPTS && RAILPTS.length) return RAILPTS;
  RAILPTS = [];
  for (const v of Object.values(SEG || {})) { try { decodeShape(v).forEach(p => RAILPTS.push(p)); } catch (e) { /* קטע פגום */ } }
  return RAILPTS;
}
function decodeShape(str) {
  const pts = []; let i = 0, la = 0, lo = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let b, shift = 0, result = 0;
      do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const d = (result & 1) ? ~(result >> 1) : (result >> 1);
      if (which === 0) la += d; else lo += d;
    }
    pts.push([la / 1e5, lo / 1e5]);
  }
  return pts;
}

function load(url) { return fetch(url + '?v=' + Date.now()).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }); }

// ---------------------------------------------------------------- צבירה
// e — הקדימו, en — מתוך כמה נמדדו בימים שיש בהם e (סיכום מגרסה ישנה בלי e לא נספר באחוז)
function emptyAgg() { return {rides: 0, fix: 0, meas: 0, term: 0, n: 0, sum: 0, b: [0, 0, 0, 0], e: 0, en: 0, med: null, p90: null}; }
function addAgg(t, s) {
  t.rides += s.rides || 0; t.fix += s.fix || 0; t.meas += s.meas || 0; t.term += s.term || 0;
  if (s.n) { t.n += s.n; t.sum += (s.avg || 0) * s.n; (s.b || []).forEach((v, i) => t.b[i] += v); if (s.e != null) { t.e += s.e; t.en += s.n; } }
}
function finish(t) { t.avg = t.n ? t.sum / t.n : null; t.ok = t.b[0]; t.on = t.n ? t.ok / t.n : null; return t; }
// כל ההגעות לתחנות ביום (כולל תחנות ביניים, בלי המוצא): סכום התחנות — [n, b]
function stopsOf(d) {
  const o = {n: 0, b: [0, 0, 0, 0], st: 0, e: 0, en: 0};
  for (const s of Object.values(d.stations || {})) { if (s.n) { o.n += s.n; o.st++; if (s.e != null) { o.e += s.e; o.en += s.n; } (s.b || []).forEach((v, i) => o.b[i] += v); } }
  return o;
}
function aggregate(days) {
  const acc = emptyAgg(); const lines = {}, hours = {}, stations = {};
  acc.sn = 0; acc.sb = [0, 0, 0, 0]; acc.sst = 0; acc.se = 0; acc.sen = 0;
  for (const d of days) {
    addAgg(acc, d);
    const so = stopsOf(d); acc.sn += so.n; acc.se += so.e; acc.sen += so.en; so.b.forEach((v, i) => acc.sb[i] += v); acc.sst = Math.max(acc.sst, so.st);
    for (const [k, s] of Object.entries(d.lines || {})) addAgg(lines[k] || (lines[k] = emptyAgg()), s);
    for (const [k, s] of Object.entries(d.hours || {})) addAgg(hours[k] || (hours[k] = emptyAgg()), s);
    for (const [k, s] of Object.entries(d.stations || {})) addAgg(stations[k] || (stations[k] = emptyAgg()), s);
  }
  if (days.length === 1) { acc.med = days[0].med; acc.p90 = days[0].p90; }
  finish(acc);
  Object.values(lines).forEach(finish); Object.values(hours).forEach(finish); Object.values(stations).forEach(finish);
  if (days.length === 1) {
    for (const [k, s] of Object.entries(days[0].lines || {})) if (lines[k]) { lines[k].med = s.med; lines[k].p90 = s.p90; }
    for (const [k, s] of Object.entries(days[0].stations || {})) if (stations[k]) { stations[k].med = s.med; stations[k].p90 = s.p90; }
  }
  return {acc, lines, hours, stations, days};
}
// בורר העיר ברכבת הקלה (שלמה 27.12): ירושלים (כפיר) או גוש דן (תבל). החציון ו-90% לא מצטברים, ולכן כל יום
// מגיע עם סיכום לכל עיר (cities ב-index.json, מ-tools/rail_reliability.py); קווים ונסיעות — לפי העיר שבתחילת
// שם הקו, תחנות — לפי העיר שלהן ב-stations.json. ימים מלפני הבורר (בלי cities) — רק "הכל"
const CITIES = T.light ? [['ירושלים', 'ירושלים · כפיר', 'jlm'], ['גוש דן', 'גוש דן · תבל', 'gd']] : [];
let city = '';
const cityKey = () => (CITIES.find(c => c[0] === city) || [])[2] || '';
const cityOf = nm => { const c = String(nm || '').split(' · ')[0]; return CITIES.some(x => x[0] === c) ? c : ''; };
// תחנה: העיר מ-stations.json (האיבר החמישי); בנתונים ישנים — לפי שם העיר של התחנה ב-GTFS
const stCity = c => { const s = ST[c]; if (!s) return ''; if (s[4]) return s[4]; return s[3] === 'ירושלים' ? 'ירושלים' : s[3] ? 'גוש דן' : ''; };
const pick = (o, f) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => f(k)));
// היום כפי שהוא נראה בעיר שנבחרה (אותו מבנה כמו רשומה ב-index.json); nocity — יום בלי סיכום לפי עיר
// ירושלים (כפיר) משדרת באופן אמין רק מ-23.12.2026 (שלמה 27.12): לפני כן השידור היה חלקי, והימים האלה לא נחשבים בכלל
const CITY_FROM = T.light ? {'ירושלים': '2026-12-23'} : {};
const cityOn = (c, d) => !(CITY_FROM[c] && d.d < CITY_FROM[c]);
function cvCity(d, c) {
  const base = {d: d.d, today: d.today, until: d.until, now: d.now};
  if (!d.cities || !cityOn(c, d)) return Object.assign(base, {nocity: !d.cities, rides: 0, fix: 0, meas: 0, term: 0, lines: {}, hours: {}, stations: {}});
  const v = d.cities[c] || {rides: 0, fix: 0, meas: 0, term: 0};
  return Object.assign({}, v, base, {lines: pick(d.lines, k => cityOf(k) === c), stations: pick(d.stations, k => stCity(k) === c), hours: v.hours || {}},
    d.dark ? {dark: d.dark.filter(x => x.c === c)} : {});
}
function cv(d) {
  if (!d) return d;
  if (city) return cvCity(d, city);
  // "הכל" ביום שבו עיר אחת עוד לא נחשבת: רק העיר השנייה
  if (d.cities && CITIES.some(([c]) => !cityOn(c, d))) {
    const on = CITIES.filter(([c]) => cityOn(c, d) && d.cities[c]);
    return on.length === 1 ? cvCity(d, on[0][0]) : Object.assign({d: d.d, today: d.today}, {rides: 0, fix: 0, meas: 0, term: 0, lines: {}, hours: {}, stations: {}});
  }
  return d;
}
const hasCities = () => DAYS.some(d => d.cities);
// כמה ימים מלאים יש לעיר שנבחרה (ירושלים התחילה לשדר מאוחר) — כפתורי תקופה ארוכים מזה מוסתרים
const cityDays = () => HIST.map(cv).filter(d => !partial(d) && !d.nocity && (!city || d.rides)).length;
let wantP = null;
function fitPeriod() {
  if (!T.light || period === 'day') return;
  const w = wantP || period;
  period = w !== 'all' && cityDays() > Number(w) ? w : 'all';
}
function setCity(c) {
  city = c;
  fitPeriod();
  try { localStorage.setItem('kb-lightrail-city', c); } catch (e) { /* פרטיות/אחסון חסום */ }
  if (gLine && cityOf(gLine) !== city && city) gLine = '';
  render();
}
// יום שבו דאטאבוס קלט שידורים מפחות ממחצית הרכבות (16.08: 17 מתוך 660) —
// המדד שלו אינו מייצג: מוחרג מצבירות התקופה, מסומן בגרף כפער, ומוצג בנפרד
const partial = d => !d.today && d.rides > 0 && d.fix < d.rides * 0.5;
// היום עד עכשיו (TODAY, מהענף rail-today) — יום לבחירה בבורר הימים, אבל לא בצבירות התקופה ובמגמות
function windowDays() {
  if (period === 'day') return DAYS.filter(d => d.d === dayD).map(cv);
  if (period === 'all') return HIST.map(cv);
  return HIST.slice(-Number(period)).map(cv);
}
function selectedDays() { return period === 'day' ? windowDays() : windowDays().filter(d => !partial(d) && !d.nocity && (!city || d.rides)); }

// ---------------------------------------------------------------- תרשימים
function lineChart(el, pts, o) {
  const W = o.w || 720, H = o.h || 200, L = 36, R = 8, T = 12, B = 26;
  const vals = pts.map(p => p.y).filter(v => v != null);
  if (!vals.length) { el.innerHTML = '<div class="empty">אין נתונים</div>'; return; }
  let mn = o.min != null ? o.min : Math.min(...vals), mx = o.max != null ? o.max : Math.max(...vals);
  if (mx === mn) { mx += 1; mn -= 1; }
  const px = i => L + (W - L - R) * (pts.length > 1 ? i / (pts.length - 1) : 0.5);
  const py = v => T + (H - T - B) * (1 - (v - mn) / (mx - mn));
  const ticks = 4; let grid = '';
  for (let i = 0; i <= ticks; i++) {
    const v = mn + (mx - mn) * i / ticks, y = py(v);
    grid += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="${GRID}"/><text x="${L - 6}" y="${y + 4}" font-size="10" fill="${AXIS}" text-anchor="end">${o.fmtY ? o.fmtY(v) : Math.round(v)}${o.unit || ''}</text>`;
  }
  let path = '', area = '', dots = '', started = false;
  pts.forEach((p, i) => {
    if (p.y == null) { started = false; return; }
    const x = px(i), y = py(p.y);
    path += (started ? 'L' : 'M') + x + ' ' + y;
    if (!started) area += `M${x} ${py(mn)}L${x} ${y}`; else area += `L${x} ${y}`;
    started = true;
    if (pts.length <= 60 || i === pts.length - 1) dots += `<circle cx="${x}" cy="${y}" r="${i === pts.length - 1 ? 4.5 : 2.5}" fill="${i === pts.length - 1 ? C.accent : o.color}" stroke="${BG}" stroke-width="1.5"/>`;
    if ((i + 1 < pts.length && pts[i + 1].y == null) || i === pts.length - 1) area += `L${x} ${py(mn)}Z`;
  });
  const step = Math.max(1, Math.ceil(pts.length / 8)); let xl = '';
  pts.forEach((p, i) => { if (i % step === 0 || i === pts.length - 1) xl += `<text x="${px(i)}" y="${H - 8}" font-size="10" fill="${AXIS}" text-anchor="middle">${esc(p.x)}</text>`; });
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="aspect-ratio:${W}/${H}">${grid}${xl}<path d="${area}" fill="${o.color}" opacity=".10"/><path d="${path}" fill="none" stroke="${o.color}" stroke-width="2" stroke-linejoin="round"/><line id="cross" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="${C.accent}" stroke-dasharray="3 3" opacity="0" /><rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent" id="hit"/>${dots}</svg><div class="tip"></div>`;
  const svg = $('svg', el), tip = $('.tip', el), cross = $('#cross', el);
  const move = ev => {
    const r = svg.getBoundingClientRect(); const fx = (ev.clientX - r.left) / r.width * W;
    let best = 0, bd = 1e9; pts.forEach((p, i) => { const d = Math.abs(px(i) - fx); if (d < bd) { bd = d; best = i; } });
    const p = pts[best]; cross.setAttribute('x1', px(best)); cross.setAttribute('x2', px(best)); cross.setAttribute('opacity', '1');
    tip.innerHTML = p.tip; tip.style.display = 'block';
    const leftPct = px(best) / W * 100; tip.style.right = `${100 - leftPct}%`; tip.style.top = `${Math.max(0, py(p.y == null ? mn : p.y) / H * r.height - 60)}px`;
  };
  el.onmousemove = move; el.ontouchstart = ev => move(ev.touches[0]); el.ontouchmove = ev => move(ev.touches[0]);
  el.onmouseleave = () => { tip.style.display = 'none'; cross.setAttribute('opacity', '0'); };
}
function barChart(el, bars, o) {
  const W = o.w || 720, H = o.h || 180, L = 36, R = 8, T = 12, B = 26, mx = o.max || 100;
  const n = bars.length, bw = (W - L - R) / n, gap = Math.min(4, bw * .25);
  const py = v => T + (H - T - B) * (1 - v / mx);
  let grid = ''; for (let i = 0; i <= 4; i++) { const v = mx * i / 4, y = py(v); grid += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="${GRID}"/><text x="${L - 6}" y="${y + 4}" font-size="10" fill="${AXIS}" text-anchor="end">${Math.round(v)}${o.unit || ''}</text>`; }
  let rects = '', xl = '';
  bars.forEach((b, i) => {
    const x = L + i * bw + gap / 2;
    if (b.y != null) rects += `<rect x="${x}" y="${py(b.y)}" width="${bw - gap}" height="${py(0) - py(b.y)}" rx="2" fill="${b.color || o.color}"/>`;
    else rects += `<rect x="${x}" y="${py(0) - 2}" width="${bw - gap}" height="2" rx="1" fill="${GRID}"/>`;
    if (n <= 26 || i % 2 === 0) xl += `<text x="${x + (bw - gap) / 2}" y="${H - 8}" font-size="10" fill="${AXIS}" text-anchor="middle">${esc(b.x)}</text>`;
  });
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="aspect-ratio:${W}/${H}">${grid}${rects}${xl}</svg><div class="tip"></div>`;
  const tip = $('.tip', el), svg = $('svg', el);
  el.onmousemove = ev => {
    const r = svg.getBoundingClientRect(); const fx = (ev.clientX - r.left) / r.width * W; const i = Math.min(n - 1, Math.max(0, Math.floor((fx - L) / bw)));
    const b = bars[i]; if (!b) return; tip.innerHTML = b.tip; tip.style.display = 'block';
    tip.style.right = `${100 - (L + (i + .5) * bw) / W * 100}%`; tip.style.top = `${Math.max(0, py(b.y || 0) / H * r.height - 60)}px`;
  };
  el.onmouseleave = () => { tip.style.display = 'none'; };
}

// ---------------------------------------------------------------- תצוגה
const HEMONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
let calOpen = false, calYM = null;
// לוח שנה משלנו במקום בורר התאריכים של הדפדפן: רק ימים שיש להם נתונים ניתנים
// לבחירה, השאר אפורים (שלמה 05.09: "לנעול תאריכים שאין לנו")
function calHtml() {
  const [y, m] = calYM;
  const nDays = new Date(y, m + 1, 0).getDate();
  const startDow = new Date(y, m, 1).getDay();
  const byD = new Map(DAYS.map(d => [d.d, d]));
  const cells = [];
  for (let i = 0; i < startDow; i++) cells.push('<span></span>');
  for (let day = 1; day <= nDays; day++) {
    const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const d = cv(byD.get(iso));
    if (!d || (city && (d.nocity || !d.rides))) { cells.push(`<span class="cd off">${day}</span>`); continue; }
    const cls = ['cd', partial(d) ? 'part' : '', iso === dayD && period === 'day' ? 'on' : ''].filter(Boolean).join(' ');
    const tip = partial(d) ? `שידור חלקי: ${num(d.fix)} מתוך ${num(d.rides)} רכבות` : d.n ? `${pct(d.b[0], d.n)} בזמן · ${num(d.rides)} רכבות` : `${num(d.rides)} רכבות`;
    cells.push(`<button class="${cls}" data-d="${iso}" title="${tip}">${day}</button>`);
  }
  const mm = String(m + 1).padStart(2, '0');
  const canPrev = DAYS[0].d < `${y}-${mm}-01`, canNext = DAYS[DAYS.length - 1].d > `${y}-${mm}-${nDays}`;
  return `<div class="calhead"><button class="cnav" data-nav="-1" title="חודש קודם" ${canPrev ? '' : 'disabled'}>‹</button><b>${HEMONTHS[m]} ${y}</b><button class="cnav" data-nav="1" title="חודש הבא" ${canNext ? '' : 'disabled'}>›</button></div>
    <div class="calgrid">${['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'].map(w => `<i>${w}׳</i>`).join('')}${cells.join('')}</div>
    <div class="calnote">אפור בהיר: אין נתונים · נקודה: שידור חלקי באותו יום</div>`;
}
function renderCal() {
  const cal = $('#cal'); if (!cal) return;
  cal.hidden = !calOpen;
  if (!calOpen) return;
  cal.innerHTML = calHtml();
  cal.querySelectorAll('.cnav').forEach(b => b.onclick = e => { e.stopPropagation(); let [y, m] = calYM; m += Number(b.dataset.nav); if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } calYM = [y, m]; renderCal(); });
  cal.querySelectorAll('button.cd').forEach(b => b.onclick = e => { e.stopPropagation(); calOpen = false; dayD = b.dataset.d; period = 'day'; render(); });
}
document.addEventListener('click', e => { if (calOpen && !e.target.closest('.dwrap')) { calOpen = false; renderCal(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && calOpen) { calOpen = false; renderCal(); } });

// ימים רצופים מתקצרים לטווח: 29.11–1.12, 8.12–10.12, 20.12
function dateRanges(ds) {
  const t = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)), out = [];
  ds.slice().sort().forEach(d => { const g = out[out.length - 1]; if (g && t(d) - t(g[1]) === 864e5) g[1] = d; else out.push([d, d]); });
  return out.map(([a, b]) => a === b ? shortDate(a) : `${shortDate(a)}–${shortDate(b)}`).join(', ');
}
// בלשוניות של המעקב המפורט יש פחות ימים מבמדד (המעקב שומר חלון קצר יותר) — אומרים על כמה ימים זה מבוסס
function coverNote(used) {
  if (period === 'day') return '';
  const all = selectedDays().length;
  return used.length && used.length < all ? `<div class="warn">מבוסס על ${num(used.length)} ימים שיש להם מעקב מפורט (${dateRanges(used)}), מתוך ${num(all)} הימים בתקופה.</div>` : '';
}
function renderPeriods() {
  const el = $('#periods');
  const chips = [['7', '7 ימים'], ['30', '30 ימים'], ['90', '90 ימים'], ['all', 'כל התקופה']].filter(([k]) => k === 'all' || (T.light ? cityDays() > Number(k) : HIST.length > Number(k) || k === '7'));
  const curD = dayD || HIST[HIST.length - 1].d;
  if (!calYM) calYM = [Number(curD.slice(0, 4)), Number(curD.slice(5, 7)) - 1];
  // בתקופה שני החצים עושים אותו דבר (מעבר ליום האחרון) — קורא המסך מקריא רק את הראשון, בלי כפילות
  el.innerHTML = `<div class="seg">${chips.map(([k, t]) => `<button class="pchip${period === k ? ' on' : ''}" data-p="${k}">${t}</button>`).join('')}</div>` +
    (period === 'day' ? '' : '<span class="dlab">או יום אחד:</span>') + `<div class="daynav${period === 'day' ? ' on' : ''}"><button id="dprev" title="${period === 'day' ? 'יום קודם' : 'מעבר ליום האחרון'}">‹</button><div class="dwrap"><button id="dpick" class="dbtn" title="בחירת יום">${period === 'day' ? heDate(curD) : 'בחירת יום ▾'}</button><div id="cal" class="cal" hidden></div></div><button id="dnext" title="${period === 'day' ? 'יום הבא' : 'מעבר ליום האחרון'}"${period === 'day' ? '' : ' aria-hidden="true" tabindex="-1"'}>›</button></div>`;
  el.querySelectorAll('.pchip[data-p]').forEach(b => b.onclick = () => { period = wantP = b.dataset.p; render(); });
  const setDay = d => { if (!DAYS.some(x => x.d === d)) return; dayD = d; period = 'day'; render(); };
  $('#dpick').onclick = e => { e.stopPropagation(); calOpen = !calOpen; if (calOpen) calYM = [Number(curD.slice(0, 4)), Number(curD.slice(5, 7)) - 1]; renderCal(); };
  const cur = () => DAYS.findIndex(x => x.d === curD);
  $('#dprev').onclick = () => { const i = cur(); if (period !== 'day') setDay(HIST[HIST.length - 1].d); else if (i > 0) setDay(DAYS[i - 1].d); };
  $('#dnext').onclick = () => { const i = cur(); if (period !== 'day') setDay(HIST[HIST.length - 1].d); else if (i < DAYS.length - 1) setDay(DAYS[i + 1].d); };
  renderCal();
}

// השורה הגדולה בכרטיס המדד (שלמה 27.12): לכל עיר — כמה הגיעו בזמן באותה תקופה, ולחיצה מחליפה את המדד
function cityShare(c) {
  const keep = city; city = c;
  try { const ds = selectedDays(), a = aggregate(ds).acc; return [a.n ? pct(a.ok, a.n) : '—', period === 'day' ? 0 : ds.length]; } finally { city = keep; }
}
function cityBar() {
  if (!CITIES.length || !hasCities()) return '';
  const rows = [['', 'הכל', ''], ...CITIES].map(([k, t]) => [k, t, ...cityShare(k)]);
  const few = rows.filter(r => r[0] && r[3] && r[3] < 7);
  const most = Math.max(...rows.filter(r => r[0]).map(r => r[3]));
  return `<div class="citybar" role="group" aria-label="בחירת עיר"><span class="cbl">לבחור עיר:</span>${rows.map(([k, t, v, n]) => `<button type="button" class="cb${city === k ? ' on' : ''}" data-c="${esc(k)}" aria-pressed="${city === k}"><span>${k ? `<i class="cdot ${CITIES.find(x => x[0] === k)[2]}" aria-hidden="true"></i>` : ''}${esc(t)}${n ? `<small>${n === 1 ? 'יום אחד' : `${num(n)} ימים`}</small>` : ''}</span><b>${v}</b></button>`).join('')}` +
    (few.length && most >= 7 ? `<p class="cbnote">${few.map(r => `ב${esc(r[0])} יש עדיין רק ${r[3] === 1 ? 'יום אחד' : `${num(r[3])} ימים`} מלאים`).join(', ')}, ולכן ההשוואה בין הערים עוד לא מדויקת.</p>` : '') + '</div>';
}
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.citybar .cb'); if (b && b.dataset.c !== city) setCity(b.dataset.c); });
function heroHtml(a, days) {
  const noFix = a.rides - a.fix;
  const title = days.length === 1 ? heDate(days[0].d) : days.length ? `${shortDate(days[0].d)} – ${shortDate(days[days.length - 1].d)}.${days[days.length - 1].d.slice(0, 4)} · ${days.length} ימים` : '';
  const on = a.n ? pct(a.ok, a.n) : '—', avg = a.avg == null ? '—' : fmt1(a.avg), b3 = a.n ? pct(a.b[3], a.n) : '—';
  const items = [
    ['איחור ממוצע', avg, 'דק׳', a.med != null ? `חצי מהרכבות עד ${fmt1(a.med)} דק׳ · 90% מהרכבות עד ${fmt1(a.p90)} דק׳` : `על ${num(a.n)} רכבות שנמדדו`],
    ['מעל 20 דקות', b3, '', `${num(a.b[3])} רכבות · מעל 10 דק׳: ${a.n ? pct(a.b[2] + a.b[3], a.n) : '—'}`],
    ['נסיעות בלו״ז', num(a.rides), '', `נמדדו ${pct(a.n, a.rides)} · רק ${pct(a.term, a.n)} נמדדו עד התחנה האחרונה`],
    ['ללא שידור', pct(noFix, a.rides), '', `${num(noFix)} נסיעות · ביטול או תקלת שידור`],
  ];
  if (T.light) items.unshift(['הגיעו ליעד מוקדם', epct(a.e, a.en), '', `יותר מ-${EARLY} דק׳ לפני הלו״ז · ${num(a.e)} רכבות`]);
  const cap = `${city ? (CITIES.find(c => c[0] === city) || [])[1] + ' · ' : ''}${title} · ${num(a.n)} רכבות`;
  if (T.hero === 'headline') {
    // עיתון: כותרת-ענק ושורת נתונים
    return `<div class="head"><div class="big">${on}</div><div class="deck"><b>מהרכבות הגיעו בזמן</b><span>${esc(cap)}</span></div></div>
      <ul class="strip">${items.map(([l, v, u, c]) => `<li><b>${v}${u ? `<i>${u}</i>` : ''}</b><span>${l}</span><small>${c}</small></li>`).join('')}</ul>`;
  }
  if (T.hero === 'tickets') {
    return `<div class="tickets"><div class="ticket main"><span class="stub">בזמן</span><div class="tk"><b>${on}</b><span>רכבות שהגיעו בזמן</span><small>${esc(cap)}</small></div></div>
      ${items.map(([l, v, u, c]) => `<div class="ticket"><span class="stub"></span><div class="tk"><b>${v}${u ? `<i>${u}</i>` : ''}</b><span>${l}</span><small>${c}</small></div></div>`).join('')}</div>`;
  }
  if (T.hero === 'ring') {
    const r = 54, circ = 2 * Math.PI * r, share = a.n ? a.ok / a.n : 0;
    const segs = T.light ? bands(a).map(([v, col]) => [a.n ? v / a.n : 0, col]) : (a.n ? a.b.map(v => v / a.n) : [0, 0, 0, 0]).map((v, i) => [v, BCOL[i]]);
    let off = 0, arcs = '';
    segs.forEach(([s, col]) => { if (s > 0) arcs += `<circle r="${r}" cx="70" cy="70" fill="none" stroke="${col}" stroke-width="14" stroke-dasharray="${(s * circ).toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${(-off * circ).toFixed(1)}" transform="rotate(-90 70 70)"/>`; off += s; });
    // המדד השני (שלמה 06.09): גם תחנות הביניים — כל הגעה לתחנה נספרת, לא רק היעד
    const stopsLine = a.sn ? `<div class="stopsline"><b>${pct(a.sb[0], a.sn)}</b> מההגעות לתחנות היו בזמן, כולל תחנות הביניים <small>· ${num(a.sn)} הגעות שנמדדו ב-${num(a.sst)} תחנות · ${pct(a.sb[3], a.sn)} מעל 20 דק׳${T.light && a.sen ? ` · ${pct(a.se, a.sen)} הקדימו ביותר מ-${EARLY} דק׳` : ''}</small></div>` : '';
    return `<div class="ringwrap"><div class="ring"><svg viewBox="0 0 140 140"><circle r="${r}" cx="70" cy="70" fill="none" stroke="var(--line)" stroke-width="14"/>${arcs}</svg><div class="rv"><b>${on}</b><span>בזמן ביעד</span></div></div>
      <div class="rtext"><h2>${Math.round(share * 100) || 0}% מהרכבות הגיעו בזמן ליעד</h2><p>${esc(cap)}</p><div class="rstats${T.light ? ' r5' : ''}">${items.map(([l, v, u, c]) => `<div><b>${v}${u ? `<i>${u}</i>` : ''}</b><span>${l}</span><small>${c}</small></div>`).join('')}</div>${stopsLine}</div>${cityBar()}</div>`;
  }
  if (T.hero === 'signage') {
    return `<div class="sign"><div class="sign-main"><span class="sl">רכבות בזמן</span><b>${on}</b><span class="sc">${esc(cap)}</span></div>
      <div class="sign-row">${items.map(([l, v, u, c]) => `<div class="sg"><span class="sl">${l}</span><b>${v}${u ? `<i>${u}</i>` : ''}</b><span class="sc">${c}</span></div>`).join('')}</div></div>`;
  }
  return `<div class="board">
    <div class="cell hero"><span class="lbl">רכבות שהגיעו בזמן</span><span class="num">${on}</span><span class="cap">${esc(cap)}</span></div>
    ${items.map(([l, v, u, c]) => `<div class="cell"><span class="lbl">${l}</span><span class="num">${v}${u ? `<i>${u}</i>` : ''}</span><span class="cap">${c}</span></div>`).join('')}
  </div>`;
}
// הרכבת הקלה: "בזמן" מתפצל לשני פסים — הקדימו (יותר מ-3 דק׳ לפני הלו״ז) ובזמן בלי להקדים. [ערך, צבע, תווית]
function bands(a) {
  if (a.en !== a.n) return BUCKETS.map((t, i) => [a.b[i], BCOL[i], t]);     // בתקופה יש ימים בלי ספירת הקדמות
  return [[a.e || 0, ECOL, `הקדימו (יותר מ-${EARLY} דק׳ לפני הלו״ז)`], [a.b[0] - (a.e || 0), C.ok, `בזמן (מ-${EARLY} דק׳ לפני עד 5 דק׳ איחור)`],
    ...BUCKETS.slice(1).map((t, i) => [a.b[i + 1], BCOL[i + 1], t])];
}
function distHtml(a) {
  if (!a.n) return '';
  if (T.light) {
    const B = bands(a);
    return `<div class="dist">${B.map(([v, col, t]) => v ? `<i style="flex:${v};background:${col}" title="${t}: ${num(v)}"></i>` : '').join('')}</div>
    <div class="legend">${B.map(([v, col, t]) => `<span><i style="background:${col}"></i>${t} · ${pct(v, a.n)} (${num(v)})</span>`).join('')}</div>`;
  }
  return `<div class="dist">${a.b.map((v, i) => v ? `<i class="s${i}" style="flex:${v}" title="${BUCKETS[i]}: ${num(v)}"></i>` : '').join('')}</div>
    <div class="legend">${a.b.map((v, i) => `<span><i style="background:${BCOL[i]}"></i>${BUCKETS[i]} · ${pct(v, a.n)} (${num(v)})</span>`).join('')}</div>`;
}
function sortRows(rows, s) {
  return rows.sort((x, y) => { const a = x[s.k], b = y[s.k]; if (a == null && b == null) return 0; if (a == null) return 1; if (b == null) return -1; return (a < b ? -1 : a > b ? 1 : 0) * s.dir; });
}
function th(label, k, s) { return `<th data-k="${k}" class="${s.k === k ? 'on' : ''}">${label}${s.k === k ? (s.dir < 0 ? ' ▼' : ' ▲') : ''}</th>`; }
// ההגדרות מהאזור האישי (my-place.js · KBToolPrefs) — לכל מדד העדפות משלו
const TP = window.KBToolPrefs ? KBToolPrefs(T.light ? 'light-rail' : 'rail') : {};
// הקווים שלי ברכבת: "בית שמש - תל אביב" (בשני הכיוונים) או תחנה אחת — כל קו שמתחיל או מסתיים בה
const rnorm = s => String(s || '').replace(/ת["׳״']+א(?![א-ת])/g, 'תל אביב').replace(/["׳״']/g, '').replace(/[-–]/g, ' ').replace(/קריית/g, 'קרית').replace(/\s+/g, ' ').trim();
const MYL = (Array.isArray(TP.lines) ? TP.lines : []).map(x => { const p = String(x).split(/\s+[-–—]\s+|\s*(?:←|->|>|→)\s*/); return p.length > 1 ? p : String(x).split(/[-–—]/); }).map(p => p.map(rnorm).filter(Boolean)).filter(p => p.length);
function isMine(nm) {
  if (!MYL.length) return false;
  const [a, b] = String(nm).split(' ← ').map(rnorm);
  return MYL.some(p => p.length === 1 ? (a || '').includes(p[0]) || (b || '').includes(p[0]) : ((a || '').includes(p[0]) && (b || '').includes(p[1])) || ((a || '').includes(p[1]) && (b || '').includes(p[0])));
}
function linesTable(lines, id) {
  const rows = Object.entries(lines).map(([nm, s]) => ({nm, rides: s.rides, n: s.n, on: s.on, ea: s.en ? s.e / s.en : null, avg: s.avg, b3: s.n ? s.b[3] / s.n : null, med: s.med, mine: isMine(nm)}));
  sortRows(rows, sortL);
  if (MYL.length) rows.sort((x, y) => y.mine - x.mine);   // הקווים שלי ראשונים (המיון יציב)
  const single = period === 'day';
  return `<div class="tblbox"><table id="${id || 'tl'}"><thead><tr>${th('קו', 'nm', sortL)}${th('נסיעות', 'rides', sortL)}${th('נמדדו', 'n', sortL)}${th('בזמן', 'on', sortL)}${T.light ? th('הקדימו', 'ea', sortL) : ''}${th('איחור ממוצע', 'avg', sortL)}${single ? th('חציון', 'med', sortL) : ''}${th('מעל 20 דק׳', 'b3', sortL)}</tr></thead><tbody>` +
    rows.map(r => `<tr class="v" tabindex="0" data-nm="${esc(r.nm)}" ${T.light ? '' : ' title="לחיצה: באיזו תחנה הקו מתעכב"'}><td class="nm">${r.mine ? '<span title="מהקווים שלי">⭐</span> ' : ''}${T.light ? esc(r.nm) || '—' : `<a class="vl" href="${railHref('lines', {ln: r.nm})}">${esc(r.nm) || '—'}</a>`}${T.light ? '' : ' <small class="go">פירוט לפי תחנה ←</small>'}</td><td>${num(r.rides)}</td><td>${num(r.n)}</td><td>${r.on == null ? '—' : Math.round(r.on * 100) + '%'}<span class="bar"><i style="width:${Math.round((r.on || 0) * 100)}%"></i></span></td>${T.light ? eaCell(r.ea) : ''}<td class="${dcls(r.avg)}">${r.avg == null ? '—' : fmt1(r.avg) + ' דק׳'}</td>${single ? `<td>${r.med == null ? '—' : fmt1(r.med) + ' דק׳'}</td>` : ''}<td>${r.b3 == null ? '—' : Math.round(r.b3 * 100) + '%'}</td></tr>`).join('') + '</tbody></table></div>';
}
// עמודת "הקדימו" ברכבת הקלה: אחוז ההגעות יותר מ-3 דק׳ לפני הלו״ז
const eaCell = v => `<td${v >= .5 ? ' class="de"' : ''}>${v == null ? '—' : Math.round(v * 100) + '%'}</td>`;
function stationsTable(stations) {
  const rows = Object.entries(stations).map(([c, s]) => ({c, nm: (ST[c] || [])[0] || c, rides: s.rides, n: s.n, on: s.on, ea: s.en ? s.e / s.en : null, avg: s.avg, b3: s.n ? s.b[3] / s.n : null}));
  sortRows(rows, sortS);
  return `<div class="tblbox"><table id="ts"><thead><tr>${th('תחנה', 'nm', sortS)}${th('נסיעות', 'rides', sortS)}${th('נמדדו', 'n', sortS)}${th('בזמן', 'on', sortS)}${T.light ? th('הקדימו', 'ea', sortS) : ''}${th('איחור ממוצע', 'avg', sortS)}${th('מעל 20 דק׳', 'b3', sortS)}</tr></thead><tbody>` +
    rows.map(r => `<tr><td class="nm">${esc(r.nm)}</td><td>${num(r.rides)}</td><td>${num(r.n)} <small style="color:var(--dim)">(${pct(r.n, r.rides)})</small></td><td>${r.on == null ? '—' : Math.round(r.on * 100) + '%'}<span class="bar"><i style="width:${Math.round((r.on || 0) * 100)}%"></i></span></td>${T.light ? eaCell(r.ea) : ''}<td class="${dcls(r.avg)}">${r.avg == null ? '—' : fmt1(r.avg) + ' דק׳'}</td><td>${r.b3 == null ? '—' : Math.round(r.b3 * 100) + '%'}</td></tr>`).join('') + '</tbody></table></div>';
}

// קטגוריות (שלמה 17.09: "העמוד עמוס, במיוחד בטלפון"): הסיכום הגדול תמיד למעלה, מתחתיו רק הקטגוריה שנבחרה.
// "לוח הנסיעות" קיים רק ביום בודד. במחשב הקטגוריות בתפריט צד, בטלפון בשורה שנגללת (CSS).
// "איפה נצבר איחור" ותקלות GPS — מהמעקב דקה-אחר-דקה (rail-trace, וברכבת הקלה lightrail-trace)
const TABS = [['overview', 'מבט כללי'], ['rides', 'לוח הנסיעות'], ['lines', 'לפי קו'], ['stations', 'לפי תחנה'], ['gain', 'איפה נצבר איחור'], ['gps', 'תקלות GPS']];
let tab = 'overview';
function tabBadge(k, A, days) {
  switch (k) {
    case 'overview': return A.acc.n ? pct(A.acc.ok, A.acc.n) + ' בזמן ליעד' : '';
    case 'rides': return days[0] && days[0].rides ? num(days[0].rides) + ' רכבות' : '';
    case 'lines': return num(Object.keys(A.lines).length) + ' קווים';
    case 'stations': return num(Object.keys(A.stations).length) + ' תחנות';
  }
  return '';
}
// קישורים אמיתיים (שלמה 04.11): לשוניות, שורות הקווים והנסיעות הם <a href> לכתובת שפותחת את אותו מסך
// (#יום/לשונית/ln=… · p=תקופה כשלא נבחר יום), כדי שאפשר לפתוח בלשונית חדשה. לחיצה רגילה — כמו קודם
function nv(e) { if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button) { e.stopPropagation(); return false; } e.preventDefault(); return true; }
// קישור בתוך שורה: לחיצה רגילה — השורה פותחת את החלון כמו קודם; Ctrl/אמצעית — רק הלשונית החדשה
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('a.vl')) nv(e); }, true);
function railHref(k, q) {
  q = Object.assign(period !== 'day' ? {p: period} : {}, city ? {c: cityKey()} : {}, q || {});
  const qs = Object.entries(q).filter(([, v]) => v != null && v !== '').map(([a, v]) => a + '=' + encodeURIComponent(v)).join('&');
  const h = (period === 'day' && dayD ? dayD : '') + (k !== 'overview' || qs ? '/' + k : '') + (qs ? '/' + qs : '');
  return esc(h ? '#' + h : location.pathname + location.search);
}
function showTab(k) {
  const avail = TABS.filter(([x]) => x !== 'rides' || period === 'day').map(([x]) => x);
  if (!avail.includes(k)) k = 'overview';
  tab = k;
  document.querySelectorAll('.tabsec').forEach(el => el.classList.toggle('off', el.dataset.tab !== k));
  document.querySelectorAll('#tabbar .tab').forEach(b => { const on = b.dataset.t === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  const cq = city ? 'c=' + cityKey() : '';
  const h = (period === 'day' && dayD ? dayD : '') + (k !== 'overview' || cq ? '/' + k : '') + (cq ? '/' + cq : '');
  history.replaceState(null, '', h ? '#' + h : location.pathname + location.search);
  if (k === 'gain') renderGain();
  if (k === 'gps') renderGps();
}
// הרכבת הקלה: קווים שפועלים לפי הלו״ז אבל לא משדרים מיקום כלל (dark ב-index.json, tools/rail_reliability.py
// live_lines) — ולכן לא נמדדים. קו שרק חלק מהכיוונים שלו לא שידר (part) לא מוזכר
function darkNote(days) {
  if (!T.light) return '';
  const ds = days.filter(d => d.dark);
  const by = {};
  for (const d of ds) for (const x of d.dark) {
    if (x.part) continue;
    const o = by[x.c + '|' + x.ln] || (by[x.c + '|' + x.ln] = {c: x.c, ln: String(x.ln), days: 0, rides: 0});
    o.days++; o.rides += x.rides || 0;
  }
  const L = Object.values(by);
  if (!L.length) return '';
  const and = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' ו-' + a[a.length - 1];
  const order = c => { const i = CITIES.findIndex(x => x[0] === c); return i < 0 ? 9 : i; };
  const cs = [...new Set(L.map(x => x.c))].sort((a, b) => order(a) - order(b));
  const txt = cs.map(c => {
    const ls = L.filter(x => x.c === c).sort((a, b) => a.ln.localeCompare(b.ln, 'he', {numeric: true}));
    const one = ls.length === 1;
    return `${one ? 'קו' : 'קווים'} ${and(ls.map(x => x.ln + (x.days < ds.length ? ` (ב-${x.days} מתוך ${ds.length} ימים)` : '')))}${c ? ' ב' + c : ''} ${one ? 'פועל אבל לא משדר מיקום, ולכן לא נמדד' : 'פועלים אבל לא משדרים מיקום, ולכן לא נמדדים'}.`;
  }).join(' ');
  const rides = L.reduce((a, x) => a + x.rides, 0);
  return `<p class="darkn">${esc(txt)} <small>${num(rides)} נסיעות בלו״ז ${ds.length > 1 ? `ב-${ds.length} ימים` : ds[0].today ? 'שהסתיימו עד עכשיו' : period === 'day' ? 'ביום הזה' : `ב-${shortDate(ds[0].d)}`}</small></p>`;
}
function render() {
  renderPeriods();
  const days = selectedDays();
  const A = aggregate(days);
  const app = $('#app');
  const last = HIST[HIST.length - 1];
  // היום עד עכשיו (שלמה 30.11: "למה זה לא מופיע?") — כתוב גם בשורת הנתונים, וכפתור בולט בראש העמוד שפותח את היום
  $('#sub').innerHTML = `כמה רכבות הגיעו בזמן — עד 5 דקות איחור, לפי לוח הזמנים ומיקום הרכבת בפועל. ${HIST.length > 1 ? `נתונים מיום ${heDate(HIST[0].d)} (תחילת המדידה) עד יום ${heDate(last.d)} (היום המלא האחרון)` : `נתונים ל${heDate(last.d)}`}${TODAY ? `, והיום עד ${esc(TODAY.until)} · מתעדכן כל לילה, והיום — כל 10 דקות.` : ' · מתעדכן כל לילה.'}`;
  const skipped = period === 'day' ? [] : windowDays().filter(partial);
  let html = '';
  if (period === 'day' && days[0] && partial(days[0])) html += `<div class="warn">ביום זה דאטאבוס קלט שידורי מיקום רק מ-${num(days[0].fix)} מתוך ${num(days[0].rides)} רכבות שבלו״ז. המספרים של היום הזה אינם מייצגים, והוא אינו נכלל בממוצעי התקופה.</div>`;
  if (city && period === 'day' && days[0] && days[0].nocity) html += `<div class="warn">ליום הזה אין חלוקה לפי עיר. אפשר לבחור "הכל".</div>`;
  if (period === 'day' && days[0] && days[0].today) html += `<div class="warn">חלקי — רק רכבות שסיימו את הנסיעה עד ${esc(days[0].until)} (עודכן ב-${esc(TODAY && TODAY.now || '')})</div>`;
  const TD = cv(TODAY);
  if (TODAY && !(period === 'day' && dayD === TODAY.d)) html += `<button type="button" class="todaybtn" id="todaybtn"><span class="tdot" aria-hidden="true"></span><span><b>היום עד עכשיו:</b> ${TD.n ? `${pct(TD.b[0], TD.n)} מהרכבות הגיעו בזמן ליעד` : TD.nocity ? 'אין חלוקה לפי עיר' : `${num(TD.rides)} רכבות`} <small>· רכבות שסיימו עד ${esc(TODAY.until)} · עודכן ${esc(TODAY.now || '')}</small></span><span class="tgo" aria-hidden="true">‹</span></button>`;
  html += heroHtml(A.acc, days);
  if (skipped.length) html += `<div class="warn">לא נכללו ${skipped.length} ימים עם שידור חלקי: ${dateRanges(skipped.map(d => d.d))}</div>`;
  const noc = city && period !== 'day' ? windowDays().filter(d => d.nocity) : [];
  if (noc.length) html += `<div class="warn">${noc.length === 1 ? 'יום אחד' : `${noc.length} ימים`} בתקופה עוד בלי חלוקה לפי עיר, ולא נכללו: ${noc.length > 4 ? `${shortDate(noc[0].d)}–${shortDate(noc[noc.length - 1].d)}` : noc.map(d => shortDate(d.d)).join(', ')}</div>`;
  html += `<div class="tabbar" id="tabbar" role="tablist">${TABS.map(([k, t]) => { if (k === 'rides' && period !== 'day') return `<button type="button" class="tab" id="ridesday">${t}<small>צריך לבחור יום · לחצו ליום האחרון</small></button>`; const b = tabBadge(k, A, days); return `<a class="tab${tab === k ? ' on' : ''}" role="tab" aria-selected="${tab === k}" data-t="${k}" href="${railHref(k)}">${t}${b ? `<small>${b}</small>` : ''}</a>`; }).join('')}</div>`;
  html += `<div class="tabsec" data-tab="overview">` + darkNote(days);
  if (MYL.length) {
    const mine = Object.fromEntries(Object.entries(A.lines).filter(([nm]) => isMine(nm)));
    html += `<div class="panel"><p class="ptitle">⭐ הקווים שלי <small>נבחרו באזור האישי</small></p>${Object.keys(mine).length ? linesTable(mine, 'tlm') : `<div class="empty">אין נסיעות של הקווים שלך ${period === 'day' ? 'ביום הזה' : 'בתקופה הזו'}: ${esc(TP.lines.join(' · '))}</div>`}</div>`;
  }
  html += `<div class="cols2">
    <div class="panel"><p class="ptitle">התפלגות האיחור ביעד <small>${num(A.acc.n)} רכבות</small></p><p class="pdesc">איחור ביעד בלבד. עיכוב בדרך שהושלם עד היעד לא נספר.${T.light ? ` הגעה מוקדמת לתחנה האחרונה מראה בדרך כלל שבלו״ז יש יותר זמן ממה שהנסיעה צריכה. ההגעות המוקדמות נספרות גם ב"בזמן".` : ''}</p>${distHtml(A.acc) || '<div class="empty">אין רכבות שנמדדו</div>'}</div>
    <div class="panel"><p class="ptitle">התפלגות ההגעות לתחנות <small>${num(A.acc.sn)} הגעות, כולל תחנות ביניים</small></p><p class="pdesc">כל עצירה בכל תחנה בדרך. כאן גם עיכוב באמצע הדרך נספר.</p>${distHtml({n: A.acc.sn, b: A.acc.sb, e: A.acc.se, en: A.acc.sen}) || '<div class="empty">אין הגעות שנמדדו</div>'}</div>
  </div>`;
  if (period !== 'day') {
    html += `<div class="cols2">
      <div class="panel"><p class="ptitle">רכבות בזמן ליעד, יום אחרי יום</p><div class="chart" id="c-on"></div></div>
      <div class="panel"><p class="ptitle">הגעות בזמן לתחנות, יום אחרי יום <small>כולל תחנות ביניים</small></p><div class="chart" id="c-son"></div></div>
    </div>
    <div class="panel"><p class="ptitle">איחור ממוצע ביעד, יום אחרי יום <small>דקות</small></p><div class="chart" id="c-avg"></div></div>`;
  }
  html += `<div class="panel"><p class="ptitle">בזמן לפי שעת היציאה <small>אחוז הרכבות שנמדדו באיחור של עד 5 דק׳</small></p><div class="chart" id="c-hours"></div><div class="legend"><span><i style="background:${C.ok}"></i>90% ומעלה</span><span><i style="background:${C.warn}"></i>75–90%</span><span><i style="background:${C.bad}"></i>מתחת ל-75%</span></div></div></div>`;
  if (period === 'day') html += `<div class="tabsec" data-tab="rides"><div class="panel" id="rides-panel"><p class="ptitle">לוח הנסיעות של היום <small id="rides-n"></small></p><div class="filters"><input id="rq" placeholder="חיפוש: קו, תחנה, מספר רכבת" value="${esc(rq)}">${[['all', 'הכול'], ...(T.light ? [['early', 'הקדימו']] : []), ['late', 'איחור מעל 5 דק׳'], ['bad', 'מעל 20 דק׳'], ['none', 'ללא שידור']].map(([k, t]) => `<button class="fchip${rfilter === k ? ' on' : ''}" data-f="${k}">${t}</button>`).join('')}</div><p class="pdesc">${T.light ? `הקדימה — הגיעה יותר מ-${EARLY} דק׳ לפני הלו״ז. ` : ''}איחור קל — 5 עד 10 דק׳. איחור — 10 עד 20 דק׳. איחור חמור — מעל 20 דק׳. "לא נמדד" — היה שידור, אבל לא ליד התחנות.</p><div id="rides"><div class="empty">טוען…</div></div></div></div>`;
  html += `<div class="tabsec" data-tab="lines"><div class="panel"><p class="ptitle">לפי קו <small>${Object.keys(A.lines).length} קווים</small></p><p class="pdesc">"נמדדו" — נסיעות שהיה בהן שידור מיקום. לחיצה על כותרת ממיינת.</p>${linesTable(A.lines)}</div></div>`;
  html += `<div class="tabsec" data-tab="gps"><div id="gpsbox"><div class="panel"><div class="empty">טוען…</div></div></div></div>`;
  html += `<div class="tabsec" data-tab="gain"><div id="gainbox"><div class="panel"><div class="empty">טוען…</div></div></div></div>`;
  html += `<div class="tabsec" data-tab="stations"><div class="panel"><p class="ptitle">לפי תחנה <small>איחור ההגעה לתחנה, בנסיעות שנמדדו בה</small></p><p class="pdesc">"נמדדו" — נסיעות שהיה בהן שידור מיקום. לחיצה על כותרת ממיינת.</p>${stationsTable(A.stations)}</div></div>`;
  app.innerHTML = html;
  const tb = $('#todaybtn'); if (tb) tb.onclick = () => { dayD = TODAY.d; period = 'day'; render(); window.scrollTo({top: 0, behavior: 'smooth'}); };
  const rd = $('#ridesday'); if (rd) rd.onclick = e => { e.stopPropagation(); dayD = HIST[HIST.length - 1].d; period = 'day'; tab = 'rides'; render(); };
  $('#tabbar').onclick = e => { const b = e.target.closest('.tab'); if (b && b.dataset.t && nv(e)) showTab(b.dataset.t); };
  showTab(tab);
  if (period !== 'day') {
    const wd = windowDays();
    lineChart($('#c-on'), wd.map(d => ({x: shortDate(d.d), y: partial(d) ? null : d.n ? Math.round(d.b[0] / d.n * 1000) / 10 : null, tip: partial(d) ? `<b>${heDate(d.d)}</b><br>שידור חלקי: ${num(d.fix)} מתוך ${num(d.rides)} רכבות — לא נכלל` : `<b>${heDate(d.d)}</b><br>בזמן: ${d.n ? pct(d.b[0], d.n) : '—'} מתוך ${num(d.n)} רכבות שנמדדו${T.light && d.e != null ? `<br>הקדימו: ${epct(d.e, d.n)}` : ''}<br>ממוצע ${fmt1(d.avg)} דק׳ · ללא שידור ${pct(d.rides - d.fix, d.rides)}`})), {min: 0, max: 100, unit: '%', color: C.ok});
    lineChart($('#c-son'), wd.map(d => { const so = stopsOf(d); return {x: shortDate(d.d), y: partial(d) || !so.n ? null : Math.round(so.b[0] / so.n * 1000) / 10, tip: partial(d) ? `<b>${heDate(d.d)}</b><br>שידור חלקי — לא נכלל` : `<b>${heDate(d.d)}</b><br>בזמן: ${pct(so.b[0], so.n)} מתוך ${num(so.n)} הגעות לתחנות<br>מעל 20 דק׳: ${pct(so.b[3], so.n)}${T.light && so.en ? `<br>הקדימו: ${epct(so.e, so.en)}` : ''}`}; }), {min: 0, max: 100, unit: '%', color: C.line});
    lineChart($('#c-avg'), wd.map(d => ({x: shortDate(d.d), y: partial(d) ? null : d.n ? d.avg : null, tip: partial(d) ? `<b>${heDate(d.d)}</b><br>שידור חלקי: ${num(d.fix)} מתוך ${num(d.rides)} רכבות — לא נכלל` : `<b>${heDate(d.d)}</b><br>איחור ממוצע ${fmt1(d.avg)} דק׳ · חציון ${fmt1(d.med)}<br>90% מהרכבות עד ${fmt1(d.p90)} דק׳`})), {min: Math.min(0, ...wd.map(d => !partial(d) && d.n && d.avg != null ? d.avg : 0)), color: C.line, fmtY: v => v.toFixed(1)});
  }
  barChart($('#c-hours'), Array.from({length: 24}, (_, h) => { const s = A.hours[String(h)]; const y = s && s.n ? Math.round(s.ok / s.n * 100) : null; return {x: String(h), y, color: y == null ? GRID : y >= 90 ? C.ok : y >= 75 ? C.warn : C.bad, tip: s ? `<b>יציאה בשעה ${h}:00–${h}:59</b><br>בזמן ${y == null ? '—' : y + '%'} מתוך ${num(s.n)} שנמדדו (${num(s.rides)} בלו״ז)<br>איחור ממוצע ${fmt1(s.avg)} דק׳${T.light && s.en ? `<br>הקדימו ${epct(s.e, s.en)}` : ''}` : `<b>${h}:00</b><br>אין נסיעות`}; }), {max: 100, unit: '%', color: C.ok});
  if (!T.light) app.querySelectorAll('#tl tr.v, #tlm tr.v').forEach(tr => { const go = () => openLine(tr.dataset.nm); tr.onclick = go; tr.onkeydown = e => { if (e.key === 'Enter') go(); }; });
  app.querySelectorAll('#tl th, #tlm th').forEach(h => h.onclick = () => { const k = h.dataset.k; sortL = {k, dir: sortL.k === k ? -sortL.dir : (k === 'nm' ? 1 : -1)}; render(); });
  app.querySelectorAll('#ts th').forEach(h => h.onclick = () => { const k = h.dataset.k; sortS = {k, dir: sortS.k === k ? -sortS.dir : (k === 'nm' ? 1 : -1)}; render(); });
  if (period === 'day') {
    $('#rq').oninput = e => { rq = e.target.value; showAll = false; renderRides(); };
    app.querySelectorAll('.fchip').forEach(b => b.onclick = () => { rfilter = b.dataset.f; showAll = false; app.querySelectorAll('.fchip').forEach(x => x.classList.toggle('on', x === b)); renderRides(); });
    loadDay(dayD).then(renderRides);
  }
}

function loadDay(d) {
  if (dayCache[d]) { dayData = dayCache[d]; return Promise.resolve(dayData); }
  return load(TODAY && d === TODAY.d ? TODAY_URL + 'day.json' : `${T.data}days/${d}.json`).then(j => { dayCache[d] = j; dayData = j; return j; }).catch(() => { dayData = null; });
}
// שורת תחנה בקובץ היום: [קוד, זמן מתוכנן (דקות מתחילת היום), איחור הגעה, מרחק השידור הקרוב]
// r.fi = התחנה האחרונה שנמדדה; האיחור בה הוא איחור הנסיעה
function rideFinal(r) { return r.fi == null ? null : r.s[r.fi][2]; }
function rideMeasured(r) { return r.s.filter((x, i) => i > 0 && x[2] != null).length; }
function rideReach(r) { return r.fi == null ? '' : r.fi === r.s.length - 1 ? '' : `עד ${(ST[r.s[r.fi][0]] || [])[0] || ''}`; }
function statusOf(r) {
  const fd = rideFinal(r), b = bucketOf(fd);
  if (!r.fx) return '<span class="st sn">ללא שידור</span>';
  if (fd == null) return '<span class="st sn">לא נמדד</span>';
  if (T.light && fd < -EARLY) return '<span class="st se">הקדימה</span>';
  return `<span class="st s${b}">${['בזמן', 'איחור קל', 'איחור', 'איחור חמור'][b]}</span>`;
}
function renderRides() {
  const box = $('#rides'); if (!box) return;
  if (!dayData || dayData.d !== dayD) { box.innerHTML = '<div class="empty">אין פירוט נסיעות ליום הזה</div>'; return; }
  const q = rq.trim().toLowerCase();
  const all = city ? dayData.rides.filter(r => cityOf(r.nm) === city) : dayData.rides;
  let rides = all.filter(r => {
    const fd = rideFinal(r);
    if (rfilter === 'early' && !(fd != null && fd < -EARLY)) return false;
    if (rfilter === 'late' && !(fd != null && fd > 5)) return false;
    if (rfilter === 'bad' && !(fd != null && fd > 20)) return false;
    if (rfilter === 'none' && r.fx) return false;
    if (!q) return true;
    const hay = (r.nm + ' ' + r.tn + ' ' + r.s.map(x => (ST[x[0]] || [])[0] || '').join(' ')).toLowerCase();
    return hay.includes(q);
  });
  $('#rides-n').textContent = `${num(rides.length)} מתוך ${num(all.length)}`;
  const shown = showAll ? rides : rides.slice(0, 120);
  box.innerHTML = `<div class="tblbox"><table><thead><tr><th>יציאה</th><th>קו</th><th>רכבת</th><th title="בכמה מהתחנות נמדדה ההגעה">תחנות שנמדדו</th><th>איחור</th><th></th></tr></thead><tbody>` +
    shown.map(r => { const fd = rideFinal(r); const idx = dayData.rides.indexOf(r); const reach = rideReach(r);
      return `<tr class="v" data-i="${idx}" tabindex="0"><td class="mono t"><a class="vl" href="${railHref('rides', {ride: idx})}">${hhmm(r.s[0] ? r.s[0][1] : null)}</a></td><td class="nm">${esc(r.nm)}</td><td class="mono" style="color:var(--mut)">${esc(r.tn) || '—'}</td><td>${rideMeasured(r)}/${Math.max(0, r.s.length - 1)}</td><td><span class="mono ${dcls(fd)}">${fd == null ? '—' : delayTxt(fd)}</span>${reach ? ` <small style="color:var(--dim)">${esc(reach)}</small>` : ''}</td><td>${statusOf(r)}</td></tr>`; }).join('') +
    '</tbody></table></div>' + (rides.length > shown.length ? `<button class="more" id="more">הצגת כל ${num(rides.length)} הנסיעות</button>` : '');
  box.querySelectorAll('tr.v').forEach(tr => { const open = () => openRide(dayData.rides[+tr.dataset.i]); tr.onclick = open; tr.onkeydown = e => { if (e.key === 'Enter') open(); }; });
  const more = $('#more'); if (more) more.onclick = () => { showAll = true; renderRides(); };
}

// ---------------------------------------------------------------- איפה נצבר איחור
// (שלמה 06.10) מתוך המעקב דקה-אחר-דקה (tools/rail_trace.py): לכל קטע בין שתי תחנות עוקבות — כמה
// דקות איחור הרכבות הוסיפו בו (כולל העמידה בתחנה שבתחילתו). מפה כללית, סינון לפי קו, יציאה
// באיחור מתחנת המוצא, ורכבות שהפסיקו לדווח באמצע המסלול.
let TRIDX = null, GMAP = null, gLine = '', gToken = 0;
const sumCache = {};
const stn = c => (ST[c] || [])[0] || c;
// היום עד עכשיו: הסיכום נבנה כל 10 דקות יחד עם המדד החלקי (trace-sum.json בענף rail-today)
const withToday = j => (TODAY && !(j.days || []).includes(TODAY.d) ? Object.assign({}, j, {days: [...(j.days || []), TODAY.d]}) : j);
function loadTraceIdx() { return TRIDX ? Promise.resolve(withToday(TRIDX)) : load(T.data + 'trace/index.json').then(j => withToday(TRIDX = j)).catch(() => withToday(TRIDX = {days: []})); }
function loadSum(d) {
  if (sumCache[d]) return Promise.resolve(sumCache[d]);
  const url = TODAY && d === TODAY.d ? TODAY_URL + 'trace-sum.json' : `${T.data}trace/sum/${d}.json`;
  return load(url).then(j => (sumCache[d] = j)).catch(() => null);
}
const gainCol = v => v == null ? C.none : v < 0.3 ? C.ok : v < 1 ? C.warn : v < 2 ? C.late : C.bad;
const gainCls = v => v == null ? 'dn' : v < 0.3 ? 'd0' : v < 1 ? 'd1' : v < 2 ? 'd2' : 'd3';
const plus = v => v == null ? '—' : (v > 0.05 ? '+' : v < -0.05 ? '−' : '') + fmt1(Math.abs(v));
// תקלות GPS (שלמה 07.12): רכבות שמשדרות מיקום תקוע בזמן שהן נוסעות — מתוך סיכום המעקב (gf ב-trace/sum,
// ולהיום ב-trace-sum.json שמתעדכן כל 10 דקות). כל רכבת נספרת פעם אחת, בתקלה החמורה שלה.
const GPS_CATS = [['ok', 'שידור תקין', '#10B981'], ['ghost', 'תקועה, ליד רכבת אמיתית', '#EF4444'], ['frozen', 'מיקום תקוע', '#F97316'],
  ['hop', 'מיקום בתחנת היעד', '#7C3AED'], ['none', 'ללא שידור', '#94A3B8']];
const GPS_DESC = {ghost: 'רכבת אחרת עברה עד 500 מ׳ ממנה', frozen: 'אותה נקודה 20 דקות ומעלה', hop: 'המיקום קופץ לתחנה שאליה היא נוסעת', none: 'ביטול או תקלת שידור'};
let gpsToken = 0;
const hmm = m => { m = Math.round(m) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const pctOf = (v, n) => { if (!n) return '0%'; const x = v / n * 100; return x > 0 && x < 1 ? x.toFixed(1) + '%' : Math.round(x) + '%'; };
async function renderGps() {
  const box = $('#gpsbox'); if (!box) return;
  const my = ++gpsToken;
  const idx = await loadTraceIdx();
  const have = new Set(idx.days || []);
  const ds = selectedDays().map(d => d.d).filter(d => have.has(d));
  // בעיר שנבחרה — הסיכום של העיר (gf.cities); יום בלי סיכום כזה נחשב יום בלי נתונים
  const gfOf = s => !s || !s.gf ? null : !city ? s.gf : (s.gf.cities || {})[city] ? Object.assign({}, s.gf.cities[city], {at: s.gf.at}) : null;
  const sums = (await Promise.all(ds.map(loadSum))).filter(gfOf);
  if (my !== gpsToken || !document.body.contains(box)) return;
  if (!sums.length) { box.innerHTML = `<div class="panel"><div class="empty">עוד אין נתוני תקלות GPS ${city ? 'לפי עיר ' : ''}${period === 'day' ? 'ליום הזה' : 'לתקופה הזו'}.</div></div>`; return; }
  const c = {}, runs = [];
  let n = 0;
  for (const s of sums) {
    const g = gfOf(s);
    n += g.n || 0;
    for (const [k, v] of Object.entries(g.c || {})) c[k] = (c[k] || 0) + v;
    for (const r of g.runs || []) runs.push([s.d, ...r]);
  }
  runs.sort((a, b) => b[5] - a[5]);
  const bad = (c.ghost || 0) + (c.frozen || 0) + (c.hop || 0);
  const r0 = 54, circ = 2 * Math.PI * r0;
  let off = 0, arcs = '';
  for (const [k, , col] of GPS_CATS) { const f = n ? (c[k] || 0) / n : 0; if (f > 0) arcs += `<circle r="${r0}" cx="70" cy="70" fill="none" stroke="${col}" stroke-width="14" stroke-dasharray="${(f * circ).toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${(-off * circ).toFixed(1)}" transform="rotate(-90 70 70)"/>`; off += f; }
  const single = sums.length === 1, today = single && TODAY && sums[0].d === TODAY.d;
  const cap = single ? heDate(sums[0].d) : `${sums.length} ימים`;
  const longest = runs[0];
  const stat = k => { const v = c[k] || 0; const extra = k === 'ghost' && longest ? ` · ההקפאה הארוכה ${hmm(longest[5]).replace(/^0/, '')} שע׳` : (GPS_DESC[k] ? ' · ' + GPS_DESC[k] : ''); return `<div><b>${pctOf(v, n)}</b><span>${GPS_CATS.find(x => x[0] === k)[1]}</span><small>${num(v)} רכבות${extra}</small></div>`; };
  const nowLine = today ? `<div class="stopsline"><b>${num(gfOf(sums[0]).now || 0)}</b> רכבות משדרות עכשיו מיקום תקוע <small>· עודכן ${esc(TODAY.now || '')} · מתעדכן כל 10 דקות</small></div>`
    : `<div class="stopsline"><b>${num(bad)}</b> רכבות עם תקלת GPS <small>· ${pctOf(bad, n)} מ-${num(n)} רכבות בלו״ז</small></div>`;
  const missing = ds.length > sums.length ? `<p class="note">${num(ds.length - sums.length)} מהימים בתקופה עוד בלי נתוני תקלות GPS${city ? ' לפי עיר' : ''}.</p>` : '';
  box.innerHTML = coverNote(sums.map(x => x.d)) + `<div class="ringwrap"><div class="ring"><svg viewBox="0 0 140 140"><circle r="${r0}" cx="70" cy="70" fill="none" stroke="var(--line)" stroke-width="14"/>${arcs}</svg><div class="rv"><b>${pctOf(c.ok || 0, n)}</b><span>שידור תקין</span></div></div>
    <div class="rtext"><h2>${pctOf(c.ok || 0, n)} מהרכבות שידרו מיקום תקין</h2><p>${city ? esc((CITIES.find(x => x[0] === city) || [])[1]) + ' · ' : ''}${esc(cap)} · ${num(n)} רכבות בלו״ז</p><div class="rstats gpsst">${['ghost', 'frozen', 'hop', 'none'].map(stat).join('')}</div>${nowLine}${missing}</div></div>
    <div class="panel"><p class="ptitle">ההקפאות הארוכות <small>${num(Math.min(runs.length, 30))} הארוכות</small></p><p class="pdesc">רכבת שמשדרת את אותו מיקום 20 דקות ומעלה, בזמן שהתחנה שלה ממשיכה להתקדם. באפליקציות היא נראית עומדת, ולפעמים ליד רכבת אחרת שבאמת נוסעת.</p>` +
    (runs.length ? `<div class="tblbox"><table><thead><tr><th>רכבת</th>${single ? '' : '<th>יום</th>'}<th>קפואה</th><th>משך</th><th>איפה נתקעה</th><th>התחנה האחרונה שמשדרת</th><th>עברה לידה</th></tr></thead><tbody>` +
      runs.slice(0, 30).map(r => `<tr><td class="nm"><b>${esc(r[1])}</b> ${esc(r[2])}</td>${single ? '' : `<td>${esc(heDate(r[0]))}</td>`}<td>${hmm(r[3])}–${hmm(r[4])}</td><td class="${r[5] >= 60 ? 'd3' : 'd2'}">${num(Math.round(r[5]))} דק׳</td><td>${r[6] == null ? '—' : r[7] < 700 ? `בתחנת ${esc(stn(r[6]))}` : `${fmt1(r[7] / 1000)} ק״מ מ${esc(stn(r[6]))}`}</td><td>${r[9] ? esc(stn(r[9])) : '—'}</td><td>${r[10] ? 'רכבת ' + esc(r[10]) : '—'}</td></tr>`).join('') + '</tbody></table></div>'
      : '<div class="empty">אין הקפאות</div>') +
    `<p class="note">לא נספרות עמידה בתחנה והקפאות קצרות בתחנות מקורות ותת-קרקעיות, שבהן ה-GPS לא קולט.</p></div>`;
}
async function renderGain() {
  const box = $('#gainbox'); if (!box) return;
  const my = ++gToken;
  const idx = await loadTraceIdx();
  const have = new Set(idx.days || []);
  const ds = selectedDays().map(d => d.d).filter(d => have.has(d));
  if (!ds.length) {
    box.innerHTML = `<div class="panel"><div class="empty">עוד לא חושב ${period === 'day' ? 'ליום הזה' : 'לתקופה הזו'}.${(idx.days || []).length ? ` יש נתונים מ-${heDate(idx.days[0])} עד ${heDate(idx.days[idx.days.length - 1])}.` : ''}</div></div>`;
    return;
  }
  const sums = (await Promise.all(ds.map(loadSum))).filter(Boolean);
  if (my !== gToken || !document.body.contains(box)) return;
  if (!sums.length) { box.innerHTML = `<div class="panel"><div class="empty">עוד לא חושב ${period === 'day' ? 'ליום הזה' : 'לתקופה הזו'}.</div></div>`; return; }
  const seg = {}, origin = {}, cut = [], meet = [], hold = [], names = new Set(), edep = {}, junc = {};
  let meas = 0, plan = 0, gps = 0;
  if (gLine && city && cityOf(gLine) !== city) gLine = '';
  const inCity = nm => !city || cityOf(nm) === city;
  for (const s of sums) {
    // בעיר שנבחרה: הקטעים מהקווים שלה (s.lines), ומספר ההגעות שנמדדו מהסיכום שלה (s.cities)
    const sc = city ? (s.cities || {})[city] : s;
    if (sc) { meas += sc.meas || 0; plan += sc.plan || 0; gps += sc.gps || 0; }
    Object.keys(s.lines || {}).filter(inCity).forEach(k => names.add(k));
    const srcs = gLine ? [(s.lines || {})[gLine] || {}] : city ? Object.entries(s.lines || {}).filter(([k]) => inCity(k)).map(([, v]) => v) : [s.seg || {}];
    for (const src of srcs) for (const [k, v] of Object.entries(src)) {
      const x = seg[k] || (seg[k] = [0, 0, 0, 0, -99, 0]);
      x[0] += v[0]; x[1] += v[1]; x[2] += v[2]; x[3] += v[3]; x[4] = Math.max(x[4], v[4]); x[5] += v[5] || 0;
    }
    if (!gLine) for (const [k, v] of Object.entries(s.origin || {})) { if (city && stCity(k) !== city) continue; const o = origin[k] || (origin[k] = [0, 0, 0]); o[0] += v[0]; o[1] += v[1]; o[2] += v[2]; }
    for (const c of s.cut || []) if (gLine ? c.nm === gLine : inCity(c.nm)) cut.push(Object.assign({d: s.d}, c));
    // יציאות מוקדמות מתחנות ביניים (הרכבת הקלה, edep: קו → תחנה → [נמדדו, יצאו מוקדם])
    for (const [nm, L] of Object.entries(s.edep || {})) if (gLine ? nm === gLine : inCity(nm)) for (const [c, v] of Object.entries(L)) { const x = edep[c] || (edep[c] = [0, 0]); x[0] += v[0]; x[1] += v[1]; }
    for (const m of s.meet || []) if (gLine ? m.nm === gLine || m.wnm === gLine : inCity(m.nm) || inCity(m.wnm)) meet.push(Object.assign({d: s.d}, m));
    for (const h of s.holds || []) if (gLine ? h.nm === gLine || (h.with || []).some(w => w[1] === gLine) : inCity(h.nm)) hold.push(Object.assign({d: s.d}, h));
    // צמתים ברכבת הקלה (s.junc, tools/rail_trace.py junctions): תנועה → [עברו, איבדו דקה ומעלה, דקות], והמתנות לרכבת מהתנועה המתנגשת
    for (const [j, v] of Object.entries(s.junc || {})) {
      if (!JUNC[j] || (city && JUNC[j].c !== city)) continue;
      const o = junc[j] || (junc[j] = {mv: {}, w: []});
      for (const [k, m] of Object.entries(v.mv || {})) { const x = o.mv[k] || (o.mv[k] = [0, 0, 0]); x[0] += m[0]; x[1] += m[1]; x[2] += m[2]; }
      for (const w of v.w || []) if (!gLine || w.nm === gLine || w.wnm === gLine) o.w.push(Object.assign({d: s.d}, w));
    }
  }
  if (gLine && !names.has(gLine)) gLine = '';
  const multi = ds.length > 1, minN = multi ? 5 : 2;
  const rows = Object.entries(seg).map(([k, v]) => { const [a, b] = k.split('>'); return {a, b, n: v[0], avg: v[1] / v[0], add: v[2], rec: Math.max(0, v[2] - v[1]), p2: v[3] / v[0], mx: v[4], nogps: v[5] != null && v[5] / v[0] < NOGPS}; })
    .filter(r => r.n >= minN).sort((x, y) => y.add - x.add);
  const lineOpts = [...names].sort((a, b) => a.localeCompare(b, 'he'));
  let h = `<div class="panel"><p class="ptitle">איפה הרכבות צוברות איחור <small>${city ? esc((CITIES.find(x => x[0] === city) || [])[1]) + ' · ' : ''}${multi ? `${ds.length} ימים` : heDate(ds[0])}${plan ? ` · נמדדו ${pct(meas, plan)} מההגעות לתחנות` : ''}</small></p>
    <div class="filters"><label class="glab" for="gline">סינון לפי קו:</label><select id="gline" class="gsel"><option value="">${city ? 'כל הקווים בעיר' : 'כל הקווים'}</option>${lineOpts.map(n => `<option value="${esc(n)}"${n === gLine ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
    <p class="pdesc">כל קטע צבוע לפי כמה דקות איחור נוספו בו בממוצע. במינוס — הרכבת צמצמה את האיחור.</p>
    <div id="gmap"></div>
    ${gainLegend}
  </div>`;
  h += `<div class="panel"><p class="ptitle">הקטעים שבהם נוסף הכי הרבה איחור <small>${num(rows.length)} קטעים · לפי הדקות שאבדו</small></p>` + (rows.length ? `<div class="tblbox"><table><thead><tr><th>קטע</th><th>רכבות</th><th title="דקות שאבדו פחות דקות שהושלמו, חלקי מספר הרכבות">נטו לרכבת</th><th title="סך הדקות שרכבות איבדו בקטע (רכבת שהשלימה זמן נספרת כאפס)">דקות שאבדו</th><th title="סך הדקות שרכבות השלימו בקטע">דקות שהושלמו</th><th title="אחוז הרכבות שאיבדו בקטע לפחות 2 דק׳">2 דק׳ ומעלה</th><th title="התוספת הגדולה ביותר ברכבת אחת">הכי הרבה</th></tr></thead><tbody>` +
    rows.slice(0, 60).map(r => `<tr><td class="nm">${esc(stn(r.a))} ← ${esc(stn(r.b))}${r.nogps ? ' <small class="nogps" title="ברוב הנסיעות אין GPS בקטע הזה — נמדד לפי שידור התחנה">ללא GPS</small>' : ''}</td><td>${num(r.n)}</td><td class="${gainCls(r.avg)}">${plus(r.avg)} דק׳</td><td>${num(Math.round(r.add))}</td><td>${num(Math.round(r.rec))}</td><td>${Math.round(r.p2 * 100)}%</td><td>${plus(r.mx)} דק׳</td></tr>`).join('') + '</tbody></table></div><p class="note">"דקות שאבדו": כל הדקות שרכבות איבדו בקטע. "דקות שהושלמו": כל הדקות שרכבות השלימו בו. "נטו לרכבת": ההפרש, חלקי מספר הרכבות. "2 דק׳ ומעלה": אחוז הרכבות שאיבדו בקטע לפחות 2 דק׳. "הכי הרבה": התוספת הגדולה ביותר ברכבת אחת.</p>' : '<div class="empty">אין קטעים שנמדדו</div>') + `</div>`;
  if (!gLine) {
    const orows = Object.entries(origin).filter(([, v]) => v[0] >= minN).map(([c, v]) => ({c, n: v[0], avg: v[1] / v[0], p3: v[2] / v[0]})).sort((x, y) => y.avg - x.avg);
    h += `<div class="panel"><p class="ptitle">יציאה באיחור מתחנת המוצא <small>איחור כבר לפני שהרכבת זזה</small></p>` + (orows.length ? `<div class="tblbox"><table><thead><tr><th>תחנת מוצא</th><th>רכבות שנמדדו</th><th>איחור ממוצע ביציאה</th><th title="אחוז הרכבות שיצאו באיחור של 3 דק׳ או יותר">3 דק׳ ומעלה</th></tr></thead><tbody>` +
      orows.map(r => `<tr><td class="nm">${esc(stn(r.c))}</td><td>${num(r.n)}</td><td class="${dcls(r.avg)}">${delayTxt(r.avg)} דק׳</td><td>${Math.round(r.p3 * 100)}%</td></tr>`).join('') + '</tbody></table></div>' : '<div class="empty">אין מדידות</div>') +
      `<p class="note">"3 דק׳ ומעלה": אחוז הרכבות שיצאו באיחור כזה. ${T.light ? '' : 'תחנות תת-קרקעיות (יצחק נבון, מודיעין מרכז) כמעט לא נמדדות — אין בהן GPS.'}</p></div>`;
  }
  if (!T.light) h += `<div class="panel"><p class="ptitle">המתנות במפגש רכבות <small>${num(meet.length)} המתנות · מסילה יחידה</small></p>${meetTable(meet.sort((x, y) => (y.dd || 0) - (x.dd || 0)).slice(0, 80), multi)}${MEET_NOTE}</div>`;
  if (T.light) {
    const er = Object.entries(edep).filter(([, v]) => v[0] >= minN).map(([c, v]) => ({c, n: v[0], e: v[1], p: v[1] / v[0]})).sort((x, y) => y.p - x.p || y.e - x.e);
    const tn = Object.values(edep).reduce((a, v) => a + v[0], 0), te = Object.values(edep).reduce((a, v) => a + v[1], 0);
    h += `<div class="panel"><p class="ptitle">יצאו מוקדם מתחנה <small>${tn ? `${pct(te, tn)} מהיציאות מתחנות ביניים · ${num(te)} מתוך ${num(tn)}` : 'אין מדידות'}</small></p><p class="pdesc">רכבת שיצאה מתחנת ביניים יותר מ-${EARLY} דק׳ לפני הזמן בלו״ז. מי שמגיע לתחנה לפי הלו״ז עלול לפספס אותה.</p>` +
      (er.length ? `<div class="tblbox"><table><thead><tr><th>תחנה</th><th>יצאו מוקדם</th><th>מתוך</th></tr></thead><tbody>` +
        er.slice(0, 40).map(r => `<tr><td class="nm">${esc(stn(r.c))}</td><td${r.p >= .25 ? ' class="de"' : ''}>${Math.round(r.p * 100)}% <small style="color:var(--dim)">(${num(r.e)})</small></td><td>${num(r.n)}</td></tr>`).join('') + '</tbody></table></div>' : '<div class="empty">אין מדידות</div>') +
      `<p class="note">היציאה נמדדת בשידור הראשון שבו הרכבת כבר זזה, כך שהיא לא נמדדת מוקדם מהיציאה בפועל.</p></div>`;
  }
  if (T.light && Object.keys(junc).length) h += juncPanel(junc, multi);
  h += `<div class="panel"><p class="ptitle">עצירות בדרך, בין תחנות <small>${num(hold.length)} עצירות · מסומנות במפה בכתום</small></p>` + (hold.length ? `<div class="tblbox"><table><thead><tr>${multi ? '<th>יום</th>' : ''}<th>שעה</th><th>רכבת</th><th>קו</th><th>בין</th><th>עמדה</th><th>עברה ליד באותו זמן</th></tr></thead><tbody>` +
    hold.sort((x, y) => y.dur - x.dur).slice(0, 80).map(x => `<tr>${multi ? `<td>${shortDate(x.d)}</td>` : ''}<td>${hhmm(Math.round(x.m))}</td><td>${esc(x.tn)}</td><td class="nm">${esc(x.nm)}</td><td class="nm">${esc(stn(x.a))} – ${esc(stn(x.b))}</td><td>${fmt1(x.dur)} דק׳</td><td class="nm">${(x.with || []).map(w => esc(w[0]) + ' · ' + esc(w[1])).join('<br>') || '—'}</td></tr>`).join('') + '</tbody></table></div>' : '<div class="empty">לא נמצאו (נאסף מ-07.10.2026)</div>') +
    `<p class="note">רכבת שעמדה מעל דקה וחצי ${T.light ? 'יותר מ-200 מ׳ מכל תחנה' : 'רחוק מתחנה'} — לרוב רמזור אדום. "עברה ליד": ${T.light ? 'רכבת אחרת שעברה עד 1.5 ק״מ משם באותו זמן' : 'כנראה הרכבת שבגללה חיכתה'}.</p></div>`;
  // הרכבת הקלה: נסיעות שנקטעו בגלל תקלה בשידור (k='feed', tools/rail_trace.py feed_continues) — בקבוצה נפרדת, לא בספירה
  const feed = T.light ? cut.filter(c => c.k === 'feed') : [], real = T.light ? cut.filter(c => c.k !== 'feed') : cut;
  const byTime = (x, y) => (x.d + hhmm(Math.round(x.m))).localeCompare(y.d + hhmm(Math.round(y.m)));
  const cutRow = c => `<tr>${multi ? `<td>${shortDate(c.d)}</td>` : ''}<td>${esc(c.tn)}</td><td class="nm">${esc(c.nm)}</td><td>${esc(stn(c.at))}</td><td>${hhmm(Math.round(c.m))}</td><td${c.k === 'feed' ? ' class="nm"' : ''}>${c.k === 'feed' ? feedTxt(c) : c.k === 'stuck' ? 'המשיכה לשדר ולא התקדמה' : 'הפסיקה לשדר'}</td><td>${num(c.left)}</td><td class="nm">${c.k === 'feed' ? '—' : nxTxt(c)}</td></tr>`;
  h += `<div class="panel"><p class="ptitle">בוטלו באמצע המסלול <small>${num(real.length)} רכבות${feed.length ? ` · ועוד ${num(feed.length)} בחשד לתקלה בשידור` : ''} · מסומנות במפה בעיגול אדום</small></p>` + (real.length || feed.length ? `<div class="tblbox"><table><thead><tr>${multi ? '<th>יום</th>' : ''}<th>רכבת</th><th>קו</th><th>נעצרה ב</th><th>שעה</th><th>מה קרה</th><th>תחנות שלא הגיעה אליהן</th><th>המשיכה מהתחנה</th></tr></thead><tbody>` +
    real.sort(byTime).map(cutRow).join('') +
    (feed.length ? `<tr class="grp"><td colspan="${multi ? 8 : 7}"><span class="feedb">חשד לתקלה בשידור</span> ${num(feed.length)} נסיעות שלא נספרו כביטול: הרכבת המשיכה במסלול, רק השידור שלה התחלף</td></tr>` + feed.sort(byTime).map(cutRow).join('') : '') +
    '</tbody></table></div>' : '<div class="empty">לא נמצאו</div>') +
    `<p class="note">רכבת שלא הגיעה לתחנה הבאה גם 20 דקות אחרי הזמן. תקלת משדר עלולה להיראות כמו ביטול.</p></div>`;
  h += `<div class="panel"><p class="pdesc" style="margin:0">${T.light ? 'ההגעה לפי GPS.' : `ההגעה לפי GPS, ובלעדיו לפי התחנה ששידרה ${OPN}.`}</p>${GAIN_HOW(plan && !T.light ? `בתקופה שנבחרה: ${num(gps)} הגעות לפי GPS ו-${num(meas - gps)} לפי שידור התחנה.` : '')}</div>`;
  box.innerHTML = coverNote(sums.map(x => x.d)) + h;
  $('#gline').onchange = e => { gLine = e.target.value; renderGain(); };
  GMAP = drawGainMap(seg, minN, 'gmap', GMAP, real, meet, hold);
}
// קטע שברוב המדידות שלו אין GPS (שלמה 06.10: "שאין קליטת GPS תסמן את המקטע בלבן") — נמדד רק לפי
// שידור "התחנה הנוכחית". הנתון v[5] קיים מגרסה 2 של הסיכום.
const NOGPS = .2;
const HOVER = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
// הרכבת שהמשיכה מהתחנה שבה נעצרה רכבת שבוטלה (שלמה 07.10)
// תקלה בשידור: איפה הנסיעה "המשיכה" — via = [השם הקריא, הקו]: אותו קרון בתווית אחרת, אותה תווית בקרון אחר, או הנסיעה עצמה
const feedTxt = c => {
  const v = c.via || [], car = s => String(s || '').split(' (')[0];
  if (!v[0] || v[0] === c.tn) return 'השידורים של הנסיעה המשיכו במסלול, אבל קפצו בין מקומות';
  if (car(v[0]) === car(c.tn)) { const dir = x => String(x || '').split(' · ').pop().split(' ← ');
    return `הקרון המשיך במסלול, אבל שודר כנסיעה ${dir(v[1]).reverse().join('|') === dir(c.nm).join('|') ? 'בכיוון ההפוך' : 'אחרת'}: ${esc(v[0])}`; }
  return `הנסיעה המשיכה במסלול, בשידור של קרון ${esc(car(v[0]))}`;
};
const nxTxt = c => c.nx ? `רכבת ${esc(c.nx.tn)} (${esc(c.nx.nm)}) ב-${hhmm(Math.round(c.nx.dep))}, ${Math.round(c.nx.wait)} דק׳ אחרי` : 'לא נמצאה רכבת באותו יום';
const noGps = u => u.gn > 0 && u.g / u.gn < NOGPS;
function drawGainMap(seg, minN, elId, prev, cuts, meets, holds) {
  if (prev) { try { prev.remove(); } catch (e) { /* המיכל כבר הוחלף */ } }
  const el = $('#' + elId); if (!el) return null;
  if (!window.L) { el.remove(); return null; }
  const und = {};
  for (const [k, v] of Object.entries(seg)) {
    const [a, b] = k.split('>'); const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    const u = und[key] || (und[key] = {a: a < b ? a : b, b: a < b ? b : a, n: 0, sum: 0, g: 0, gn: 0, dirs: []});
    u.n += v[0]; u.sum += v[1]; u.dirs.push([a, b, v]);
    if (v[5] != null) { u.g += v[5]; u.gn += v[0]; }
  }
  const map = L.map(elId, {scrollWheelZoom: false, attributionControl: true});
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {attribution: '© OpenStreetMap', maxZoom: 19, className: T.tiles === 'dark' ? 'tiles-dark' : ''}).addTo(map);
  const pts = [];
  const list = Object.values(und).filter(u => u.n >= minN).sort((x, y) => x.sum / x.n - y.sum / y.n);
  const maxN = Math.max(1, ...list.map(u => u.n));
  for (const u of list) {
    const A = ST[u.a], B = ST[u.b]; if (!A || !B || A[1] == null || B[1] == null) continue;
    const avg = u.sum / u.n, w = 3 + 6 * Math.sqrt(u.n / maxN), white = noGps(u);
    const shp = SEG[`${u.a}-${u.b}`] || SEG[`${u.b}-${u.a}`];
    const ll = shp ? decodeShape(shp) : [[A[1], A[2]], [B[1], B[2]]];
    const tip = u.dirs.map(([a, b, v]) => `${esc(stn(a))} ← ${esc(stn(b))}: ${plus(v[1] / v[0])} דק׳ בממוצע · ${num(v[0])} רכבות`).join('<br>') +
      (white ? `<br><b>אין קליטת GPS</b> ב-${Math.round(100 - 100 * u.g / u.gn)}% מהנסיעות — נמדד לפי שידור התחנה` : '');
    if (white) L.polyline(ll, {color: '#334155', weight: w + 3, opacity: .85, dashArray: shp ? null : '6 5', interactive: false}).addTo(map);
    L.polyline(ll, {color: white ? '#FFFFFF' : gainCol(avg), weight: w, opacity: white ? 1 : .9, dashArray: shp ? null : '6 5', interactive: false}).addTo(map);
    // שלמה 06.10 (בטלפון): "כאשר לוחץ על זה לא מופיע כלום" — תווית שמופיעה במעבר עכבר לא נפתחת
    // בנגיעה. קו שקוף ורחב מעל הקטע: במחשב תווית במעבר עכבר, ובנגיעה/לחיצה חלון עם הפרטים
    const head = `<b>${esc(stn(u.a))} — ${esc(stn(u.b))}</b><br>`;
    // בטלפון נגיעה פותחת גם את התווית וגם את החלון, והטקסטים נערמו זה על זה (שלמה 07.10) —
    // תווית רק במכשיר עם עכבר; בנגיעה רק החלון
    const hit = L.polyline(ll, {color: '#000', weight: Math.max(18, w + 10), opacity: 0}).addTo(map).bindPopup(head + tip, {maxWidth: 280});
    if (HOVER) hit.bindTooltip(head + tip, {sticky: true});
    pts.push([A[1], A[2]], [B[1], B[2]]);
  }
  // רכבות שבוטלו באמצע: עיגול אדום בתחנה שבה נעצרו, ובחלון — מי המשיכה משם
  const byAt = {};
  (cuts || []).forEach(c => (byAt[c.at] = byAt[c.at] || []).push(c));
  for (const [at, cs] of Object.entries(byAt)) {
    const S = ST[at]; if (!S || S[1] == null) continue;
    const body = `<b>✖ ${esc(S[0])}: ${cs.length === 1 ? 'רכבת נעצרה כאן' : cs.length + ' רכבות נעצרו כאן'}</b><br>` +
      cs.map(c => `${c.d && cs.some(x => x.d !== c.d) ? shortDate(c.d) + ' · ' : ''}רכבת ${esc(c.tn)} (${esc(c.nm)}) ב-${hhmm(Math.round(c.m))}<br><span style="color:#64748b">המשיכה מכאן: ${nxTxt(c)}</span>`).join('<br>');
    const mk = L.circleMarker([S[1], S[2]], {radius: 8, color: '#fff', weight: 2.5, fillColor: C.bad, fillOpacity: 1}).addTo(map).bindPopup(body, {maxWidth: 300});
    if (HOVER) mk.bindTooltip(body, {direction: 'top'});
  }
  // מפגשי רכבות (בתחנה) ועצירות בדרך (במקום המדויק לפי ה-GPS) — שלמה 07.10: "למה זה מופיע רק
  // בתחנה ולא איפה זה קרה"
  const pop = (ll, html, color, r) => { const mk = L.circleMarker(ll, {radius: r, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1}).addTo(map).bindPopup(html, {maxWidth: 300}); if (HOVER) mk.bindTooltip(html, {direction: 'top'}); };
  const multiDay = arr => arr.some(x => x.d !== arr[0].d);
  const byMeet = {};
  (meets || []).forEach(m => (byMeet[m.at] = byMeet[m.at] || []).push(m));
  for (const [at, ms] of Object.entries(byMeet)) {
    const S = ST[at]; if (!S || S[1] == null) continue;
    const md = multiDay(ms);
    pop([S[1], S[2]], `<b>⇄ מפגש רכבות ב${esc(S[0])}</b> · ${ms.length}<br>` + ms.slice(0, 8).map(m => `${md ? shortDate(m.d) + ' · ' : ''}${hhmm(Math.round(m.dep))} · רכבת ${esc(m.tn)} חיכתה ${m.stood == null ? 'במוצא' : fmt1(m.stood) + ' דק׳'} לרכבת ${esc(m.with)}${m.wdl != null && m.wdl > 1 ? ` (שאיחרה ${fmt1(m.wdl)} דק׳)` : ''}`).join('<br>') + (ms.length > 8 ? `<br>ועוד ${ms.length - 8}` : ''), '#7C3AED', 7);
  }
  // שידור GPS שגוי (שלמה 09.10: "עצירה בדרך" בירדן) — עצירה שרחוקה יותר מ-1.5 ק"מ מכל מסילה במפה
  // (קטעי המסילה מ-OSM, segments.json) לא מוצגת. בלי קטעי מסילה — לפי גבולות הארץ בלבד
  const offSeg = h => {
    if (!(h.lat >= 29.4 && h.lat <= 33.4 && h.lon >= 34.2 && h.lon <= 35.75)) return true;
    const P = railPts();
    if (!P.length) return false;
    const kx = Math.cos(h.lat * Math.PI / 180);
    for (const [la, lo] of P) { const dy = (la - h.lat) * 111.32, dx = (lo - h.lon) * 111.32 * kx; if (dx * dx + dy * dy < 2.25) return false; }
    return true;
  };
  holds = (holds || []).filter(h => !offSeg(h));
  const hd = multiDay(holds || []);
  for (const h of holds || []) {
    pop([h.lat, h.lon], `<b>⏸ עצירה בדרך · ${fmt1(h.dur)} דק׳</b><br>${hd ? shortDate(h.d) + ' · ' : ''}${hhmm(Math.round(h.m))} · רכבת ${esc(h.tn)} (${esc(h.nm)})<br>בין ${esc(stn(h.a))} ל${esc(stn(h.b))}` +
      ((h.with || []).length ? `<br><span style="color:#64748b">באותו זמן עברה ליד: ${h.with.map(w => `רכבת ${esc(w[0])} (${esc(w[1])})`).join(', ')}</span>` : ''), '#F59E0B', 5.5);
  }
  if (pts.length) map.fitBounds(pts, {padding: [16, 16]}); else map.setView([31.9, 34.9], 8);
  return map;
}
// מפגשי רכבות במסילה יחידה (שלמה 06.10: "איזו רכבת היא נפגשה במפגש שבגללה התעכבה")
// צמתים ברכבת הקלה (שלמה 27.12): המקומות שבהם ענף מצטרף למסילה של קו אחר. התנועות — לפי JUNCTIONS ב-tools/rail_trace.py
const JUNC = {
  aharonovitch: {nm: 'הצומת באהרונוביץ׳', c: 'גוש דן', mv: {inM: 'קו 1 מפתח תקווה אל אהרונוביץ׳', inB: 'קווים 2 ו-3 מקרית אריה אל אהרונוביץ׳', outM: 'קו 1 מאהרונוביץ׳ לפתח תקווה', outB: 'קווים 2 ו-3 מאהרונוביץ׳ לקרית אריה'}},
  turim: {nm: 'הצומת ליד התחנה המרכזית', c: 'ירושלים', dark: 'קווים 3 ו-4 לא משדרים מיקום, ולכן רואים כאן רק כמה זמן קו 1 מאבד בצומת, בלי לדעת אם חיכה להם או לרמזור.',
    mv: {inM: 'קו 1 מהתחנה המרכזית אל הטורים', inB: 'קווים 3 ו-4 אל הטורים', outM: 'קו 1 מהטורים לתחנה המרכזית', outB: 'קווים 3 ו-4 מהטורים'}},
};
const JUNC_K = {merge: 'נכנסו לאותה מסילה', cross: 'חצתה את המסילה שלה'};
function juncPanel(junc, multi) {
  let h = `<div class="panel"><p class="ptitle">המתנות בצמתים <small>איפה ענף מצטרף למסילה של קו אחר</small></p><p class="pdesc">בצומת רכבת עלולה לחכות לרכבת של קו אחר: כששתיהן נכנסות לאותה מסילה, או כשרכבת שפונה לענף חוצה את המסילה של הרכבת שמגיעה מולה. "איבדו זמן" — איחור של דקה ומעלה שנוסף בקטע שבין הצומת לתחנה הסמוכה.</p>`;
  for (const [j, o] of Object.entries(junc)) {
    const J = JUNC[j], mv = Object.entries(o.mv).sort((x, y) => Object.keys(J.mv).indexOf(x[0]) - Object.keys(J.mv).indexOf(y[0]));
    h += `<p class="ptitle" style="margin-top:14px">${esc(J.nm)} <small>${esc(J.c)}${o.w.length ? ` · ${num(o.w.length)} פעמים חיכתה רכבת לרכבת של קו אחר` : ''}</small></p>
      <div class="tblbox"><table><thead><tr><th>נסיעה בצומת</th><th>רכבות שנמדדו</th><th>איבדו זמן</th><th>סך הדקות שאבדו</th></tr></thead><tbody>` +
      mv.map(([k, m]) => `<tr><td class="nm">${esc(J.mv[k] || k)}</td><td>${num(m[0])}</td><td${m[0] && m[1] / m[0] >= .25 ? ' class="de"' : ''}>${pct(m[1], m[0])}</td><td>${num(Math.round(m[2]))}</td></tr>`).join('') + '</tbody></table></div>';
    if (J.dark) h += `<p class="note">${esc(J.dark)}</p>`;
    if (o.w.length) h += `<div class="tblbox"><table><thead><tr>${multi ? '<th>יום</th>' : ''}<th>שעה</th><th>הרכבת שחיכתה</th><th>איבדה</th><th>חיכתה לרכבת</th><th>מה קרה</th></tr></thead><tbody>` +
      o.w.sort((x, y) => y.lost - x.lost).slice(0, 40).map(w => `<tr>${multi ? `<td>${shortDate(w.d)}</td>` : ''}<td>${hhmm(Math.round(w.t))}</td><td class="nm">${esc(w.tn)} · ${esc(w.nm)}</td><td>${fmt1(w.lost)} דק׳</td><td class="nm">${esc(w.with)} · ${esc(w.wnm)}</td><td>${JUNC_K[w.k] || ''}</td></tr>`).join('') + '</tbody></table></div>';
  }
  const anyWait = Object.values(junc).some(o => o.w.length);
  return h + (anyWait ? `<p class="note">"חיכתה לרכבת": רכבת שאיבדה דקה ומעלה, כשבאותו זמן עברה בצומת רכבת שהתנועה שלה מתנגשת בשלה. זו הערכה לפי זמני ההגעה לתחנות, לא לפי הרמזורים בצומת.</p>` : '') + '</div>';
}
function meetTable(list, multi) {
  if (!list.length) return '<div class="empty">לא נמצאו המתנות במפגש</div>';
  return `<div class="tblbox"><table><thead><tr>${multi ? '<th>יום</th>' : ''}<th>תחנה</th><th>הרכבת שחיכתה</th><th>עמדה</th><th>יצאה באיחור</th><th>חיכתה לרכבת</th><th>שהגיעה באיחור</th></tr></thead><tbody>` +
    list.map(m => `<tr>${multi ? `<td>${shortDate(m.d)}</td>` : ''}<td class="nm">${esc(stn(m.at))}</td><td class="nm">${esc(m.tn)} · ${esc(m.nm)}</td><td>${m.stood == null ? 'במוצא' : fmt1(m.stood) + ' דק׳'}</td><td class="${dcls(m.dd)}">${delayTxt(m.dd)} דק׳</td><td class="nm">${esc(m.with)} · ${esc(m.wnm)}</td><td class="${dcls(m.wdl)}">${m.wdl == null ? '—' : delayTxt(m.wdl) + ' דק׳'}</td></tr>`).join('') + '</tbody></table></div>';
}
const MEET_NOTE = `<p class="note">במסילה יחידה רכבת מחכה בתחנה לרכבת מהכיוון השני. כשזו מאחרת, גם הממתינה מאחרת.</p>`;
// איך מחושב הטאב "איפה נצבר איחור" (וחלון הקו) — מהמעקב דקה-אחר-דקה (tools/rail_trace.py), לא מהמדד הלילי
const GAIN_HOW = extra => T.light ? GAIN_HOW_LIGHT : `<details class="how"><summary>איך זה מחושב</summary>
    <p>הלשונית הזו, וגם הפירוט לפי תחנה בחלון של קו, מחושבים ממעקב נפרד, דקה אחר דקה. לכן המספרים כאן יכולים להיות שונים מעט מהמבט הכללי.</p>
    <p><b>הגעה לתחנה:</b> בכל דקה ${OPN} משדרת לכל רכבת את מיקום ה-GPS ואת "התחנה הנוכחית" לפי מערכת המעקב שלה, גם כשאין GPS (בנתב"ג, במנהרות, כשהמשדר תקוע). ההגעה היא הדקה הראשונה שבה הרכבת עומדת בתחנה לפי ה-GPS; בלי GPS — הדקה שבה "התחנה הנוכחית" התחלפה אליה. כך נמדדות כ-85% מההגעות, לעומת כ-40% לפי GPS בלבד. בבדיקה מול המדידה לפי GPS ההפרש החציוני הוא 0 דקות, ו-90% מההגעות בטווח של דקה וחצי. ${extra}</p>
    <p><b>איחור שנוסף בקטע:</b> האיחור בהגעה לתחנה שבסוף הקטע, פחות האיחור בתחנה שבתחילתו. העמידה בתחנה שבתחילת הקטע נכללת בו.</p>
    <p><b>יציאה מתחנת המוצא:</b> נמדדת רק כשה-GPS מראה את הרכבת זזה ליד התחנה.${T.light ? '' : ' בתחנות תת-קרקעיות (ירושלים יצחק נבון, מודיעין מרכז) ה-GPS לא מתעדכן עד היציאה מהמנהרה.'}</p>
    <p><b>מפגש רכבות:</b> במסילה יחידה (עמק יזרעאל, באר שבע–דימונה, אשקלון–באר שבע דרך שדרות ונתיבות, המסילה המזרחית). מופיעה רכבת שעמדה בתחנה ויצאה עד 2.5 דקות אחרי שהגיעה אליה רכבת מהקטע שאליו היא ממשיכה.</p>
    <p><b>עצירה בדרך:</b> רכבת שעמדה לפי ה-GPS יותר מדקה וחצי במקום שרחוק יותר מ-600 מ׳ מכל תחנה — לרוב רמזור אדום או המתנה שהמסילה שלפניה תתפנה. "עברה ליד" היא רכבת אחרת ששידרה מיקום עד 1.5 ק"מ משם בזמן העמידה.</p>
    <p><b>בוטלה באמצע המסלול:</b> לא הגיעה לתחנה הבאה 20 דקות אחרי שהייתה אמורה (ההגעה בפועל לתחנה האחרונה + זמן הנסיעה המתוכנן). או שהמשיכה לשדר ונשארה במקום, או שהפסיקה לשדר בזמן שרכבות אחרות המשיכו — ובמקרה השני רק כשנותרו לה לפחות 3 תחנות, כי כמעט כל הרכבות מפסיקות לשדר תחנה-שתיים לפני היעד. דוגמה: ב-5.10 בבוקר נמצאו 6 רכבות כאלה בין תל אביב ללוד, בזמן שתנועת הרכבות שם הופסקה.</p>
  </details>`;
// הרכבת הקלה: "התחנה הנוכחית" ששם משודרת היא התחנה הבאה, ולכן ההגעה לפי GPS בלבד (tools/rail_trace.py)
const GAIN_HOW_LIGHT = `<details class="how"><summary>איך זה מחושב</summary>
    <p>הלשונית הזו מחושבת ממעקב נפרד, דקה אחר דקה. לכן המספרים כאן יכולים להיות שונים מעט מהמבט הכללי.</p>
    <p><b>הגעה לתחנה:</b> בכל דקה ${OPN} משדרת לכל נסיעה את מיקום ה-GPS. ההגעה היא הדקה הראשונה שבה הרכבת עומדת עד 150 מ׳ מהתחנה, ואם לא נקלטה עומדת — השידור הראשון עד 150 מ׳ ממנה. כשמיקום הנסיעה קופץ בין שני מקומות (שני קרונות משדרים כאותה נסיעה), נשארים השידורים שמתקדמים לאורך הקו.</p>
    <p><b>איחור שנוסף בקטע:</b> האיחור בהגעה לתחנה שבסוף הקטע, פחות האיחור בתחנה שבתחילתו. העמידה בתחנה שבתחילת הקטע נכללת בו.</p>
    <p><b>יציאה מתחנת המוצא:</b> נמדדת רק כשה-GPS מראה את הרכבת זזה ליד התחנה.</p>
    <p><b>עצירה בדרך:</b> רכבת שעמדה לפי ה-GPS יותר מדקה וחצי במקום שרחוק יותר מ-200 מ׳ מכל תחנה — לרוב רמזור אדום.</p>
    <p><b>בוטלה באמצע המסלול:</b> לא הגיעה לתחנה הבאה 20 דקות אחרי שהייתה אמורה (ההגעה בפועל לתחנה האחרונה + זמן הנסיעה המתוכנן). או שהמשיכה לשדר ונשארה במקום, או שהפסיקה לשדר בזמן שרכבות אחרות המשיכו — ובמקרה השני רק כשנותרו לה לפחות 5 תחנות, כי השידור נפסק לפעמים כמה תחנות לפני היעד.</p>
    <p><b>חשד לתקלה בשידור:</b> נסיעה שנראית כאילו בוטלה, אבל אחרי שנעצרה אותו קרון עבר לפי ה-GPS לפחות 3 מהתחנות שנותרו לה, לפי הסדר ובזמן סביר — תחת תווית של נסיעה אחרת, או שאותה נסיעה המשיכה בשידור של קרון אחר. הרכבת המשיכה, רק השידור התחלף, ולכן היא לא נספרת כביטול. קרון שחזר על עקבותיו עובר בתחנות בסדר הפוך, ונשאר ביטול.</p>
    <p><b>המתנות בצמתים:</b> בצומת באהרונוביץ׳ ובצומת ליד התחנה המרכזית בירושלים. "איבדו זמן" — איחור של דקה ומעלה שנוסף בין התחנה שלפני הצומת לתחנה שאחריו. "חיכתה לרכבת" — באותו זמן עברה בצומת רכבת של קו אחר שהתנועה שלה מתנגשת: שתיהן נכנסו לאותה מסילה, או שאחת פנתה לענף וחצתה את המסילה של השנייה.</p>
    <p><b>יצאו מוקדם מתחנה:</b> יציאה מתחנת ביניים יותר מ-3 דק׳ לפני הזמן בלו״ז. היציאה היא השידור הראשון שבו הרכבת כבר זזה, או ההגעה עצמה כשהרכבת עברה בתחנה בלי לעמוד דקה שלמה.</p>
  </details>`;
const gainLegend = T.light ? `<div class="legend"><span><b>איחור שנוסף בקטע:</b></span><span><i style="background:${C.ok}"></i>עד 0.3 דק׳</span><span><i style="background:${C.warn}"></i>0.3–1</span><span><i style="background:${C.late}"></i>1–2</span><span><i style="background:${C.bad}"></i>מעל 2 דק׳</span><span>קו עבה יותר — יותר רכבות</span><span><i style="background:#F59E0B;border-radius:50%"></i>עצירה בדרך</span><span><i style="background:${C.bad};border-radius:50%"></i>רכבת שבוטלה</span></div>` : `<div class="legend"><span><b>איחור שנוסף בקטע:</b></span><span><i style="background:${C.ok}"></i>עד 0.3 דק׳</span><span><i style="background:${C.warn}"></i>0.3–1</span><span><i style="background:${C.late}"></i>1–2</span><span><i style="background:${C.bad}"></i>מעל 2 דק׳</span><span><i style="background:#fff;outline:2px solid #334155"></i>אין קליטת GPS (נמדד לפי שידור התחנה)</span><span>קו עבה יותר — יותר רכבות</span><span><i style="background:#7C3AED;border-radius:50%"></i>מפגש רכבות</span><span><i style="background:#F59E0B;border-radius:50%"></i>עצירה בדרך</span><span><i style="background:${C.bad};border-radius:50%"></i>רכבת שבוטלה</span></div>`;

// ---------------------------------------------------------------- קו: באיזו תחנה הוא מתעכב
// (שלמה 06.10) לחיצה על קו בלשונית "לפי קו": לכל תחנה לפי הסדר — האיחור בהגעה, כמה איחור נוסף
// בקטע שלפניה, וכמה זמן הרכבת עמדה בה. מהמעקב דקה-אחר-דקה, לאותה תקופה שנבחרה.
let LMAP = null;
async function openLine(nm) {
  const ovl = document.createElement('div'); ovl.className = 'ovl';
  ovl.innerHTML = `<div class="modal wide" role="dialog" aria-modal="true"><div class="mhead"><h2>${esc(nm)}</h2><button class="x" aria-label="סגירה">✕</button></div><div id="lbody"><div class="empty">טוען…</div></div></div>`;
  document.body.appendChild(ovl);
  const close = () => { if (LMAP) { try { LMAP.remove(); } catch (e) { /* */ } LMAP = null; } ovl.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  $('.x', ovl).onclick = close; ovl.onclick = e => { if (e.target === ovl) close(); };
  const idx = await loadTraceIdx(), have = new Set(idx.days || []);
  const ds = selectedDays().map(d => d.d).filter(d => have.has(d));
  const sums = (await Promise.all(ds.map(loadSum))).filter(s => s && s.lst);
  const body = $('#lbody', ovl); if (!body) return;
  const st = {}, seg = {}, org = [0, 0, 0], meet = []; let order = [];
  for (const s of sums) {
    for (const [c, v] of Object.entries((s.lst || {})[nm] || {})) { const x = st[c] || (st[c] = [0, 0, 0, 0, 0]); v.forEach((y, i) => x[i] += y); }
    for (const [k, v] of Object.entries((s.lines || {})[nm] || {})) { const x = seg[k] || (seg[k] = [0, 0, 0, 0, -99, 0]); for (let i = 0; i < 4; i++) x[i] += v[i]; x[4] = Math.max(x[4], v[4]); x[5] += v[5] || 0; }
    const o = (s.lorig || {})[nm]; if (o) o.forEach((y, i) => org[i] += y);
    const lo = (s.lord || {})[nm]; if (lo && lo.length > order.length) order = lo;
    for (const m of s.meet || []) if (m.nm === nm) meet.push(Object.assign({d: s.d}, m));
  }
  if (!order.length) { body.innerHTML = `<div class="empty">אין לקו הזה נתוני מעקב ${period === 'day' ? 'ביום הזה' : 'בתקופה הזו'}.</div>`; return; }
  const rows = order.map((c, i) => {
    const x = st[c], g = i ? seg[`${order[i - 1]}>${c}`] : null;
    return {c, i, n: x ? x[0] : 0, avg: x && x[0] ? x[1] / x[0] : null, on: x && x[0] ? x[2] / x[0] : null, dw: x && x[4] ? x[3] / x[4] : null,
      gain: g && g[0] ? g[1] / g[0] : null, gn: g ? g[0] : 0, nogps: g && g[0] && g[5] / g[0] < NOGPS};
  });
  const worst = rows.filter(r => r.gain != null && r.gn >= (ds.length > 1 ? 5 : 2)).sort((a, b) => b.gain - a.gain)[0];
  const lastAvg = [...rows].reverse().find(r => r.avg != null);
  body.innerHTML = `<div class="msub">${ds.length > 1 ? `${ds.length} ימים` : heDate(ds[0])}${org[0] ? ` · יציאה מהמוצא: ${delayTxt(org[1] / org[0])} דק׳ בממוצע (${num(org[0])} רכבות)` : ''}</div>` +
    (worst && worst.gain > 0.3 ? `<div class="warn" style="margin:8px 0">הקו צובר הכי הרבה איחור בקטע <b>${esc(stn(order[worst.i - 1]))} ← ${esc(stn(worst.c))}</b>: ${plus(worst.gain)} דק׳ בממוצע לרכבת.${lastAvg ? ` בתחנה האחרונה שנמדדה (${esc(stn(lastAvg.c))}) האיחור הממוצע ${delayTxt(lastAvg.avg)} דק׳.` : ''}</div>` : '') +
    `<div id="lmap"></div>${gainLegend}
    <div class="tblbox"><table class="ltbl"><thead><tr><th>תחנה</th><th>איחור בהגעה</th><th>בזמן</th><th>נוסף בקטע שלפניה</th><th>עמידה בתחנה</th><th>נמדדו</th></tr></thead><tbody>` +
    rows.map(r => `<tr${worst && r === worst ? ' class="hot"' : ''}><td class="nm">${esc(stn(r.c))}${r.i === 0 ? ' <small>מוצא</small>' : r.i === rows.length - 1 ? ' <small>יעד</small>' : ''}${r.nogps ? ' <small class="nogps" title="ברוב הנסיעות אין GPS בקטע הזה — נמדד לפי שידור התחנה">ללא GPS</small>' : ''}</td>` +
      `<td class="${r.i === 0 ? 'dn' : dcls(r.avg)}">${r.i === 0 ? (org[0] ? 'יציאה ' + delayTxt(org[1] / org[0]) + ' דק׳' : '—') : r.avg == null ? '—' : delayTxt(r.avg) + ' דק׳'}</td>` +
      `<td>${r.on == null ? '—' : Math.round(r.on * 100) + '%'}</td><td class="${r.gain == null ? 'dn' : gainCls(r.gain)}">${r.gain == null ? '—' : plus(r.gain) + ' דק׳'}</td>` +
      `<td>${r.dw == null ? '—' : fmt1(r.dw) + ' דק׳'}</td><td>${num(r.n || r.gn)}</td></tr>`).join('') + `</tbody></table></div>
    <p class="note">"נוסף בקטע שלפניה": כמה איחור נוצר בדרך מהתחנה הקודמת. "עמידה": זמן העמידה בתחנה.</p>
    ${meet.length ? `<p class="ptitle" style="margin-top:16px">חיכתה לרכבת אחרת במפגש <small>${num(meet.length)} פעמים</small></p>${meetTable(meet.sort((x, y) => (y.dd || 0) - (x.dd || 0)), ds.length > 1)}${MEET_NOTE}` : ''}
    <a class="more" id="lgo" href="${railHref('gain', {gl: nm})}">לכל הקווים על המפה ←</a>`;
  LMAP = drawGainMap(seg, 1, 'lmap', LMAP);
  $('#lgo', ovl).onclick = e => { if (!nv(e)) return; close(); gLine = nm; showTab('gain'); window.scrollTo({top: $('#tabbar').offsetTop - 10, behavior: 'smooth'}); };
}

let MAP = null;
function openRide(r) {
  const fd = rideFinal(r), b = bucketOf(fd);
  const ovl = document.createElement('div'); ovl.className = 'ovl';
  const dbLink = T.light ? '' : `https://open-bus-map-search.hasadna.org.il/train?date=${dayData.d}&route=${encodeURIComponent(r.rn || r.nm)}`;
  const reach = rideReach(r);
  ovl.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="mhead"><h2>${esc(r.nm)}</h2>${r.tn ? `<span class="st sn">רכבת ${esc(r.tn)}</span>` : ''}${r.fx ? (fd == null ? '<span class="st sn">לא נמדד</span>' : `<span class="st s${b}">${delayTxt(fd)} דק׳ ${reach ? esc(reach) : 'ביעד'}</span>`) : '<span class="st sn">ללא שידור</span>'}<button class="x" aria-label="סגירה">✕</button></div>
    <div class="msub">${heDate(dayData.d)} · יציאה ${hhmm(r.s[0] ? r.s[0][1] : null)} · ${num(r.fx)} שידורי מיקום${dbLink ? ` · <a href="${dbLink}" target="_blank" rel="noopener">המסלול והשידורים בדאטאבוס ↗</a>` : ''}</div>
    <div id="map"></div>
    <div class="route"><div class="rs h"><span></span><span>תחנה</span><span>מתוכנן</span><span>בפועל</span><span>איחור</span></div>` +
    r.s.map((x, i) => { const first = i === 0; const dl = first ? null : x[2]; const act = dl == null ? null : x[1] + dl; const bb = bucketOf(dl);
      return `<div class="rs"><span class="dot ${first ? 'o' : bb < 0 ? '' : 's' + bb}"></span><span class="rn">${esc((ST[x[0]] || [])[0] || x[0])}${first ? ' <small>מוצא</small>' : i === r.s.length - 1 ? ' <small>יעד</small>' : ''}</span><span class="rt">${hhmm(x[1])}</span><span class="ra${first || act == null ? ' n' : ''}">${first ? '—' : act == null ? 'לא נמדד' : hhmm(Math.round(act))}</span><span class="rd ${dl == null ? 'n' : dcls(dl)}">${dl == null ? '—' : delayTxt(dl) + ' דק׳'}</span></div>`; }).join('') +
    `</div><div class="note">"בפועל" — אומדן בדיוק של כדקה. "לא נמדד" — לא היה שידור ליד התחנה.</div></div>`;
  document.body.appendChild(ovl);
  const close = () => { if (MAP) { MAP.remove(); MAP = null; } ovl.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  $('.x', ovl).onclick = close; ovl.onclick = e => { if (e.target === ovl) close(); };
  try {
    const pts = r.s.map(x => ST[x[0]]).filter(s => s && s[1] != null);
    if (window.L && pts.length) {
      MAP = L.map('map', {scrollWheelZoom: false, attributionControl: true});
      // רקע המפה מ-OpenStreetMap, כמו בשאר האתר. CARTO דורשים מפתח מסוף אוגוסט 2026 והאריחים
      // שלהם הראו "API KEY REQUIRED" (רם אגמון דרך קו באג, 17.09). במצב כהה האריחים מתהפכים ב-CSS.
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {attribution: '© OpenStreetMap', maxZoom: 19, className: T.tiles === 'dark' ? 'tiles-dark' : ''}).addTo(MAP);
      // המסילה בין כל שתי תחנות עוקבות (מרשת המסילות של OSM); בלעדיה קו מקווקו
      for (let i = 1; i < r.s.length; i++) {
        const a = ST[r.s[i - 1][0]], c = ST[r.s[i][0]]; if (!a || !c || a[1] == null || c[1] == null) continue;
        const seg = SEG[`${r.s[i - 1][0]}-${r.s[i][0]}`] || SEG[`${r.s[i][0]}-${r.s[i - 1][0]}`];
        if (seg) L.polyline(decodeShape(seg), {color: C.seg, weight: 3.5, opacity: .9}).addTo(MAP);
        else L.polyline([[a[1], a[2]], [c[1], c[2]]], {color: C.dash, weight: 2.5, dashArray: '6 6', opacity: .8}).addTo(MAP);
      }
      r.s.forEach((x, i) => { const s = ST[x[0]]; if (!s || s[1] == null) return; const dl = i === 0 ? null : x[2]; const bb = bucketOf(dl);
        L.circleMarker([s[1], s[2]], {radius: 6.5, color: BG, weight: 2, fillColor: i === 0 ? C.accent : bb < 0 ? C.none : BCOL[bb], fillOpacity: 1}).addTo(MAP).bindTooltip(`${esc(s[0])}: ${i === 0 ? 'מוצא' : dl == null ? 'לא נמדד' : delayTxt(dl) + ' דק׳'}`, {direction: 'top'}); });
      MAP.fitBounds(pts.map(s => [s[1], s[2]]), {padding: [18, 18]});
    } else $('#map').remove();
  } catch (e) { const m = $('#map'); if (m) m.remove(); }
}

const METHOD = `<p class="ptitle">על המדד</p>
    <p>השוואה לילית של כל נסיעה ללו״ז, לפי שידורי המיקום ב<a href="https://open-bus-map-search.hasadna.org.il/train" target="_blank" rel="noopener">דאטאבוס</a> של הסדנא לידע ציבורי.</p>
    <details class="how"><summary>איך זה מחושב</summary>
    <p><b>הגעה לתחנה:</b> השידור הראשון בנקודה הקרובה ביותר לתחנה, אם היא עד 500 מ׳ ממנה. הדיוק כדקה.</p>
    <p><b>בזמן:</b> עד 5 דקות איחור. מוצג גם 5–10, 10–20 ומעל 20 דקות.</p>
    <p><b>בזמן ביעד:</b> כל רכבת פעם אחת, לפי התחנה האחרונה שנמדדה. השידור נפסק פעמים רבות לפני היעד, ולכן מצוין עד איפה נמדד.</p>
    <p><b>הגעות בזמן לתחנות:</b> כל הגעה לכל תחנה, כמו במדד האוטובוסים.</p>
    <p><b>לא נמדד:</b> היציאה מתחנת המוצא, כי המיקום נתקע בתחנה גם אחרי שהרכבת יצאה. רכבת בלי שום שידור לא נספרת כאיחור ולא כביטול, ומוצגת בנפרד.</p>
    <p><b>איפה נצבר איחור:</b> ${T.light ? 'הלשונית הזו מחושבת ממעקב נפרד, דקה אחר דקה, שבו נמדדת גם היציאה מהמוצא' : `הלשונית הזו וחלון הקו מחושבים ממעקב נפרד, דקה אחר דקה, שבו ההגעה נקבעת גם לפי "התחנה הנוכחית" ששידרה ${OPN}, ונמדדת גם היציאה מהמוצא`}. ההסבר המלא בתחתית הטאב.</p>
    </details>`;
const methodEl = $('#method'); if (methodEl) methodEl.innerHTML = METHOD;
// היום עד עכשיו: נבנה כל 10 דקות ב-.github/workflows/rail-today.yml (tools/rail_reliability.py --partial) ונדחף לענף
// rail-today — summary.json (רשומה כמו ב-index.json) ו-day.json (כמו days/D.json). ברכבת הקלה — T.today (lightrail-today)
const TODAY_URL = T.today || 'https://raw.githubusercontent.com/Transit-Freak/kav-bochan/rail-today/';
const ilDate = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Jerusalem'}).format(new Date());
Promise.all([load(T.data + 'index.json'), load(T.data + 'stations.json').catch(() => ({})), load(T.data + 'segments.json').catch(() => ({})), (T.light && !T.today ? Promise.resolve(null) : load(TODAY_URL + 'summary.json').catch(() => null))]).then(([idx, st, seg, td]) => {
  IDX = idx; ST = st || {}; SEG = (seg && seg.segments) || {}; HIST = (idx.days || []).filter(d => d.rides).sort((a, b) => a.d < b.d ? -1 : 1);
  DAYS = HIST.slice();
  if (td && td.rides && td.d === ilDate() && Date.now() - Date.parse(td.updated) < 3 * 3600e3 && HIST.length && !HIST.some(d => d.d === td.d)) {
    TODAY = Object.assign(td, {today: true}); DAYS.push(TODAY);
    for (const [c, v] of Object.entries(td.st || {})) if (!ST[c] || (v[4] && !ST[c][4])) ST[c] = v;
  }
  if (!DAYS.length) { $('#app').innerHTML = '<div class="msg">עדיין אין נתונים — הריצה הראשונה מתבצעת הלילה</div>'; $('#sub').textContent = ''; return; }
  const [h, t0, q0] = location.hash.replace('#', '').split('/');
  const u = new URLSearchParams(q0 || '');
  if (t0) tab = t0;
  else if (!h && TP.tab && TABS.some(([k]) => k === TP.tab)) tab = TP.tab;
  if (/^\d{4}-\d{2}-\d{2}$/.test(h) && DAYS.some(d => d.d === h)) { period = 'day'; dayD = h; }
  else if (['7', '30', '90', 'all'].includes(u.get('p'))) period = u.get('p');
  else if (!h && (TP.period === 'day' || (T.light && tab === 'rides'))) { period = 'day'; dayD = HIST[HIST.length - 1].d; }
  else if (!h && ['7', '30', '90', 'all'].includes(TP.period)) period = TP.period !== 'all' && HIST.length <= Number(TP.period) ? 'all' : TP.period;
  else if (HIST.length <= 30) period = 'all';   // כל עוד אין יותר מחודש, 'כל התקופה' היא ברירת המחדל (הכפתור 30 ימים מוסתר)
  dayD = dayD || HIST[HIST.length - 1].d;
  if (u.get('gl')) gLine = u.get('gl');
  if (CITIES.length && hasCities()) {
    let saved = '';
    try { saved = localStorage.getItem('kb-lightrail-city') || ''; } catch (e) { /* אחסון חסום */ }
    const fromUrl = CITIES.find(c => c[2] === u.get('c'));
    const preferred = CITIES.find(c => c[2] === TP.city);
    city = fromUrl ? fromUrl[0] : u.has('c') || TP.city === 'both' ? '' :
      preferred ? preferred[0] : CITIES.some(c => c[0] === saved) ? saved : '';
    wantP = period; fitPeriod();
  }
  render();
  if (u.get('ln')) openLine(u.get('ln'));
  if (u.get('ride') && period === 'day') loadDay(dayD).then(() => { const r = dayData && dayData.rides[+u.get('ride')]; if (r) openRide(r); });
}).catch(e => { $('#app').innerHTML = `<div class="msg">הנתונים לא נטענו (${esc(e.message)})</div>`; $('#sub').textContent = ''; });

// מיון בלחיצה על כותרת בכל טבלה שאין לה מיון משלה (שלמה 17.09: "שיהיה אפשר ללחוץ על כל שורה בטבלה… מלמעלה
// למטה או הפוך, בכל הטבלות"): לחיצה ראשונה — מהגדול לקטן (טקסט: א→ת), לחיצה נוספת הופכת. הטבלאות עם id
// ממוינות מהנתונים עצמם (renderX) ולא נוגעים בהן.
const cellNum = s => { const m = String(s).replace(/[,\u2212]/g, c => c === ',' ? '' : '-').match(/-?\d+(?:\.\d+)?/); return m ? parseFloat(m[0]) : null; };
document.addEventListener('click', e => {
  const th = e.target.closest('table:not([id]) > thead th'); if (!th) return;
  const table = th.closest('table'), tbody = table.tBodies[0]; if (!tbody) return;
  const idx = [...th.parentNode.children].indexOf(th);
  const rows = [...tbody.rows];
  const vals = rows.map(r => (r.cells[idx] ? r.cells[idx].innerText : '').trim());
  const numeric = vals.filter(v => v && v !== '—').every(v => cellNum(v) != null);
  const was = th.classList.contains('sort-desc') ? 'desc' : th.classList.contains('sort-asc') ? 'asc' : '';
  const dir = was ? (was === 'desc' ? 'asc' : 'desc') : (numeric ? 'desc' : 'asc');
  table.querySelectorAll('thead th').forEach(h => h.classList.remove('sort-asc', 'sort-desc'));
  th.classList.add('sort-' + dir);
  const key = i => numeric ? cellNum(vals[i]) : vals[i];
  const order = rows.map((_, i) => i).sort((a, b) => {
    const x = key(a), y = key(b);
    if (x == null || x === '') return 1; if (y == null || y === '') return -1;
    return (x < y ? -1 : x > y ? 1 : 0) * (dir === 'asc' ? 1 : -1);
  });
  order.forEach(i => tbody.appendChild(rows[i]));
});
})();
