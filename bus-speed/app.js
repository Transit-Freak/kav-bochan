// איפה האוטובוס נתקע — מהירות האוטובוסים לפי מקום ושעה (נתוני דאטאבוס, tools/bus_speed.py).
// אריחים (data/t/<y>_<x>.json): [רוחב, אורך, כיוון, דגימות, "מהירויות א'–ה' לכל שעה", "שישי", צומת, הקו לאורך הכביש,
//   "דגימות לכל שעה א'–ה'|שישי" (תו לכל שעה, n ≈ 2^(q/4); בנתונים ישנים — אין)].
// יישובים (data/cities.json): [יישוב, תושבים, דגימות, רוחב, אורך, [מהירות בכל שעה]].
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const D = 'data/';
const S = { h: 8, d: 'wd', dsel: [], m: 'sp', tool: null, spot: null, csort: 'slow', cdir: 1, cgrp: 'all', qd: '', lay: { sp: 1, bn: 0, ld: 0, gf: 0 } };
// ההגדרות מהאזור האישי (account/panels/bus-speed.js, my-place.js) — המצב שהכלי נפתח בו כשאין קישור עם מצב (#)
const TP = (() => { try { return window.KBToolPrefs ? KBToolPrefs('bus-speed') : {}; } catch (e) { return {}; } })();
function applyPrefs() {
  if (['wd', 'fr', 'y'].includes(TP.d)) S.d = TP.d;
  if (TP.m === 'sp' || TP.m === 'sl') S.m = TP.m;
  if (Number.isInteger(TP.h) && TP.h >= 0 && TP.h < 24) S.h = TP.h;
  if (Array.isArray(TP.lay) && TP.lay.length) S.lay = { sp: +TP.lay.includes('sp'), bn: +TP.lay.includes('bn'), ld: +TP.lay.includes('ld'), gf: +TP.lay.includes('gf') };
  if (GRPS.some(g => g[0] === TP.cgrp)) S.cgrp = TP.cgrp;
  if (['name', 'pop', 'now', 'slow', 'worstH'].includes(TP.csort)) S.csort = TP.csort;
}
const xlH = (k, d) => Number.isInteger(TP[k]) && TP[k] >= 0 && TP[k] < 24 ? TP[k] : d;   // שעות ברירת המחדל באקסל
const MINZ = 13;   // מתחת לזה — עיגול לכל יישוב
let META = null, CITIES = [], TILE = 0.05;
const tiles = new Map();          // מפתח אריח → רשומות (או Promise בזמן טעינה)
const fmt = h => String(h).padStart(2, '0') + ':00';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = n => n == null ? '—' : Number(n).toLocaleString('he-IL');

// ---------- צבעים ----------
const SP = [[8, '#7f1d1d'], [12, '#dc2626'], [16, '#f97316'], [20, '#facc15'], [28, '#a3e635'], [40, '#22c55e'], [999, '#15803d']];
const SL = [[10, '#15803d'], [25, '#84cc16'], [40, '#facc15'], [55, '#f97316'], [70, '#dc2626'], [999, '#7f1d1d']];
const colSp = v => v == null ? null : SP.find(x => v <= x[0])[1];
const colSl = p => p == null ? null : SL.find(x => p < x[0])[1];

// ---------- רשומה ----------
function hours(r, d) {                 // מחרוזת "35,71,,…" → מערך 24 (null = מעט מדי); d: wd / fr / y (הימים שנבחרו)
  if (d === 'y') return dayHours(r);
  const k = d === 'fr' ? 5 : 4;
  if (!r['_' + k]) { const a = (r[k] || '').split(','); r['_' + k] = Array.from({ length: 24 }, (_, i) => a[i] ? +a[i] : null); }
  return r['_' + k];
}
// המהירות הרגילה כשאין עומס — הבסיס להאטה: ממוצע שלוש השעות המהירות ביום (06:00–21:00). לא הלילה, שבו
// הכבישים ריקים והכל היה נצבע אדום, ולא שעה אחת חריגה
const best = a => {
  const v = a.slice(6, 22).filter(x => x != null).sort((x, y) => y - x).slice(0, 3);
  return v.length ? Math.round(v.reduce((x, y) => x + y, 0) / v.length * 10) / 10 : null;
};
function slowPct(a, h) { const b = best(a); return a[h] == null || !b ? null : Math.max(0, Math.round(100 * (1 - a[h] / b))); }
// "לפי יום": הימים שנבחרו (S.dsel). כמה ימים — ממוצע שלהם בכל שעה. מושווים לממוצע החודשי של אותו סוג יום
const DD = () => (META && META.dd) || [];
const ytype = () => S.dsel.length && S.dsel.every(d => (DD().find(x => x[0] === d) || [])[1] === 'fr') ? 'fr' : 'wd';
function dayHours(r) {
  const key = '_y' + S.dsel.join();
  // תוצאה שחושבה לפני שכל הימים נטענו מחושבת מחדש כשהם מגיעים (r[key + '!'] — כל הימים היו בחישוב)
  if (!r[key] || !r[key + '!']) {
    const arrs = S.dsel.map(d => ((r._dd || {})[d] || '').split(','));
    r[key] = Array.from({ length: 24 }, (_, h) => {
      const v = arrs.map(a => a[h]).filter(x => x).map(Number);
      return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
    });
    r[key + '!'] = S.dsel.every(d => r._dd && d in r._dd);
  }
  return r[key];
}
// מספר הדגימות בשעה (כמה זמן אוטובוסים היו בקטע) — המשקל בממוצע "בתחום המפה". undefined: אין בקובץ (נתונים ישנים)
const CNT = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
function counts(r, d) {
  if (r[8] == null) return undefined;
  const k = d === 'fr' ? 1 : 0;
  if (!r._c) r._c = String(r[8]).split('|').map(x => Array.from({ length: 24 }, (_, i) => { const q = x[i] ? CNT.indexOf(x[i]) : -1; return q < 0 ? null : 2 ** (q / 4); }));
  return r._c[k] || Array(24).fill(null);
}
const dtiles = new Map();   // "תאריך/אריח" → Promise
// מהירויות הימים שנבחרו לאריחים שבתצוגה. הקובץ של יום: [הפרש מזהה, "מהירויות", ...] — מוצמד לרשומה לפי המזהה
// שלה (r[9]), כי קובץ של יום שעבר לא משתנה והמפה הראשית כן (שלמה 31.12: כל הימים, לא רק 14)
function dayMap(arr) {
  const m = new Map();
  for (let i = 0, k = 0; i + 1 < arr.length; i += 2) { k += arr[i]; m.set(k, arr[i + 1]); }
  return m;
}
const r9missing = recs => recs.length > 0 && recs[0][9] == null;
function loadDays(ks) {
  return Promise.all(ks.flatMap(k => S.dsel.map(d => {
    const id = d + '/' + k;
    if (!dtiles.has(id)) dtiles.set(id, Promise.all([loadTile(k), fetch(D + 'd/' + id + '.json').then(r => r.json()).catch(() => [])]).then(([recs, arr]) => {
      // מעבר (31.12): קובץ בפורמט הקודם — לפי הסדר באריח. אריח ישן בלי מזהים מול קובץ חדש — בלי ערכים עד הבנייה הבאה
      if (typeof arr[0] === 'string') { recs.forEach((r, i) => { (r._dd = r._dd || {})[d] = arr[i] || ''; }); return; }
      const m = r9missing(recs) ? new Map() : dayMap(arr);
      recs.forEach(r => { (r._dd = r._dd || {})[d] = m.get(r[9]) || ''; });
    }));
    return dtiles.get(id);
  })));
}
const baseD = () => S.d === 'y' ? ytype() : S.d;
// האטה של אתמול: לעומת הממוצע החודשי באותה שעה — כך רואים מה היה חריג באותו יום
function yPct(r, h) {
  const y = hours(r, 'y')[h], m = hours(r, ytype())[h];
  return y == null || !m ? null : Math.max(0, Math.round(100 * (1 - y / m)));
}
function color(r) {
  const a = hours(r, S.d);
  if (S.m === 'sp') return colSp(a[S.h]);
  return colSl(S.d === 'y' ? yPct(r, S.h) : slowPct(a, S.h));
}
const DIRS = ['צפון', 'צפון-מזרח', 'מזרח', 'דרום-מזרח', 'דרום', 'דרום-מערב', 'מערב', 'צפון-מערב'];
const dirName = b => DIRS[Math.round(b / 45) % 8];

