// רשת הנסיעה: מסלול קצר ביותר בין תחנות (Dijkstra על רשת OSM מכוונת), וכלים לקו שבור
export class RoadGraph {
  constructor(city) {
    this.nodes = city.nodes;              // [x,y,...]
    this.edges = city.edges;              // [a,b,...]
    const N = this.nodes.length / 2;
    this.N = N;
    this.E = this.edges.length / 2;
    this.out = Array.from({ length: N }, () => []);
    for (let e = 0; e < this.E; e++) {
      const a = this.edges[2 * e], b = this.edges[2 * e + 1];
      this.out[a].push([b, this.len(a, b), e]);
    }
    this.roads = city.roads || [];
    this.uturnAt = this.findTurnarounds(this.roads);
  }
  // איפה מותר לאוטובוס להסתובב (פרסה): רק בצומת גדולה — 3 רחובות או יותר שאחד מהם ראשי או רחב (9 מ' ומעלה).
  // בכיכר לא צריך פרסה: הכיכר חד-סטרית, והאוטובוס מקיף אותה. ברחוב רגיל או ברחוב ללא מוצא — אסור
  findTurnarounds(roads) {
    const N = this.N, key = (x, y) => Math.round(x * 10) + ',' + Math.round(y * 10), at = new Map();
    for (let i = 0; i < N; i++) at.set(key(this.nodes[2 * i], this.nodes[2 * i + 1]), i);
    const wide = new Uint8Array(N);
    for (const r of roads) {
      if (r.cls === 'f' || !(r.cls === 'm' || r.w >= 9)) continue;
      for (const [x, y] of r.pts) { const i = at.get(key(x, y)); if (i !== undefined) wide[i] = 1; }
    }
    const nb = Array.from({ length: N }, () => new Set());
    for (let e = 0; e < this.E; e++) { const a = this.edges[2 * e], b = this.edges[2 * e + 1]; nb[a].add(b); nb[b].add(a); }
    const ok = new Uint8Array(N);
    for (let i = 0; i < N; i++) ok[i] = nb[i].size >= 3 && wide[i] ? 1 : 0;
    // זנב קצרצר של רחוב במפה (פחות מ-20 מ') שתחנה נצמדה אליו — בפועל זה חלק מהצומת, לא רחוב ללא מוצא
    // (מותר להסתובב שם רק כשהתחנה עצמה על הזנב — ראו route)
    this.stub = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (nb[i].size === 1) { const [j] = nb[i]; if (this.len(i, j) < 20) this.stub[i] = 1; }
    return ok;
  }
  xy(i) { return [this.nodes[2 * i], this.nodes[2 * i + 1]]; }
  len(a, b) { const [ax, ay] = this.xy(a), [bx, by] = this.xy(b); return Math.hypot(bx - ax, by - ay); }
  edge(e) { return [this.edges[2 * e], this.edges[2 * e + 1]]; }
  // הנקודה של תחנה על הקשת שלה
  stopPoint(stop) {
    const [a, b] = this.edge(stop.e), [ax, ay] = this.xy(a), [bx, by] = this.xy(b);
    return [ax + (bx - ax) * stop.t, ay + (by - ay) * stop.t];
  }

  // Dijkstra על קשתות (לא על צמתים), כדי לדעת מאיפה הגענו: אסור לחזור באותו רחוב (פרסה), חוץ מבצומת גדולה
  route(sA, sB) {
    const pA = this.stopPoint(sA), pB = this.stopPoint(sB);
    if (sA.e === sB.e && sB.t >= sA.t) return [pA, pB];
    const E = this.E, dist = new Float64Array(E).fill(Infinity), prev = new Int32Array(E).fill(-1);
    const heap = new MinHeap(), [a1, b1] = this.edge(sA.e);
    const L1 = this.len(a1, b1) * (1 - sA.t);
    const relax = (from, u, v, d) => {
      for (const [w, l, e] of this.out[v]) {
        if (w === u && !this.uturnAt[v] && !(this.stub[v] && (e === sB.e || from === -1))) continue;
        if (d + l < dist[e]) { dist[e] = d + l; prev[e] = from; heap.push(d + l, e); }
      }
    };
    relax(-1, a1, b1, L1);
    let found = false;
    while (heap.size) {
      const [d, e] = heap.pop();
      if (d > dist[e] + 1e-9) continue;
      if (e === sB.e) { found = true; break; }
      const [u, v] = this.edge(e);
      relax(e, u, v, d);
    }
    if (!found) return null;
    const chain = []; for (let e = sB.e; e !== -1; e = prev[e]) chain.push(e);
    chain.reverse();
    // הצמתים: סוף הקשת של התחנה הראשונה, ואחריו תחילת כל קשת בשרשרת
    const mid = chain.map(e => this.xy(this.edge(e)[0]));
    return [pA, ...mid, pB];
  }

