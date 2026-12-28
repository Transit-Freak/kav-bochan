/* הקו המדלג — ניסוי: קווים עירוניים שחולפים ליד תחנה פעילה בלי לעצור בה.
   הנתונים: skip-stops/data.json, נוצר ע"י tools/skiplines.py ב-GitHub Actions. */
const { useState, useEffect, useMemo, useRef, useDeferredValue } = React;
const BUILD = window.SK_BUILD || "0";
const PAGE = 100;

const MYC = window.KBMyCity ? KBMyCity("skip-stops") : "";
// ההגדרות מהאזור האישי (account/panels/skip-stops.js) — מצב הפתיחה. קישור עם מסך מסוים (#…) גובר עליהן
const TP = !location.hash && window.KBToolPrefs ? KBToolPrefs("skip-stops") : {};
const TP_R = Math.min(3000, Math.max(100, +TP.r || 300));   // רדיוס העיגול על המפה
// הקווים שלי (my-place.js): מספר הקו + המפעיל
const MYL = window.KBMyLines ? KBMyLines() : [];
const MYL_SET = new Set(MYL.map((l) => l.n + "@" + l.o));
const isMyLine = (it) => MYL_SET.has(it.line + "@" + it.op);
// ההודעה על המפה בטלפון (gesture handling) — היא ב-CSS, ולכן מתורגמת כאן (i18n/skip-stops-en.js)
const T_ = (s) => (window.KBI18N ? KBI18N.part(s) : s);
const GH_TEXT = { touch: T_("להזזת המפה גללו בשתי אצבעות"), scroll: T_("לזום: Ctrl + גלילה"), scrollMac: T_("לזום: ⌘ + גלילה") };
function fmtM(m) { return m >= 1000 ? (m / 1000).toFixed(1) + ' ק"מ' : Math.round(m) + " מ'"; }

/* ---------- מפה ---------- */
function SkipMap({ it, route, lineStops }) {
  const ref = useRef(null);
  const mapRef = useRef(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    const map = L.map(ref.current, {
      scrollWheelZoom: false,
      gestureHandling: coarse,
      gestureHandlingOptions: {
        text: GH_TEXT,
      },
    });
    mapRef.current = map;
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    // המסלול המלא של הקו — קו דק ובהיר מתחת לקטע המודגש
    const rt = (route || []).filter((p) => p.length === 2);
    if (rt.length > 1) {
      L.polyline(rt, { color: "#f59e0b", weight: 3, opacity: 0.5, dashArray: "1 6" }).addTo(map);
    }
    const seg = (it.seg || []).filter((p) => p.length === 2);
    if (seg.length > 1) {
      L.polyline(seg, { color: "#d97706", weight: 5, opacity: 0.85 }).addTo(map);
    }
    // כל תחנות העצירה של הקו — נקודות קטנות עם שם בריחוף
    (lineStops || []).forEach((st) => {
      if (!st[2] && !st[3]) return;
      L.circleMarker([st[2], st[3]], {
        radius: 4, color: "#b45309", weight: 2, fillColor: "#fde68a", fillOpacity: 1,
      }).addTo(map).bindTooltip(st[0], { direction: "top", className: "sk-tip" });
    });
    const mk = (la, lo, color, label, dir) => {
      if (!la && !lo) return null;
      const m = L.circleMarker([la, lo], {
        radius: 8, color, weight: 3, fillColor: "#fff", fillOpacity: 1,
      }).addTo(map);
      m.bindTooltip(label, { permanent: true, direction: dir, offset: [0, dir === "top" ? -8 : 8], className: "sk-tip" });
      return m;
    };
    mk(it.la, it.lo, "#dc2626", "מדולגת: " + it.stop, "top");
    if (it.bstop && it.bstop.la) mk(it.bstop.la, it.bstop.lo, "#16a34a", "עוצר: " + it.bstop.n, "bottom");
    if (it.astop && it.astop.la) mk(it.astop.la, it.astop.lo, "#16a34a", "עוצר: " + it.astop.n, "bottom");

    const pts = seg.length > 1 ? seg : [[it.la, it.lo]];
    map.fitBounds(L.latLngBounds(pts).pad(0.25));
    setFull(false);
    return () => { mapRef.current = null; map.remove(); };
  }, [it, route, lineStops]);

  const toggleFull = () => {
    const map = mapRef.current;
    if (!map) return;
    const rt = (route || []).filter((p) => p.length === 2);
    const seg = (it.seg || []).filter((p) => p.length === 2);
    const tgt = !full && rt.length > 1 ? rt : (seg.length > 1 ? seg : [[it.la, it.lo]]);
    map.fitBounds(L.latLngBounds(tgt).pad(0.15));
    setFull(!full);
  };

  return (
    <div className="map-wrap">
      <div className="map" ref={ref} />
      {(route || []).length > 1 && (
        <button className="full-btn" onClick={toggleFull}>
          {full ? "התמקדות בתחנה" : "כל המסלול"}
        </button>
      )}
    </div>
  );
}

/* ---------- מפה מרוכזת: כל הקווים שמדלגים על אותה תחנה ---------- */
const LINE_COLORS = ["#e11d48", "#2563eb", "#16a34a", "#9333ea", "#ea580c", "#0891b2",
  "#ca8a04", "#db2777", "#4d7c0f", "#7c3aed", "#0d9488", "#b91c1c", "#1d4ed8", "#a16207"];

function MultiSkipMap({ items, db, hidden }) {
  const ref = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef({});
  const [full, setFull] = useState(false);
  const it0 = items[0];

  useEffect(() => {
    if (!ref.current) return;
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    const map = L.map(ref.current, {
      scrollWheelZoom: false,
      gestureHandling: coarse,
      gestureHandlingOptions: {
        text: GH_TEXT,
      },
    });
    mapRef.current = map;
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);
    // קביעת התצוגה לפני הוספת השכבות — הוספת וקטורים למפה בלי view קורסת ב-Leaflet
    const segs = items.flatMap((it) => (it.seg || []).filter((p) => p.length === 2));
    map.fitBounds(L.latLngBounds(segs.length ? segs : [[it0.la, it0.lo]]).pad(0.2));
    layersRef.current = {};
    items.forEach((it, i) => {
      const color = LINE_COLORS[i % LINE_COLORS.length];
      const lg = L.layerGroup();
      const rt = ((db.shapes && it.shp ? db.shapes[it.shp] : null) || []).filter((p) => p.length === 2);
      if (rt.length > 1) lg.addLayer(L.polyline(rt, { color, weight: 3, opacity: 0.55 }));
      const seg = (it.seg || []).filter((p) => p.length === 2);
      if (seg.length > 1) {
        lg.addLayer(L.polyline(seg, { color, weight: 6, opacity: 0.9 })
          .bindTooltip("קו " + it.line, { sticky: true, className: "sk-tip" }));
      }
      lg.addTo(map);
      layersRef.current[it._k] = lg;
    });
    // התחנה המדולגת — סימון אחד לכולם
    L.circleMarker([it0.la, it0.lo], { radius: 9, color: "#dc2626", weight: 3, fillColor: "#fff", fillOpacity: 1 })
      .addTo(map)
      .bindTooltip("מדולגת: " + it0.stop, { permanent: true, direction: "top", offset: [0, -9], className: "sk-tip" });
    setFull(false);
    return () => { mapRef.current = null; layersRef.current = {}; map.remove(); };
  }, [items, db]);

  // הדלקה/כיבוי של קו — בלי לבנות את המפה מחדש
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    items.forEach((it) => {
      const lg = layersRef.current[it._k];
      if (!lg) return;
      const off = hidden.has(it._k);
      if (off && map.hasLayer(lg)) map.removeLayer(lg);
      if (!off && !map.hasLayer(lg)) map.addLayer(lg);
    });
  }, [hidden, items]);

  const toggleFull = () => {
    const map = mapRef.current;
    if (!map) return;
    const vis = items.filter((it) => !hidden.has(it._k));
    const pts = full
      ? vis.flatMap((it) => (it.seg || []).filter((p) => p.length === 2))
      : vis.flatMap((it) => ((db.shapes && it.shp ? db.shapes[it.shp] : null) || []).filter((p) => p.length === 2));
    map.fitBounds(L.latLngBounds(pts.length ? pts : [[it0.la, it0.lo]]).pad(0.15));
    setFull(!full);
  };

  return (
    <div className="map-wrap">
      <div className="map big" ref={ref} />
      <button className="full-btn" onClick={toggleFull}>{full ? "התמקדות בתחנה" : "כל המסלולים"}</button>
    </div>
  );
}