// ---------- מפה ----------
// מפת הרקע — OpenStreetMap, כמו בשאר הכלים באתר (בערכה הכהה — היפוך צבעים ב-CSS)
const BASE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const map = L.map('map', { zoomControl: false, preferCanvas: true, minZoom: 7, maxZoom: 19 }).setView([31.9, 34.95], 8);
let base = null;
function setBase() {
  if (base) map.removeLayer(base);
  base = L.tileLayer(BASE, { maxZoom: 19, attribution: '© תורמי <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
}
setBase();
L.control.scale({ position: 'bottomright', imperial: false }).addTo(map);
const TOUCH = matchMedia('(pointer: coarse)').matches;   // בטלפון — נקודה גדולה יותר, קל ללחוץ
// בטלפון כמעט אי אפשר היה לפגוע באצבע בעיגולי העומס (שלמה 18.11): שטח לחיצה רחב יותר, וכשכמה דברים מתחת
// לאצבע — העיגול הקרוב ביותר (עיגול קודם לקו הכביש שמתחתיו), ולא מה שצויר אחרון
const Canvas = L.Canvas.extend({
  _onClick(e) {
    const p = this._map.mouseEventToLayerPoint(e), drag = e.type === 'click' || e.type === 'preclick';
    let best = null, bd = Infinity;
    for (let o = this._drawFirst; o; o = o.next) {
      const l = o.layer;
      if (!l.options.interactive || !l._containsPoint(p) || (drag && this._map._draggableMoved(l))) continue;
      const d = l instanceof L.CircleMarker ? p.distanceTo(l._point) - l._radius - 1e4 : lineDist(l, p);
      if (d <= bd) { bd = d; best = l; }
    }
    this._fireEvent(best ? [best] : false, e);
  }
});
function lineDist(l, p) {
  let d = Infinity;
  for (const pt of l._parts || []) for (let i = 1; i < pt.length; i++) d = Math.min(d, L.LineUtil.pointToSegmentDistance(p, pt[i - 1], pt[i]));
  return d - (l.options.weight || 0) / 2;
}
const rend = new Canvas({ padding: 0.3, tolerance: TOUCH ? 14 : 6 });
const segG = L.layerGroup().addTo(map), cityG = L.layerGroup().addTo(map), hiG = L.layerGroup().addTo(map);
const shown = new Map();   // רשומה → קו במפה

function geom(r) {
  // הקו לאורך הכביש (מסלול הקו ב-GTFS), מוזז 5 מ' לימין — כל כיוון בצד שלו של הכביש
  if (r[7]) {
    if (!r._g) {
      const e = r[7], p = [[e[0] / 1e5, e[1] / 1e5]];
      for (let i = 2; i < e.length; i += 2) { const q = p[p.length - 1]; p.push([q[0] + e[i] / 1e5, q[1] + e[i + 1] / 1e5]); }
      r._g = shift(p, 5);
    }
    return r._g;
  }
  // אין מסלול שעובר כאן — קו ישר של ~100 מ' לאורך כיוון הנסיעה (בצומת — 50 מ')
  const [la, lo, b] = r, L2 = r[6] ? 24 : 48, t = b * Math.PI / 180, kx = 111320 * Math.cos(la * Math.PI / 180), ky = 111320;
  const ex = Math.sin(t), ny = Math.cos(t), rx = Math.cos(t), ry = -Math.sin(t);
  const p = s => [la + (ny * s + ry * 6) / ky, lo + (ex * s + rx * 6) / kx];
  return [p(-L2), p(L2)];
}
function shift(p, m) {      // הזזת קו שבור m מטרים ימינה מכיוון הנסיעה
  const k = Math.cos(p[0][0] * Math.PI / 180), out = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
    const dy = (b[0] - a[0]), dx = (b[1] - a[1]) * k, d = Math.hypot(dx, dy) || 1;
    // הנורמל הימני של (dx, dy) הוא (dy, -dx)
    out.push([p[i][0] - dx / d * m / 111320, p[i][1] + dy / d * m / (111320 * k)]);
  }
  return out;
}
const tkey = (la, lo) => `${Math.floor(la / TILE)}_${Math.floor(lo / TILE)}`;
function needTiles(set) {
  const b = map.getBounds(), out = [];
  for (let y = Math.floor(b.getSouth() / TILE); y <= Math.floor(b.getNorth() / TILE); y++)
    for (let x = Math.floor(b.getWest() / TILE); x <= Math.floor(b.getEast() / TILE); x++) {
      const k = `${y}_${x}`;
      if ((set || META.tilesSet).has(k)) out.push(k);
    }
  return out;
}
async function loadTile(k) {
  if (!tiles.has(k)) tiles.set(k, fetch(D + 't/' + k + '.json').then(r => r.json()).then(a => {
    if (a.length && a[0][9] != null) { let g = 0; a.forEach(r => { g += r[9]; r[9] = g; }); }   // המזהה נשמר כהפרש מהרשומה הקודמת
    tiles.set(k, a); return a;
  }).catch(() => { tiles.set(k, []); return []; }));
  return tiles.get(k);
}
let drawSeq = 0;
async function draw() {
  if (!META) return;
  drawFake();
  const z = map.getZoom(), seq = ++drawSeq;
  $('#s-zoom').textContent = z;
  if (z < MINZ) {
    segG.clearLayers(); shown.clear();
    drawCities();
    msg('התקרבו למפה כדי לראות כל רחוב');
    summary([]);
    return;
  }
  cityG.clearLayers();
  const ks = needTiles();
  if (ks.length > 30) { msg('התקרבו עוד קצת'); return; }
  msg(ks.some(k => !Array.isArray(tiles.get(k))) ? 'טוען…' : '');
  const all = (await Promise.all(ks.map(loadTile))).flat();
  if (S.d === 'y') await loadDays(ks);
  if (seq !== drawSeq) return;
  msg('');
  const b = map.getBounds().pad(0.15), w = z >= 16 ? 5 : z >= 15 ? 4 : 3;
  const vis = new Set();
  for (const r of S.lay.sp ? all : []) {
    if (!b.contains([r[0], r[1]])) continue;
    if (!r[7] && r[6]) continue;   // צומת בלי מסלול שעובר בו — קו ישר שם נראה כמו X
    vis.add(r);
    const c = color(r);
    let ln = shown.get(r);
    if (!ln) {
      ln = L.polyline(geom(r), { renderer: rend, weight: w, opacity: .95, lineCap: 'butt', lineJoin: 'round', color: c || '#94a3b8' });
      ln.on('click', () => pick(r));
      ln.on('mouseover', () => ln.bindTooltip(tip(r), { sticky: true }).openTooltip());
      shown.set(r, ln); segG.addLayer(ln);
    } else ln.setStyle({ color: c || '#94a3b8', weight: w });
    ln.setStyle({ opacity: c ? .95 : .25 });
  }
  for (const [r, ln] of shown) if (!vis.has(r)) { segG.removeLayer(ln); shown.delete(r); }
  summary([...vis]);
  drawBunch(seq);
  drawLoad(seq);
}

// ---------- שכבת ההתקבצות ----------
// לכל תחנה: כמה זוגות של שני אוטובוסים עוקבים של אותו קו הגיעו צמודים — פחות מ-30% מהמרווח המתוכנן
// (אותה הגדרה כמו ב״כל ידע״). [רוחב, אורך, מק"ט, שם, זוגות, צמודים, רווח כפול, "זוגות לשעה", "צמודים לשעה", קווים]
let BMETA = null;
const btiles = new Map(), bshown = new Map();
const bunG = L.layerGroup().addTo(map);
const BN = [[5, '#15803d'], [10, '#84cc16'], [20, '#facc15'], [30, '#f97316'], [999, '#dc2626']];
const colBn = p => p == null ? null : BN.find(x => p < x[0])[1];
function bhours(b) {   // [זוגות, צמודים] לכל שעה
  if (!b._h) { const n = (b[7] || '').split(','), k = (b[8] || '').split(','); b._h = Array.from({ length: 24 }, (_, i) => [+(n[i] || 0), +(k[i] || 0)]); }
  return b._h;
}
const bpct = (b, h) => { const [n, k] = bhours(b)[h]; return n >= 5 ? Math.round(100 * k / n) : null; };
async function drawBunch(seq) {
  if (!S.lay.bn || map.getZoom() < MINZ) { bunG.clearLayers(); bshown.clear(); return; }
  if (!BMETA) BMETA = await fetch(D + 'bunch.json').then(r => r.json()).catch(() => ({ tiles: [] }));
  const set = new Set(BMETA.tiles), ks = needTiles(set);
  const all = (await Promise.all(ks.map(k => {
    if (!btiles.has(k)) btiles.set(k, fetch(D + 'b/' + k + '.json').then(r => r.json()).catch(() => []).then(a => { btiles.set(k, a); return a; }));
    return btiles.get(k);
  }))).flat();
  if (seq !== drawSeq) return;
  const bb = map.getBounds().pad(0.15), vis = new Set();
  for (const b of all) {
    if (!bb.contains([b[0], b[1]])) continue;
    vis.add(b);
    let m = bshown.get(b);
    if (!m) {
      m = L.circleMarker([b[0], b[1]], { renderer: rend, radius: 6, weight: 1.5, color: '#0f172a' });
      m.on('click', () => pickStop(b));
      m.on('mouseover', () => m.bindTooltip(btip(b), { sticky: true }).openTooltip());
      bshown.set(b, m); bunG.addLayer(m);
    }
    styleB(b, m);
  }
  for (const [b, m] of bshown) if (!vis.has(b)) { bunG.removeLayer(m); bshown.delete(b); }
}
function styleB(b, m) {
  const p = bpct(b, S.h), c = colBn(p);
  m.setStyle({ fillColor: c || '#cbd5e1', fillOpacity: c ? .95 : .5, opacity: c ? 1 : .4, radius: c ? (TOUCH ? 7 : 6) : 4 });
}
function btip(b) {
  const p = bpct(b, S.h), [n, k] = bhours(b)[S.h];
  return `<b>${esc(b[3] || 'תחנה')}</b> <small>(${b[2]})</small><br>${fmt(S.h)}: ${p == null ? 'מעט נסיעות' : `${p}% מהאוטובוסים הגיעו צמודים (${k} מתוך ${n})`}<br><small>לחיצה — כל שעות היום והקווים</small>`;
}
function pickStop(b) {
  lastPick = Date.now();
  S.spot = { stop: b };
  hiG.clearLayers();
  L.circleMarker([b[0], b[1]], { renderer: rend, radius: 13, color: '#0ea5e9', weight: 3, fill: false, interactive: false }).addTo(hiG);
  tool('spot');
}
function stopPane(b) {
  const H = bhours(b), pct = H.map(([n, k]) => n >= 5 ? Math.round(100 * k / n) : null);
  const W = 300, Ht = 110, P = 18, mx = Math.max(30, ...pct.filter(x => x != null));
  const x = h => P + h * (W - P - 4) / 24, y = v => Ht - 16 - v / mx * (Ht - 26);
  let g = `<svg class="chart" viewBox="0 0 ${W} ${Ht}" role="img" aria-label="התקבצות לפי שעה">`;
  for (const t of [10, 20, 30, 40, 50].filter(t => t < mx)) g += `<line class="ax" x1="${P}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text x="0" y="${y(t) + 3}">${t}%</text>`;
  // השעה שנבחרה — רקע בהיר מאחורי העמודה (מסגרת בגובה מלא נראתה כמו עמודה של 30%, שלמה 30.10)
  g += `<rect x="${x(S.h)}" y="2" width="${(W - P) / 24}" height="${Ht - 18}" fill="#0ea5e9" fill-opacity=".12"/>`;
  pct.forEach((v, h) => { if (v != null) g += `<rect x="${x(h) + 1}" y="${y(v)}" width="${(W - P) / 24 - 2.5}" height="${Ht - 16 - y(v)}" fill="${colBn(v)}"><title>${fmt(h)} · ${v}% (${H[h][1]} מתוך ${H[h][0]})</title></rect>`; });
  for (const h of [0, 6, 12, 18, 23]) g += `<text x="${x(h)}" y="${Ht - 3}">${String(h).padStart(2, '0')}</text>`;
  g += '</svg>';
  const tot = b[4], pb = Math.round(100 * b[5] / tot), pg = Math.round(100 * b[6] / tot);
  return `<div class="blk"><h3>${esc(b[3] || 'תחנה')} <span class="mut">· ${b[2]}</span></h3>` +
    `<div class="mut sm">אחוז האוטובוסים שהגיעו צמוד לקודם (פחות מ-30% מהמרווח שבלו"ז).</div>${g}` +
    `<div class="kv"><span>${fmt(S.h)}</span><b>${pct[S.h] == null ? 'מעט נסיעות' : pct[S.h] + '%'}</b>` +
    `<span>כל היום, ימי חול</span><b>${pb}% צמודים · ${pg}% מרווח כפול</b><span>זוגות שנבדקו</span><b>${num(tot)}</b></div></div>` +
    // רק קווים שהגיעו צמודים לפחות פעם אחת — קו עם 0% לא רלוונטי כאן (שלמה 30.10)
    ((L => L.length ? `<div class="blk"><h3>הקווים שהגיעו כאן צמודים — כל קו לעצמו</h3><table class="t bt"><thead><tr><th>קו</th><th>לכיוון</th><th>צמודים</th></tr></thead><tbody>` +
      L.map(([ln, to, n, k]) => `<tr><td><b>${esc(ln)}</b></td><td>${esc(to)}</td><td class="n">${Math.max(1, Math.round(100 * k / n))}% <span class="mut">(${k}/${n})</span></td></tr>`).join('') + '</tbody></table></div>' : '')(
      (b[9] || []).filter(r => r[2] && r[3] > 0).sort((p, q) => q[3] / q[2] - p[3] / p[2]))) +
    `<div class="note">"מרווח כפול" — הנוסעים חיכו פי 2 מהמתוכנן. ${BMETA && BMETA.days ? BMETA.days.length + ' ימי חול אחרונים. ' : ''}<a href="../bus/classic.html#/bunch/stop=${b[2]}&tile=${tkey(b[0], b[1])}&h=${S.h}">הפירוט המלא ←</a></div>`;
}
// ---------- שכבת העומס בתחנות ----------
// כמה אוטובוסים עומדים בתחנה באותה דקה (שלמה 30.10). נספרים רק קווים שעוצרים בתחנה ובכיוון שלה.
// [רוחב, אורך, מק"ט, שם, עמודים, "% מהזמן עם 3+ לכל שעה", "אוטובוסים בממוצע ×10", "מהירות לפני התחנה עם תור",
//  "כשפנויה", [[קו, יעד, דקות בתחנה, מהן בתור]…], [[קו, יעד, קו, יעד, פעמים ביום, שעת שיא]…]]
let QMETA = null;
const qtiles = new Map(), qshown = new Map();
const ldG = L.layerGroup().addTo(map);
const QL = [[5, '#15803d'], [15, '#84cc16'], [25, '#facc15'], [35, '#f97316'], [999, '#dc2626']];
const colQ = p => p == null ? null : QL.find(x => p < x[0])[1];
const qarr = (q, i) => { const k = '_' + i; if (!q[k]) { const a = (q[i] || '').split(','); q[k] = Array.from({ length: 24 }, (_, h) => a[h] ? +a[h] : null); } return q[k]; };
const qpct = (q, h) => qarr(q, 5)[h], qavg = (q, h) => { const v = qarr(q, 6)[h]; return v == null ? null : v / 10; };
async function drawLoad(seq) {
  if (!S.lay.ld || map.getZoom() < MINZ) { ldG.clearLayers(); qshown.clear(); return; }
  if (!QMETA) QMETA = await fetch(D + 'load.json').then(r => r.json()).catch(() => ({ tiles: [] }));
  const set = new Set(QMETA.tiles), ks = needTiles(set);
  const all = (await Promise.all(ks.map(k => {
    if (!qtiles.has(k)) qtiles.set(k, fetch(D + 'q/' + k + '.json').then(r => r.json()).catch(() => []).then(a => { qtiles.set(k, a); return a; }));
    return qtiles.get(k);
  }))).flat();
  if (seq !== drawSeq) return;
  const bb = map.getBounds().pad(0.15), vis = new Set();
  for (const q of all) {
    if (!bb.contains([q[0], q[1]])) continue;
    vis.add(q);
    let m = qshown.get(q);
    if (!m) {
      m = L.circleMarker([q[0], q[1]], { renderer: rend, weight: 1.5, color: '#0f172a' });
      m.on('click', () => pickLoad(q));
      m.on('mouseover', () => m.bindTooltip(qtip(q), { sticky: true }).openTooltip());
      qshown.set(q, m); ldG.addLayer(m);
    }
    styleQ(q, m);
  }
  for (const [q, m] of qshown) if (!vis.has(q)) { ldG.removeLayer(m); qshown.delete(q); }
}
function styleQ(q, m) {
  const p = qpct(q, S.h), a = qavg(q, S.h), c = colQ(p);
  m.setStyle({ fillColor: c || '#cbd5e1', fillOpacity: c ? .9 : .5, opacity: c ? 1 : .4, radius: c ? Math.min(14, (TOUCH ? 5 : 4) + 3 * (a || 0)) : TOUCH ? 4 : 3 });
}
function qtip(q) {
  const p = qpct(q, S.h);
  return `<b>${esc(q[3] || 'תחנה')}</b> <small>(${q[2]})</small><br>${fmt(S.h)}: ${p == null ? 'כמעט בלי אוטובוסים' : `ב-${p}% מהזמן עמדו בתחנה 3 אוטובוסים או יותר`}<br><small>לחיצה — כל שעות היום</small>`;
}
function pickLoad(q) {
  lastPick = Date.now();
  S.spot = { load: q };
  hiG.clearLayers();
  L.circleMarker([q[0], q[1]], { renderer: rend, radius: 16, color: '#0ea5e9', weight: 3, fill: false, interactive: false }).addTo(hiG);
  tool('spot');
}
// האם התחנה עצמה מעכבת: בכמה שעות ביום (07:00–19:00) האוטובוסים לפניה איטיים ב-7% ומעלה כשיש בה תור
function qverdict(q) {
  const a = qarr(q, 7), b = qarr(q, 8);
  const hs = [...Array(13).keys()].map(i => i + 7).filter(h => a[h] != null && b[h] != null);
  if (hs.length < 4) return '<span class="mut">אין כאן מספיק נתונים כדי לדעת אם התור מאט את התנועה</span>';
  const n = hs.filter(h => a[h] < b[h] * .93).length;
  return n >= hs.length / 2 ? '<b>התחנה עצמה מעכבת</b> — כשיש בה תור, האוטובוסים לפניה איטיים יותר'
    : n >= 3 ? '<b>התחנה מעכבת מעט</b> — רק בחלק מהשעות' : '<b>העיכוב כאן מהכביש, לא מהתחנה</b> — המהירות כמעט זהה גם כשיש בה תור';
}
// עומס בתחנה לפי יום (שלמה 03.11): S.qd — '' ממוצע ימי החול, 'w0'–'w5' יום בשבוע (ממוצע), או תאריך.
// data/qd/<אריח>.json — לכל תחנה, לכל יום: "% לכל שעה|אוטובוסים ×10 לכל שעה"
const qdt = new Map();
function qdLoad(q) {
  const k = tkey(q[0], q[1]);
  if (!qdt.has(k)) qdt.set(k, fetch(D + 'qd/' + k + '.json').then(r => r.ok ? r.json() : null).catch(() => null).then(j => { qdt.set(k, j); return j; }));
  return Promise.resolve(qdt.get(k));
}
const qdOf = q => { const j = qdt.get(tkey(q[0], q[1])); return j && !(j instanceof Promise) ? j : null; };
const WDN = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'שישי'];
const wdOf = ds => new Date(ds + 'T12:00:00').getDay();
// [% לכל שעה, אוטובוסים ×10 לכל שעה] לפי הבחירה
function qsel(q) {
  const j = S.qd && qdOf(q);
  if (!j || !j.s[q[2]]) return [qarr(q, 5), qarr(q, 6)];
  const idx = j.days.map((d, i) => [d, i]).filter(([d]) => S.qd[0] === 'w' ? wdOf(d) === +S.qd.slice(1) : d === S.qd).map(x => x[1]);
  const sp = [Array(24).fill(0), Array(24).fill(0), Array(24).fill(0)];
  for (const i of idx) {
    const v = j.s[q[2]][i]; if (!v) continue;
    const [a, b] = v.split('|').map(x => x.split(','));
    for (let h = 0; h < 24; h++) if (a[h]) { sp[0][h] += +a[h]; sp[1][h] += +(b[h] || 0); sp[2][h]++; }
  }
  return [sp[0].map((x, h) => sp[2][h] ? Math.round(x / sp[2][h]) : null), sp[1].map((x, h) => sp[2][h] ? Math.round(x / sp[2][h]) : null)];
}
function qdSelect(q) {
  const j = qdOf(q), ds = j ? j.days : [];
  const wds = [...new Set(ds.map(wdOf))].filter(w => w <= 5).sort();
  const o = (v, t) => `<option value="${v}"${S.qd === v ? ' selected' : ''}>${t}</option>`;
  return `<label class="qdl">יום: <select class="qday">${o('', 'ממוצע ימי החול')}` +
    (wds.length ? `<optgroup label="יום בשבוע">${wds.map(w => o('w' + w, w === 5 ? 'שישי' : 'יום ' + WDN[w])).join('')}</optgroup>` : '') +
    (ds.length ? `<optgroup label="תאריך">${ds.slice().reverse().map(d => o(d, (wdOf(d) === 5 ? 'שישי' : 'יום ' + WDN[wdOf(d)]) + ' ' + d.slice(8) + '.' + d.slice(5, 7))).join('')}</optgroup>` : '') +
    `</select></label>`;
}
const qdLbl = () => !S.qd ? '' : S.qd[0] === 'w' ? (+S.qd.slice(1) === 5 ? 'שישי' : 'יום ' + WDN[+S.qd.slice(1)]) : S.qd.slice(8) + '.' + S.qd.slice(5, 7);
function loadPane(q) {
  if (!qdOf(q)) qdLoad(q).then(() => { if (S.spot && S.spot.load === q && S.tool === 'spot') spotPane(); });
  const [pq, avq] = qsel(q), p = pq[S.h], a = avq[S.h] == null ? null : avq[S.h] / 10;
  return `<div class="blk"><h3>${esc(q[3] || 'תחנה')} <span class="mut">· ${q[2]}</span></h3>` +
    qdSelect(q) + (S.qd ? '<div class="mut sm">הבחירה משנה רק את גרף התור. המהירות היא תמיד ממוצע ימי החול.</div>' : '') +
    `<div class="mut sm">באיזה חלק מהזמן עמדו בתחנה 3 אוטובוסים או יותר${S.qd ? ' · ' + qdLbl() : ''}</div>${qchart(pq)}` +
    `<div class="kv"><span>תור בתחנה ב-${fmt(S.h)}</span><b>${p == null ? '—' : p + '% מהזמן'}</b><span>אוטובוסים בממוצע</span><b>${a == null ? '—' : a.toFixed(1)}</b><span>רציפים בתחנה</span><b>${q[4]}</b></div>` +
    `<div class="busy" style="margin-top:8px">${qverdict(q)}</div>` +
    `<button class="btn qmore" style="width:100%;margin-top:10px">כל הפרטים — לפי שעה ⤢</button></div>` +
    `<div class="note">"תור" — 3 אוטובוסים או יותר בתחנה באותה דקה. נספרים רק קווים שעוצרים בתחנה, בכיוון שלה. ${QMETA && QMETA.days ? QMETA.days.length + ' ימי חול אחרונים.' : ''}</div>`;
}
function qchart(v) {
  const W = 300, Ht = 110, P = 18, mx = Math.max(30, ...v.filter(x => x != null));
  const x = h => P + h * (W - P - 4) / 24, y = t => Ht - 16 - t / mx * (Ht - 26);
  let g = `<svg class="chart" viewBox="0 0 ${W} ${Ht}" role="img" aria-label="תור בתחנה לפי שעה">`;
  for (const t of [10, 20, 30, 40, 50, 60].filter(t => t < mx)) g += `<line class="ax" x1="${P}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text x="0" y="${y(t) + 3}">${t}%</text>`;
  g += `<rect x="${x(S.h)}" y="2" width="${(W - P) / 24}" height="${Ht - 18}" fill="#0ea5e9" fill-opacity=".12"/>`;
  v.forEach((t, h) => { if (t) g += `<rect x="${x(h) + 1}" y="${y(t)}" width="${(W - P) / 24 - 2.5}" height="${Ht - 16 - y(t)}" fill="${colQ(t)}"><title>${fmt(h)} · ${t}%</title></rect>`; });
  for (const h of [0, 6, 12, 18, 23]) g += `<text x="${x(h)}" y="${Ht - 3}">${String(h).padStart(2, '0')}</text>`;
  return g + '</svg>';
}
function openLoad() {
  const q = S.spot && S.spot.load; if (!q) return;
  closeLoad();
  const [pq, av] = qsel(q), sq = qarr(q, 7), sf = qarr(q, 8);
  const hs = [...Array(24).keys()].filter(h => pq[h] != null && av[h] != null && (h >= 5 || pq[h]));
  const rows = hs.map(h => {
    const d = sq[h] != null && sf[h] ? Math.round(100 * (sq[h] - sf[h]) / sf[h]) : null;
    return `<tr${h === S.h ? ' class="on"' : ''}><td>${fmt(h)}</td><td class="n">${pq[h]}%</td><td class="n">${(av[h] / 10).toFixed(1)}</td><td class="n">${sf[h] ?? '—'}</td><td class="n">${sq[h] ?? '—'}</td>` +
      `<td class="n">${d == null ? '—' : `<b dir="ltr" class="${d <= -5 ? 'neg' : d >= 5 ? 'pos' : ''}">${d > 0 ? '+' : ''}${d}%</b>`}</td></tr>`;
  }).join('');
  const pairs = (q[10] || []).length ? `<div class="blk"><h3>אילו קווים עומדים כאן יחד</h3><div class="mut sm">שני קווים שעמדו בתחנה באותה דקה — כמה פעמים ביום בממוצע</div>` +
    `<table class="t"><thead><tr><th>קו</th><th>עם קו</th><th>פעמים ביום</th><th>בעיקר ב-</th></tr></thead><tbody>` +
    q[10].map(([a, ta, b, tb, n, h]) => `<tr><td><b>${esc(a)}</b> <span class="mut">${ta ? 'ל' + esc(ta) : ''}</span></td><td><b>${esc(b)}</b> <span class="mut">${tb ? 'ל' + esc(tb) : ''}</span></td><td class="n">${n}</td><td class="n">${fmt(h)}</td></tr>`).join('') +
    '</tbody></table></div>' : '';
  const lines = (q[9] || []).length ? `<div class="blk"><h3>הקווים בתחנה</h3><div class="mut sm">מתוך הזמן שהקו עמד בתחנה — כמה היה בזמן תור</div>` +
    `<table class="t"><thead><tr><th>קו</th><th>לכיוון</th><th>בתור</th></tr></thead><tbody>` +
    q[9].slice().sort((x, y) => y[3] / y[2] - x[3] / x[2]).slice(0, 10).map(([l, t, n, iq]) => `<tr><td><b>${esc(l)}</b></td><td>${esc(t)}</td><td class="n">${Math.round(100 * iq / n)}%</td></tr>`).join('') +
    '</tbody></table></div>' : '';
  $('#mapwrap').insertAdjacentHTML('beforeend', `<div id="qx" role="dialog" aria-label="עומס בתחנה — כל הפרטים">
  <div class="ph"><h2>${esc(q[3] || 'תחנה')} <span class="mut">· ${q[2]} · עומס בתחנה</span></h2><button class="x" id="qx-close" title="סגירה" aria-label="סגירה"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div>
  <div class="blk">${qdSelect(q)}${S.qd ? '<span class="mut sm"> · המהירות והקווים — ממוצע כל ימי החול</span>' : ''}</div>
  <div class="qx2"><div class="blk"><h3>באיזה חלק מהזמן עמדו בתחנה 3+ אוטובוסים${S.qd ? ' · ' + qdLbl() : ''}</h3>${qchart(pq)}</div>
   <div class="blk"><h3>מהירות ב-300 מ' לפני התחנה</h3><div class="mut sm">עמודות — כשיש תור · קו — כשהתחנה פנויה</div>${chart(sq, sf)}</div></div>
  <div class="qx2">${pairs}${lines}</div>
  <div class="blk"><table class="t qt"><thead><tr><th>שעה</th><th>זמן עם תור</th><th>אוטובוסים בממוצע</th><th>מהירות כשהתחנה פנויה</th><th>מהירות כשיש תור</th><th title="המהירות כשיש תור לעומת כשהתחנה פנויה. במינוס — לאט יותר כשיש תור">הפרש</th></tr></thead><tbody>${rows}</tbody></table><div class="mut sm">הפרש במינוס — האוטובוסים לאטיים יותר כשיש תור.</div></div>
  <div class="note">${QMETA && QMETA.days ? QMETA.days.length + ' ימי חול אחרונים.' : ''}</div></div>`);
  $('#qx-close').onclick = closeLoad;
}
function closeLoad() { const x = $('#qx'); if (x) x.remove(); }
$('#spot').addEventListener('click', e => { if (e.target.closest('.qmore')) openLoad(); });
// בחירת יום — בכרטיס ובחלון "כל הפרטים"
document.addEventListener('change', async e => {
  if (!e.target.classList.contains('qday')) return;
  const q = S.spot && S.spot.load; if (!q) return;
  S.qd = e.target.value; await qdLoad(q);
  if (S.tool === 'spot') spotPane();
  if ($('#qx')) openLoad();
});
// ---------- שכבת זיופי GPS ----------
// מקומות שאוטובוס שידר שהוא נמצא בהם בלי שום רחוב של אוטובוסים לידו (שלמה 02.11). data/gps/<תאריך>.json —
// [מפעיל, קו, רכב, שעה, יציאה, רוחב, אורך, רוחב אמיתי, אורך אמיתי, ק"מ]. לפי סוג היום / הימים שנבחרו ולפי השעה
let GQ = null;
// שכבה משלה מעל הקווים והעיגולים — אחרת הלחיצה נתפסה בקו הרחוב שמתחת (שלמה 03.11: "לוחץ על האדומים ולא נפתח")
map.createPane('fake').style.zIndex = 450;
const frend = new Canvas({ pane: 'fake', padding: 0.3, tolerance: TOUCH ? 14 : 8 });
const gdays = new Map(), fakeG = L.layerGroup().addTo(map), fakeSel = L.layerGroup().addTo(map);
let fakeSeq = 0;
async function drawFake() {
  const seq = ++fakeSeq;
  if (!S.lay.gf) { fakeG.clearLayers(); return; }
  if (!GQ) GQ = await fetch(D + 'gpsq.json').then(r => r.json()).catch(() => ({ days: [] }));
  const days = S.d === 'y' ? S.dsel : GQ.days.filter(x => x[1] === S.d).map(x => x[0]);
  const all = (await Promise.all(days.filter(d => GQ.days.some(x => x[0] === d)).map(d => {
    if (!gdays.has(d)) gdays.set(d, fetch(D + 'gps/' + d + '.json').then(r => r.json()).catch(() => []).then(a => { a.forEach(f => f.d = d); gdays.set(d, a); return a; }));
    return gdays.get(d);
  }))).flat();
  if (seq !== fakeSeq) return;
  fakeG.clearLayers();
  // אירוע זיוף [מפעיל, קו, רכב, יציאה, רוחב אמיתי, אורך אמיתי, [[רוחב, אורך, שעה, ק"מ]…]] — כל הנקודות של
  // אותו אוטובוס כמסלול אחד (שלמה 03.11: שורת נקודות נראתה כמו כמה אוטובוסים)
  const hh = String(S.h).padStart(2, '0');
  let n = 0;
  for (const f of all) {
    const pts = f[6] || [];
    if (!pts.length || !pts.some(q => q[2].slice(0, 2) === hh)) continue;
    n++;
    const tip = `<b>מסלול מזויף — אוטובוס אחד</b><br>קו ${esc(f[1])} (${esc(f[0])}) · ${pts[0][2].slice(0, 5)}${pts.length > 1 ? '–' + pts[pts.length - 1][2].slice(0, 5) : ''}${days.length > 1 ? ', ' + dayShort(f.d) : ''}<br><small>לחיצה — איפה האוטובוס היה באמת</small>`;
    if (pts.length > 1) L.polyline(pts.map(q => [q[0], q[1]]), { renderer: frend, color: '#dc2626', weight: TOUCH ? 6 : 4, opacity: .85 }).bindTooltip(tip, { sticky: true }).on('click', () => pickFake(f)).addTo(fakeG);
    L.circleMarker([pts[0][0], pts[0][1]], { renderer: frend, radius: TOUCH ? 9 : 6, weight: 1.5, color: '#7f1d1d', fillColor: '#dc2626', fillOpacity: .9 })
      .bindTooltip(tip, { sticky: true }).on('click', () => pickFake(f)).addTo(fakeG);
  }
  msg(n ? '' : `אין זיופי GPS ב-${fmt(S.h)} בימים שנבחרו`);
}
function pickFake(f) {
  lastPick = Date.now();
  S.spot = { fake: f };
  hiG.clearLayers(); fakeSel.clearLayers();
  const pts = f[6].map(q => [q[0], q[1]]);
  if (pts.length > 1) L.polyline(pts, { color: '#0ea5e9', weight: 8, opacity: .45, interactive: false }).addTo(fakeSel);
  L.circleMarker(pts[0], { radius: 13, color: '#0ea5e9', weight: 3, fill: false, interactive: false }).addTo(fakeSel);
  L.polyline([[f[4], f[5]], pts[0]], { color: '#0f172a', weight: 2, dashArray: '6 6', interactive: false }).addTo(fakeSel);
  L.circleMarker([f[4], f[5]], { radius: 7, color: '#0f172a', weight: 1.5, fillColor: '#15803d', fillOpacity: 1 }).bindTooltip('המיקום האמיתי').addTo(fakeSel);
  tool('spot');
  map.fitBounds(L.latLngBounds([[f[4], f[5]], ...pts]).pad(0.3), { maxZoom: 14 });
}
function fakePane(f) {
  const [ag, ln, veh, dep, , , pts] = f, t0 = pts[0][2].slice(0, 5), t1 = pts[pts.length - 1][2].slice(0, 5);
  const km = Math.max(...pts.map(q => q[3]));
  const mins = Math.round((Date.parse('2000-01-01T' + pts[pts.length - 1][2]) - Date.parse('2000-01-01T' + pts[0][2])) / 60000);
  return `<div class="blk"><h3>מיקום מזויף <span class="mut">· ${dayShort(f.d)}, ${t0}${t1 !== t0 ? '–' + t1 : ''}</span></h3>` +
    `<div class="mut sm">אוטובוס אחד שידר מיקום שהוא לא היה בו${pts.length > 1 ? ` — ${pts.length} שידורים${mins ? ` במשך ${mins} דקות` : ''}, ואז חזר למקום האמיתי` : ', ומיד חזר למקום האמיתי'}</div>` +
    `<div class="kv"><span>קו</span><b>${esc(ln)}</b><span>מפעיל</span><b>${esc(ag)}</b><span>מספר רכב</span><b dir="ltr">${esc(veh)}</b><span>הנסיעה של</span><b>${esc(dep)}</b></div></div>` +
    `<div class="blk"><h3>איפה הוא היה באמת</h3><div class="kv"><span>המרחק מהמיקום האמיתי</span><b>עד ${km} ק"מ</b></div>` +
    `<div class="busy" style="margin-top:8px">אי אפשר לנסוע ככה — השידורים האלה לא נכנסים למהירויות</div></div>` +
    `<div class="note">ירוק במפה — המיקום האמיתי, כחול — המסלול המזויף. <a href="../bus/#v1//gps/">דוח אמינות השידורים ב״כל ידע״ ←</a></div>`;
}
function layersPane() {
  const it = [['sp', 'מהירות האוטובוסים', 'הצבע לאורך הכביש — כמה מהר נוסעים בכל קטע'], ['bn', 'התקבצות בתחנות', 'תחנות שבהן אוטובוסים מגיעים צמודים'], ['ld', 'עומס בתחנות', 'תחנות שבהן עומדים 3 אוטובוסים ומעלה'], ['gf', 'זיופי GPS', 'מיקומים מזויפים, בלי כביש בסביבה']];
  $('#layers').innerHTML = `<div class="blk">${it.map(([k, t, d]) => `<label class="lyr"><input type="checkbox" data-l="${k}"${S.lay[k] ? ' checked' : ''}><span><b>${t}</b><br><small class="mut">${d}</small></span></label>`).join('')}</div>` +
    `<div class="note">מהירות והתקבצות יחד: איפה שהאוטובוס גם איטי וגם מתקבץ — שם נתיב לתחבורה ציבורית יעזור הכי הרבה.</div>`;
}
$('#layers').addEventListener('change', e => {
  const k = e.target.dataset.l; if (!k) return;
  S.lay[k] = e.target.checked ? 1 : 0;
  if (!S.lay.sp) { segG.clearLayers(); shown.clear(); }
  draw(); hash(); if (S.tool === 'legend') legendPane();
});
function tip(r) {
  const a = hours(r, S.d), v = a[S.h];
  let t = `<b>לכיוון ${dirName(r[2])}</b><br>${S.d === 'y' ? ylabel() + ', ' : ''}${fmt(S.h)}: ${v == null ? 'מעט נסיעות' : v + ' קמ"ש'}`;
  if (S.d === 'y') { const m = hours(r, ytype())[S.h]; if (m != null) t += ` · בממוצע ${m}`; }
  else if (v != null && S.m === 'sl') t += ` · ${slowPct(a, S.h)}% לאט יותר מהשעות המהירות`;
  return t + '<br><small>לחיצה — השעות העמוסות והמעבר כולו</small>';
}
function recolor() {
  if (map.getZoom() < MINZ) return drawCities();
  for (const [b, m] of bshown) styleB(b, m);
  for (const [q, m] of qshown) styleQ(q, m);
  drawFake();
  for (const [r, ln] of shown) { const c = color(r); ln.setStyle({ color: c || '#94a3b8', opacity: c ? .95 : .25 }); }
  summary([...shown.keys()]);
}
// מהירויות היישוב לפי סוג היום שנבחר: שישי — עמודה 6 (בקובץ ישן אין אותה: לא מציגים במקום ימי חול)
const cityHours = c => S.d === 'fr' ? (c[6] || Array(24).fill(null)) : c[5];
// שם היישוב באנגלית — קודם השם מ-GTFS: יישוב ששמו הוא גם מילה בממשק ("אזור", "יעד", "אשכול") לא יתורגם כמילה
const cityEn = n => (window.KBI18N && KBI18N.en && KBI18N.name(n)) || n;
function drawCities() {
  cityG.clearLayers();
  if (!S.lay.sp) return;   // שכבת המהירות כבויה (למשל רק זיופי GPS) — בלי עיגולי היישובים (שלמה 03.11)
  for (const c of CITIES) {
    const a = cityHours(c), v = a[S.h], col = S.m === 'sp' ? colSp(v) : colSl(slowPct(a, S.h));
    if (!col) continue;
    const r = Math.max(4, Math.min(16, Math.sqrt((c[1] || c[2] / 30) / 1000) * 1.1));
    L.circleMarker([c[3], c[4]], { renderer: rend, radius: r, color: '#0f172a', weight: 1, fillColor: col, fillOpacity: .85 })
      .bindTooltip(() => `<b>${esc(cityEn(c[0]))}</b><br>${fmt(S.h)}: ${v} קמ"ש` + (c[1] ? `<br>${num(c[1])} תושבים` : ''))
      .on('click', () => map.setView([c[3], c[4]], 14)).addTo(cityG);
  }
}
function msg(t) { $('#s-msg').textContent = t; }

