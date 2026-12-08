// מבט נהג: לאן הקו ממשיך — מפה קטנה (הכיוון קדימה למעלה), הפנייה הבאה, ושלוש התחנות הבאות.
// מתעדכן מ-main.js (updateDriverHud, כל 0.4 שניות) לפי L.poly, L.stopS, b.s ו-b.next
const STEP = 5;                                 // מטרים בין דגימות הכיוון
const AHEAD = 600;                              // עד כמה רחוק מחפשים פנייה
const MAP_M = 3.2;                              // מטרים לפיקסל במפה הקטנה
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// הכיוון של הקו במרחק s (רדיאנים, נגד כיוון השעון = שמאלה)
function heading(poly, s, a = [0, 0], b = [0, 0]) { poly.at(s, a); poly.at(s + STEP, b); return Math.atan2(b[1] - a[1], b[0] - a[0]); }

// הפנייה הבאה: קטעים שבהם הקו מתעקל (יותר מ-0.9° למטר), עם רווח של עד 15 מ' ביניהם — פנייה אחת (גם כיכר שלמה).
// הכיוון לפי סך השינוי בקטע; כיכר שעוברים בה ישר (הכיוון חוזר) — מדלגים. פנייה שכבר באמצע — "עכשיו"
export function nextTurn(poly, s0) {
  const from = Math.max(0, s0 - 60), end = Math.min(poly.length - STEP, s0 + AHEAD), H = [];
  for (let s = from; s <= end; s += STEP) H.push(heading(poly, s));
  const d = k => wrap(H[k + 1] - H[k]), bent = k => Math.abs(d(k)) > 0.08;
  for (let k = 0; k + 1 < H.length; k++) {
    if (!bent(k)) continue;
    let e = k, net = 0;
    for (let j = k; j + 1 < H.length && j - e <= 3; j++) if (bent(j)) e = j;
    for (let j = k; j <= e; j++) net += d(j);
    const k0 = k; k = e;
    if (from + (e + 1) * STEP <= s0 || Math.abs(net) < 0.45) continue;
    return { d: Math.max(0, from + k0 * STEP - s0), dir: Math.abs(net) > 2.5 ? 'u' : net > 0 ? 'L' : 'R' };
  }
  return null;
}

const TURN = { L: ['↰', 'שמאלה'], R: ['↱', 'ימינה'], u: ['↶', 'פרסה'] };
const dist = m => m < 20 ? 'עכשיו' : m < 1000 ? `${Math.round(m / 10) * 10} מ'` : `${(m / 1000).toFixed(1)} ק"מ`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function routeStrip(root, graph) {
  const cv = root.querySelector('canvas'), turnEl = root.querySelector('.dr-turn'), list = root.querySelector('.dr-stops');
  let key = '';
  return {
    update(b) {
      const L = b?.line; if (!L) return;
      const P = L.poly, at = b.state === 'dwell', s = b.s;
      // הפנייה הבאה
      const t = nextTurn(P, s), last = L.stopS[L.stops.length - 1] - s;
      const tt = t ? `<i>${TURN[t.dir][0]}</i>${TURN[t.dir][1]} · ${dist(t.d)}` : `<i>↑</i>ישר${last > 0 ? ` · מסוף בעוד ${dist(last)}` : ''}`;
      // שלוש התחנות הבאות (התחנה שעומדים בה — "כאן")
      const rows = [];
      for (let k = b.next; k < L.stops.length && rows.length < 3; k++) {
        const d = L.stopS[k] - s, here = at && k === b.next;
        rows.push(`<li class="${here ? 'here' : ''}"><span>${esc(L.stops[k].name)}</span><small>${here ? 'כאן' : dist(Math.max(0, d))}</small></li>`);
      }
      const k2 = tt + rows.join('');
      if (k2 !== key) { key = k2; turnEl.innerHTML = tt; list.innerHTML = rows.join(''); }
      drawMap(cv, graph, L, b);
    },
  };
}

// המפה הקטנה: הרחובות מסביב (אפור), המסלול שנשאר (בצבע הקו) ומה שעבר (חיוור), התחנות, והאוטובוס במרכז למטה
function drawMap(cv, graph, L, b) {
  const dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth || 72, Hh = cv.clientHeight || 72;
  if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); }
  const x = cv.getContext('2d'), P = L.poly, me = P.at(b.s), hd = heading(P, Math.max(0, b.s - STEP));
  const cx = W / 2, cy = Hh * 0.68, R = Math.hypot(W, Hh) * MAP_M;
  // מסובבים כך שכיוון הנסיעה למעלה (ציר y של המפה הפוך לציר y של הקנבס)
  const rot = Math.PI / 2 - hd, c = Math.cos(rot), sn = Math.sin(rot);
  const px = (X, Y) => { const dx = (X - me[0]) / MAP_M, dy = (Y - me[1]) / MAP_M; return [cx + dx * c - dy * sn, cy - (dx * sn + dy * c)]; };
  x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, Hh);
  x.lineCap = x.lineJoin = 'round';
  // רחובות
  const N = graph.nodes, E = graph.edges; x.strokeStyle = 'rgba(203,213,225,.32)'; x.lineWidth = 2; x.beginPath();
  for (let e = 0; e < E.length; e += 2) {
    const a = E[e] * 2, z = E[e + 1] * 2;
    if (Math.abs(N[a] - me[0]) > R && Math.abs(N[z] - me[0]) > R || Math.abs(N[a + 1] - me[1]) > R && Math.abs(N[z + 1] - me[1]) > R) continue;
    const p = px(N[a], N[a + 1]), q = px(N[z], N[z + 1]); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]);
  }
  x.stroke();
  // המסלול: מה שעבר, ומה שנשאר
  const line = (s0, s1) => { x.beginPath(); const t = [0, 0]; for (let s = Math.max(0, s0); s <= Math.min(P.length, s1); s += 4) { const [X, Y] = px(...P.at(s, t)); s === Math.max(0, s0) ? x.moveTo(X, Y) : x.lineTo(X, Y); } x.stroke(); };
  x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 3; line(b.s - R * 1.5, b.s);
  x.strokeStyle = L.color || '#38bdf8'; x.lineWidth = 4; line(b.s, b.s + R * 1.5);
  // תחנות (הבאה — גדולה)
  for (let k = b.next; k < L.stops.length; k++) {
    const d = L.stopS[k] - b.s; if (d > R * 1.5) break;
    const [X, Y] = px(...P.at(L.stopS[k])); x.beginPath(); x.arc(X, Y, k === b.next ? 4.5 : 3, 0, 7);
    x.fillStyle = '#fff'; x.fill(); x.lineWidth = 2; x.strokeStyle = '#0f172a'; x.stroke();
  }
  // האוטובוס
  x.fillStyle = '#facc15'; x.strokeStyle = '#0f172a'; x.lineWidth = 1.5;
  x.beginPath(); x.moveTo(cx, cy - 7); x.lineTo(cx + 5, cy + 5); x.lineTo(cx, cy + 2.5); x.lineTo(cx - 5, cy + 5); x.closePath(); x.fill(); x.stroke();
}