/* ---------- קבוצה: תחנה שכמה קווים מדלגים עליה ---------- */
const StopGroup = React.memo(function StopGroup({ items, open, onToggle, db, onLine }) {
  const it = items[0];
  const [hidden, setHidden] = useState(() => new Set());
  const flip = (k) => setHidden((h) => { const n = new Set(h); n.has(k) ? n.delete(k) : n.add(k); return n; });
  return (
    <div className={"it grp" + (open ? " open" : "")}>
      <button className="it-head" onClick={onToggle} aria-expanded={open}>
        <span className="stop-badge">{items.length + " קווים"}</span>
        <span className="it-main">
          <span className="it-title">מדלגים על: {it.stop} <span className="code">({it.code})</span></span>
          <span className="it-sub">{it.city} · {items.slice(0, 8).map((x) => x.line).join(" · ")}{items.length > 8 ? " · …" : ""} · {it.onum} קווים כן עוצרים</span>
        </span>
        <span className="arrow">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="detail">
          <div className="lnchips">
            {items.map((x, i) => {
              const color = LINE_COLORS[i % LINE_COLORS.length];
              const off = hidden.has(x._k);
              return (
                <button key={x._k} className={"lnchip" + (off ? " off" : "")}
                  style={off ? {} : { background: color, borderColor: color }}
                  title={(off ? "הצגת" : "הסתרת") + " קו " + x.line + " במפה — " + x.dest}
                  onClick={() => flip(x._k)}>
                  {x.line}
                </button>
              );
            })}
            <span className="lnchips-hint">לחיצה על קו מסתירה/מציגה אותו במפה</span>
          </div>
          <MultiSkipMap items={items} db={db} hidden={hidden} />
          <div className="legend">
            <span><i className="dot red" /> התחנה המדולגת</span>
            <span><i className="ln" /> הקטע סביב התחנה (עבה) ושאר המסלול (דק) — בצבע הקו</span>
          </div>
          <div className="facts">
            <p>בדרך כלל זה תכנון מכוון של הציר, אבל כדאי לבדוק שהתחנה מסומנת נכון.</p>
            <p className="mut">לחיצה על קו פותחת את הפרטים שלו: {items.slice(0, 12).map((x) => (
              <LineLink key={x._k} ln={x.line} onLine={onLine} noByStop />
            ))}</p>
          </div>
        </div>
      )}
    </div>
  );
});

/* ---------- קישור לקו ---------- */
// כל מספר קו הוא קישור אמיתי לכתובת של החיפוש שלו — לחיצה רגילה מחליפה את החיפוש בדף,
// Ctrl/Cmd/Shift/גלגלת או לחיצה ארוכה בטלפון פותחים אותו בלשונית חדשה

/* סימון אזור על המפה (שלמה 10.12): עיגול סביב צומת, או שטח חופשי של שכונה או עיר.
   הרשימה מציגה רק דילוגים שהתחנה שלהם בתוך האזור. בכתובת: area=c:lat,lon,r או p:lat,lon;lat,lon;... */