// סיכום מה שבתצוגה — ממוצע לפי זמן, כמו בטבלת היישובים: כל קטע לפי מספר הדגימות בו באותה שעה (כמה זמן
// אוטובוסים היו בו), ולא כל קטע שווה (שלמה 10.11: אלעד — 31 קמ"ש במפה מול 11–15 בטבלה, בגלל קטעים מהירים
// בכביש הראשי). "לפי יום" — משקל הקטע בממוצע החודשי של אותו סוג יום. בלי מספרי דגימות (נתונים ישנים) —
// ממוצע הרמוני (זמן שווה לכל קטע של 100 מ')
function viewAvg(rs, d, h) {
  const cd = d === 'y' ? ytype() : d;
  let n = 0, w = 0, s = 0, sl = 0, hw = 0, hsl = 0, all = true;
  for (const r of rs) {
    const v = hours(r, d)[h];
    if (v == null) continue;
    n++;
    const t = 1 / Math.max(v, 0.5); hw += t; hsl += v < 12 ? t : 0;
    const c = counts(r, cd);
    if (c === undefined) { all = false; continue; }
    const k = c[h] || 5;   // שעה בלי מספר (מעט דגימות בממוצע החודשי) — המשקל הקטן ביותר
    w += k; s += k * v; sl += v < 12 ? k : 0;
  }
  if (!n) return { n: 0 };
  return all ? { n, v: s / w, slow: sl / w } : { n, v: n / hw, slow: hsl / hw };
}
function summary(rs) {
  const el = $('#viewsum');
  if (!rs.length) { el.innerHTML = '<div class="mut">' + (map.getZoom() < MINZ ? 'כל עיגול הוא יישוב. הצבע מראה את ' + (S.m === 'sp' ? 'המהירות' : 'ההאטה') + ', והגודל את מספר התושבים. התקרבו כדי לראות כל רחוב.' : 'אין נתונים בתחום המפה') + '</div>'; return; }
  const { n, v, slow } = viewAvg(rs, S.d, S.h);
  el.innerHTML = `<h3>בתחום המפה, ${fmt(S.h)}</h3><div class="kv"><span>מקטעים עם נתונים</span><b>${num(n)}</b>` +
    `<span>מהירות ממוצעת</span><b>${n ? v.toFixed(1) + ' קמ"ש' : '—'}</b><span>מתחת ל-12 קמ"ש</span><b>${n ? Math.round(100 * slow) + '%' : '—'}</b></div>`;
}

