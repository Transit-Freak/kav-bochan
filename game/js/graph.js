// רשת הנסיעה: מסלול קצר ביותר בין תחנות (Dijkstra על רשת OSM מכוונת), וכלים לקו שבור
export class RoadGraph {
  constructor(city) {
    this.nodes = city.nodes;              // [x,y,...]
    this.edges = city.edges;              // [a,b,...]
    this.lane = city.lane;                // לכל קשת: כמה ימינה ממרכז הכביש נוסע האוטובוס (1.8 מ'; בחד-סטרי צר — פחות)
    const N = this.nodes.length / 2;
    this.N = N;
    this.E = this.edges.length / 2;
    this.out = Array.from({ length: N }, () => []);
    for (let e = 0; e < this.E; e++) {
      const a = this.edges[2 * e], b = this.edges[2 * e + 1];
      this.out[a].push([b, this.len(a, b), e]);
    }
    this.roads = city.roads || [];
    this.stops = city.stops || [];
    this.uturnAt = this.findTurnarounds(this.roads);
    this.rings = this.findRings();
  }
  // הכיכרות: מעגל קצר (עד 160 מ') של רחובות חד-סטריים, בערך עגול. לכל אחת — המרכז והרדיוס (במטרים של המפה)
  findRings() {
    const N = this.N, has = new Set(), one = (a, b) => !this.out[b].some(([w]) => w === a);
    for (let e = 0; e < this.E; e++) has.add(this.edges[2 * e] + ',' + this.edges[2 * e + 1]);
    const rings = [], seen = new Set(); this.ringNode = new Uint16Array(N);
    for (let a = 0; a < N; a++) {
      if (seen.has(a) || !this.out[a].some(([w]) => one(a, w))) continue;
      // המעגל הקצר ביותר שחוזר ל-a (Dijkstra על רחובות חד-סטריים, עד 160 מ')
      let found = null;
      { const dist = new Map([[a, 0]]), prev = new Map(), heap = new MinHeap(); heap.push(0, a); let best = Infinity, last = -1;
        while (heap.size) { const [k, v] = heap.pop(); if (k > dist.get(v) + 1e-9) continue; if (k >= best || k > 160) break;
          for (const [w, l] of this.out[v]) { if (!one(v, w)) continue;
            if (w === a) { if (k + l < best && v !== a) { best = k + l; last = v; } continue; }
            if (k + l < (dist.get(w) ?? Infinity)) { dist.set(w, k + l); prev.set(w, v); heap.push(k + l, w); } } }
        if (last >= 0) { found = []; for (let v = last; v !== undefined; v = prev.get(v)) found.push(v); found.reverse(); if (found.length < 3) found = null; } }
      if (!found) continue;
      const P = found.map(i => this.xy(i)), n = P.length;
      let A = 0, per = 0, cx = 0, cy = 0;
      for (let i = 0; i < n; i++) { const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % n]; A += x0 * y1 - x1 * y0; per += Math.hypot(x1 - x0, y1 - y0); cx += x0; cy += y0; }
      A = Math.abs(A) / 2; cx /= n; cy /= n;
      if (A < 20 || per * per / (4 * Math.PI * A) > 1.5) continue;      // לא עגול (בלוק, לולאה של רחובות)
      for (const i of found) { seen.add(i); this.ringNode[i] = rings.length + 1; }
      rings.push({ x: cx, y: cy, r: per / (2 * Math.PI) });
    }
    return rings;
  }
  // מעברי חציה: בכל צומת (3 רחובות ומעלה, גם כניסה לכיכר) — על כל רחוב שנכנס אליה, קצת לפני הצומת, לרוחב הכביש.
  // לא על הטבעת של הכיכר, לא בדרך שירות (חניון), ולא כשהצומת הבאה קרובה מדי (שני מסלולים של שדרה)
  crossings() {
    if(this._crossings)return this._crossings;
    const W = this.walkNet(), RN = this.ringNode || [], out = [], JN = [];
    for (let K = 0; K < this.N; K++) if (W.nb[K].length >= 3) JN.push(K);
    // פיצול של רחוב לשני מסלולים סביב אי (שני רחובות כמעט מקבילים יוצאים מאותה צומת): שם החצייה היא בצומת הגדולה, לא על השלוחות
    const FK = JN.filter(K => { if (RN[K] || W.nb[K].length !== 3) return false; const [kx, ky] = this.xy(K);
      const D = W.nb[K].map(n => { const [x, y] = this.xy(n), l = Math.hypot(x - kx, y - ky) || 1; return [(x - kx) / l, (y - ky) / l]; });
      return [[0, 1], [0, 2], [1, 2]].some(([a, b]) => D[a][0] * D[b][0] + D[a][1] * D[b][1] > 0.8); }), isFK = new Set(FK);
    for (let J = 0; J < this.N; J++) {
      const nb = W.nb[J]; if (nb.length < 3) continue;
      const [jx, jy] = this.xy(J);
      const legs = nb.map(n => { const [nx, ny] = this.xy(n), l = Math.hypot(nx - jx, ny - jy) || 1, ux = (nx - jx) / l, uy = (ny - jy) / l, q = Math.min(l * 0.5, 2.5);
        return { n, ux, uy, h: W.half(jx + ux * q, jy + uy * q, ux, uy), k: W.kind(jx + ux * q, jy + uy * q, ux, uy), ring: RN[J] && RN[n] === RN[J] }; });
      const hmax = Math.max(...legs.map(g => g.h)), cand = [];
      for (const g of legs) {
        // רחוב ראשי שעובר בצומת עם רחוב קטן יותר — בלי מעבר עליו (המעבר על הרחוב הקטן); לא על הטבעת של כיכר ולא בדרך שירות
        if (g.ring || isFK.has(J)) continue;
        // At T junctions cross the incoming side street. Do not paint both
        // sides of the through road at every driveway or local junction.
        if(!RN[J] && legs.length===3 && legs.some(o=>o!==g && o.ux*g.ux+o.uy*g.uy<-.84) &&
          !this.stops.some(t=>Math.abs(t.x-jx)<55 && Math.hypot(t.x-jx,t.y-jy)<55))continue;
        const set = hmax + 2, at = set + 1.5, need = set + 4;
        let prev = J, cur = g.n, ok = true, seg = null;
        while (true) {
          const [cx, cy] = this.xy(cur), d = Math.hypot(cx - jx, cy - jy);
          if (!seg && d >= at) seg = [prev, cur];
          if (d >= need) break;
          const o = W.nb[cur]; if (o.length !== 2) { ok = false; break; }
          const nx = o[0] === prev ? o[1] : o[0]; prev = cur; cur = nx;
        }
        if (!seg) continue;
        // המקום: על הקטע שבו מגיעים למרחק at מהצומת; הכיוון — של הקטע עצמו (ניצב לרחוב גם כשהוא מתעקל)
        const [ax, ay] = this.xy(seg[0]), [bx, by] = this.xy(seg[1]), l = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / l, uy = (by - ay) / l;
        const da = Math.hypot(ax - jx, ay - jy), db = Math.hypot(bx - jx, by - jy), t = db > da ? Math.min(1, Math.max(0, (at - da) / (db - da))) : 0;
        const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
        cand.push({ x, y, ux, uy, h: W.half(x, y, ux, uy), k: W.kind(x, y, ux, uy), ok });
      }
      // הסוג והרוחב נמדדים במקום של המעבר (ליד הצומת עצמה האספלט של הרחוב הראשי מכסה הכל)
      const km = Math.min(...cand.filter(c => c.ok && c.k>0).map(c => c.k));
      for (const c of cand) {
        if (!c.ok || c.h < 2.5 || c.k === 0 || (!RN[J] && c.k > Math.max(2,km))) continue;
        // מעבר אמיתי מחבר שתי מדרכות (או אי): שני הקצוות מחוץ לאספלט — לא באמצע צומת גדולה
        // לא באמצע צומת גדולה (כמה צמתים צפופים): רחוק מכל צומת אחרת
        if (JN.some(K => K !== J && Math.hypot(this.xy(K)[0] - c.x, this.xy(K)[1] - c.y) < c.h + 6)) continue;
        if (out.some(o => Math.hypot(o.x - c.x, o.y - c.y) < Math.max(6, (o.h + c.h) * 0.8))) continue;
        out.push(c);
      }
    }
    // המעבר נמשך מאבן שפה לאבן שפה: לכל צד — עד המקום שבו נגמר האספלט. מעבר שלא מגיע למדרכה (או לאי) תוך 12 מ' — לא מצוירים
    for (let i = out.length - 1; i >= 0; i--) {
      const c = out[i], nx = -c.uy, ny = c.ux, edge = sd => { for (let t = Math.max(1, c.h - 1.5); t < c.h + 12; t += 0.25) if (!W.road(c.x + nx * sd * t, c.y + ny * sd * t, -0.3)) return t; return -1; };
      const e1 = edge(1), e2 = edge(-1);
      if (e1 < 0 || e2 < 0) { out.splice(i, 1); continue; }
      const m = (e1 - e2) / 2; c.x += nx * m; c.y += ny * m; c.h = (e1 + e2) / 2 - 0.1;
      c.w = c.h >= 5 ? 5 : 4;          // מעבר רחב בצומת: 5 מ' בכביש רחב, 4 מ' ברחוב רגיל
    }
    // שני מעברים על אותו רחוב, זה ליד זה (צומת שבנויה משתי צמתים סמוכות) — נשאר אחד
    for (let i = out.length - 1; i >= 0; i--) {
      const c = out[i];
      if (out.some((d, j) => j < i && Math.abs(c.ux * d.ux + c.uy * d.uy) > 0.9 && Math.abs((c.x - d.x) * -d.uy + (c.y - d.y) * d.ux) < Math.min(c.h, d.h) * 0.6 && Math.abs((c.x - d.x) * d.ux + (c.y - d.y) * d.uy) < 16)) out.splice(i, 1);
    }
    // כביש עם שני מסלולים (ואי באמצע): שני המעברים בקו ישר אחד, כדי שהחצייה תהיה רציפה — המעבר השני זז על המסלול שלו אל הקו של הראשון
    const done = new Set();
    for (const c of out) {
      if (done.has(c)) continue;
      const nx = -c.uy, ny = c.ux; let best = null, ba = 3;
      for (const d of out) {
        if (d === c || done.has(d)) continue;
        const dot = c.ux * d.ux + c.uy * d.uy; if (Math.abs(dot) < 0.94) continue;
        const vx = d.x - c.x, vy = d.y - c.y, along = vx * c.ux + vy * c.uy, across = Math.abs(vx * nx + vy * ny);
        if (across < c.h + d.h + 0.5 || across > c.h + d.h + 14 || Math.abs(along) >= ba) continue;
        ba = Math.abs(along); best = { d, along, sg: Math.sign(dot) };
      }
      if (!best) continue;
      const { d, along, sg } = best;
      d.x -= d.ux * along * sg; d.y -= d.uy * along * sg; d.ux = c.ux * sg; d.uy = c.uy * sg;
      done.add(c); done.add(d);
    }
    // מעבר לבד על מסלול אחד של כביש כזה — ממשיכים אותו באותו קו גם על המסלול השני (אחרי האי)
    const R = (x, y) => W.road(x, y, -0.3);
    for (const c of out.slice()) {
      if (done.has(c)) continue;
      const nx = -c.uy, ny = c.ux;
      for (const sd of [1, -1]) {
        let t = c.h + 1, a = 0, b = 0;
        while (t < c.h + 13 && !R(c.x + nx * sd * t, c.y + ny * sd * t)) t += 0.5;          // האי באמצע
        if (t >= c.h + 13 || t < c.h + 1.4) continue;
        a = t; while (t < a + 16 && R(c.x + nx * sd * t, c.y + ny * sd * t)) t += 0.5;       // המסלול השני
        b = t; if (b - a < 5 || b - a >= 16) continue;
        const m = (a + b) / 2, x = c.x + nx * sd * m, y = c.y + ny * sd * m;
        if (out.some(o => Math.hypot(o.x - x, o.y - y) < 6)) break;
        if(!W.half(x,y,c.ux,c.uy) || W.kind(x,y,c.ux,c.uy)===0)continue;
        out.push({ x, y, ux: c.ux, uy: c.uy, h: (b - a) / 2 - 0.2, k: c.k, w: c.w }); done.add(c); break;
      }
    }
    // Refit after aligning divided roads. Use the contiguous asphalt under
    // each crossing, stopping at the first island on either side.
    const fitted=out.filter(c=>{
      const edge=sign=>{
        const paved=t=>W.road(c.x-c.uy*sign*t,c.y+c.ux*sign*t,0);
        let t=0;
        if(!paved(0))return 0;
        while(t<22&&paved(t+.16))t+=.16;
        if(t>=22)return 0;
        for(let step=.08;step>.002;step/=2)if(paved(t+step))t+=step;
        return t;
      };
      const plus=edge(1),minus=edge(-1);
      if(!plus||!minus||plus+minus<4||plus+minus>31)return false;
      const shift=(plus-minus)/2;
      c.x-=c.uy*shift;c.y+=c.ux*shift;c.h=(plus+minus)/2;
      return true;
    });
    // Check the finished paint, including automatic extensions over a median.
    // Require a clear landing at both ends and keep the stripe corners off
    // adjoining streets. Parallel halves across an island can stay aligned.
    const kept=[], bins=new Map();
    for(const c of fitted){
      const {x,y,h,ux,uy}=c;
      const half=W.half(x,y,ux,uy);
      if(half<2.4 || h>Math.max(half*2.2,half+2) || h>11.5)continue;
      c.w=3.2;
      const paved=(along,across,m=0)=>W.road(x+ux*along-uy*across,y+uy*along+ux*across,m);
      if([-1,1].some(side=>[-1.45,0,1.45].some(t=>
        paved(t,side*(h+1.05),.26)||!paved(t,side*(h-.65)))))continue;
      const gx=Math.floor(x/50),gy=Math.floor(y/50);
      const clashes=d=>{
        const dx=x-d.x,dy=y-d.y;
        const dot=Math.abs(ux*d.ux+uy*d.uy),sin=Math.abs(ux*d.uy-uy*d.ux);
        const lateral=Math.abs(dx*uy-dy*ux),other=Math.abs(dx*d.uy-dy*d.ux);
        if(dot>.85 && Math.min(lateral,other)<Math.min(6,h+d.h) && dx*dx+dy*dy<45*45)return true;
        if(dot<=.85 && Math.abs(dx*ux+dy*uy)<1.8+1.6*dot+d.h*sin &&
           Math.abs(dx*d.ux+dy*d.uy)<1.8+1.6*dot+h*sin)return true;
        // Separating axes of the two painted rectangles plus clearance.
        return Math.abs(dx*ux+dy*uy)<2.85+1.6*dot+d.h*sin &&
          Math.abs(dx*d.ux+dy*d.uy)<2.85+1.6*dot+h*sin &&
          lateral<h+d.h*dot+1.6*sin+.85 && other<d.h+h*dot+1.6*sin+.85;
      };
      let conflict=false;
      for(let i=gx-1;i<=gx+1&&!conflict;i++)for(let j=gy-1;j<=gy+1;j++)
        if(bins.get(i*65536+j)?.some(clashes)){conflict=true;break;}
      if(conflict)continue;
      const key=gx*65536+gy;
      if(!bins.has(key))bins.set(key,[]);
      bins.get(key).push(c);kept.push(c);
    }
    return this._crossings=kept;
  }
  // Roundabout clearance בתוך כיכר או צמוד אליה (עד pad מ' מהטבעת)
  inRing(x, y, pad = 0) { return this.rings.some(R => Math.hypot(x - R.x, y - R.y) < R.r + pad); }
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
  stopPointXY(o) { const [a, b] = this.edge(o.e), [ax, ay] = this.xy(a), [bx, by] = this.xy(b); return [ax + (bx - ax) * o.t, ay + (by - ay) * o.t]; }
  stopPoint(stop) {
    const [a, b] = this.edge(stop.e), [ax, ay] = this.xy(a), [bx, by] = this.xy(b);
    return [ax + (bx - ax) * stop.t, ay + (by - ay) * stop.t];
  }

  // Dijkstra על קשתות (לא על צמתים), כדי לדעת מאיפה הגענו: אסור לחזור באותו רחוב (פרסה), חוץ מבצומת גדולה
  route(sA, sB, closed = null) {
    if (closed && (closed.has(sA.e) || closed.has(sB.e))) return null;
    const pA = this.stopPoint(sA), pB = this.stopPoint(sB);
    if (sA.e === sB.e && sB.t >= sA.t) return Object.assign([pA, pB], { edges: [sA.e] });
    const E = this.E, dist = new Float64Array(E).fill(Infinity), prev = new Int32Array(E).fill(-1);
    const heap = new MinHeap(), [a1, b1] = this.edge(sA.e);
    const L1 = this.len(a1, b1) * (1 - sA.t);
    const relax = (from, u, v, d) => {
      for (const [w, l, e] of this.out[v]) {
        if (closed?.has(e)) continue;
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
    // edges: הקשת של כל קטע (הקטע הראשון — על הקשת של התחנה הראשונה)
    const mid = chain.map(e => this.xy(this.edge(e)[0]));
    return Object.assign([pA, ...mid, pB], { edges: [sA.e, ...chain] });
  }

  // ---------- הולכי רגל: הולכים על המדרכה שלאורך הרחובות (רשת לא מכוונת), וחוצים רק בצמתים (צומת של 3 רחובות ומעלה).
  // המדרכה — כמו בציור ב-world.js: מאבן השפה (חצי הרוחב + 0.35) עד הקצה (חצי הרוחב + 1.8; ראשי 2.2; רחוב מקומי צר 0.8)
  walkNet() {
    if (this.wn) return this.wn;
    const N = this.N, C = 16, grid = new Map();
    for (const r of this.roads) {
      if (r.cls === 'f') continue;
      const h = r.w / 2, mid = h + (r.kind === 3 ? 1.27 : r.kind === 0 && r.w < 6 ? 0.58 : 1.07);
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const [x0, y0] = r.pts[i], [x1, y1] = r.pts[i + 1], q = [x0, y0, x1, y1, h, mid, r.kind];
        for (let gx = Math.floor((Math.min(x0, x1) - h - .5) / C); gx <= Math.floor((Math.max(x0, x1) + h + .5) / C); gx++)
          for (let gy = Math.floor((Math.min(y0, y1) - h - .5) / C); gy <= Math.floor((Math.max(y0, y1) + h + .5) / C); gy++) { const k = gx * 65536 + gy; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(q); }
      }
    }
    const near = (x, y, f) => { for (const q of grid.get(Math.floor(x / C) * 65536 + Math.floor(y / C)) || []) {
      const [x0, y0, x1, y1] = q, L2 = (x1 - x0) ** 2 + (y1 - y0) ** 2 || 1, k = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / L2));
      if (f(q, Math.hypot(x0 + k * (x1 - x0) - x, y0 + k * (y1 - y0) - y), (x1 - x0) / Math.sqrt(L2), (y1 - y0) / Math.sqrt(L2))) return true; } return false; };
    // על האספלט של רחוב כלשהו (למשל המסלול השני של שדרה עם אי תנועה)
    const road = (x, y, m = 0.2) => near(x, y, (q, d) => d < q[4] + m);
    const nb = Array.from({ length: N }, () => []);
    for (let e = 0; e < this.E; e++) { const [a, b] = this.edge(e); if (!nb[a].includes(b)) { nb[a].push(b); nb[b].push(a); } }
    // מרכז המדרכה של הקטע a–b: לפי הרחוב שקו המרכז שלו עובר שם (באותו כיוון)
    const sideC = new Map();
    const side = (a, b) => {
      const k = a < b ? a * N + b : b * N + a; let v = sideC.get(k); if (v !== undefined) return v;
      const [ax, ay] = this.xy(a), [bx, by] = this.xy(b), l = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / l, uy = (by - ay) / l;
      v = 0; near((ax + bx) / 2, (ay + by) / 2, (q, d, tx, ty) => { if (d < 0.6 && Math.abs(tx * ux + ty * uy) > 0.9) { v = q[5]; return true; } return false; });
      if (!v) v = 4.6;
      sideC.set(k, v); return v;
    };
    // לכל קטע: המרחק החתום (חיובי — ימין). קטע שהמדרכה שלו בצד הזה נופלת על כביש אחר — עוברים לצד השני
    const signed = (center, ds) => ds.map((d, k) => {
      if (k === 0 || k === ds.length - 1) return d;
      const [ax, ay] = center[k], [bx, by] = center[k + 1], l = Math.hypot(bx - ax, by - ay) || 1, nx = (by - ay) / l, ny = -(bx - ax) / l;
      const bad = g => [0.25, 0.5, 0.75].filter(t => road(ax + (bx - ax) * t + nx * d * g, ay + (by - ay) * t + ny * d * g, -0.1)).length >= 2;
      return bad(1) && !bad(-1) ? -d : d;
    });
    // חצי הרוחב של הרחוב שעובר בנקודה בכיוון (ux, uy) — 0 אם אין
    const half = (x, y, ux, uy) => { let v = 0; near(x, y, (q, d, tx, ty) => { if (d < q[4] && Math.abs(tx * ux + ty * uy) > 0.8) { v = Math.max(v, q[4]); } return false; }); return v; };
    // סוג הרחוב (rinfo: 0 שירות, 1 מקומי, 2 עורק, 3 ראשי) — לצבע האספלט של מפרץ חניה
    const kind = (x, y, ux, uy) => { let v = 1, w = 0; near(x, y, (q, d, tx, ty) => { if (d < q[4] && Math.abs(tx * ux + ty * uy) > 0.8 && q[4] > w) { w = q[4]; v = q[6]; } return false; }); return v; };
    return (this.wn = { nb, side, road, signed, half, kind });
  }
  // רשת המדרכות: בכל צומת "פינות" — נקודה על המדרכה בין כל שני רחובות סמוכים. מדרכה מחברת פינה לפינה לאורך הרחוב,
  // חצייה מותרת רק בין המדרכות משני צדי מעבר מסומן.
  // מדרכה שנופלת על אספלט או על האי של כיכר — יקרה, כדי שהדרך תעדיף את המדרכה האמיתית.
  sideNet() {
    if (this.sn) return this.sn;
    const W = this.walkNet(), N = this.N, legs = [], base = new Int32Array(N + 1), RN = this.ringNode || [];
    // המרחק של המדרכה ממרכז הרחוב, לכל צד: אם שם יש רחוב מקביל (נתיב תחבורה ציבורית, מפרצים, המסלול השני של השדרה) — המדרכה רחוקה יותר, אחריו
    const wc = new Map(), wfit = (u, v, sg) => {
      const key = (u * N + v) * 2 + (sg > 0 ? 1 : 0); let r = wc.get(key); if (r !== undefined) return r;
      const [ux, uy] = this.xy(u), [vx, vy] = this.xy(v), l = Math.hypot(vx - ux, vy - uy) || 1, dx = (vx - ux) / l, dy = (vy - uy) / l, nx = -dy * sg, ny = dx * sg, w = W.side(u, v);
      r = w;
      if (l > 4) for (const k of [0, 1.5, 3, 4.5, 6, 8, 10]) { const ww = w + k;
        if ([0.25, 0.5, 0.75].every(t => !W.half(ux + (vx - ux) * t + nx * ww, uy + (vy - uy) * t + ny * ww, dx, dy))) { r = ww; break; } }
      wc.set(key, r); wc.set((v * N + u) * 2 + (sg > 0 ? 0 : 1), r); return r;
    };
    for (let u = 0; u < N; u++) {
      const [ux, uy] = this.xy(u);
      legs[u] = W.nb[u].map(v => { const [vx, vy] = this.xy(v), l = Math.hypot(vx - ux, vy - uy) || 1; return { v, dx: (vx - ux) / l, dy: (vy - uy) / l, a: Math.atan2(vy - uy, vx - ux), wl: wfit(u, v, 1), wr: wfit(u, v, -1) }; }).sort((p, q) => p.a - q.a);
      base[u + 1] = base[u] + (legs[u].length ? Math.max(2, legs[u].length) : 0);
    }
    const C = base[N], pos = new Float64Array(2 * C), adj = Array.from({ length: C }, () => []);
    const L = (u, i) => base[u] + i, R = (u, i) => { const n = legs[u].length; return base[u] + (n === 1 ? 1 : (i - 1 + n) % n); };
    for (let u = 0; u < N; u++) {
      const g = legs[u], n = g.length, [ux, uy] = this.xy(u); if (!n) continue;
      if (n === 1) { const { dx, dy, wl, wr } = g[0]; pos.set([ux - dy * wl, uy + dx * wl], 2 * L(u, 0)); pos.set([ux + dy * wr, uy - dx * wr], 2 * (base[u] + 1)); continue; }
      for (let i = 0; i < n; i++) {
        const A = g[i], B = g[(i + 1) % n];
        const p1x = ux - A.dy * A.wl, p1y = uy + A.dx * A.wl, p2x = ux + B.dy * B.wr, p2y = uy - B.dx * B.wr;
        const cr = A.dx * B.dy - A.dy * B.dx; let x, y;
        if (Math.abs(cr) < 0.25) { x = (p1x + p2x) / 2; y = (p1y + p2y) / 2; }
        else { const t = ((p2x - p1x) * B.dy - (p2y - p1y) * B.dx) / cr; x = p1x + A.dx * t; y = p1y + A.dy * t; }
        const m = Math.max(A.wl, B.wr) * 2.2, d = Math.hypot(x - ux, y - uy);
        if (d > m) { let bx = (p1x + p2x) / 2 - ux, by = (p1y + p2y) / 2 - uy; const bl = Math.hypot(bx, by) || 1; x = ux + bx / bl * m * 0.6; y = uy + by / bl * m * 0.6; }
        pos[2 * L(u, i)] = x; pos[2 * L(u, i) + 1] = y;
      }
    }
    const pads=[], P = c => c<C?[pos[2 * c],pos[2 * c + 1]]:pads[c-C];
    // פינה על האי של כיכר (קרובה למרכז יותר מהצומת עצמה) — לא הולכים דרכה
    const isl = new Uint8Array(C);
    for (let u = 0; u < N; u++) { const r = RN[u] && this.rings[RN[u] - 1]; if (!r) continue; const [ux, uy] = this.xy(u), du = Math.hypot(ux - r.x, uy - r.y);
      for (let c = base[u]; c < base[u + 1]; c++) if (Math.hypot(pos[2 * c] - r.x, pos[2 * c + 1] - r.y) < du - 0.5) isl[c] = 1; }
    // פינה שנופלת על האספלט (בתוך צומת גדולה) — יקרה, כדי שלא יחצו דרכה באלכסון
    for (let c = 0; c < C; c++) if (!isl[c] && W.road(pos[2 * c], pos[2 * c + 1], 0)) isl[c] = 2;
    // נוגע באספלט (גם קו ההפרדה בין שני מסלולים צמודים, בלי אי באמצע)
    const onRoad = (p, q) => [0.3, 0.5, 0.7].filter(t => W.road(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, 0.4)).length;
    const link = (a, b, cost, via, zeb) => { cost += (isl[a] === 1 || isl[b] === 1 ? 80 : 0) + (zeb ? 0 : (isl[a] === 2 ? 25 : 0) + (isl[b] === 2 ? 25 : 0)); adj[a].push([b, cost, via]); adj[b].push([a, cost, via && via.slice().reverse()]); };
    const zc = new Uint8Array(C), zd = [];      // פינה שמעבר חציה מגיע אליה, ואיזה מעבר
    // חציות: בכל צומת, מעבר לכל רחוב שנכנס אליה; במעבר חציה קרוב — דרכו
    const CW = this.crossings(), cg = new Map(); for (const c of CW) { const key = Math.floor(c.x / 30) * 65536 + Math.floor(c.y / 30); (cg.get(key) || cg.set(key, []).get(key)).push(c); }
    const zebra = (ux, uy, o) => { let best = null, bd = 30;
      for (let gx = Math.floor(ux / 30) - 1; gx <= Math.floor(ux / 30) + 1; gx++) for (let gy = Math.floor(uy / 30) - 1; gy <= Math.floor(uy / 30) + 1; gy++)
        for (const c of cg.get(gx * 65536 + gy) || []) { if (Math.abs(c.ux * o.dx + c.uy * o.dy) < 0.85) continue;
          const al = (c.x - ux) * o.dx + (c.y - uy) * o.dy, lat = (c.x - ux) * -o.dy + (c.y - uy) * o.dx;
          if (al < -1 || al > 26 || Math.abs(lat) > c.h + 1) continue; if (al < bd) { bd = al; best = c; } }
      return best; };
    const leg = (p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), r = L > 3 ? onRoad(p, q) : 0; return L * (r >= 2 ? 10 : 1 + r * 1.5); };      // הדרך מהפינה אל תחילת החצייה — יקרה אם היא על האספלט
    for (let u = 0; u < N; u++) {
      const g = legs[u], n = g.length, [ux, uy] = this.xy(u); if (!n) continue;
      if (n === 1) { const a = L(u, 0), b = base[u] + 1, pa = P(a), pb = P(b); link(a, b, Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) + 20); continue; }
      for (let i = 0; i < n; i++) {
        if (n === 2 && i === 1) break;
        const o = g[i], a = R(u, i), b = L(u, i), pa = P(a), pb = P(b);
        let z = zebra(ux, uy, o);
        if (z) { const nx = -z.uy, ny = z.ux, e = z.h + 0.7, rx = o.dy, ry = -o.dx, sg = nx * rx + ny * ry >= 0 ? 1 : -1;
          const zA = [z.x + nx * e * sg, z.y + ny * e * sg], zB = [z.x - nx * e * sg, z.y - ny * e * sg];
          const d = leg(pa, zA) + 2 * e + leg(zB, pb);
          if (Math.hypot(zA[0] - pa[0], zA[1] - pa[1]) > 14 || Math.hypot(zB[0] - pb[0], zB[1] - pb[1]) > 14) z = null; else {
          zc[a] = zc[b] = 1; zd[a] = zd[b] = z; link(a, b, d + 1, [zA, zB], true); continue; } }      // מעבר רחוק מהפינה (בצומת גדולה) — לא שלה
      }
    }
    // מדרכות
    for (let u = 0; u < N; u++) for (let i = 0; i < legs[u].length; i++) {
      const v = legs[u][i].v; if (v < u) continue;
      const j = legs[v].findIndex(o => o.v === u); if (j < 0) continue;
      const ring = RN[u] && RN[u] === RN[v] ? this.rings[RN[u] - 1] : null;
      for (const [a, b] of [[L(u, i), R(v, j)], [R(u, i), L(v, j)]]) {
        const pa = P(a), pb = P(b), d = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
        const r = onRoad(pa, pb); const zz = zc[a] && zc[b] && d < 12 && r < 2; let k = zz ? 1 : r >= 2 ? 10 : 1 + r * 1.5;      // בין שני מעברי חציה (אי תנועה בכניסה לכיכר) — רגיל
        if (ring) { const [ux, uy] = this.xy(u), [vx, vy] = this.xy(v), mx = (pa[0] + pb[0]) / 2, my = (pa[1] + pb[1]) / 2;
          if (Math.hypot(mx - ring.x, my - ring.y) < Math.hypot((ux + vx) / 2 - ring.x, (uy + vy) / 2 - ring.y)) k = 8; }
        link(a, b, d * k, undefined, zz);
      }
    }
    // שני מעברי חציה שנגמרים על אותו אי תנועה (בכניסה לכיכר) — הולכים ישר מאחד לשני
    { const G = new Map(), key = (x, y) => Math.floor(x / 6) * 65536 + Math.floor(y / 6), node = new Int32Array(C);
      for (let u = 0; u < N; u++) for (let c = base[u]; c < base[u + 1]; c++) node[c] = u;
      for (let c = 0; c < C; c++) { const k = key(pos[2 * c], pos[2 * c + 1]); (G.get(k) || G.set(k, []).get(k)).push(c); }
      for (let c = 0; c < C; c++) { const x = pos[2 * c], y = pos[2 * c + 1];
        for (let gx = Math.floor(x / 6) - 1; gx <= Math.floor(x / 6) + 1; gx++) for (let gy = Math.floor(y / 6) - 1; gy <= Math.floor(y / 6) + 1; gy++)
          for (const o of G.get(gx * 65536 + gy) || []) { if (o <= c || node[o] === node[c] || !zc[c] || !zc[o]) continue;
            const d = Math.hypot(pos[2 * o] - x, pos[2 * o + 1] - y); if (d > 6) continue;
            const z1 = zd[c], z2 = zd[o]; if (!z1 || !z2 || z1 === z2 || Math.abs(z1.ux * z2.ux + z1.uy * z2.uy) < 0.8) continue;      // שני מעברים מקבילים — שני חצאי אותו רחוב
            adj[c].push([o, d * 1.2]); adj[o].push([c, d * 1.2]); } } }
    // Link real kerb landings to nearby pavement, including the opposite
    // half of a divided street. Index only points outside the road surface.
    const nodes=new Map(), cell=(x,y)=>Math.floor(x/16)*65536+Math.floor(y/16);
    const index=i=>{
      const p=P(i);
      if(W.road(...p,.28))return;
      const k=cell(...p);
      if(!nodes.has(k))nodes.set(k,[]);
      nodes.get(k).push(i);
    };
    for(let i=0;i<C;i++)if(!isl[i])index(i);
    const nearby=(p,r=14)=>{
      const hits=[],k=cell(...p);
      for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(const i of nodes.get(k+x*65536+y)||[]){
        const q=P(i),d=Math.hypot(q[0]-p[0],q[1]-p[1]);
        if(d<r)hits.push([i,d]);
      }
      return hits;
    };
    const landing=(z,side)=>{
      const p=[z.x-z.uy*side*(z.h+.8),z.y+z.ux*side*(z.h+.8)];
      const id=adj.length;
      pads.push(p);adj.push([]);
      for(const [j,d] of nearby(p))link(id,j,d);
      index(id);return id;
    };
    for(const z of CW)link(landing(z,1),landing(z,-1),2*z.h+2.6,undefined,true);
    return (this.sn = { legs, base, pos, adj, L, R, P, onRoad, wfit,nearby });
  }
  // הקשת הקרובה לנקודה (בשני הכיוונים): { e, t, s } — s: ‎1 הנקודה מימין לכיוון הקשת, ‎-1 משמאל
  nearEdge(x, y) {
    if (!this.eg) {
      const C = 40; this.eg = new Map();
      for (let e = 0; e < this.E; e++) { const [a, b] = this.edge(e), [ax, ay] = this.xy(a), [bx, by] = this.xy(b);
        for (let gx = Math.floor(Math.min(ax, bx) / C); gx <= Math.floor(Math.max(ax, bx) / C); gx++) for (let gy = Math.floor(Math.min(ay, by) / C); gy <= Math.floor(Math.max(ay, by) / C); gy++) { const k = gx * 65536 + gy; if (!this.eg.has(k)) this.eg.set(k, []); this.eg.get(k).push(e); } }
    }
    let best = null, bd = Infinity;
    for (let r = 0; r <= 3 && !best; r++) for (let gx = Math.floor(x / 40) - r; gx <= Math.floor(x / 40) + r; gx++) for (let gy = Math.floor(y / 40) - r; gy <= Math.floor(y / 40) + r; gy++)
      for (const e of this.eg.get(gx * 65536 + gy) || []) {
        const [a, b] = this.edge(e), [ax, ay] = this.xy(a), [bx, by] = this.xy(b), L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1e-9;
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2)), d = Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y);
        if (d < bd) { bd = d; best = { e, t, s: (bx - ax) * (y - ay) - (by - ay) * (x - ax) > 0 ? -1 : 1 }; }
      }
    return best;
  }
  // מסלול הליכה על המדרכות מ-A ל-B. כל אחד — תחנה (בצד ימין של הקשת שלה) או { e, t, s } (nearEdge).
  // הדרך הקצרה ברחובות; ממשיכים בצד של A, ועוברים לצד של B בצומת האחרונה בדרך (חוצים שם). null — אין דרך קצרה מ-max
  walkPath(A, B, max = 1500) {
    // תחנה: לפי המקום שלה עצמה (הרציף), לא לפי הקשת של הקו — לפעמים הרציף על רחוב צדדי או במפרץ ליד
    const snap = o => { if (o.x == null) return o;
      const [a, b] = this.edge(o.e), [ax, ay] = this.xy(a), [bx, by] = this.xy(b), l = Math.hypot(bx - ax, by - ay) || 1, w = this.walkNet().side(a, b), c = this.stopPointXY(o), sg = o.s ?? 1;
      if (!this.walkNet().road(c[0] + (by - ay) / l * w * sg, c[1] - (bx - ax) / l * w * sg, 0.4)) return o;      // המדרכה של הקשת בסדר
      const n = this.nearEdge(o.x, o.y); return n && Math.hypot(...this.stopPointXY(n).map((v, i) => v - [o.x, o.y][i])) < 25 ? n : o; };
    A = snap(A); B = snap(B);
    const S = this.sideNet(), W = this.walkNet(), C = S.adj.length;
    const end = o => {
      const [a, b] = this.edge(o.e), [ax, ay] = this.xy(a), [bx, by] = this.xy(b), l = Math.hypot(bx - ax, by - ay) || 1, dx = (bx - ax) / l, dy = (by - ay) / l;
      const cx = ax + (bx - ax) * o.t, cy = ay + (by - ay) * o.t, s = o.s ?? 1;
      const i = S.legs[a].findIndex(q => q.v === b), j = S.legs[b].findIndex(q => q.v === a); if (i < 0 || j < 0) return null;
      const side = sg => { const ws = S.wfit(a, b, -sg); return { p: [cx + dy * ws * sg, cy - dx * ws * sg], c: sg > 0 ? [S.R(a, i), S.L(b, j)] : [S.L(a, i), S.R(b, j)] }; };
      return {s,me:side(s)};
    };
    const eA = end(A), eB = end(B); if (!eA || !eB) return null;
    const P = c => c === C ? eA.me.p : c === C + 2 ? eB.me.p : S.P(c);
    const D = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
    // Edges from the stop are validated before they enter the route.
    const DW = (p, q) => { const r = S.onRoad(p, q); return D(p, q) * (r >= 2 ? 10 : 1 + r * 1.5) + (W.road(q[0], q[1], 0) ? 25 : 0); };
    const extra = new Map(), add = (a, b, cost, via) => { (extra.get(a) || extra.set(a, []).get(a)).push([b, cost, via]); };
    for (const c of eA.me.c) add(C, c, DW(eA.me.p, S.P(c)));
    for (const c of eB.me.c) add(c, C + 2, DW(eB.me.p, S.P(c)));
    for(const [c,d] of S.nearby(eA.me.p))add(C,c,d);
    for(const [c,d] of S.nearby(eB.me.p))add(c,C+2,d);
    if (A.e === B.e || this.edge(A.e).join() === this.edge(B.e).slice().reverse().join()) {
      const same = this.edge(A.e).join() === this.edge(B.e).join() ? eA.s === eB.s : eA.s !== eB.s;
      if(same)add(C,C+2,D(eA.me.p,eB.me.p));
    }
    const dist = new Map([[C, 0]]), prev = new Map(), heap = new MinHeap(); heap.push(0, C);
    const lim = max * 1.6 + 80;
    while (heap.size) {
      const [k, u] = heap.pop(); if (k > (dist.get(u) ?? Infinity) + 1e-9) continue;
      if (u === C + 2) break; if (k > lim) return null;
      const nb = u < C ? S.adj[u] : []; const ex = extra.get(u);
      for (const list of ex ? [nb, ex] : [nb]) for (const edge of list) {
        const [v,cost,via]=edge,nk=k+cost;
        if(nk>=(dist.get(v)??Infinity))continue;
        // Validate lazily. A penalty still allowed routes down traffic lanes.
        edge[3] ??= via ? this.walkSafe([P(u),...via,P(v)]) : this.walkClear(P(u),P(v));
        if(!edge[3])continue;
        dist.set(v,nk);prev.set(v,[u,via]);heap.push(nk,v);
      }
    }
    if (!prev.has(C + 2)) return null;
    const out = []; let u = C + 2;
    while (u !== C) { out.push(P(u)); const [pu, via] = prev.get(u); if (via) for (let k = via.length - 1; k >= 0; k--) out.push(via[k]); u = pu; }
    out.push(P(C)); out.reverse();
    const pts = out.filter((p, i, a) => !i || D(p, a[i - 1]) > .001);
    const safe=this.aroundBays(pts);
    return this.walkSafe(safe) && !W.road(...safe[0],.26) && !W.road(...safe.at(-1),.26)?safe:null;
  }
  // הליכה מהתחנה לאורך הרחוב שלה (dir: 1 — בכיוון הקשת, ‎-1 — נגדו), על המדרכה של התחנה, מ-d0 עד d1 מטרים.
  // בצומת — ממשיכים ישר ככל האפשר (וחוצים את הרחוב הצדדי). הסוף לא על האספלט (ממשיכים עוד קצת אם צריך)
  walkAlong(stop, dir, d0, d1) {
    const W = this.walkNet(), [a, b] = this.edge(stop.e), p = this.stopPoint(stop), sd = dir > 0 ? 1 : -1;
    let prev = dir > 0 ? a : b, cur = dir > 0 ? b : a, len = Math.hypot(this.xy(cur)[0] - p[0], this.xy(cur)[1] - p[1]);
    const center = [p, this.xy(cur)], ds = [W.side(a, b) * sd];
    while (len < d1 + 30) {
      const [px, py] = this.xy(prev), [cx, cy] = this.xy(cur), h = Math.atan2(cy - py, cx - px);
      let nx = -1, bd = 1.2;
      for (const w of W.nb[cur]) { if (w === prev) continue; const [wx, wy] = this.xy(w); let da = Math.abs(Math.atan2(wy - cy, wx - cx) - h); if (da > Math.PI) da = 2 * Math.PI - da; if (da < bd) { bd = da; nx = w; } }
      if (nx < 0) break;
      len += this.len(cur, nx); ds.push(W.side(cur, nx) * sd); center.push(this.xy(nx)); prev = cur; cur = nx;
    }
    const line = offsetSegs(center, W.signed(center, ds));
    let e = d1, out = cut(line, d0, e);
    while (out.length && e < d1 + 30 && W.road(...out[out.length - 1], 0)) { e += 2; out = cut(line, d0, e); }
    return this.sidewalkPrefix(this.aroundBays(this.viaZebra(out)));
  }
  // Both decorative walkers and passengers use the same painted crossings.
  // Sample the whole leg, including the approach to each kerb. The margin
  // is wider than half the sampling interval so a corner cannot be skipped.
  walkClear(a,b,marked=true) {
    const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
    const n=Math.max(1,Math.ceil(len/.48)),W=this.walkNet();
    let stripe=null;
    for(let i=0;i<=n;i++){
      const x=a[0]+dx*i/n,y=a[1]+dy*i/n;
      if(!W.road(x,y,.28))continue;
      if(!marked)return false;
      const fits=c=>Math.abs((x-c.x)*c.ux+(y-c.y)*c.uy)<.25 &&
        Math.abs((y-c.y)*c.ux-(x-c.x)*c.uy)<c.h+.45 &&
        Math.abs(dx*c.ux+dy*c.uy)<len*.02;
      if(stripe&&fits(stripe))continue;
      if(!this.cwGrid)this.indexCrossings();
      const gx=Math.floor(x/20),gy=Math.floor(y/20);
      stripe=null;
      for(let u=gx-1;u<=gx+1&&!stripe;u++)for(let v=gy-1;v<=gy+1;v++){
        stripe=this.cwGrid.get(u*65536+v)?.find(fits);
        if(stripe)break;
      }
      if(!stripe)return false;
    }
    return true;
  }
  walkSafe(pts,marked=true) {
    if(!pts||pts.length<2)return false;
    for(let i=1;i<pts.length;i++)if(!this.walkClear(pts[i-1],pts[i],marked))return false;
    return true;
  }
  // End short departure animations on the sidewalk before an unsafe turn.
  sidewalkPrefix(pts) {
    const W=this.walkNet();
    if(!pts?.length||W.road(...pts[0],.28))return [];
    const out=[pts[0]];
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i];
      if(this.walkClear(a,b)){out.push(b);continue;}
      const l=Math.hypot(b[0]-a[0],b[1]-a[1]);
      for(let d=1;d<l;d++){
        const p=[a[0]+(b[0]-a[0])*d/l,a[1]+(b[1]-a[1])*d/l];
        if(!this.walkClear(out.at(-1),p,false))break;
        out.push(p);
      }
      break;
    }
    while(out.length&&W.road(...out.at(-1),.28))out.pop();
    return out;
  }
  indexCrossings() {
    this.cwGrid=new Map();
    for(const c of this.crossings()){
      const key=Math.floor(c.x/20)*65536+Math.floor(c.y/20);
      if(!this.cwGrid.has(key))this.cwGrid.set(key,[]);
      this.cwGrid.get(key).push(c);
    }
  }
  // Route side-street crossings through the nearest marked kerbs.
  viaZebra(pts) {
    if(!this.cwGrid)this.indexCrossings();
    if(!pts?.length)return [];
    const W = this.walkNet(), on = (x, y) => W.road(x, y, -0.3), n = pts.length, out = [pts[0]];
    const hits = (p, q) => [0.25, 0.5, 0.75].some(t => on(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t));
    for (let i = 0; i + 1 < n;) {
      const p = pts[i];
      if (on(p[0], p[1]) || !hits(p, pts[i + 1])) { out.push(pts[++i]); continue; }
      let j = i + 1; while (j < n - 1 && on(pts[j][0], pts[j][1])) j++;
      const q = pts[j]; let mx = 0, my = 0, L = 0;
      for (let k = i; k <= j; k++) { mx += pts[k][0]; my += pts[k][1]; if (k > i) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); }
      mx /= j - i + 1; my /= j - i + 1;
      let best = null, bd = 25;
      for (let gx = Math.floor(mx / 20) - 2; gx <= Math.floor(mx / 20) + 2; gx++) for (let gy = Math.floor(my / 20) - 2; gy <= Math.floor(my / 20) + 2; gy++)
        for (const c of this.cwGrid.get(gx * 65536 + gy) || []) {
          const nx = -c.uy, ny = c.ux, sp = (p[0] - c.x) * nx + (p[1] - c.y) * ny, sq = (q[0] - c.x) * nx + (q[1] - c.y) * ny;
          if (sp * sq >= 0 || Math.abs(sp) < c.h * 0.6 || Math.abs(sq) < c.h * 0.6) continue;      // לא משני צדי הרחוב של המעבר
          const d = Math.hypot(c.x - mx, c.y - my); if (d < bd) { bd = d; best = { c, sp, nx, ny }; }
        }
      if (best) {
        const { c, sp, nx, ny } = best, e = Math.sign(sp) * (c.h + 0.7), A = [c.x + nx * e, c.y + ny * e], B = [c.x - nx * e, c.y - ny * e];
        const via = Math.hypot(A[0] - p[0], A[1] - p[1]) + 2 * (c.h + 0.7) + Math.hypot(q[0] - B[0], q[1] - B[1]);
        if (via < L + 40) { out.push(A, B, q); i = j; continue; }
      }
      for (let k = i + 1; k <= j; k++) out.push(pts[k]);
      i = j;
    }
    return out;
  }
  // מפרצי חניה שנחתכו במדרכה (sim.js, layPath — bayShapes): הולך רגל עוקף אותם על המדרכה שנשארת מאחוריהם.
  // נקודה שנופלת במפרץ (ועוד 0.5 מ') זזה החוצה אל השפה + העומק + 0.75 (באמצע המפרץ — 3.75 מ' מהשפה), וליד מפרץ מוסיפים נקודות כל מטר
  // גם מקומות החניה בחניון (blocks — sim.js, lotFor): נקודה בתוך מקום זזה אל הצד הקרוב שלו (0.6 מ' מחוץ לו)
  // לולאה או בליטה קטנה בדרך (קורה בקטעי רחוב קצרים מאוד ליד כיכר): חותכים אותה
  unloop(pts) {
    const X = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-9) return null;
      const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den; return t > 0 && t < 1 && u > 0 && u < 1 ? [a[0] + r[0] * t, a[1] + r[1] * t] : null; };
    const out = pts.slice();
    for (let i = 0; i + 3 < out.length; i++) for (let j = Math.min(out.length - 2, i + 8); j >= i + 2; j--) {
      const q = X(out[i], out[i + 1], out[j], out[j + 1]); if (!q) continue;
      let L = 0; for (let k = i + 1; k <= j; k++) L += Math.hypot(out[k][0] - out[k - 1][0], out[k][1] - out[k - 1][1]);
      if (L < 40) { out.splice(i + 1, j - i, q); break; }
    }
    // בליטה: יוצאים מהדרך וחוזרים כמעט לאותו מקום — הולכים ישר
    const d = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let i = 0; i + 2 < out.length; i++) for (let j = Math.min(out.length - 1, i + 5); j >= i + 2; j--) {
      let L = 0; for (let k = i + 1; k <= j; k++) L += d(out[k - 1], out[k]);
      const D = d(out[i], out[j]); if (D < 12 && D < L * 0.4) { out.splice(i + 1, j - i - 1); break; }
    }
    return out;
  }
  aroundBays(pts) {
    if (pts?.length > 3) pts = this.unloop(pts);
    const B = [...this.bays || [], ...this.blocks || []]; if (!B.length || !pts?.length) return pts;
    const near = (x, y) => B.some(b => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1), out = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[i - 1];
      if (q) { const l = Math.hypot(p[0] - q[0], p[1] - q[1]), n = Math.floor(l);
        if (n > 1 && (near(...q) || near(...p) || near((p[0] + q[0]) / 2, (p[1] + q[1]) / 2))) for (let k = 1; k < n; k++) out.push(this.offBay([q[0] + (p[0] - q[0]) * k / n, q[1] + (p[1] - q[1]) * k / n])); }
      out.push(this.offBay(p.slice()));
    }
    // קטע שחותך פינה של מקום חניה — נקודת אמצע מוזזת (עד שלוש פעמים)
    const inBlk = (x, y) => (this.blocks || []).some(k => { const dx = x - k.x, dy = y - k.y; return Math.abs(dx * k.fx + dy * k.fy) < k.hf + 0.2 && Math.abs(dy * k.fx - dx * k.fy) < k.hr + 0.2; });
    let res = out;
    for (let r = 0; r < 3 && this.blocks?.length; r++) { const o = [res[0]];
      for (let i = 1; i < res.length; i++) { const a = res[i - 1], b = res[i], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if ([0.25, 0.5, 0.75].some(t => inBlk(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))) o.push(this.offBay(m)); o.push(b); }
      res = o; }
    return res;
  }
  offBay(p) {
    for (let n = 0; n < 2; n++) for (const k of this.blocks || []) {
      const dx = p[0] - k.x, dy = p[1] - k.y, df = dx * k.fx + dy * k.fy, dr = dx * -k.fy + dy * k.fx;
      if (Math.abs(dr) < k.hr + 0.3 && Math.abs(df) < k.hf + 0.3) {
        const mf = (df < 0 ? -1 : 1) * (k.hf + 0.6) - df, mr = (dr < 0 ? -1 : 1) * (k.hr + 0.6) - dr;
        if (Math.abs(mf) < Math.abs(mr)) { p[0] += k.fx * mf; p[1] += k.fy * mf; } else { p[0] -= k.fy * mr; p[1] += k.fx * mr; } }
    }
    for (const b of this.bays || []) {
      if (p[0] < b.x0 || p[0] > b.x1 || p[1] < b.y0 || p[1] > b.y1) continue;
      let j = 0, bd = Infinity; for (let k = 0; k < b.pts.length; k++) { const d = (b.pts[k][0] - p[0]) ** 2 + (b.pts[k][1] - p[1]) ** 2; if (d < bd) { bd = d; j = k; } }
      const [x, y, nx, ny, d] = b.pts[j], o = (p[0] - x) * nx + (p[1] - y) * ny, al = (p[0] - x) * -ny + (p[1] - y) * nx;
      if ((j === 0 || j === b.pts.length - 1) && Math.abs(al) > 0.5) continue;
      if (o > -0.5 && o < d + 0.5) { const k = d + 0.75 - o; p[0] += nx * k; p[1] += ny * k; }
    }
    return p;
  }
}