  // ---------- הולכי רגל: הולכים על המדרכה שלאורך הרחובות (רשת לא מכוונת), וחוצים רק בצמתים או בסוף הדרך.
  // חצי רוחב הכביש בכל קשת — מ-city.roads (כמו הציור ב-world.js)
  walkNet() {
    if (this.wn) return this.wn;
    const key = (x, y) => Math.round(x * 10) + ',' + Math.round(y * 10), at = new Map(), N = this.N;
    for (let i = 0; i < N; i++) at.set(key(this.nodes[2 * i], this.nodes[2 * i + 1]), i);
    const pk = (a, b) => a < b ? a * N + b : b * N + a, hw = new Map(), grid = new Map(), C = 16;
    for (const r of this.roads) {
      if (r.cls === 'f') continue;
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const [x0, y0] = r.pts[i], [x1, y1] = r.pts[i + 1], a = at.get(key(x0, y0)), b = at.get(key(x1, y1)), h = r.w / 2;
        if (a !== undefined && b !== undefined) hw.set(pk(a, b), h);
        for (let gx = Math.floor((Math.min(x0, x1) - h) / C); gx <= Math.floor((Math.max(x0, x1) + h) / C); gx++)
          for (let gy = Math.floor((Math.min(y0, y1) - h) / C); gy <= Math.floor((Math.max(y0, y1) + h) / C); gy++) { const k = gx * 65536 + gy; if (!grid.has(k)) grid.set(k, []); grid.get(k).push([x0, y0, x1, y1, h]); }
      }
    }
    // על האספלט של רחוב כלשהו (למשל המסלול השני של שדרה עם אי תנועה)
    const road = (x, y) => { for (const [x0, y0, x1, y1, h] of grid.get(Math.floor(x / C) * 65536 + Math.floor(y / C)) || []) {
      const L2 = (x1 - x0) ** 2 + (y1 - y0) ** 2 || 1, k = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / L2));
      if (Math.hypot(x0 + k * (x1 - x0) - x, y0 + k * (y1 - y0) - y) < h + 0.2) return true; } return false; };
    const nb = Array.from({ length: N }, () => []);
    for (let e = 0; e < this.E; e++) { const [a, b] = this.edge(e); if (!nb[a].includes(b)) { nb[a].push(b); nb[b].push(a); } }
    // מרכז המדרכה: מדרכה של 1.2 מ' (רחוב צר) או 2.1 מ' אחרי אבן השפה (0.35 מ'), כמו ב-world.js
    const side = (a, b) => { const h = hw.get(pk(a, b)) ?? 3.5; return h + (h > 2.5 ? 1.22 : 0.78); };
    // לכל קטע: המרחק החתום (חיובי — ימין). קטע שהמדרכה שלו בצד הזה נופלת על כביש אחר — עוברים לצד השני
    const signed = (center, segs, sd) => segs.map((d, k) => {
      const [ax, ay] = center[k], [bx, by] = center[k + 1], l = Math.hypot(bx - ax, by - ay) || 1, nx = (by - ay) / l, ny = -(bx - ax) / l;
      const bad = g => [0.2, 0.5, 0.8].filter(t => road(ax + (bx - ax) * t + nx * d * g, ay + (by - ay) * t + ny * d * g)).length >= 2;
      return d * (bad(sd) && !bad(-sd) ? -sd : sd);
    });
    return (this.wn = { nb, side, road, signed });
  }
  // מסלול הליכה בין שתי תחנות: הדרך הקצרה ברחובות, על המדרכה שבצד של תחנת המוצא. null — אין דרך קצרה מ-max
  walkRoute(sA, sB, max = 1500) {
    const W = this.walkNet(), [a, b] = this.edge(sA.e), [c, d] = this.edge(sB.e), pA = this.stopPoint(sA), pB = this.stopPoint(sB);
    let center, segs;
    if ((a === c && b === d) || (a === d && b === c)) { center = [pA, pB]; segs = [W.side(a, b)]; }
    else {
      const N = this.N, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), heap = new MinHeap();
      const Lab = this.len(a, b), Lcd = this.len(c, d);
      dist[a] = Lab * sA.t; dist[b] = Lab * (1 - sA.t); heap.push(dist[a], a); heap.push(dist[b], b);
      const tB = sB.t;                      // התחנה במרחק Lcd·t מ-c
      let best = Infinity, end = -1;
      while (heap.size) {
        const [k, u] = heap.pop();
        if (k > dist[u] + 1e-9) continue;
        if (k >= best || k > max) break;
        if (u === c && k + Lcd * tB < best) { best = k + Lcd * tB; end = c; }
        if (u === d && k + Lcd * (1 - tB) < best) { best = k + Lcd * (1 - tB); end = d; }
        for (const w of W.nb[u]) { const nk = k + this.len(u, w); if (nk < dist[w]) { dist[w] = nk; prev[w] = u; heap.push(nk, w); } }
      }
      if (end < 0) return null;
      const nodes = []; for (let u = end; u !== -1; u = prev[u]) nodes.push(u);
      nodes.reverse();
      center = [pA, ...nodes.map(u => this.xy(u)), pB];
      segs = [W.side(a, b)]; for (let i = 0; i + 1 < nodes.length; i++) segs.push(W.side(nodes[i], nodes[i + 1])); segs.push(W.side(c, d));
    }
    // הצד: תחנת המוצא בצד ימין של הקשת שלה; אם הולכים נגד כיוון הקשת — זה הצד השמאלי של ההולך
    const [ax, ay] = this.xy(a), [bx, by] = this.xy(b), q = center[1];
    const along = (q[0] - pA[0]) * (bx - ax) + (q[1] - pA[1]) * (by - ay);
    return offsetSegs(center, W.signed(center, segs, along >= 0 ? 1 : -1));
  }
  // הליכה מהתחנה לאורך הרחוב שלה (dir: 1 — בכיוון הקשת, ‎-1 — נגדו), על המדרכה של התחנה, מ-d0 עד d1 מטרים.
  // בצומת — ממשיכים ישר ככל האפשר (וחוצים את הרחוב הצדדי)
  walkAlong(stop, dir, d0, d1) {
    const W = this.walkNet(), [a, b] = this.edge(stop.e), p = this.stopPoint(stop);
    let prev = dir > 0 ? a : b, cur = dir > 0 ? b : a, len = Math.hypot(this.xy(cur)[0] - p[0], this.xy(cur)[1] - p[1]);
    const center = [p, this.xy(cur)], segs = [W.side(a, b)];
    while (len < d1) {
      const [px, py] = this.xy(prev), [cx, cy] = this.xy(cur), h = Math.atan2(cy - py, cx - px);
      let nx = -1, bd = 1.2;
      for (const w of W.nb[cur]) { if (w === prev) continue; const [wx, wy] = this.xy(w); let da = Math.abs(Math.atan2(wy - cy, wx - cx) - h); if (da > Math.PI) da = 2 * Math.PI - da; if (da < bd) { bd = da; nx = w; } }
      if (nx < 0) break;
      len += this.len(cur, nx); segs.push(W.side(cur, nx)); center.push(this.xy(nx)); prev = cur; cur = nx;
    }
    return cut(offsetSegs(center, W.signed(center, segs, dir)), d0, d1);
  }
}