// ---------- מקום נבחר ----------
function pick(r) {
  lastPick = Date.now();
  // הכיוון ההפוך באותו רחוב: רשומה קרובה (עד 110 מ') שכיוונה הפוך (הפרש 135° ומעלה)
  let opp = null, bd = 110;
  for (const q of shown.keys()) {
    if (q === r) continue;
    const dd = Math.abs(((q[2] - r[2] + 540) % 360) - 180);
    if (dd < 135) continue;
    const d = map.distance([r[0], r[1]], [q[0], q[1]]);
    if (d < bd) { bd = d; opp = q; }
  }
  const cor = corridor(r);
  S.spot = { r, opp, cor };
  hiG.clearLayers();
  for (const q of cor.segs) if (q !== r) L.polyline(geom(q), { renderer: rend, weight: 9, color: '#0ea5e9', opacity: .18, interactive: false }).addTo(hiG);
  for (const q of [r, opp].filter(Boolean)) L.polyline(geom(q), { renderer: rend, weight: 11, color: '#0ea5e9', opacity: .35, interactive: false }).addTo(hiG);
  tool('spot');
}

// ---------- המעבר כולו ----------
// קטע אחד הוא 100 מ'. כדי לראות את התמונה המלאה (למשל: מהר על הגשר, ותקוע ברמזור מיד אחריו) — ממשיכים
// לאורך הרחוב באותו כיוון: הקטע הבא מתחיל איפה שהקודם נגמר (עד 30 מ') וכיוונו דומה. עד ~1 ק"מ לכל צד.
const segLen = q => { const g = geom(q); let d = 0; for (let i = 1; i < g.length; i++) d += map.distance(g[i - 1], g[i]); return d; };
const brg = (a, b) => (Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI + 360) % 360;
const adiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
function loaded() { const out = []; for (const v of tiles.values()) if (Array.isArray(v)) for (const r of v) out.push(r); return out; }
function corridor(r) {
  const all = loaded().filter(q => q[7] && map.distance([r[0], r[1]], [q[0], q[1]]) < 1500);
  if (!r[7]) return { segs: [r] };
  const endB = q => { const g = geom(q); return brg(g[g.length - 2], g[g.length - 1]); };
  const startB = q => { const g = geom(q); return brg(g[0], g[1]); };
  const step = (cur, fwd) => {
    const g = geom(cur), p = fwd ? g[g.length - 1] : g[0], b = fwd ? endB(cur) : startB(cur);
    let best = null, bd = 30;
    for (const q of all) {
      if (q === cur) continue;
      const h = geom(q), e = fwd ? h[0] : h[h.length - 1];
      if (adiff(fwd ? startB(q) : endB(q), b) > 50) continue;
      const d = map.distance(p, e);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  };
  const segs = [r], seen = new Set([r]);
  for (const fwd of [true, false]) {
    let cur = r, len = 0;
    while (len < 1000) {
      const q = step(cur, fwd);
      if (!q || seen.has(q)) break;
      seen.add(q); fwd ? segs.push(q) : segs.unshift(q); len += segLen(q); cur = q;
    }
  }
  return { segs };
}
// מהירות המעבר כולו בכל שעה: האורך הכולל חלקי סכום הזמנים בכל קטע. רק כשיש נתונים ל-80% מהאורך לפחות
function corSpeeds(segs, d) {
  const L = segs.map(segLen), tot = L.reduce((a, b) => a + b, 0);
  return Array.from({ length: 24 }, (_, h) => {
    let len = 0, t = 0;
    segs.forEach((q, i) => { const v = hours(q, d)[h]; if (v) { len += L[i]; t += L[i] / (v / 3.6); } });
    return len >= 0.8 * tot && t ? Math.round(len / t * 3.6 * 10) / 10 : null;
  });
}
function chart(a, b) {      // עמודות לכל שעה; b — הכיוון ההפוך (קו)
  const W = 300, H = 120, P = 18, mx = Math.max(30, ...a.filter(x => x != null), ...(b || []).filter(x => x != null));
  const x = h => P + h * (W - P - 4) / 24, y = v => H - 16 - v / mx * (H - 26);
  let g = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="מהירות לפי שעה">`;
  for (const t of [10, 20, 30, 40, 50].filter(t => t < mx)) g += `<line class="ax" x1="${P}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text x="0" y="${y(t) + 3}">${t}</text>`;
  a.forEach((v, h) => { if (v != null) g += `<rect x="${x(h) + 1}" y="${y(v)}" width="${(W - P) / 24 - 2.5}" height="${H - 16 - y(v)}" fill="${colSp(v)}"><title>${fmt(h)} · ${v} קמ"ש</title></rect>`; });
  if (b) { const pts = b.map((v, h) => v == null ? null : `${x(h) + (W - P) / 48},${y(v)}`); let seg = []; pts.forEach(p => { if (p) seg.push(p); else { if (seg.length > 1) g += `<polyline class="cur" points="${seg.join(' ')}"/>`; seg = []; } }); if (seg.length > 1) g += `<polyline class="cur" points="${seg.join(' ')}"/>`; }
  g += `<rect x="${x(S.h)}" y="2" width="${(W - P) / 24}" height="${H - 18}" fill="none" stroke="#0ea5e9" stroke-width="1.5"/>`;
  for (const h of [0, 6, 12, 18, 23]) g += `<text x="${x(h)}" y="${H - 3}">${String(h).padStart(2, '0')}</text>`;
  return g + '</svg>';
}
// השעות העמוסות: שעות ביום (06:00–22:00) שבהן נוסעים לפחות 25% לאט יותר מהמהירות בלי עומס, כטווחים.
// רק כשיש נתונים לרוב שעות היום — אחרת אי אפשר לדעת
function busyHours(a) {
  const day = [];
  for (let h = 6; h <= 22; h++) if (a[h] != null) day.push(h);
  if (day.length < 10) return '<span class="mut">אין כאן מספיק נסיעות כדי לדעת מה השעות העמוסות</span>';
  const b = best(a), hs = day.filter(h => a[h] <= b * 0.75);
  if (!hs.length) return '<b>אין כאן שעה עמוסה במיוחד</b> — המהירות כמעט זהה כל היום';
  const rg = [];
  for (const h of hs) { const l = rg[rg.length - 1]; if (l && h === l[1] + 1) l[1] = h; else rg.push([h, h]); }
  return '<b>השעות העמוסות:</b> ' + rg.map(([x, y]) => `<bdi>${fmt(x)}–${fmt(y + 1)}</bdi>`).join(' · ');
}
// אתמול מול הממוצע החודשי: שעות שבהן נסעו לפחות 40% לאט יותר (ו-5 קמ"ש לפחות) — יום חריג
function odd(y, m) {
  const hs = [];
  for (let h = 5; h <= 23; h++) if (y[h] != null && m[h] && y[h] <= m[h] * 0.6 && m[h] - y[h] >= 5) hs.push(h);
  if (y.filter(v => v != null).length < 4) return `<span class="mut">${ylabel()}: מעט נסיעות כאן — אי אפשר לדעת</span>`;
  if (!hs.length) return `<b>${ylabel()}: יום רגיל</b> — בלי איטיות חריגה לעומת הממוצע`;
  return `<b>${ylabel()}: איטי מהרגיל</b> ` + hs.map(h => `<bdi>${fmt(h)} — ${y[h]} במקום ${m[h]}</bdi>`).join(' · ');
}
// המעבר כולו: מהירות וזמן לכל הקטעים הרצופים ברחוב, ופס צבעוני של הקטעים — מהקטע הראשון לאחרון
function corBlock(cor, r) {
  if (!cor || cor.segs.length < 3) return '';
  const segs = cor.segs, L = segs.map(segLen), tot = L.reduce((a, b) => a + b, 0), sp = corSpeeds(segs, S.d), v = sp[S.h];
  const strip = segs.map((q, i) => { const x = hours(q, S.d)[S.h]; return `<i style="flex:${L[i].toFixed(0)};background:${colSp(x) || '#cbd5e1'}"${q === r ? ' class="me"' : ''} title="${x == null ? 'מעט נסיעות' : x + ' קמ"ש'}"></i>`; }).join('');
  const day = sp.map((x, h) => [x, h]).filter(x => x[0] != null && x[1] >= 6 && x[1] <= 21).sort((a, b) => a[0] - b[0]);
  return `<div class="blk cor"><h3>המעבר כולו ברחוב לכיוון ${dirName(r[2])} — ${(tot / 1000).toFixed(1)} ק"מ</h3>` +
    `<div class="strip" dir="ltr">${strip}</div><div class="mut sm">כל פס הוא קטע; המסומן — הקטע שנבחר. משמאל לימין בכיוון הנסיעה.</div>` +
    `<div class="kv"><span>${fmt(S.h)}</span><b>${v == null ? 'מעט נתונים' : `${v} קמ"ש · ${Math.max(1, Math.round(tot / (v / 3.6) / 60))} דק'`}</b>` +
    (day.length ? `<span>הכי איטי ביום</span><b>${fmt(day[0][1])} · ${day[0][0]} קמ"ש · ${Math.round(tot / (day[0][0] / 3.6) / 60)} דק'</b>` : '') + `</div></div>`;
}
const dayName = ds => { const [y, m, d] = ds.split('-'); return `${'ראשון שני שלישי רביעי חמישי שישי שבת'.split(' ')[new Date(ds + 'T12:00').getDay()]} ${+d}.${+m}`; };
const dayShort = ds => { const [y, m, d] = ds.split('-'); return `${'אבגדהוש'[new Date(ds + 'T12:00').getDay()]}׳ ${+d}.${+m}`; };
const ylabel = () => S.dsel.length === 1 ? dayName(S.dsel[0]) : `${S.dsel.length} הימים שנבחרו`;
// "לפי יום": לוח שנה כמו במדד הדיוק — הימים שיש להם נתונים לחיצים; אפשר לסמן כמה ימים (ממוצע שלהם)
const HEM = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
let calYM = null;
function dayPicker() {
  const el = $('#dpick');
  if (S.d !== 'y' || !DD().length) { el.hidden = true; return; }
  el.hidden = false;
  const have = new Map(DD().map(([d, t]) => [d, t]));
  if (!calYM) { const d = S.dsel[0] || DD()[0][0]; calYM = [+d.slice(0, 4), +d.slice(5, 7) - 1]; }
  const [y, m] = calYM, nDays = new Date(y, m + 1, 0).getDate(), start = new Date(y, m, 1).getDay(), mm = String(m + 1).padStart(2, '0');
  const cells = [];
  for (let i = 0; i < start; i++) cells.push('<span></span>');
  for (let day = 1; day <= nDays; day++) {
    const iso = `${y}-${mm}-${String(day).padStart(2, '0')}`;
    cells.push(have.has(iso) ? `<button class="cd${S.dsel.includes(iso) ? ' on' : ''}" data-dd="${iso}" title="${dayName(iso)}">${day}</button>` : `<span class="cd off">${day}</span>`);
  }
  const all = DD().map(x => x[0]).sort(), canPrev = all[0] < `${y}-${mm}-01`, canNext = all[all.length - 1] > `${y}-${mm}-${nDays}`;
  // טווח תאריכים (שלמה 31.12): כל הימים שיש עליהם נתונים בין שני התאריכים, עד RANGE_MAX ימים
  const sd = S.dsel.slice().sort();
  el.innerHTML = `<button class="cd wk" id="lastwk" style="width:100%;margin-bottom:6px">השבוע האחרון (7 ימים)</button>` +
    `<div class="rngf"><label>מ־<input type="date" id="rgA" min="${all[0]}" max="${all[all.length - 1]}" value="${sd[0] || ''}"></label>` +
    `<label>עד <input type="date" id="rgB" min="${all[0]}" max="${all[all.length - 1]}" value="${sd[sd.length - 1] || ''}"></label></div>` +
    `<div class="calhead"><button class="cnav" data-nav="-1" title="חודש קודם" ${canPrev ? '' : 'disabled'}>‹</button><b>${HEM[m]} ${y}</b><button class="cnav" data-nav="1" title="חודש הבא" ${canNext ? '' : 'disabled'}>›</button></div>` +
    `<div class="calgrid">${['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'].map(w => `<i>${w}׳</i>`).join('')}${cells.join('')}</div>` +
    `<div class="mut sm">${S.dsel.length === 1 ? dayName(S.dsel[0]) : `${S.dsel.length} ימים — מוצג הממוצע שלהם`}. אפשר לסמן כמה ימים. אפור: אין נתונים (שבת, או לפני ${dayShort(all[0])}).</div>`;
}
function spotPane() {
  const el = $('#spot');
  if (S.spot && S.spot.stop) { el.innerHTML = stopPane(S.spot.stop); return; }
  if (S.spot && S.spot.load) { el.innerHTML = loadPane(S.spot.load); return; }
  if (S.spot && S.spot.fake) { el.innerHTML = fakePane(S.spot.fake); return; }
  if (!S.spot) { el.innerHTML = '<div class="note">לחצו על קו במפה (בזום קרוב) כדי לראות את המהירות שם בכל שעות היום.</div>'; return; }
  const { r, opp, cor } = S.spot, yd = S.d === 'y';
  const one = (q, other) => {
    const a = hours(q, S.d), sl = a.map((v, h) => [v, h]).filter(x => x[0] != null && x[0] > 0).sort((p, q2) => p[0] - q2[0]);   // 0 קמ"ש = בלי נתון אמיתי, לא "השעה האיטית"
    const worst = sl[0], top = best(hours(q, baseD())), busy = yd ? odd(a, hours(q, ytype())) : busyHours(a);
    return `<div class="blk"><div class="dirh"><span class="arr" style="transform:rotate(${q[2]}deg)">↑</span><h3>לכיוון ${dirName(q[2])}</h3></div>` +
      chart(a, yd ? hours(q, ytype()) : other ? hours(other, S.d) : null) +
      `<div class="busy">${busy}</div>` +
      `<div class="kv"><span>${fmt(S.h)}</span><b>${a[S.h] == null ? '—' : a[S.h] + ' קמ"ש'}</b>` +
      (worst ? `<span>השעה האיטית ביותר</span><b>${fmt(worst[1])} · ${worst[0]} קמ"ש</b>` : '') +
      (top ? `<span title="ממוצע 3 השעות המהירות בין 06:00 ל-21:00">מהירות רגילה ביום</span><b>${top} קמ"ש</b>` : '') +
      `<span>מדידות (28 יום)</span><b>${num(q[3])}</b></div></div>`;
  };
  el.innerHTML = corBlock(cor, r) + one(r, opp) + (opp ? one(opp, r) : '') +
    `<div class="note">${yd ? `העמודות — ${ylabel()}; הקו הדק — הממוצע החודשי.` : opp ? 'הקו הדק בכל גרף הוא הכיוון השני.' : 'אין כאן מספיק נתונים לכיוון השני.'} המהירות כוללת עצירות בתחנות וברמזורים.` +
    ` <a href="https://www.google.com/maps?q=${r[0]},${r[1]}" target="_blank" rel="noopener">במפות Google</a></div>`;
}

// ---------- יישובים ----------
const GRPS = [['all', 'הכל'], ['200', 'מעל 200 אלף'], ['100', '100–200 אלף'], ['50', '50–100 אלף'], ['20', '20–50 אלף'], ['0', 'עד 20 אלף']];
const inGrp = (p, g) => g === 'all' || (p != null && (g === '200' ? p >= 2e5 : g === '100' ? p >= 1e5 && p < 2e5 : g === '50' ? p >= 5e4 && p < 1e5 : g === '20' ? p >= 2e4 && p < 5e4 : p < 2e4));
function cityRows() {
  return CITIES.filter(c => inGrp(c[1], S.cgrp)).map(c => {
    const a = cityHours(c), top = best(a), day = a.map((v, h) => [v, h]).filter(x => x[0] != null && x[1] >= 6 && x[1] <= 20).sort((p, q) => p[0] - q[0]);
    const w = day[0];
    return { c, name: c[0], pop: c[1], now: a[S.h], worstH: w ? w[1] : null, worst: w ? w[0] : null, top,
      slow: w && top ? Math.round(100 * (1 - w[0] / top)) : null, nowSlow: slowPct(a, S.h) };
  });
}
function citiesPane() {
  const rows = cityRows();
  // יישוב — א'–ב'; שעה ושעה עמוסה — האיטי קודם; תושבים והאטה — הגדול קודם
  const k = S.csort, nn = v => v ?? -1, dr = S.cdir;
  rows.sort(k === 'name' ? (p, q) => dr * cityEn(p.name).localeCompare(cityEn(q.name), window.KBI18N && KBI18N.en ? 'en' : 'he')
    : k === 'now' || k === 'worstH' ? (p, q) => dr * ((p[k] ?? 999) - (q[k] ?? 999)) : (p, q) => dr * (nn(q[k]) - nn(p[k])));
  // כל עמודה ממיינת (שלמה 03.11: לא היה ברור שאפשר) — ⇅ בכל כותרת, לחיצה שנייה הופכת את הסדר
  // העיר שלי (my-place.js) — השורה הראשונה אחרי כל מיון, אם היא בקבוצת הגודל שנבחרה
  const mc = window.KBMyCity ? KBMyCity('bus-speed') : '', mi = rows.findIndex(r => r.name === mc);
  if (mi > 0) rows.unshift(rows.splice(mi, 1)[0]);
  const th = (key, t, tip) => `<th data-k="${key}" class="${S.csort === key ? 's' : ''}" title="${tip ? tip + ' · ' : ''}מיון לפי ${t}" style="cursor:pointer;white-space:nowrap">${t} <span class="sa">${S.csort === key ? (dr > 0 ? '▾' : '▴') : '⇅'}</span></th>`;
  $('#cities').innerHTML = `<div class="blk"><div class="chips" id="cgrp"><span class="mut sm" style="align-self:center">תושבים:</span>${GRPS.map(([v, t]) => `<button data-v="${v}" class="${S.cgrp === v ? 'on' : ''}">${t}</button>`).join('')}</div>` +
    `<div class="mut">השוואה בין יישובים בגודל דומה, בימים א׳–ה׳. לחיצה על כותרת ממיינת.</div>` +
    `<div class="mut">מספר התושבים: רשות האוכלוסין וההגירה, <a href="https://data.gov.il/" target="_blank" rel="noopener">data.gov.il</a></div></div>` +
    `<div class="tw"><table class="t"><thead><tr>${th('name', 'יישוב')}${th('pop', 'תושבים')}${th('now', fmt(S.h), 'מהירות בשעה שנבחרה')}${th('slow', 'האטה', 'כמה לאט יותר בשעת השיא')}${th('worstH', 'שעת שיא', 'השעה האיטית ביותר בין 06:00 ל-20:00')}</tr></thead><tbody>` +
    rows.map(r => `<tr data-c="${esc(r.name)}"><td><a href="${cityHref(r.name)}" style="color:inherit;text-decoration:none;display:block">${esc(cityEn(r.name))}${r.name === mc ? KBMyCityTag() : ''}</a></td><td class="n">${r.pop ? num(r.pop) : '—'}</td>` +
      `<td class="n"><span class="sw" style="background:${colSp(r.now) || 'transparent'}"></span>${r.now ?? '—'}</td>` +
      `<td class="n">${r.slow == null ? '—' : r.slow + '%'}</td><td class="n">${r.worstH == null ? '—' : fmt(r.worstH)}</td></tr>`).join('') +
    `</tbody></table></div><div class="note">"האטה": כמה לאט יותר בשעת השיא, לעומת השעות המהירות של היום (06:00–21:00). "שעת שיא": השעה האיטית ביותר בין 06:00 ל-20:00.</div>`;
}
$('#cities').addEventListener('click', e => {
  const b = e.target.closest('#cgrp button'); if (b) { S.cgrp = b.dataset.v; citiesPane(); return; }
  const th = e.target.closest('th[data-k]'); if (th) { if (S.csort === th.dataset.k) S.cdir = -S.cdir; else { S.csort = th.dataset.k; S.cdir = 1; } citiesPane(); return; }
  const tr = e.target.closest('tr[data-c]'); if (!tr) return;
  // לחיצה עם Ctrl/Cmd/Shift על שם היישוב — פתיחה בלשונית חדשה (הקישור עצמו)
  if (e.target.closest('a[href]') && !plainClick(e)) return;
  e.preventDefault(); goCity(tr.dataset.c);
});
function goCity(n) { const c = CITIES.find(x => x[0] === n); if (c) map.setView([c[3], c[4]], 14); }
// קישור ליישוב — אותה כתובת שהדף כותב, עם מרכז המפה על היישוב (נפתח גם בלשונית חדשה)
function cityHref(n) { const c = CITIES.find(x => x[0] === n); return c ? hashFor(c[3], c[4], 14) : '#'; }
function plainClick(e) { return !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0); }