// קו שבור במרחק מהצד — מרחק משלו לכל קטע (חיובי — ימינה, שלילי — שמאלה); בפינה — נקודת המפגש של שני הקווים המוזזים
export function offsetSegs(pts, ds) {
  const n = pts.length, T = [];
  for (let i = 0; i + 1 < n; i++) { const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dy) || 1; T.push([dx / l, dy / l]); }
  if (!T.length) return pts.map(p => p.slice());
  const off = (i, k) => [pts[i][0] + T[k][1] * ds[k], pts[i][1] - T[k][0] * ds[k]];
  const out = [off(0, 0)];
  for (let i = 1; i + 1 < n; i++) {
    const t0 = T[i - 1], t1 = T[i], A = off(i, i - 1), B = off(i, i), cr = t0[0] * t1[1] - t0[1] * t1[0];
    // כמעט ישר — נקודה אחת (או חצייה ישרה); פנייה חדה מאוד — מקיפים את הפינה בשתי נקודות
    if (Math.abs(cr) < 0.05) { if (Math.sign(ds[i - 1]) !== Math.sign(ds[i])) out.push(A, B); else out.push([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]); continue; }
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

// נתיב האוטובוס על קו המרכז: לכל קטע — ההזזה של הקשת שלו (dseg). בנקודה בין שני קטעים — הקטנה מביניהן,
// והמעבר מהזזה אחת לשנייה נעשה ב-8 המטרים הקרובים לנקודה (נוספות נקודות ביניים). מחזיר נקודות, הזזה לכל נקודה,
// ולכל נקודה מקורית — האינדקס החדש שלה. אותו חישוב בדיוק כמו lane_path ב-tools/build_city.py
export const TAPER = 8;
export function lanePath(pts, dseg) {
  const n = pts.length, dv = pts.map((_, i) => i === 0 ? dseg[0] : i === n - 1 ? dseg[n - 2] : Math.min(dseg[i - 1], dseg[i]));
  const out = [], offs = [], idx = [];
  for (let i = 0; i + 1 < n; i++) {
    idx.push(out.length); out.push(pts[i]); offs.push(dv[i]);
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], L = Math.hypot(bx - ax, by - ay), d = dseg[i];
    if (L < 1) continue;
    const ts = [];
    if (dv[i] < d - 1e-6) ts.push(Math.min(TAPER, L / 2));
    if (dv[i + 1] < d - 1e-6) ts.push(Math.max(L - TAPER, L / 2));
    ts.sort((a, b) => a - b);
    let last = -1;
    for (const t of ts) {
      if (t - last < 0.5 || t < 0.5 || t > L - 0.5) continue;
      out.push([ax + (bx - ax) * t / L, ay + (by - ay) * t / L]); offs.push(d); last = t;
    }
  }
  idx.push(out.length); out.push(pts[n - 1]); offs.push(dv[n - 1]);
  return { pts: out, offs, idx };
}

// הזזה ימינה (נסיעה בימין) — נתיב האוטובוס, לא קו המרכז של הכביש. d — מספר, או הזזה לכל נקודה
export function offsetRight(pts, dd) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const d = typeof dd === 'number' ? dd : dd[i];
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