// קו שבור במרחק מהצד — מרחק משלו לכל קטע (חיובי — ימינה, שלילי — שמאלה); בפינה — נקודת המפגש של שני הקווים המוזזים
export function offsetSegs(pts, ds, side = 1) {
  const n = pts.length, T = [];
  for (let i = 0; i + 1 < n; i++) { const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dy) || 1; T.push([dx / l, dy / l]); }
  if (!T.length) return pts.map(p => p.slice());
  const off = (i, k) => [pts[i][0] + T[k][1] * ds[k] * side, pts[i][1] - T[k][0] * ds[k] * side];
  const out = [off(0, 0)];
  for (let i = 1; i + 1 < n; i++) {
    const t0 = T[i - 1], t1 = T[i], A = off(i, i - 1), B = off(i, i), cr = t0[0] * t1[1] - t0[1] * t1[0];
    // כמעט ישר — נקודה אחת; פנייה חדה מאוד — מקיפים את הפינה בשתי נקודות
    if (Math.abs(cr) < 0.05) { out.push([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]); continue; }
    const u = ((B[0] - A[0]) * t1[1] - (B[1] - A[1]) * t1[0]) / cr, X = [A[0] + t0[0] * u, A[1] + t0[1] * u];
    if (Math.hypot(X[0] - pts[i][0], X[1] - pts[i][1]) > 2.5 * Math.max(Math.abs(ds[i - 1]), Math.abs(ds[i]))) out.push(A, B); else out.push(X);
  }
  out.push(off(n - 1, n - 2));
  return out;
}
// החלק של קו שבור בין d0 ל-d1 מטרים מההתחלה
function cut(pts, d0, d1) {
  const out = []; let s = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], l = Math.hypot(bx - ax, by - ay);
    const at = d => [ax + (bx - ax) * (d - s) / (l || 1), ay + (by - ay) * (d - s) / (l || 1)];
    if (s + l >= d0 && s <= d1) { if (!out.length) out.push(at(Math.max(d0, s))); out.push(at(Math.min(d1, s + l))); }
    s += l; if (s >= d1) break;
  }
  return out;
}