// ---------- מקרא, מידע, אקסל ----------
function legendPane() {
  const it = S.m === 'sp' ? SP.map((x, i) => [x[1], i === 0 ? `עד ${x[0]} קמ"ש` : x[0] === 999 ? `מעל ${SP[i - 1][0]} קמ"ש` : `${SP[i - 1][0]}–${x[0]} קמ"ש`])
    : SL.map((x, i) => [x[1], i === 0 ? `עד ${x[0]}% לאט יותר` : x[0] === 999 ? `מעל ${SL[i - 1][0]}%` : `${SL[i - 1][0]}–${x[0]}%`]);
  $('#legend').innerHTML = (map.getZoom() < MINZ ? `<div class="blk mut sm">כל עיגול הוא יישוב. הצבע מראה את ${S.m === 'sp' ? 'המהירות' : 'ההאטה'}, והגודל את מספר התושבים.</div>` : '') + `<div class="blk"><h3>${S.m === 'sp' ? 'מהירות ממוצעת' : S.d === 'y' ? `${ylabel()}: כמה לאט יותר מהממוצע החודשי באותה שעה` : 'האטה — כמה לאט יותר מהשעות המהירות של היום (06:00–21:00) באותו מקום'}</h3><div class="lg">` +
    it.map(([c, t]) => `<div><i style="background:${c}"></i>${t}</div>`).join('') + `<div><i style="background:#94a3b8;opacity:.4"></i>מעט נסיעות בשעה הזו</div></div></div>` +
    (S.lay.bn ? `<div class="blk"><h3>התקבצות בתחנה — אוטובוסים שהגיעו צמודים</h3><div class="lg">` +
      BN.map((x, i) => `<div><b class="dot" style="background:${x[1]}"></b>${i === 0 ? `פחות מ-${x[0]}%` : x[0] === 999 ? `${BN[i - 1][0]}% ומעלה` : `${BN[i - 1][0]}–${x[0]}%`}</div>`).join('') +
      `<div><b class="dot" style="background:#cbd5e1"></b>מעט נסיעות בשעה הזו</div></div></div>` : '') +
    (S.lay.ld ? `<div class="blk"><h3>עומס בתחנה — חלק מהזמן שעמדו בה 3 אוטובוסים או יותר</h3><div class="lg">` +
      QL.map((x, i) => `<div><b class="dot" style="background:${x[1]}"></b>${i === 0 ? `פחות מ-${x[0]}%` : x[0] === 999 ? `${QL[i - 1][0]}% ומעלה` : `${QL[i - 1][0]}–${x[0]}%`}</div>`).join('') +
      `<div><b class="dot" style="background:#cbd5e1"></b>כמעט בלי אוטובוסים בשעה הזו</div><div class="mut sm">עיגול גדול יותר — יותר אוטובוסים בתחנה בממוצע</div></div></div>` : '') +
    (S.lay.gf ? `<div class="blk"><h3>זיופי GPS</h3><div class="lg"><div><b class="dot" style="background:#dc2626"></b>מיקום מזויף בשעה שנבחרה — לחיצה מראה איפה האוטובוס היה באמת</div></div></div>` : '');
}
function aboutPane() {
  const d = META && META.days, n = d ? (d.wd || []).length : 0, f = d ? (d.fr || []).length : 0;
  $('#about').innerHTML = `<div class="note"><p><b>מהירות האוטובוסים בכל קטע רחוב, כולל עצירות בתחנות וברמזורים.</b></p>` +
    `<p class="sm">כל דקה משדר כל אוטובוס בנסיעה את המיקום והמהירות שלו. דאטאבוס של הסדנא לידע ציבורי שומר את השידורים, ומהם מחושבת המהירות הממוצעת בכל קטע, בכל כיוון ובכל שעה. זו לא מהירות הרכבים הפרטיים. ככל שהמספר נמוך יותר, האוטובוס נתקע שם יותר.</p>` +
    `<p>התקופה: ${n} ימי חול${f ? ` ו-${f} ימי שישי` : ''} מ-28 הימים האחרונים. חגים וימים חריגים לא נספרים. מתעדכן כל לילה.</p>` +
    `<p>שעה עם פחות מ-5 דגימות במקום מסוים לא מוצגת.</p>` +
    `<p>מספר התושבים בכל יישוב (להשוואת היישובים): רשות האוכלוסין וההגירה, דרך <a href="https://data.gov.il/" target="_blank" rel="noopener">data.gov.il</a>.</p></div>`;
}
function excelPane() {
  const inp = 'width:100%;margin:4px 0 8px;padding:8px;border:1px solid var(--line);border-radius:4px;background:var(--panel);color:var(--ink)';
  const hsel = (id, v) => `<select id="${id}" style="${inp};width:auto">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === v ? ' selected' : ''}>${fmt(h)}</option>`).join('')}</select>`;
  $('#excel').innerHTML = `<div class="blk"><h3>הורדת סיכום לאקסל</h3><div class="mut">קובץ עם שלושה גיליונות: היישובים לפי שעה, כל הקטעים שבתחום המפה כרגע, והמקום שנבחר.${S.d === 'y' ? ' <span>לפי הימים שנבחרו בלוח, וכשנבחרו כמה ימים — גם גיליון עם כל יום בנפרד.</span>' : ''}</div>` +
    `<button class="btn" id="xl">הורדה (xlsx)</button></div>` +
    `<div class="blk"><h3>רחובות ביישוב</h3><div class="mut">כל הקטעים שיש בהם מספיק נתונים (לפחות 6 שעות ביום): רחוב, כיוון, המהירות בכל שעה בא׳–ה׳ ובשישי, וממוצע.${S.d === 'y' ? ' <span>גם הממוצע של הימים שנבחרו בלוח.</span>' : ''}</div>` +
    // שלמה 03.11: אפשר להקליד את היישוב והרחוב, ולבחור שעות
    `<label class="mut sm">יישוב</label><input id="xlc" list="xlc-l" placeholder="להקליד או לבחור" style="${inp}"><datalist id="xlc-l">${CITIES.map(c => c[0]).sort((a, b) => a.localeCompare(b, 'he')).map(n => `<option value="${esc(n)}">`).join('')}</datalist>` +
    `<label class="mut sm">רחוב (לא חובה — ריק = כל הרחובות)</label><input id="xls" list="xls-l" placeholder="להקליד או לבחור" style="${inp}"><datalist id="xls-l"></datalist>` +
    `<label class="mut sm">שעות</label><div style="display:flex;gap:8px;align-items:center">מ-${hsel('xlh0', xlH('xlh0', 0))} עד ${hsel('xlh1', xlH('xlh1', 23))}</div>` +
    `<button class="btn" id="xlcb" style="margin-top:6px">הורדה (xlsx)</button></div>`;
  $('#xl').onclick = excel;
  $('#xlcb').onclick = excelCity;
  $('#xlc').onchange = async () => {   // רשימת הרחובות של היישוב שנבחר
    const ci = CITIES.findIndex(c => c[0] === $('#xlc').value.trim()); $('#xls-l').innerHTML = '';
    if (ci < 0) return;
    const x = await xlCity(ci).catch(() => null);
    if (x) $('#xls-l').innerHTML = x.n.filter(Boolean).sort((a, b) => a.localeCompare(b, 'he')).map(n => `<option value="${esc(n)}">`).join('');
  };
}
const xlCache = new Map();
const xlCity = ci => { if (!xlCache.has(ci)) xlCache.set(ci, fetch(D + 'xl/' + ci + '.json').then(r => { if (!r.ok) throw new Error('אין נתונים ליישוב'); return r.json(); })); return xlCache.get(ci); };
// רחובות ביישוב (שלמה 01.11): data/xl/<מספר היישוב>.json — אילו רשומות בכל אריח שייכות ליישוב, ושם הרחוב
async function excelCity() {
  const b = $('#xlcb'), name = $('#xlc').value.trim(), ci = CITIES.findIndex(c => c[0] === name);
  if (ci < 0) { alert(name ? `לא מצאתי את היישוב "${name}" — בחרו מהרשימה` : 'בחרו יישוב'); return; }
  const street = $('#xls').value.trim();
  let h0 = +$('#xlh0').value, h1 = +$('#xlh1').value; if (h1 < h0) [h0, h1] = [h1, h0];
  const hs = Array.from({ length: h1 - h0 + 1 }, (_, i) => h0 + i);
  b.disabled = true; b.textContent = 'מכין…';
  try {
    if (!window.XLSX) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
    const x = await xlCity(ci), rows = [];
    // "לפי יום" (שלמה 31.12): גם הימים שנבחרו (הממוצע שלהם), בעמודות נוספות
    const yd = S.d === 'y' && S.dsel.length > 0;
    if (yd) await loadDays(Object.keys(x.t));
    const avg = a => { const v = a.filter(v => v != null); return v.length ? Math.round(v.reduce((p, q) => p + q, 0) / v.length) : ''; };
    for (const [k, lst] of Object.entries(x.t)) {
      const recs = await loadTile(k);
      for (const [i, j] of lst) {
        const r = recs[i]; if (!r) continue;
        const nm = j >= 0 ? x.n[j] : '';
        if (street && !nm.includes(street)) continue;
        const wd = hours(r, 'wd'), fr = hours(r, 'fr');
        if (wd.filter(v => v != null).length < 6) continue;
        const w = hs.map(h => wd[h]), f = hs.map(h => fr[h]), y = yd ? hs.map(h => dayHours(r)[h]) : [];
        rows.push([nm, dirName(r[2]), ...w.map(v => v ?? ''), ...f.map(v => v ?? ''), avg(w), avg(f), ...(yd ? [...y.map(v => v ?? ''), avg(y)] : [])]);
      }
    }
    if (!rows.length) throw new Error(street ? `אין קטעים ברחוב "${street}" ב${name}` : 'אין נתונים ליישוב');
    rows.sort((p, q) => String(p[0]).localeCompare(String(q[0]), 'he') || String(p[1]).localeCompare(String(q[1]), 'he'));
    const wb = XLSX.utils.book_new();
    const yl = yd ? ylabelX() : '';
    const ws = XLSX.utils.aoa_to_sheet([['רחוב', 'כיוון', ...hs.map(h => fmt(h) + ' א׳–ה׳'), ...hs.map(h => fmt(h) + ' שישי'), 'ממוצע א׳–ה׳ (קמ"ש)', 'ממוצע שישי (קמ"ש)',
      ...(yd ? [...hs.map(h => fmt(h) + ' ' + yl), 'ממוצע ' + yl + ' (קמ"ש)'] : [])], ...rows]);
    ws['!cols'] = [{ wch: 22 }, { wch: 10 }];
    ws['!views'] = [{ RTL: true }];
    XLSX.utils.book_append_sheet(wb, ws, 'קטעים');
    XLSX.writeFile(wb, `מהירות-האוטובוסים-${name}${street ? '-' + street : ''}.xlsx`);
  } catch (e) { alert('ההורדה נכשלה: ' + e.message); }
  b.disabled = false; b.textContent = 'הורדה (xlsx)';
}
// הימים שנבחרו, לכותרת באקסל: "29.12" או "1.12–29.12, 20 ימים"
function ylabelX() {
  const ds = S.dsel.slice().sort(), f = d => +d.slice(8) + '.' + +d.slice(5, 7);
  return ds.length === 1 ? f(ds[0]) : `${f(ds[0])}–${f(ds[ds.length - 1])}, ${ds.length} ימים`;
}
function loadScript(u) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
async function excel() {
  const b = $('#xl'); b.disabled = true; b.textContent = 'מכין…';
  try {
    if (!window.XLSX) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
    const H = Array.from({ length: 24 }, (_, h) => fmt(h));
    if (S.d === 'y') await loadDays([...tiles.keys()]);   // כל הימים שנבחרו — גם אם המפה עוד לא סיימה לטעון אותם
    const wb = XLSX.utils.book_new();
    const add = (name, rows) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!views'] = [{ RTL: true }]; XLSX.utils.book_append_sheet(wb, ws, name); return ws; };
    const wc = add('יישובים', [['יישוב', 'תושבים', 'האטה (%)', 'שעת שיא', 'מהירות בשעת השיא', 'בלי עומס (קמ"ש)', ...H],
      ...cityRows().map(r => [r.name, r.pop ?? '', r.slow ?? '', r.worstH == null ? '' : fmt(r.worstH), r.worst ?? '', r.top ?? '', ...cityHours(r.c).map(v => v ?? '')])]);
    // מספר התושבים עם פסיק אלפים (1,118,430) ועמודות רחבות מספיק — אחרת מספר של מיליון נחתך בטלפון
    for (const k in wc) if (/^B\d+$/.test(k) && k !== 'B1' && typeof wc[k].v === 'number') wc[k].z = '#,##0';
    wc['!cols'] = [{ wch: 18 }, { wch: 12 }, { wch: 9 }, { wch: 9 }, { wch: 14 }, { wch: 14 }];
    const dl = S.d === 'y' ? ylabelX() : S.d === 'fr' ? 'שישי' : 'א׳–ה׳';
    add('קטעים במפה', [['רוחב', 'אורך', 'כיוון', 'דגימות', ...H.map(h => `${h} (${dl})`)],
      ...[...shown.keys()].map(r => [r[0], r[1], dirName(r[2]), r[3], ...hours(r, S.d).map(v => v ?? '')])]);
    if (S.spot) add('מקום נבחר', [['כיוון', 'סוג יום', ...H], ...[S.spot.r, S.spot.opp].filter(Boolean).flatMap(r =>
      [['wd', 'א׳–ה׳'], ['fr', 'שישי'], ...(S.d === 'y' ? [['y', ylabelX()]] : [])].map(([d, t]) => [dirName(r[2]), t, ...hours(r, d).map(v => v ?? '')]))]);
    // "לפי יום" עם כמה ימים: גם כל יום בנפרד, לכל קטע במפה
    if (S.d === 'y' && S.dsel.length > 1) {
      const ds = S.dsel.slice().sort();
      add('כל יום בנפרד', [['רוחב', 'אורך', 'כיוון', 'תאריך', ...H], ...[...shown.keys()].flatMap(r => ds.map(d => {
        const a = ((r._dd || {})[d] || '').split(',');
        return [r[0], r[1], dirName(r[2]), dayShort(d), ...H.map((_, h) => a[h] ? +a[h] : '')];
      }))]);
    }
    XLSX.writeFile(wb, 'מהירות-האוטובוסים.xlsx');
  } catch (e) { alert('ההורדה נכשלה: ' + e.message); }
  b.disabled = false; b.textContent = 'הורדה (xlsx)';
}

// ---------- ממשק ----------
const TITLES = { layers: 'שכבות', map: 'מהירות לפי שעה', spot: 'המקום שנבחר', cities: 'השוואת יישובים', legend: 'מקרא', excel: 'אקסל', about: 'על הנתונים' };
function tool(t) {
  if (S.tool === t && !$('#main').classList.contains('nopane') && t !== 'spot') { $('#main').classList.add('nopane'); $$('.tool').forEach(b => b.classList.remove('on')); setTimeout(() => map.invalidateSize(), 50); return; }
  S.tool = t; $('#main').classList.remove('nopane'); $('#main').classList.toggle('wide', t === 'cities');
  $$('.tool').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  $$('[data-pane]').forEach(s => s.hidden = s.dataset.pane !== t);
  $('#pane-title').textContent = TITLES[t];
  ({ spot: spotPane, layers: layersPane, cities: citiesPane, legend: legendPane, about: aboutPane, excel: excelPane })[t]?.();
  setTimeout(() => map.invalidateSize(), 50);
}
$$('.tool').forEach(b => b.onclick = () => tool(b.dataset.tool));
$('#pane-close').onclick = () => { $('#main').classList.add('nopane'); $$('.tool').forEach(b => b.classList.remove('on')); setTimeout(() => map.invalidateSize(), 50); };
function refresh() {
  $('#hlbl').textContent = fmt(S.h); $('#hour').value = S.h;
  $$('#dtype button').forEach(b => b.classList.toggle('on', b.dataset.v === S.d));
  dayPicker();
  $$('#mode button').forEach(b => b.classList.toggle('on', b.dataset.v === S.m));
  // ההסבר גלוי גם בטלפון (שם אין title) — ביקורת הסברים 26.11
  $('#ctlhint').textContent = (S.d === 'y' ? 'הימים שבחרתם מול הממוצע החודשי.' : S.d === 'fr' ? 'ממוצע ימי שישי בחודש האחרון.' : 'ממוצע ימי החול בחודש האחרון.') +
    (S.m === 'sl' ? (S.d === 'y' ? ' האטה: כמה לאט יותר מהממוצע באותה שעה.' : ' האטה: כמה לאט יותר מהשעות המהירות של היום (06:00–21:00) באותו מקום.') : '');
  recolor();
  if (S.tool === 'spot') spotPane(); else if (S.tool === 'cities') citiesPane(); else if (S.tool === 'legend') legendPane();
  hash();
}
$('#hour').oninput = e => { S.h = +e.target.value; refresh(); };
$('#dtype').onclick = e => { const b = e.target.closest('button'); if (b) { S.d = b.dataset.v; refresh(); if (S.d === 'y') draw(); } };
const RANGE_MAX = 60;   // יותר ימים — מקצרים מההתחלה (כל יום הוא קובץ נוסף לכל אריח שבתצוגה)
$('#dpick').onchange = e => {
  if (!e.target.closest('#rgA, #rgB')) return;
  let a = $('#rgA').value, b = $('#rgB').value;
  if (!a || !b) return;
  if (a > b) [a, b] = [b, a];
  const inR = DD().map(x => x[0]).filter(d => d >= a && d <= b).sort().reverse();
  if (!inR.length) return;
  S.dsel = inR.slice(0, RANGE_MAX); refresh(); draw();
};
$('#dpick').onclick = e => {
  if (e.target.closest('#lastwk')) {   // שלמה 02.11: לבדוק לפי שבוע — 7 הימים האחרונים בלחיצה אחת
    const all = DD().map(x => x[0]).sort().reverse(), last = all[0];
    const from = new Date(Date.parse(last) - 6 * 864e5).toISOString().slice(0, 10);
    S.dsel = all.filter(d => d >= from); refresh(); draw(); return;
  }
  const n = e.target.closest('.cnav');
  if (n && !n.disabled) { let [y, m] = calYM; m += +n.dataset.nav; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } calYM = [y, m]; dayPicker(); return; }
  const b = e.target.closest('[data-dd]'); if (!b) return;
  const d = b.dataset.dd, i = S.dsel.indexOf(d);
  if (i >= 0) { if (S.dsel.length > 1) S.dsel.splice(i, 1); } else S.dsel.push(d);
  S.dsel.sort().reverse();
  refresh(); draw();
};
$('#mode').onclick = e => { const b = e.target.closest('button'); if (b) { S.m = b.dataset.v; refresh(); } };
let timer = null;
$('#play').onclick = () => {
  if (timer) { clearInterval(timer); timer = null; $('#play').classList.remove('on'); return; }
  $('#play').classList.add('on');
  timer = setInterval(() => { S.h = (S.h + 1) % 24; refresh(); }, 900);
};
$('#c-in').onclick = () => map.zoomIn(); $('#c-out').onclick = () => map.zoomOut();
$('#c-home').onclick = () => map.setView([31.9, 34.95], 8);
$('#c-loc').onclick = () => navigator.geolocation && navigator.geolocation.getCurrentPosition(p => map.setView([p.coords.latitude, p.coords.longitude], 15), () => msg('לא התקבל מיקום'));
// תאורת יום / לילה — בכפתור של כל האתר בפס העליון (theme-boot.js / a11y.js), לא בכפתור נפרד של הכלי
$('#q-btn').onclick = () => { $('#bar').classList.toggle('sopen'); $('#q').focus(); };
$('#q').oninput = () => {
  const q = $('#q').value.trim(), el = $('#qres');
  if (!q) { el.hidden = true; return; }
  // באנגלית — גם לפי השם באנגלית מ-GTFS (i18n/i18n.js)
  const en = window.KBI18N && KBI18N.en ? q.toLowerCase() : '';
  const m = CITIES.filter(c => c[0].includes(q) || (en && cityEn(c[0]).toLowerCase().includes(en))).slice(0, 12);
  el.innerHTML = m.length ? m.map(c => `<a data-c="${esc(c[0])}" href="${hashFor(c[3], c[4], 14)}">${esc(cityEn(c[0]))}${c[1] ? `<small>${num(c[1])} תושבים</small>` : ''}</a>`).join('') : '<div class="qh">לא נמצא יישוב</div>';
  el.hidden = false;
};
$('#qres').onclick = e => { const d = e.target.closest('[data-c]'); if (d && !plainClick(e)) return; if (d) { e.preventDefault(); goCity(d.dataset.c); $('#qres').hidden = true; $('#q').value = ''; $('#bar').classList.remove('sopen'); } };
map.on('mousemove', e => $('#s-wgs').textContent = `${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`);
map.on('moveend', () => { draw(); hash(); });
// לחיצה על המפה (לא על קטע או תחנה) — ביטול הבחירה; גם Esc
let lastPick = 0;
function unpick() { if (!S.spot) return; S.spot = null; hiG.clearLayers(); closeLoad(); fakeSel.clearLayers(); if (S.tool === 'spot') tool('map'); }
map.on('click', () => { if (Date.now() - lastPick > 300) unpick(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') unpick(); });

// כתובת: #h=8&d=wd&m=sp&@31.72,34.74,15
function hash() {
  const c = map.getCenter();
  history.replaceState(null, '', hashFor(c.lat, c.lng, map.getZoom()));
}
function hashFor(lat, lng, z) {
  return (`#h=${S.h}&d=${S.d}${S.d === 'y' ? '&dd=' + S.dsel.join(',') : ''}&m=${S.m}${S.lay.bn || S.lay.ld || S.lay.gf ? '&l=' + (S.lay.sp ? 's' : '') + (S.lay.bn ? 'b' : '') + (S.lay.ld ? 'q' : '') + (S.lay.gf ? 'g' : '') : ''}&@${(+lat).toFixed(4)},${(+lng).toFixed(4)},${z}`);
}
function readHash() {
  const h = location.hash.slice(1); if (!h) return;
  for (const p of h.split('&')) {
    if (p[0] === '@') { const [la, lo, z] = p.slice(1).split(',').map(Number); if (la && lo) map.setView([la, lo], z || 14); continue; }
    const [k, v] = p.split('=');
    if (k === 'h' && v >= 0 && v < 24) S.h = +v;
    if (k === 'd' && (v === 'wd' || v === 'fr' || v === 'y')) S.d = v;
    if (k === 'dd') S.dsel = v.split(',').filter(x => /^\d{4}-\d\d-\d\d$/.test(x));
    if (k === 'm' && (v === 'sp' || v === 'sl')) S.m = v;
    if (k === 'l') S.lay = { sp: v.includes('s') ? 1 : 0, bn: v.includes('b') ? 1 : 0, ld: v.includes('q') ? 1 : 0, gf: v.includes('g') ? 1 : 0 };
  }
}