function areaParse(s) {
  if (!s) return null;
  const [t, rest] = [s[0], s.slice(2)];
  if (t === "c") { const [la, lo, r] = rest.split(",").map(Number); return isFinite(la) && isFinite(lo) && r > 0 ? { t: "c", c: [la, lo], r } : null; }
  if (t === "p") { const p = rest.split(";").map((x) => x.split(",").map(Number)).filter((x) => x.length === 2 && isFinite(x[0]) && isFinite(x[1])); return p.length >= 3 ? { t: "p", p } : null; }
  return null;
}
function areaStr(a) {
  if (!a) return "";
  const f = (v) => (+v).toFixed(5);
  return a.t === "c" ? "c:" + f(a.c[0]) + "," + f(a.c[1]) + "," + Math.round(a.r) : "p:" + a.p.map((x) => f(x[0]) + "," + f(x[1])).join(";");
}
function distM(a, b) {
  const R = 6371000, r = Math.PI / 180, dl = (b[0] - a[0]) * r, dn = (b[1] - a[1]) * r;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function inArea(a, la, lo) {
  if (!a || !isFinite(la) || !isFinite(lo)) return !a;
  if (a.t === "c") return distM(a.c, [la, lo]) <= a.r;
  let inside = false;
  for (let i = 0, j = a.p.length - 1; i < a.p.length; j = i++) {
    const [yi, xi] = a.p[i], [yj, xj] = a.p[j];
    if ((yi > la) !== (yj > la) && lo < ((xj - xi) * (la - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const TILES = () => L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', maxZoom: 19,
});
const DOT_COL = { r: ["#b91c1c", "#ef4444"], s: ["#475569", "#94a3b8"], x: ["#5b21b6", "#8b5cf6"] };

/* ---------- המפה הגדולה בראש הדף: כל הדילוגים, וסימון אזור ---------- */
// pts: [lat, lon, key, label, kind] — kind: r רגיל, s שלוש קווים ומעלה, x קו מהיר
function OverviewMap({ pts, area, onArea, onPick, fitKey }) {
  const ref = useRef(null);
  const mapRef = useRef(null);
  const dotsRef = useRef(null);
  const drawRef = useRef(null);
  const [mode, setMode] = useState(null);     // null = עיון, "c" עיגול, "p" שטח
  const [c, setC] = useState(null);
  const [r, setR] = useState(TP_R);
  const [poly, setPoly] = useState([]);
  const st = useRef({});
  st.current = { mode, onPick };
  useEffect(() => {
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    const map = L.map(ref.current, {
      scrollWheelZoom: false, gestureHandling: coarse,
      gestureHandlingOptions: { text: GH_TEXT },
    }).setView([31.9, 34.9], 8);
    mapRef.current = map;
    TILES().addTo(map);
    dotsRef.current = L.layerGroup().addTo(map);
    drawRef.current = L.layerGroup().addTo(map);
    map.on("click", (e) => {
      const p = [e.latlng.lat, e.latlng.lng];
      if (st.current.mode === "c") setC(p);
      else if (st.current.mode === "p") setPoly((a) => [...a, p]);
    });
    return () => { map.remove(); mapRef.current = null; };
  }, []);
  // הנקודות
  useEffect(() => {
    const g = dotsRef.current;
    if (!g) return;
    g.clearLayers();
    const cv = L.canvas({ padding: 0.3, tolerance: 6 });
    (pts || []).forEach((x) => {
      if (!isFinite(x[0]) || !isFinite(x[1])) return;
      const [col, fill] = DOT_COL[x[4]] || DOT_COL.r;
      const m = L.circleMarker([x[0], x[1]], { renderer: cv, radius: 4.5, color: col, weight: 1.2, fillColor: fill, fillOpacity: 0.85 }).addTo(g);
      m.bindTooltip(x[3], { direction: "top", className: "sk-tip" });
      m.on("click", (e) => { if (st.current.mode) return; L.DomEvent.stopPropagation(e); st.current.onPick(x[2]); });
    });
  }, [pts]);
  // התאמת התצוגה כשמחליפים עיר / סוג קו
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (area && area.t === "c") return map.fitBounds(L.latLng(area.c).toBounds(area.r * 2.4));
    if (area && area.t === "p") return map.fitBounds(L.latLngBounds(area.p).pad(0.3));
    // בלי הנקודות הקיצוניות (אילת, למשל), כדי שהמפה לא תציג בעיקר שטח ריק
    const ll = (pts || []).filter((x) => isFinite(x[0]) && isFinite(x[1]));
    if (!ll.length) return;
    const q = (arr, f) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(f * (arr.length - 1))))];
    const la = ll.map((x) => x[0]).sort((m, n) => m - n), lo = ll.map((x) => x[1]).sort((m, n) => m - n);
    const t = ll.length > 40 ? 0.02 : 0;
    map.fitBounds([[q(la, t), q(lo, t)], [q(la, 1 - t), q(lo, 1 - t)]], { maxZoom: 15, padding: [16, 16] });
  }, [fitKey, pts.length > 0]);
  // האזור: טיוטה בזמן סימון, או האזור שנבחר
  useEffect(() => {
    const g = drawRef.current;
    if (!g) return;
    g.clearLayers();
    const sty = { color: "#7c3aed", weight: 3, fillColor: "#7c3aed", fillOpacity: 0.1, interactive: false };
    const a = mode ? (mode === "c" ? (c ? { t: "c", c, r } : null) : { t: "p", p: poly }) : area;
    if (!a) return;
    if (a.t === "c") { L.circle(a.c, { ...sty, radius: a.r }).addTo(g); L.circleMarker(a.c, { radius: 5, color: "#7c3aed", fillOpacity: 1, interactive: false }).addTo(g); }
    else if (a.p.length) {
      (a.p.length >= 3 ? L.polygon(a.p, sty) : L.polyline(a.p, sty)).addTo(g);
      if (mode) a.p.forEach((x) => L.circleMarker(x, { radius: 4, color: "#7c3aed", fillOpacity: 1, interactive: false }).addTo(g));
    }
  }, [mode, c, r, poly, area]);
  const start = (m) => {
    setMode(m);
    if (m === "c") { setC(area && area.t === "c" ? area.c : null); setR(area && area.t === "c" ? area.r : TP_R); }
    else setPoly(area && area.t === "p" ? area.p : []);
  };
  const ready = mode === "c" ? !!c : poly.length >= 3;
  const cand = ready ? (mode === "c" ? { t: "c", c, r } : { t: "p", p: poly }) : null;
  const n = cand ? (pts || []).filter((x) => inArea(cand, x[0], x[1])).length : 0;
  return (
    <section className={"ov" + (mode ? " drawing" : "")}>
      <div ref={ref} className="ov-map" role="application" aria-label="מפת כל הדילוגים" />
      {!mode ? (
        <div className="ov-bar">
          <span className="ov-note">לחיצה על נקודה פותחת את הדילוג</span>
          <span className="ov-tools">
            <button className="chip clk" onClick={() => start("c")}>עיגול סביב צומת</button>
            <button className="chip clk" onClick={() => start("p")}>סימון שטח</button>
            {area && <button className="chip clk on" onClick={() => onArea(null)}>ביטול האזור</button>}
          </span>
        </div>
      ) : (
        <div className="ov-bar draw">
          <span className="ov-note">{mode === "c" ? "לחצו על המפה במרכז העיגול, למשל על צומת." : "כל לחיצה מוסיפה נקודה בגבול השטח (לפחות 3)."}</span>
          {mode === "c" && (
            <label className="fnum area-r">רדיוס
              <input type="range" min="100" max="3000" step="50" value={r} onChange={(e) => setR(+e.target.value)} />
              <b>{fmtM(r)}</b>
            </label>
          )}
          <span className="ov-tools">
            <button className="chip clk on" disabled={!ready} onClick={() => { onArea(cand); setMode(null); }}>{ready ? "הצגת הדילוגים באזור (" + n + ")" : "סמנו אזור"}</button>
            {mode === "p" && poly.length > 0 && <button className="chip clk" onClick={() => setPoly((a) => a.slice(0, -1))}>ביטול נקודה</button>}
            <button className="chip clk" onClick={() => setMode(null)}>סגירה</button>
          </span>
        </div>
      )}
    </section>
  );
}