class MinHeap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(k, v) {
    const K = this.k, Vv = this.v; let i = K.length; K.push(k); Vv.push(v);
    while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= K[i]) break;[K[p], K[i]] = [K[i], K[p]];[Vv[p], Vv[i]] = [Vv[i], Vv[p]]; i = p; }
  }
  pop() {
    const K = this.k, Vv = this.v, top = [K[0], Vv[0]], lk = K.pop(), lv = Vv.pop();
    if (K.length) {
      K[0] = lk; Vv[0] = lv; let i = 0;
      for (; ;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < K.length && K[l] < K[m]) m = l; if (r < K.length && K[r] < K[m]) m = r;
        if (m === i) break;[K[m], K[i]] = [K[i], K[m]];[Vv[m], Vv[i]] = [Vv[i], Vv[m]]; i = m;
      }
    }
    return top;
  }
}

// ---------- קו שבור עם מרחק מצטבר
export function dedupe(pts) {
  const out = [];
  for (const p of pts) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05) out.push(p); }
  return out;
}

// הזזה ימינה (נסיעה בימין) — נתיב האוטובוס, לא קו המרכז של הכביש
export function offsetRight(pts, d) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let d1x = p[0] - a[0], d1y = p[1] - a[1], d2x = b[0] - p[0], d2y = b[1] - p[1];
    const l1 = Math.hypot(d1x, d1y) || 1, l2 = Math.hypot(d2x, d2y) || 1;
    d1x /= l1; d1y /= l1; d2x /= l2; d2y /= l2;
    if (i === 0) { d1x = d2x; d1y = d2y; } if (i === n - 1) { d2x = d1x; d2y = d1y; }
    let nx = (d1y + d2y), ny = -(d1x + d2x);
    const nl = Math.hypot(nx, ny);
    if (nl < 0.2) { out.push([p[0] + d1y * d, p[1] - d1x * d]); continue; }     // פניית פרסה
    nx /= nl; ny /= nl;
    const cos = nx * d1y + ny * -d1x;
    const k = Math.min(2.2, 1 / Math.max(0.3, cos));
    out.push([p[0] + nx * d * k, p[1] + ny * d * k]);
  }
  return out;
}

export class Polyline {
  constructor(pts) {
    this.pts = pts; this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.length = this.cum[this.cum.length - 1];
  }
  // נקודה במרחק s, וכיוון
  at(s, out = [0, 0]) {
    const c = this.cum, n = c.length;
    s = Math.max(0, Math.min(this.length, s));
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    const L = c[hi] - c[lo] || 1, t = (s - c[lo]) / L, a = this.pts[lo], b = this.pts[hi];
    out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t;
    return out;
  }
  // המרחק לאורך הקו של הנקודה הקרובה ביותר
  project(x, y) {
    let best = [Infinity, 0];
    for (let i = 0; i + 1 < this.pts.length; i++) {
      const [ax, ay] = this.pts[i], [bx, by] = this.pts[i + 1];
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      const d = Math.hypot(ax + dx * t - x, ay + dy * t - y);
      if (d < best[0]) best = [d, this.cum[i] + t * Math.sqrt(L2)];
    }
    return best[1];
  }
}

// פרופיל מהירות: האטה בפניות ועצירה בתחנות. מחזיר מערך מהירויות כל STEP מטרים
export function speedProfile(line, stopsS, cruise = 11, acc = 1.0, dec = 1.2, STEP = 2) {
  const n = Math.ceil(line.length / STEP) + 1, v = new Float32Array(n).fill(cruise);
  const P = line.pts;
  for (let i = 1; i + 1 < P.length; i++) {
    const a1 = Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]);
    const a2 = Math.atan2(P[i + 1][1] - P[i][1], P[i + 1][0] - P[i][0]);
    let da = Math.abs(a2 - a1); if (da > Math.PI) da = 2 * Math.PI - da;
    if (da < 0.15) continue;
    const lim = Math.max(2.8, cruise * (1 - da / 1.9));
    const k = Math.round(line.cum[i] / STEP);
    for (let j = Math.max(0, k - 3); j <= Math.min(n - 1, k + 3); j++) v[j] = Math.min(v[j], lim);
  }
  for (const s of stopsS) { const k = Math.round(s / STEP); if (k >= 0 && k < n) v[k] = 0; }
  v[0] = 0; v[n - 1] = 0;
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * dec * STEP));
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * acc * STEP));
  return { v, STEP, get(s) { const x = s / STEP, i = Math.floor(x), f = x - i; return i >= n - 1 ? v[n - 1] : v[i] * (1 - f) + v[i + 1] * f; } };
}