(async function init() {
  const fresh = !location.hash;   // בלי קישור עם מצב — נפתח לפי האזור האישי
  if (fresh) applyPrefs();
  readHash();
  try {
    [META, CITIES] = await Promise.all([fetch(D + 'meta.json').then(r => r.json()), fetch(D + 'cities.json').then(r => r.json()).catch(() => [])]);
  } catch (e) { msg('הנתונים עוד לא מוכנים'); return; }
  TILE = META.tile; META.tilesSet = new Set(META.tiles);
  S.dsel = S.dsel.filter(d => DD().some(x => x[0] === d));
  if (!S.dsel.length && DD().length) S.dsel = [DD()[0][0]];
  if (!DD().length) { $('#dtype [data-v=y]').remove(); if (S.d === 'y') S.d = 'wd'; }
  const d = (META.days.wd || []).slice().sort();
  $('#s-per').dir = 'ltr';
  if (d.length) $('#s-per').textContent = `${d[0].split('-').reverse().slice(0, 2).join('.')}–${d.at(-1).split('-').reverse().slice(0, 2).join('.')}`;
  // העיר שלי (my-place.js): בלי קישור עם מיקום — המפה נפתחת עליה
  const mc = !location.hash && window.KBMyCity ? KBMyCity('bus-speed') : '', mcc = mc && CITIES.find(x => x[0] === mc);
  if (mcc) map.setView([mcc[3], mcc[4]], 13);
  tool(fresh && TITLES[TP.pane] && TP.pane !== 'spot' ? TP.pane : 'map'); refresh(); draw();
})();