/* ---------- שלושת הבולטים ---------- */
function MiniMap({ it }) {
  const ref = useRef(null);
  useEffect(() => {
    const map = L.map(ref.current, { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false,
      boxZoom: false, keyboard: false, touchZoom: false, attributionControl: false });
    TILES().addTo(map);
    const seg = (it.seg || []).filter((p) => p.length === 2);
    if (seg.length > 1) L.polyline(seg, { color: "#d97706", weight: 4, opacity: 0.9, interactive: false }).addTo(map);
    L.circleMarker([it.la, it.lo], { radius: 7, color: "#dc2626", weight: 3, fillColor: "#fff", fillOpacity: 1, interactive: false }).addTo(map);
    [it.bstop, it.astop].forEach((b) => { if (b && b.la) L.circleMarker([b.la, b.lo], { radius: 5, color: "#16a34a", weight: 3, fillColor: "#fff", fillOpacity: 1, interactive: false }).addTo(map); });
    map.fitBounds(L.latLngBounds(seg.length > 1 ? seg : [[it.la, it.lo]]).pad(0.2));
    return () => map.remove();
  }, [it]);
  return <div ref={ref} className="mini-map" aria-hidden="true" />;
}
function TopPicks({ groups, onPick }) {
  const top = groups.slice(0, 3).map((g) => g[0]);
  if (top.length < 3) return null;
  return (
    <section className="top3">
      <h2>הבולטים ביותר</h2>
      <div className="top3-row">
        {top.map((it) => (
          <button key={it._k} className="pick" onClick={() => onPick(it._k)}>
            <MiniMap it={it} />
            <span className="pick-txt">
              <span className="pick-h"><span className="line-badge sm">{it.line}</span> מדלג על {it.stop}</span>
              <span className="pick-s">{it.city} · {it.onum} קווים אחרים עוצרים בה</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

const LineHrefCtx = React.createContext(null);
function LineLink({ ln, onLine, title, noByStop }) {
  const lineHref = React.useContext(LineHrefCtx);
  const href = lineHref ? lineHref(ln, noByStop) : "#q=" + encodeURIComponent(ln);
  return (
    <a className="chip clk" href={href} title={title}
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault(); onLine && onLine(ln);
      }}>{ln}</a>
  );
}

/* ---------- פירוט ממצא ---------- */
function Detail({ it, db, onLine }) {
  const nSkip = (it.skippers || []).length;
  const [allOthers, setAllOthers] = useState(false);
  const others = it.others || [];
  const shownOthers = allOthers ? others : others.slice(0, 12);
  // רשימת תחנות הקו לפי הסדר + מיקום התחנה המדולגת בתוכה
  const sids = (db.shapestops && it.skey ? db.shapestops[it.skey] : null) || [];
  const sd = db.stopsd || {};
  const lineStops = sids.map((x) => sd[x]).filter(Boolean);
  const listing = [];
  sids.forEach((x) => {
    if (x === it.asid) listing.push({ skip: true, n: it.stop, c: it.code });
    const r = sd[x];
    if (r) listing.push({ n: r[0], c: r[1], b: x === it.bsid || x === it.asid });
  });
  // התחנה המדולגת משובצת לפי מזהה העצירה שאחריה; אם הוא לא נמצא ברצף
  // (חוסר עקביות בנתונים) — הרשימה הוצגה בלעדיה בלי שום רמז
  const skipShown = listing.some((x) => x.skip);
  return (
    <div className="detail">
      <SkipMap it={it} route={db.shapes && it.shp ? db.shapes[it.shp] : null} lineStops={lineStops} />
      <div className="legend">
        <span><i className="dot red" /> התחנה המדולגת</span>
        <span><i className="dot green" /> העצירות שלפני ואחרי</span>
        <span><i className="dot small" /> שאר תחנות הקו</span>
        <span><i className="ln" /> הקטע סביב התחנה</span>
        <span><i className="ln lt" /> שאר מסלול קו {it.line}</span>
      </div>
      <div className="facts">
        <p>
          עובר <b>{it.dist + " מ'"}</b> מהתחנה. עוצר לפניה ב-<b>{it.bstop && it.bstop.n}</b> ואחריה ב-<b>{it.astop && it.astop.n}</b>.
        </p>
        <p>
          בתחנה עוצרים <b>{it.onum}</b> קווים אחרים:{" "}
          {shownOthers.map((o) => (
            <LineLink key={o} ln={o} onLine={onLine} title={"הצגת הממצאים של קו " + o} />
          ))}
          {others.length > 12 && (
            <button className="chip more" onClick={() => setAllOthers(!allOthers)}>
              {allOthers ? "פחות ▲" : "עוד " + (others.length - 12) + " ▼"}
            </button>
          )}
          {it.onum > others.length && !allOthers ? " (חלק מהקווים)" : ""}
        </p>
        {nSkip > 1 && (
          <p>מדלגים על התחנה הזו גם: {(it.skippers || []).filter((x) => x !== it.line).map((o) => (
            <LineLink key={o} ln={o} onLine={onLine} title={"הצגת הממצאים של קו " + o} />
          ))}</p>
        )}
        {(others.length > 0 || nSkip > 1) && <p className="mut">לחיצה על קו מציגה את הדילוגים שלו.</p>}
        {nSkip >= 3 && (
          <p className="sysnote">⚠️ <b>{nSkip + " קווים"}</b> מדלגים כאן. כנראה תכנון מכוון, לא טעות.</p>
        )}
        {it._lt >= 8 && (
          <p className="sysnote">⚠️ קו {it.line} מדלג על <b>{it._lt + " תחנות"}</b> ב{it.city}. אולי מקטע מהיר מכוון.</p>
        )}
        {listing.length > 0 && !skipShown && (
          <p className="mut">המיקום של התחנה המדולגת ברשימה לא ידוע (פער בנתונים).</p>
        )}
        {listing.length > 0 && (
          <details className="stoplist">
            <summary>רשימת התחנות של קו {it.line} במסלול הזה ({listing.filter((x) => !x.skip).length})</summary>
            <ol>
              {listing.map((x, i) => (
                <li key={i} className={x.skip ? "skip" : (x.b ? "adj" : "")}>
                  {x.skip ? "⛔ " : ""}{x.n} <span className="code">({x.c})</span>{x.skip ? " — מדולגת" : ""}
                </li>
              ))}
            </ol>
          </details>
        )}
        <p>
          <button className="chip clk" onClick={(e) => {
            const url = location.origin + location.pathname + "#ק/" + encodeURIComponent(it.line);
            try { navigator.share ? navigator.share({ title: "הקו המדלג — קו " + it.line, url }) : navigator.clipboard.writeText(url); } catch (err) { /* ignore */ }
            const b = e.currentTarget; const t = b.textContent; b.textContent = "✓ הקישור הועתק";
            setTimeout(() => { b.textContent = t; }, 1500);
          }}>🔗 שיתוף הממצאים של קו {it.line}</button>
        </p>
      </div>
    </div>
  );
}

/* ---------- שורה ---------- */
const Row = React.memo(function Row({ it, open, onToggle, db, inner, onLine }) {
  return (
    <div className={"it" + (open ? " open" : "") + (inner ? " inner" : "")}>
      <button className="it-head" onClick={onToggle} aria-expanded={open}>
        {!inner && <span className="line-badge">{it.line}</span>}
        <span className="it-main">
          <span className="it-title">{it.exp ? "חולף בלי לעצור ב:" : "מדלג על:"} {it.stop} <span className="code">({it.code})</span></span>
          <span className="it-sub">{it.city} · עוצר {fmtM(it.before)} לפני ו-{fmtM(it.after)} אחרי · {it.onum} קווים כן עוצרים{it._new ? <span className="tag-sys new" title="לא היה בביקור הקודם שלך">חדש</span> : null}{it.ty && it.ty !== "עירוני" ? <span className="tag-sys ty" title="סוג הקו">{it.ty}</span> : null}{it._sys ? <span className="tag-sys" title="3 קווים או יותר מדלגים על התחנה הזו">3+ קווים מדלגים</span> : null}</span>
        </span>
        <span className="arrow">{open ? "▲" : "▼"}</span>
      </button>
      {open && <Detail it={it} db={db} onLine={onLine} />}
    </div>
  );
});

/* ---------- קבוצה: כל הדילוגים של אותו קו באותה עיר תחת כרטיס אחד ---------- */
const LineGroup = React.memo(function LineGroup({ items, open, onToggle, openSub, setOpenSub, db, onLine, exp }) {
  const it = items[0];
  return (
    <div className={"it grp" + (open ? " open" : "")}>
      <button className="it-head" onClick={onToggle} aria-expanded={open}>
        <span className="line-badge">{it.line}</span>
        <span className="it-main">
          <span className="it-title">{exp ? (items.length === 1 ? "חולף בלי לעצור בצומת" : "חולף בלי לעצור ב-" + items.length + " צמתים") : "מדלג על " + items.length + " תחנות"}{exp ? <span className="tag-sys exp" title="קו מהיר שחולף בצומת בלי לעצור">קו מהיר</span> : null}{it.ty && it.ty !== "עירוני" ? <span className="tag-sys ty" title="סוג הקו">{it.ty}</span> : null}</span>
          <span className="it-sub">{it.city} · {items.slice(0, 3).map((x) => x.stop).join(" · ")}{items.length > 3 ? " · …" : ""}</span>
        </span>
        <span className="arrow">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="grp-list">
          {items.map((x) => (
            <Row key={x._k} it={x} inner open={openSub === x._k} db={db} onLine={onLine}
              onToggle={() => setOpenSub(openSub === x._k ? null : x._k)} />
          ))}
        </div>
      )}
    </div>
  );
});

/* ---------- אפליקציה ---------- */
// כתובת ייחודית לכל מסך (שלמה 22.10): החיפוש והסינונים נכתבים לכתובת, כך שהעתקה מהדפדפן
// פותחת את אותו מסך. קישור ישן בצורת ‎#ק/548‎ ממשיך לעבוד
const H0 = (() => {
  const raw = decodeURIComponent((location.hash || "").slice(1));
  const m = raw.match(/^ק\/(.+)$/);
  if (m) return new URLSearchParams({ q: m[1] });
  return new URLSearchParams((location.hash || "").slice(1));
})();
const h0 = (k, d) => (H0.has(k) ? H0.get(k) : d);
function App() {
  const [data, setData] = useState(null);
  const [interD, setInterD] = useState(null);   // קווים לא-עירוניים — נטען רק כשמבקשים
  const [interBusy, setInterBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [city, setCity] = useState(h0("city", ""));
  const [q, setQ] = useState(h0("q", ""));
  const [openKey, setOpenKey] = useState(null);
  const [openSub, setOpenSub] = useState(null);
  const [page, setPage] = useState(1);
  const [showSys, setShowSys] = useState(h0("sys", TP.sys ? "1" : "") === "1");
  const [byStop, setByStop] = useState(h0("bystop", TP.view === "stop" ? "1" : "") === "1"); // תצוגה לפי תחנה: כל הקווים שמדלגים עליה יחד
  const [fOp, setFOp] = useState(h0("op", typeof TP.op === "string" ? TP.op : ""));       // מפעיל
  const [fMahoz, setFMahoz] = useState(h0("mahoz", TP.mahoz || "")); // מחוז (מהקובץ המצומצם)
  const [fUniq, setFUniq] = useState(h0("uniq", TP.uniq || "")); // ייחודיות הקו (סדיר/לילה/מזינים)
  const [fType, setFType] = useState(h0("exp", "") === "1" ? "exp" : h0("type", TP.type || "עירוני")); // סוג קו — עירוני כברירת מחדל ("exp" = קווים מהירים בצמתים)
  const [fGap, setFGap] = useState(+h0("gap", TP.gap || 0) || 0);      // מרחק מזערי מהעצירה הקרובה
  const [fSkips, setFSkips] = useState(+h0("skips", TP.skips || 0) || 0); // כמה תחנות הקו מדלג (לפחות)
  const [mineOnly, setMineOnly] = useState(!!TP.myl && MYL.length > 0); // רק הקווים שלי
  const [area, setArea] = useState(() => areaParse(h0("area", "")));   // אזור שסומן על המפה
  const [fOpen, setFOpen] = useState(false);
  // קו מהיר שחולף בצומת חשוב בלי לעצור (בלי עצירה 800 מ' לפני ואחרי) — רשימה נפרדת, מוצגת רק לפי בקשה
  const showExp = fType === "exp";
  const [openExp, setOpenExp] = useState(null);
  const [openExpSub, setOpenExpSub] = useState(null);
  const dq = useDeferredValue(q);
  const goLine = (ln) => { setQ(ln); setOpenKey(null); setOpenSub(null); window.scrollTo({ top: 0, behavior: "smooth" }); };

  // קישור עמוק: ‎#ק/548‎ פותח את האתר עם חיפוש הקו — אפשר סוף-סוף לשלוח
  // לחבר או לרשות "תראו מה הקו הזה מדלג" (אותה קונבנציה כמו קו פח)
  useEffect(() => {
    const read = () => {
      const m = decodeURIComponent((location.hash || "").slice(1)).match(/^ק\/(.+)$/);
      if (m) setQ(m[1]);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  // הכתובת של המסך — גם לקישורי הקווים (עם חיפוש של קו אחר, ובלי "לפי תחנה" כשמבקשים)
  const hashFor = (qq, bs) => {
    const p = new URLSearchParams();
    if (qq) p.set("q", qq);
    if (city) p.set("city", city);
    if (fOp) p.set("op", fOp);
    if (fMahoz) p.set("mahoz", fMahoz);
    if (fUniq) p.set("uniq", fUniq);
    if (fType !== "עירוני") p.set("type", fType);
    if (fGap) p.set("gap", fGap);
    if (fSkips) p.set("skips", fSkips);
    if (bs) p.set("bystop", "1");
    if (showSys) p.set("sys", "1");
    if (area) p.set("area", areaStr(area));
    return p.toString();
  };
  const lineHref = (ln, noByStop) => "#" + hashFor(ln, noByStop ? false : byStop);
  useEffect(() => {
    const h = hashFor(q, byStop), u = location.pathname + location.search + (h ? "#" + h : "");
    if (location.pathname + location.search + location.hash !== u) try { history.replaceState(null, "", u); } catch (e) {}
  }, [q, city, fOp, fMahoz, fUniq, fType, fGap, fSkips, byStop, showSys, area]);

  useEffect(() => {
    fetch("data.json", { cache: "no-cache" })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((d) => {
        // "לבחור את העיר שלי" (האזור האישי): הראשונה מהערים שלי שיש בה ממצאים
        if (TP.myc === "pick" && window.KBMyCities) {
          const have = new Set((d.items || []).map((it) => it.city));
          const c = KBMyCities("skip-stops").find((x) => have.has(x));
          if (c) setCity(c);
        }
        setData(d);
      })
      .catch((e) => setErr(e));
  }, []);

  // "מה חדש מאז הביקור הקודם": מפתחות הממצאים מהביקור הקודם נשמרים
  // מקומית (localStorage), וכשקובץ הנתונים התחדש מאז — ממצא שלא היה
  // בביקור הקודם מסומן "חדש", עם אפשרות להציג רק אותם. ההשוואה על
  // הקובץ העירוני הבסיסי בלבד (הבין-עירוני נטען עצל ולא תמיד קיים).
  const [showOnlyNew, setShowOnlyNew] = useState(false);
  // המפתח להשוואה בין ביקורים יציב בכוונה בלי skey: מזהי התבנית (shape)
  // ממוספרים מחדש בכל פרסום של משרד התחבורה, וההשוואה איתם סימנה 73%
  // מהפריטים כ"חדשים" בטעות (ציד הבאגים, סבב ב). skey נשאר רק ב-_k
  // של פתיחת כרטיסים בתוך העמוד.
  const stableKey = (it) => it.line + "@" + it.sid + "@" + (it.ty || "");
  const fresh = useMemo(() => {
    if (!data) return null;
    const cur = (data.items || []).map(stableKey);
    let prev = null;
    try { prev = JSON.parse(localStorage.getItem("sk-visit") || "null"); } catch (e) { prev = null; }
    if (!prev || !prev.seen || !Array.isArray(prev.keys)) return null;
    // הבסיס להשוואה: baseline — מפתחות הגרסה הקודמת שהמשתמש ראה.
    // רענון באותה גרסת נתונים משווה מול אותו בסיס, כך שהתגים לא נעלמים
    // אחרי F5 או טאב שנטען מחדש (ציד הבאגים, סבב ב).
    const base = new Set(prev.seen === data.gen ? (prev.baseline || prev.keys) : prev.keys);
    const news = new Set(cur.filter((k) => !base.has(k)));
    return news.size ? { since: prev.seen === data.gen ? (prev.sinceGen || prev.seen) : prev.seen, news } : null;
  }, [data]);
  // הכתיבה אחרי הרינדור (useEffect), לא בתוכו: כתיבה בתוך useMemo
  // "שרפה" את הביקור ברגע הטעינה, לפני שהמשתמש ראה משהו
  useEffect(() => {
    if (!data) return;
    const cur = (data.items || []).map(stableKey);
    let prev = null;
    try { prev = JSON.parse(localStorage.getItem("sk-visit") || "null"); } catch (e) { prev = null; }
    const rec = (!prev || !prev.seen || !Array.isArray(prev.keys)) 
      ? { seen: data.gen, keys: cur, baseline: cur, sinceGen: data.gen }
      : prev.seen === data.gen
        ? { seen: data.gen, keys: cur, baseline: prev.baseline || prev.keys, sinceGen: prev.sinceGen || prev.seen }
        : { seen: data.gen, keys: cur, baseline: prev.keys, sinceGen: prev.seen };
    try { localStorage.setItem("sk-visit", JSON.stringify(rec)); } catch (e) { /* מצב פרטי / אין מקום */ }
  }, [data]);

  // הקובץ הלא-עירוני כבד — נטען פעם אחת, רק כשבוחרים סוג קו שאינו עירוני.
  // כישלון (רשת סלולרית, 15MB) חייב להיות גלוי: קודם הוא נבלע בשקט והמשתמש
  // ראה "אין ממצאים בינעירוניים" — מסקנה שגויה בלי שום רמז לתקלה.
  const [interErr, setInterErr] = useState(false);
  useEffect(() => {
    if (fType === "עירוני" || fType === "exp" || interD || interBusy || interErr) return;
    setInterBusy(true);
    fetch("data-inter.json", { cache: "no-cache" })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((d) => { setInterD(d); setInterBusy(false); })
      .catch(() => { setInterErr(true); setInterBusy(false); });
  }, [fType, interD, interBusy, interErr]);

  // מאחדים את שתי החבילות לעבודה אחידה בהמשך
  const db = useMemo(() => {
    if (!data) return null;
    if (!interD || !interD.items || !interD.items.length) return data;
    return {
      ...data,
      items: data.items.concat(interD.items),
      shapes: { ...data.shapes, ...(interD.shapes || {}) },
      shapestops: { ...data.shapestops, ...(interD.shapestops || {}) },
      stopsd: { ...data.stopsd, ...(interD.stopsd || {}) },
    };
  }, [data, interD]);

  const items = useMemo(() => {
    if (!db) return [];
    // המפתח כולל את skey (תבנית המסלול): קו שמדלג על אותה תחנה בשני
    // הכיוונים קיבל שני מפתחות זהים — ופתיחת כרטיס אחד פתחה את השני
    const raw = (db.items || []).map((it, i) => {
      const k = it.line + "@" + it.sid + "@" + (it.ty || "") + "@" + (it.skey || i);
      return { ...it, _k: k, _i: i, _new: !!(fresh && fresh.news.has(it.line + "@" + it.sid + "@" + (it.ty || ""))),
        _q: (it.line + " " + it.stop + " " + it.code + " " + it.city).toLowerCase() };
    });
    // "דילוג שיטתי" — כשכמה קווים מדלגים על אותה תחנה (תכנון ציר, כמו דרך בגין
    // בת"א) זה כנראה מכוון ולא טעות. קו בודד שמדלג על הרבה תחנות רק מסומן בהערה.
    const perLine = {};
    raw.forEach((it) => { const k = it.line + "@" + it.city + "@" + (it.ty || ""); perLine[k] = (perLine[k] || 0) + 1; });
    raw.forEach((it) => {
      it._lt = perLine[it.line + "@" + it.city + "@" + (it.ty || "")];
      it._sys = (it.skippers || []).length >= 3;
    });
    return raw;
  }, [db, fresh]);

  const { filtered, sysHidden, pre } = useMemo(() => {
    const needle = dq.trim().toLowerCase();
    let sysHidden = 0;
    const pre = [];
    const filtered = items.filter((it) => {
      if (showOnlyNew && !it._new) return false;
      if (fType !== "all" && (it.ty || "עירוני") !== fType) return false;
      if (city && it.city !== city) return false;
      if (fOp && it.op !== fOp) return false;
      if (fMahoz && it.mahoz !== fMahoz) return false;
      if (fUniq && (it.uniq || "סדיר") !== fUniq) return false;
      if (mineOnly && !isMyLine(it)) return false;
      if (fGap && Math.min(it.before, it.after) < fGap) return false;
      if (fSkips > 0 && it._lt >= fSkips) return false;
      if (needle && it.line !== needle && !it._q.includes(needle)) return false;
      const inA = !area || inArea(area, it.la, it.lo);
      // במצב "רק חדשים" גם השיטתיים מוצגים — אחרת הבאנר מבטיח N
      // והרשימה מציגה פחות בלי הסבר (ציד הבאגים, סבב ב).
      // נבדק אחרון, כדי לספור כמה שיטתיים הוסתרו מתוך מה שעבר את שאר המסננים
      if (!byStop && !showSys && it._sys && !showOnlyNew) { if (inA) sysHidden++; return false; }
      pre.push(it);
      return inA;
    });
    return { filtered, sysHidden, pre };
  }, [items, city, dq, showSys, byStop, fOp, fMahoz, fUniq, fGap, fSkips, fType, showOnlyNew, area, mineOnly]);

  useEffect(() => { setPage(1); }, [city, dq, showSys, byStop, fOp, fMahoz, fUniq, fGap, fSkips, fType, showOnlyNew, area, mineOnly]);

  // הקיבוץ והספירות ב-useMemo: קודם הם נבנו מחדש בכל רינדור — כולל כל
  // הקלדה בחיפוש — על אלפי פריטים, מה שביטל את התועלת של useDeferredValue
  const { byCity, cities, sysN, stopN } = useMemo(() => {
    const bc = {};
    items.forEach((it) => { if (it.city) bc[it.city] = (bc[it.city] || 0) + 1; });
    const c = {};
    items.forEach((it) => { c[it.code] = (c[it.code] || 0) + 1; });
    return {
      byCity: bc,
      // העיר שלי (my-place.js) — ראשונה ברשימה (לא נבחרת אוטומטית, כדי לא לשנות את הכתובת)
      cities: Object.keys(bc).sort((a, b) => (b === MYC) - (a === MYC) || bc[b] - bc[a]),
      sysN: items.filter((it) => it._sys).length,
      stopN: Object.values(c).filter((n) => n >= 2).length,
    };
  }, [items]);
  // קיבוץ: כל הדילוגים של אותו קו באותה עיר — כרטיס אחד (הסדר לפי הממצא המדורג הכי גבוה)
  // ובתצוגה-לפי-תחנה: כל הקווים שמדלגים על אותה תחנה — כרטיס אחד, מרובי-הקווים קודם
  const groups = useMemo(() => {
    const out = [];
    if (byStop) {
      const gm = new Map();
      filtered.forEach((it) => {
        if (!gm.has(it.code)) gm.set(it.code, []);
        gm.get(it.code).push(it);
      });
      [...gm.values()].filter((g) => showOnlyNew || g.length >= 2)
        .sort((a, b) => b.length - a.length)
        .forEach((g) => out.push(g));
    } else {
      const gm = new Map();
      filtered.forEach((it) => {
        const k = it.line + "@" + it.city + "@" + (it.ty || "");
        if (!gm.has(k)) { gm.set(k, []); out.push(gm.get(k)); }
        gm.get(k).push(it);
      });
    }
    return out;
  }, [filtered, byStop]);

  // קו מהיר: אותם מסננים (עיר, מפעיל, מחוז, רישוי, חיפוש). סוג הקו מסנן רק כשנבחר סוג לא-עירוני,
  // כי רוב הקווים המהירים בין-עירוניים
  // הקובץ נטען רק כשלוחצים על הכפתור
  const [expD, setExpD] = useState(null);
  const [expErr, setExpErr] = useState(false);
  useEffect(() => {
    if (!showExp || expD || expErr) return;
    fetch("data-exp.json", { cache: "no-cache" })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(setExpD).catch(() => setExpErr(true));
  }, [showExp, expD, expErr]);
  const expAll = useMemo(() => {
    const a = (expD && expD.items) || [];
    return a.map((it, i) => ({ ...it, _exp: true, _k: "x@" + it.line + "@" + it.sid + "@" + (it.skey || i),
      _q: (it.line + " " + it.stop + " " + it.code + " " + it.city).toLowerCase() }));
  }, [expD]);
  const expGroups = useMemo(() => {
    if (!showExp) return [];
    const needle = dq.trim().toLowerCase();
    const gm = new Map(), out = [];
    expAll.forEach((it) => {
      if (city && it.city !== city) return;
      if (fOp && it.op !== fOp) return;
      if (fMahoz && it.mahoz !== fMahoz) return;
      if (fUniq && (it.uniq || "סדיר") !== fUniq) return;
      if (mineOnly && !isMyLine(it)) return;
      if (needle && it.line !== needle && !it._q.includes(needle)) return;
      if (area && !inArea(area, it.la, it.lo)) return;
      const k = it.line + "@" + (it.dest || "") + "@" + (it.ty || "");
      if (!gm.has(k)) { gm.set(k, []); out.push(gm.get(k)); }
      gm.get(k).push(it);
    });
    return out;
  }, [showExp, expAll, dq, city, fOp, fMahoz, fUniq, area, mineOnly]);
  const expDb = expD;
  const expPre = useMemo(() => {
    if (!showExp) return [];
    const needle = dq.trim().toLowerCase();
    return expAll.filter((it) => (!city || it.city === city) && (!fOp || it.op === fOp) && (!fMahoz || it.mahoz === fMahoz)
      && (!fUniq || (it.uniq || "סדיר") === fUniq) && (!mineOnly || isMyLine(it)) && (!needle || it.line === needle || it._q.includes(needle)));
  }, [showExp, expAll, dq, city, fOp, fMahoz, fUniq, mineOnly]);

  // כשאין תוצאות בגלל סינון — אומרים איזה, עם כפתור להסרה (אחרת נדמה שאין ממצאים בכלל)
  const activeF = (main) => [area && "אזור שסומן על המפה", city && "עיר: " + city, fOp && "מפעיל: " + fOp, fMahoz && "מחוז: " + fMahoz, fUniq && "רישוי: " + fUniq, mineOnly && "רק הקווים שלי",
    main && fGap ? "מרחק מהעצירות לפחות " + fGap + " מ'" : "", main && fSkips ? "בלי קווים שמדלגים על " + fSkips + " תחנות או יותר" : ""].filter(Boolean);
  const clearF = () => { setArea(null); setCity(""); setFOp(""); setFMahoz(""); setFUniq(""); setFGap(0); setFSkips(0); setMineOnly(false); };
  const emptyMsg = (what, main) => {
    const f = activeF(main);
    return f.length
      ? <div className="empty">{what} בסינון: {f.join(" · ")}.{" "}<button className="chip clk" onClick={clearF}>הצגה בלי הסינון</button></div>
      : <div className="empty">{what}.</div>;
  };

  if (err) return <div className="boot">שגיאה בטעינת הנתונים — ייתכן שההרצה הראשונה עוד לא הסתיימה. נסו לרענן מאוחר יותר.</div>;
  if (!data) return <div className="boot">טוען נתונים…</div>;

  const shown = groups.slice(0, page * PAGE);
  const nF = [fType !== "עירוני", fOp, fMahoz, fUniq, fGap, fSkips, showSys].filter(Boolean).length;
  // הנקודות במפה: כל מה שהרשימה מציגה, בלי סינון האזור (כדי שיהיה מה לסמן מסביב)
  const mapPts = (() => {
    if (showExp) return expPre.map((it) => [it.la, it.lo, it._k, "קו " + it.line + " חולף ב" + it.stop, "x"]);
    let src = pre;
    if (byStop) { const c = {}; pre.forEach((it) => { c[it.code] = (c[it.code] || 0) + 1; }); src = pre.filter((it) => c[it.code] >= 2); }
    return src.map((it) => [it.la, it.lo, it._k, "קו " + it.line + " מדלג על " + it.stop, it._sys ? "s" : "r"]);
  })();
  // לחיצה על נקודה במפה או על אחד הבולטים: פותחים את הכרטיס שלה וגוללים אליו
  const pick = (k) => {
    const gl = showExp ? expGroups : groups;
    const gi = gl.findIndex((g) => g.some((x) => x._k === k));
    if (gi < 0) return;
    const g = gl[gi];
    let ck;
    if (showExp) { ck = "x:" + g[0].line + "@" + (g[0].dest || "") + "@" + (g[0].ty || ""); setOpenExp(ck); setOpenExpSub(k); }
    else {
      if (gi >= page * PAGE) setPage(Math.floor(gi / PAGE) + 1);
      ck = byStop ? "s:" + g[0].code : g.length === 1 ? g[0]._k : "g:" + g[0].line + "@" + g[0].city + "@" + (g[0].ty || "");
      setOpenKey(ck); if (!byStop && g.length > 1) setOpenSub(k);
    }
    setTimeout(() => {
      const el = document.querySelector('[data-k="' + CSS.escape(ck) + '"]');
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  };

  return (
    <LineHrefCtx.Provider value={lineHref}>
    <div className="wrap">
      <header>
        <h1>הקו המדלג</h1>
        <p className="tag">
          קווים שעוברים צמוד לתחנה, עוצרים לפניה ואחריה, ומדלגים עליה.
        </p>
        <div className="stats">
          <span className="stat"><b>{items.length.toLocaleString()}</b> ממצאים</span>
          {cities.slice(0, 4).map((c) => <span key={c} className="stat">{c}: <b>{byCity[c] || 0}</b></span>)}
          <span className="stat mut">עודכן: {data.gen}</span>
        </div>
        {fresh && fresh.news.size > 0 && (
          <div className="newbar">
            ✨ מאז הביקור הקודם שלך ({fresh.since.split("-").reverse().join(".")}) נוספו <b>{fresh.news.size.toLocaleString()}</b> ממצאים חדשים
            <button className={"chip clk" + (showOnlyNew ? " on" : "")} onClick={() => setShowOnlyNew(!showOnlyNew)}>
              {showOnlyNew ? "✓ מציג רק חדשים — לביטול" : "הצג רק את החדשים"}
            </button>
          </div>
        )}
      </header>

      <OverviewMap pts={mapPts} area={area} onArea={setArea} onPick={pick} fitKey={city + "|" + fType + "|" + byStop} />

      <div className="controls">
        <select aria-label="בחירת עיר" className="city-sel" value={city} onChange={(e) => setCity(e.target.value)}>
          <option value="">כל הארץ ({items.length})</option>
          {cities.map((c) => (
            <option key={c} value={c}>{c} ({byCity[c] || 0}){c === MYC ? " · 📍 העיר שלי" : ""}</option>
          ))}
        </select>
        <input
          className="search" type="search" dir="rtl"
          placeholder="קו, תחנה, עיר או מק״ט"
          aria-label="חיפוש"
          value={q} onChange={(e) => setQ(e.target.value)}
        />
        {MYL.length > 0 && <button className={"chipf bystop" + (mineOnly ? " on" : "")} onClick={() => setMineOnly(!mineOnly)} aria-pressed={mineOnly}
          title="רק הקווים שבחרת באזור האישי">
          ⭐ הקווים שלי
        </button>}
        <button className={"chipf bystop" + (byStop ? " on" : "")} onClick={() => setByStop(!byStop)} aria-pressed={byStop}
          title="כרטיס אחד לכל תחנה שכמה קווים מדלגים עליה">
          לפי תחנה ({stopN})
        </button>
        <button className={"chipf ftog" + (fOpen ? " on" : "")} onClick={() => setFOpen(!fOpen)} aria-expanded={fOpen}>
          סינון{nF ? " (" + nF + ")" : ""} {fOpen ? "▴" : "▾"}
        </button>
      </div>

      {fOpen && (() => {
        const uniqVals = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));
        const ops = uniqVals(items.map((it) => it.op));
        const mahozs = uniqVals(items.map((it) => it.mahoz));
        const uniqs = uniqVals(items.map((it) => it.uniq || "סדיר"));
        return (
          <div className="fpanel">
            <select aria-label="סינון לפי סוג הקו" className="fsel" value={fType} onChange={(e) => setFType(e.target.value)}>
              <option value="עירוני">קווים עירוניים</option>
              <option value="בינעירוני">קווים בין-עירוניים</option>
              <option value="אזורי">קווים אזוריים</option>
              <option value="all">כל סוגי הקווים</option>
              <option value="exp">קווים מהירים (רשימה נפרדת)</option>
            </select>
            {ops.length > 0 && (
              <select aria-label="סינון לפי מפעיל" className="fsel" value={fOp} onChange={(e) => setFOp(e.target.value)}>
                <option value="">מפעיל: הכול</option>
                {ops.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            )}
            {mahozs.length > 0 && (
              <select aria-label="סינון לפי מחוז" title="מחוז הקו במשרד התחבורה, לא מיקום התחנה" className="fsel" value={fMahoz} onChange={(e) => setFMahoz(e.target.value)}>
                <option value="">מחוז הקו: הכול</option>
                {mahozs.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            )}
            {uniqs.length > 1 && (
              <select aria-label="סינון לפי סוג שירות" title="סדיר, לילה או קו מזין" className="fsel" value={fUniq} onChange={(e) => setFUniq(e.target.value)}>
                <option value="">סוג שירות: הכול</option>
                {uniqs.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            )}
            {!showExp && <label className="fnum" title="רק כשגם העצירה שלפני וגם העצירה שאחרי רחוקות מהתחנה לפחות כך">
              העצירות לפני ואחרי רחוקות לפחות
              <input type="number" min="0" step="50" inputMode="numeric" placeholder="0"
                value={fGap || ""} onChange={(e) => setFGap(Math.max(0, +e.target.value || 0))} />
              מ'
            </label>}
            {!showExp && <label className="fnum" title="מסתיר קווים שמדלגים על הרבה תחנות בעיר (כנראה מהירים)">
              הסתרת קווים שמדלגים על
              <input type="number" min="0" step="1" inputMode="numeric" placeholder="—"
                value={fSkips || ""} onChange={(e) => setFSkips(Math.max(0, +e.target.value || 0))} />
              תחנות או יותר בעיר
            </label>}
            {!showExp && <label className="fchk">
              <input type="checkbox" checked={showSys} onChange={(e) => setShowSys(e.target.checked)} />
              גם תחנות ש-3 קווים או יותר מדלגים עליהן ({sysN}) — בדרך כלל זה מכוון
            </label>}
            {nF > 0 && <button className="chip clk" onClick={() => { clearF(); setFType("עירוני"); setShowSys(false); }}>איפוס הסינון</button>}
          </div>
        );
      })()}

      {!q && !area && !byStop && !showExp && !showOnlyNew && !nF && !mineOnly && <TopPicks groups={groups} onPick={pick} />}

      {interErr && fType !== "עירוני" && (
        <div className="count" style={{ color: "#b91c1c", fontWeight: 700 }}>
          טעינת הקווים הלא-עירוניים נכשלה (הקובץ גדול — ברשת איטית זה קורה).{" "}
          <button className="chip clk" onClick={() => setInterErr(false)}>נסו שוב</button>
        </div>
      )}
      {!showExp && <div className="count">
        {interBusy ? "טוען קווים לא-עירוניים… " : ""}
        {byStop
          ? groups.length.toLocaleString() + " תחנות"
          : filtered.length.toLocaleString() + " מוצגים (" + groups.length.toLocaleString() + " קווים)" + (sysHidden ? " · עוד " + sysHidden.toLocaleString() + " מוסתרים (3 קווים או יותר באותה תחנה)" : "")}
      </div>}

      {!showExp && <div className="list">
        {shown.map((g) => {
          if (byStop) {
            const sk = "s:" + g[0].code;
            return (
              <div key={sk} data-k={sk}><StopGroup items={g} open={openKey === sk} db={db} onLine={(ln) => { setByStop(false); goLine(ln); }}
                onToggle={() => setOpenKey(openKey === sk ? null : sk)} /></div>
            );
          }
          const gk = "g:" + g[0].line + "@" + g[0].city + "@" + (g[0].ty || "");
          return g.length === 1 ? (
            <div key={g[0]._k} data-k={g[0]._k}><Row it={g[0]} open={openKey === g[0]._k} db={db} onLine={goLine}
              onToggle={() => setOpenKey(openKey === g[0]._k ? null : g[0]._k)} /></div>
          ) : (
            <div key={gk} data-k={gk}><LineGroup items={g} open={openKey === gk} db={db} onLine={goLine}
              openSub={openSub} setOpenSub={setOpenSub}
              onToggle={() => setOpenKey(openKey === gk ? null : gk)} /></div>
          );
        })}
        {shown.length === 0 && (showOnlyNew
          ? <div className="empty">אין ממצאים חדשים בסינון הנוכחי — לחצו שוב על "מציג רק חדשים" כדי לראות את כל הממצאים.</div>
          : emptyMsg("לא נמצאו תוצאות", true))}
        {groups.length > shown.length && (
          <button className="more-btn" onClick={() => setPage(page + 1)}>
            הצגת עוד ({groups.length - shown.length} קווים נוספים)
          </button>
        )}
      </div>}

      {showExp && (
        <section className="exp-sec">
          <h2>קווים מהירים שחולפים בצומת בלי לעצור</h2>
          <p className="mut">קווים מהירים שעוברים בצומת שקווים אחרים עוצרים בו. בדרך כלל זה מכוון.</p>
          <details className="how exp-how">
            <summary>איך זה מחושב</summary>
            <p>
              קו שאין לו עצירה 800 מ' לפני ואחרי, עובר צמוד לתחנה בצומת, מסעף או מחלף שעוצרים בה לפחות 3 קווים
              בין-עירוניים אחרים, ונוסע ישר באותו כיוון כמו קו שעוצר בה. הרשימה הזו לא נספרת בממצאים הרגילים,
              ושדות המרחק ומספר התחנות לא חלים עליה.
            </p>
          </details>
          {!expD && !expErr && <div className="count">טוען…</div>}
          {expErr && <div className="count" style={{ color: "#b91c1c" }}>הטעינה נכשלה. <button className="chip clk" onClick={() => setExpErr(false)}>נסו שוב</button></div>}
          <div className="list">
            {expGroups.map((g) => {
              const gk = "x:" + g[0].line + "@" + (g[0].dest || "") + "@" + (g[0].ty || "");
              return (
                <div key={gk} data-k={gk}><LineGroup exp items={g} open={openExp === gk} db={expDb} onLine={goLine}
                  openSub={openExpSub} setOpenSub={setOpenExpSub}
                  onToggle={() => setOpenExp(openExp === gk ? null : gk)} /></div>
              );
            })}
            {expD && expGroups.length === 0 && emptyMsg("אין קווים מהירים", false)}
          </div>
        </section>
      )}

      <details className="how how-bottom">
        <summary>איך זה מחושב</summary>
        <p>
          משווים את מסלול הנסיעה של כל קו (GTFS של משרד התחבורה) לתחנות שהוא עוצר בהן. תחנה נחשבת
          "מדולגת" רק אם הקו עובר עד 10 מ' ממנה, בצד הנכון של הכביש, נוסע לאורך הרחוב (לא רק חוצה אותו),
          ועוצר בתחנות משני צדדיה במרחק סביר.
        </p>
        <p>לא נבדקים: קווי תלמידים, שאטלים (חנה וסע), רציפי מסופים ותחנות מרכזיות.</p>
        <p>
          כש-3 קווים או יותר מדלגים על אותה תחנה, זה כנראה מכוון, ולכן זה מוסתר כברירת מחדל (אפשר להציג ב"סינון").
          קו שמדלג על 8 תחנות או יותר באותה עיר מסומן בהערה בכרטיס.
        </p>
        <p>הרשימה ממוינת מהחשוד ביותר: תחנה שקו בודד מדלג עליה בזמן שהרבה קווים אחרים עוצרים.</p>
        <p>ייתכן שיש סיבה טובה לדילוג: נתיב, מפרץ עמוס או תכנון.</p>
      </details>

      <footer>
        במסגרת <a href="../">הקו הבוחן</a> · נתונים: משרד התחבורה (GTFS)
      </footer>
    </div>
    </LineHrefCtx.Provider>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
