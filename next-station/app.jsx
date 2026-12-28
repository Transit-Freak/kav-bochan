const { useState, useEffect, useRef, useMemo, useCallback, useDeferredValue } = React;

// קטגוריות הזיהוי — צבע, תווית והסבר
const CATS = {
  mismatch: { label: "אי-התאמה מלאה", color: "#dc2626", desc: "הרחוב לא מופיע בשם כלל" },
  reversal: { label: "היפוך / ציון-דרך", color: "#7c3aed", desc: "הרחוב האמיתי מופיע שני בשם" },
  spelling: { label: "טעות כתיב", color: "#d97706", desc: "אותו רחוב, אות שונה — כנראה שגיאה" },
  streetvar: { label: "אי-התאמה ברחוב", color: "#0891b2", desc: "הרחוב נכתב כאן אחרת מרוב התחנות באותו רחוב" },
  uncertain: { label: "ספק / כתיב חלופי", color: "#64748b", desc: "כנראה לא טעות: כתיב אחר או שם של מוסד" },
  closer: { label: "הצעות כלליות", color: "#16a34a", desc: "יש רחוב מצטלב קרוב יותר" },
};

// קטגוריה נפרדת: טעויות בתרגום-האנגלית הרשמי של שם התחנה (מ-GTFS).
// אינה נספרת ב"סה"כ חשודות" — זו בדיקה שונה (שם↔תרגום, לא שם↔כתובת).
const TRANS_CAT = { label: "טעויות תרגום לאנגלית", color: "#4f46e5", desc: "שם התחנה שהתרגום הרשמי שלו לאנגלית (GTFS משרד התחבורה) שגוי" };

// כתובות (שלמה 04.11 — פתיחה בלשונית חדשה): ‎#stop=<מספר>&cat=<קטגוריה>&chk=<סוג בדיקה>‎.
// כל שורה, כרטיס-קטגוריה ובדיקה הם קישור אמיתי; לחיצה רגילה נשארת בתוך הדף
const H0 = new URLSearchParams((window.location.hash || "").slice(1));
// ההגדרות מהאזור האישי (account/panels/next-station.js, my-place.js) — חלות כשנכנסים בלי קישור לתחנה או לקטגוריה
const NS_P = (() => { try { return window.KBToolPrefs ? KBToolPrefs("next-station") : {}; } catch (e) { return {}; } })();
const NS_FRESH = !H0.get("stop") && !H0.get("cat");
const validCat = (k) => !!k && (k === "all" || k === "translation" || !!CATS[k] || !!CHECK_CATS[k]);
function nsHash(stop, cat, chk) {
  const p = new URLSearchParams();
  if (stop) p.set("stop", stop);
  if (cat && cat !== "all") p.set("cat", cat);
  if (chk) p.set("chk", chk);
  const h = p.toString();
  return h ? "#" + h : window.location.pathname + window.location.search;
}
// לחיצה רגילה בלבד — Ctrl/Cmd/Shift/גלגלת נשארים לדפדפן (לשונית חדשה)
const plain = (f) => (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
  e.preventDefault(); f(e);
};
const TRANS_SUBCATS = {
  wrong:   { label: "תרגום שגוי",   color: "#dc2626", tip: "התרגום לא נכון" },
  stale:   { label: "תרגום של שם ישן", color: "#b45309", tip: "השם בעברית השתנה, והתרגום לאנגלית נשאר של השם הקודם" },
  missing: { label: "חלק חסר",       color: "#ea580c", tip: "חלק מהשם לא תורגם" },
  literal: { label: "תרגום מילולי",  color: "#7c3aed", tip: "תורגם במקום תעתיק" },
  format:  { label: "פורמט / כתיב",   color: "#0891b2", tip: "שגיאת כתיב, רווח כפול או סימן מיותר" },
};

// בדיקות נפרדות על תחנות (שלמה 10.10, stop-checks.json): לא שם↔כתובת, ולכן לא נספרות ב"סה"כ חשודות"
const CHECK_CATS = {
  nohs: { label: "חסרה תחנת יעד לפרסום", icon: "🏁", color: "#0d9488", desc: "קווים מסתיימים בתחנה, ואף אחד מהם לא מקבל ממשרד התחבורה תחנת יעד לפרסום (מה שכתוב על השלט של האוטובוס)", note: "קווים מסתיימים כאן בלי יעד לשלט האוטובוס" },
  stype: { label: "סוג תחנה לא מתאים", icon: "🏷️", color: "#b45309", desc: "הסוג שרשום לתחנה במאגר התחנות של משרד התחבורה לא מתאים למה שעוצר בה לפי לוח הזמנים", note: "הסוג הרשום לתחנה לא מתאים לקווים שעוצרים בה" },
};

// אייקון לסוג נקודת העניין (POI) מ-OpenStreetMap
const POI_ICON = {
  school: "🏫", academia: "🎓", health: "🏥", mall: "🛒", train: "🚉",
  worship: "🕍", police: "🚓", fire: "🚒", library: "📚", community: "🏘️",
  gov: "🏛️", culture: "🎭", busstation: "🚌", park: "🌳", sport: "⚽",
  shop: "🏪", fuel: "⛽", bank: "🏦", junction: "🛣️", post: "📮", cemetery: "🪦", hood: "🏙️", care: "🧓", checkpoint: "🛂", village: "🏡",
};

// מציגים ב"ליד התחנה" רק מקומות עד ~5–6 דק׳ הליכה אמיתית
const NEARBY_MAX_MIN = 6;
// זמן הליכה אפקטיבי לסינון: חי (אם הגיע) > צרוב מראש > הערכה אווירית.
// אותו זמן שמוצג הוא גם זה שמסנן — אחרת מקום "קרוב אווירית" אך עם הליכה
// ארוכה (למשל מעבר לכביש מהיר) היה נשאר ברשימת "עד ~5 דק'" עם 18 דק'.
function effWalkMin(x, live) {
  const rt = live || x.rt;
  if (rt && rt.d != null && rt.d <= 4 * x.d + 300) return rt.min;
  return x.d < 80 ? 1 : Math.round(x.d / 80);
}
// החלק בשם התחנה שאמור להיות הרחוב (לפני ה-/)
function primName(n) { return String(n || "").split(/[\\/]/)[0].trim(); }
// נורמליזציה לחיפוש: מתעלם מגרשיים/גרש/מקפים ורווחים כפולים ("בן-גוריון" ≡ "בן גוריון", קק"ל ≡ קקל)
function nq(s) { return String(s || "").replace(/["'׳״]/g, "").replace(/[-–]/g, " ").replace(/\s+/g, " ").trim(); }
// "הצעה מופרכת בהליכה": לפי OSRM הרחוב המצטלב שבשם דווקא קרוב יותר מהמוצע — מסתירים
function walkBad(s) { const w = s.rw; return !!(w && w.cur && w.sug && w.sug.d > w.cur.d); }

// משווה שתי מחרוזות ברמת התו ומסמן בצבע את האותיות השונות (LCS).
function lcsMark(a, b, which) {
  a = String(a || ""); b = String(b || "");
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--)
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) { out.push([a[i], false, i]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { if (which === "a") out.push([a[i], true, i]); i++; }
    else { if (which === "b") out.push([b[j], true, j]); j++; }
  }
  while (i < m) { if (which === "a") out.push([a[i], true, i]); i++; }
  while (j < n) { if (which === "b") out.push([b[j], true, j]); j++; }
  return out.map(([ch, d, k]) => d ? <span className="d-hl" key={k}>{ch}</span> : <span key={k}>{ch}</span>);
}

// כשצד אחד קיצור של השני (מספר מילים שונה, "רקאנטי" מול "אברהם רקנאטי") —
// השוואת האותיות נעשית רק מול המילים המקבילות בסוף השם המלא,
// והמילים שהושמטו ("אברהם") מוצגות רגיל ולא מסומנות כ"אותיות חסרות"
function diffPair(a, b) {
  const ta = String(a).trim().split(/\s+/), tb = String(b).trim().split(/\s+/);
  if (ta.length < tb.length)
    return { a, b: tb.slice(tb.length - ta.length).join(" "), bHead: tb.slice(0, tb.length - ta.length).join(" ") + " " };
  if (tb.length < ta.length)
    return { a: ta.slice(ta.length - tb.length).join(" "), aHead: ta.slice(0, ta.length - tb.length).join(" ") + " ", b };
  return { a, b };
}

// טקסט "שם על-שם מוסד/ציון-דרך" — מדויק לפי המילה שזוהתה (צומת ≠ מוסד)
const LM_PLACE = ["צומת", "שכונ", "מסוף", "מסעף", "פארק", "חוף", "אזור", "קרית", "קריית", "רמת", "גבעת", "הר", "עלמין", "העלמין", "קבר", "הקברות", "מחנה", "מגרש", "מתחם", "מיתחם", "מעבר", "מחסום"];
function lmKind(s) {
  if (!s.lmw) return "מוסד או מקום";
  const place = LM_PLACE.some((w) => s.lmw.startsWith(w));
  return (place ? "ציון-דרך" : "מוסד") + " («" + s.lmw + "»)";
}
function lmText(s) {
  return "🏛️ התחנה קרויה על-שם " + lmKind(s) + " ולא על-שם רחוב — ככל הנראה שם תקין.";
}

// בדף באנגלית (i18n/i18n.js): השמות והרחובות שנבדקים כאן נשארים כמו במאגר של משרד התחבורה — בלי תרגום (translate="no")
const T_ = (s) => (window.KBI18N ? KBI18N.part(s) : s);
// "ישן ← חדש" ברשימת השינויים — בדף באנגלית החץ מצביע ימינה (המנוע לא נוגע בטקסט בלי עברית)
const ARR = window.KBI18N && KBI18N.en ? " → " : " ← ";

// כפתור העתקה כללי — מעתיק טקסט ללוח עם משוב "הועתק"
function CopyBtn({ label, make }) {
  const [ok, setOk] = useState(false);
  function copy(e) {
    e.stopPropagation();
    const done = () => { setOk(true); setTimeout(() => setOk(false), 1600); };
    if (navigator.clipboard) navigator.clipboard.writeText(make()).then(done).catch(done);
  }
  return <button className="share-btn" onClick={copy}>{ok ? "✓ הועתק!" : label}</button>;
}
function ShareLink({ code }) {
  return <CopyBtn label="🔗 העתקת קישור לתחנה" make={() => window.location.origin + window.location.pathname + "#stop=" + code} />;
}
// טקסט מסכם של התחנה — להדבקה בוואטסאפ/מייל/פנייה
function stopText(s) {
  return [
    s.n,
    "מס׳ תחנה: " + s.c,
    s.t ? "עיר: " + s.t : null,
    "רחוב בכתובת: " + s.s,
    s.ms ? "רחוב לפי המפה: " + s.ms + " (" + s.md + " מ׳)" : null,
    "סוג: " + ((CATS[s.k] && CATS[s.k].label) || s.k),
    s.sug ? "שם מוצע: " + s.sug : null,
    s.la != null ? "מפה: https://www.google.com/maps?q=" + s.la + "," + s.lo : null,
    "קישור לתחנה: " + window.location.origin + window.location.pathname + "#stop=" + s.c,
  ].filter(Boolean).join("\n");
}

// שורה ברשימה — ממורשת (React.memo): נבנית מחדש רק כשהתחנה/הבחירה שלה משתנות,
// ולא בכל הקלדה בחיפוש או בחירת תחנה אחרת. זה מה שמונע קיפאון בטלפון.
const Row = React.memo(function Row({ s, on, times, onSel, onRoute, routeBusy, onReport, hcat }) {
  return (
    <div className={"item" + (on ? " on" : "")}>
      <a className="it-head" href={nsHash(s.c, hcat)} onClick={plain(() => onSel(s))}>
        <div className="it-top">
          <span className="badge" style={{ background: CATS[s.k].color }}>{CATS[s.k].label}</span>
          <span className="code">מס׳ {s.c}</span>
        </div>
        <div className="it-name" translate="no">{s.n}</div>
        <div className="it-street">
          רחוב בכתובת: <b translate="no">{s.s}</b>
          {s.t ? " · " + s.t : ""}
        </div>
      </a>
      <div className="it-detail">
        <StopDetails s={s} inList onRoute={onRoute} routeBusy={routeBusy} times={times} onReport={onReport} />
      </div>
    </div>
  );
});

// שורת טעות-תרגום — שם עברי ← תרגום אנגלי שגוי, עם תג סוג-הטעות והסבר.
const TransRow = React.memo(function TransRow({ e }) {
  const c = TRANS_SUBCATS[e.category] || { label: e.category, color: "#64748b" };
  const cities = (e.cities || []).join(" · ");
  const codes = (e.stops || []).map((s) => s.c);
  return (
    <div className="item trans-item" style={{ borderInlineStart: "4px solid " + c.color }}>
      <div className="trans-body">
        <div className="trans-names">
          <span className="trans-he" translate="no">{e.he}</span>
          <span className="trans-arrow">→</span>
          <span className="trans-en" translate="no">{e.en}</span>
          <span className="badge" style={{ background: c.color }} title={c.tip}>{c.label}</span>
        </div>
        {e.enHe && <div className="trans-sound">🔊 נשמע באנגלית: <b translate="no">{e.enHe}</b></div>}
        <div className="trans-issue">{e.issue}</div>
        {codes.length > 0 && (
          <div className="trans-codes">
            {codes.length === 1 ? "מס׳ תחנה: " : "מס׳ תחנות: "}
            {codes.slice(0, 8).join(" · ")}
            {codes.length > 8 ? " ועוד " + (codes.length - 8) : ""}
          </div>
        )}
        {cities && <div className="trans-cities">{cities}</div>}
      </div>
    </div>
  );
});

// שורה בבדיקות התחנות (תחנת יעד חסרה / סוג תחנה). לחיצה מראה את התחנה במפה.
const CheckRow = React.memo(function CheckRow({ e, on, onSel }) {
  const c = CHECK_CATS[e.k];
  return (
    <a className={"item check-item" + (on ? " on" : "")} style={{ borderInlineStart: "4px solid " + c.color }}
      href={nsHash(e.c, e.k, e.k)} onClick={plain(() => onSel(e))}>
      <div className="check-names">
        <span className="check-n">{e.n}</span>
        <span className="code">מס׳ {e.c}</span>
        {e.typ && <span className="badge" style={{ background: c.color }} title="הסוג הרשום במאגר של משרד התחבורה">סוג רשום: {e.typ}</span>}
      </div>
      <div className="check-sub">{e.t || "—"}{e.k === "nohs" && e.hood ? " · שכונת " + e.hood : ""}</div>
      <div className="check-why">
        {e.k === "nohs"
          ? <>מסתיימים כאן בלי תחנת יעד לפרסום: <b>{(e.end || []).join(", ")}</b></>
          : <>{e.why}{e.ln && e.ln.length ? <> · קווים: <b>{e.ln.slice(0, 8).join(", ")}</b>{e.ln.length > 8 ? "…" : ""}</> : null}</>}
      </div>
    </a>
  );
});

function CheckDetails({ s }) {
  const c = CHECK_CATS[s.k];
  return (
    <>
      <div className="d-row">מס׳ תחנה: <b>{s.c}</b></div>
      {s.t && <div className="d-row">עיר: {s.t}</div>}
      <div className="d-row">סוג התחנה במאגר של משרד התחבורה: <b>{s.typ || "לא רשום"}</b></div>
      <div className="d-cat" style={{ color: c.color }}>{c.icon} {c.label} — {c.desc}</div>
      {s.k === "stype" && <div className="d-diff">💬 {s.why}</div>}
      {s.k === "nohs" && <div className="d-diff">🏁 קווים שמסתיימים כאן בלי תחנת יעד לפרסום: <b>{(s.end || []).join(", ")}</b></div>}
      {s.k === "nohs" && s.hood && <div className="d-sug">💡 שם אפשרי לשלט: <b>{s.t ? s.t + ", " : ""}{s.hood}</b> (לפי השכונה במפת המרכז למיפוי ישראל)</div>}
      {s.ln && s.ln.length > 0 && <div className="d-row">קווים שעוצרים בתחנה: {s.ln.join(", ")}</div>}
    </>
  );
}

// כל פרטי התחנה — משותף לפאנל שעל המפה ולשורה ברשימה.
// inList=true: מדלג על שדות שכבר מוצגים בכותרת השורה (מספר, רחוב, עיר)
function StopDetails({ s, inList, onRoute, routeBusy, times, onReport }) {
  const nearPois = (s.p || []).map((x, i) => ({ x, i })).filter((o) => effWalkMin(o.x, times && times[o.i]) <= NEARBY_MAX_MIN);
  return (
    <>
      {!inList && <div className="d-row">מס׳ תחנה: <b>{s.c}</b></div>}
      {!inList && <div className="d-row">רחוב בכתובת: <b translate="no">{s.s}</b></div>}
      {s.ms && (
        <div className="d-row">🗺️ {s.k === "closer" ? "הרחוב המצטלב הקרוב לפי המפה" : "רחוב לפי המפה"}: <b translate="no">{s.ms}</b> <span className="d-poi-d">{s.md} מ׳</span></div>
      )}
      {!inList && s.t && <div className="d-row">עיר: {s.t}</div>}
      <div className="d-cat" style={{ color: CATS[s.k].color }}>
        {CATS[s.k].label} — {CATS[s.k].desc}
      </div>
      {s.lm ? (
        <div className="d-diff">{lmText(s)}</div>
      ) : (s.k === "spelling" || s.k === "uncertain") && (() => {
        const dp = diffPair(primName(s.n), s.s);
        return (
          <div className="d-diff">💬 בשם התחנה: «<b translate="no">{dp.aHead}{lcsMark(dp.a, dp.b, "a")}</b>» · בכתובת: «<b translate="no">{dp.bHead}{lcsMark(dp.a, dp.b, "b")}</b>»</div>
        );
      })()}
      {s.sv && (
        <div className="d-sv">
          🛣️ ברחוב זה <b>{s.sv.n}</b> תחנות כותבות «<b translate="no">{s.sv.maj}</b>» — וכאן כתוב «<b translate="no">{s.sv.use}</b>»
        </div>
      )}
      {s.k === "closer" && (
        <div className="d-sug">
          {s.nocross
            ? <>📍 «<b translate="no">{s.cur}</b>» לא נמצא במפה ליד התחנה. אולי השם שגוי.</>
            : s.cur
            ? <>📍 הרחוב המצטלב שבשם («<b translate="no">{s.cur}</b>»{s.curd != null ? " — כ-" + s.curd + " מ׳ מהתחנה" : " — אינו ליד התחנה"}) רחוק יותר מהרחוב <b translate="no">{s.ms}</b> (<b>{s.md}</b> מ׳), שעובר ממש לידה.</>
            : <>📍 הרחוב <b translate="no">{s.ms}</b> עובר ממש ליד התחנה (<b>{s.md}</b> מ׳) ואינו מופיע בשם.</>}
          {s.sug && <div className="d-sug-name">💡 שם מוצע: <b translate="no">{s.sug}</b></div>}
          {s.rw && (s.rw.cur || s.rw.sug) && (
            <div className="d-walk-cmp">
              🚶 הליכה אמיתית מהתחנה:
              {s.rw.cur && <> <span className="lg cur" translate="no">{s.cur}</span> <b>{s.rw.cur.d} מ׳</b> ({s.rw.cur.min} דק׳)</>}
              {s.rw.cur && s.rw.sug && " · "}
              {s.rw.sug && <> <span className="lg sug" translate="no">{s.ms}</span> <b>{s.rw.sug.d} מ׳</b> ({s.rw.sug.min} דק׳)</>}
              {s.rw.cur && s.rw.sug && (
                <div className="d-walk-verdict">{s.rw.sug.d <= s.rw.cur.d ? "✓ הרחוב המוצע אכן קרוב יותר גם בהליכה" : "↺ דווקא הרחוב שבשם קרוב יותר בהליכה"}</div>
              )}
            </div>
          )}
          {s.roads && (s.roads.cur || s.roads.sug) && (
            <div className="d-map-legend">על המפה: {s.roads.prim && <span className="lg prim">● הרחוב של התחנה</span>} <span className="lg cur">● הרחוב שבשם היום</span> <span className="lg sug">● הרחוב המוצע</span></div>
          )}
        </div>
      )}
      {s.sug && s.k !== "closer" && (
        <div className="d-sug">💡 שם מוצע (לפי הרחובות במפה): <b translate="no">{s.sug}</b></div>
      )}
      {s.psug && (
        <div className="d-sug">🏛️ מוקד מרכזי סמוך (עד 100 מ׳): <b>{s.psug}</b> <span className="d-poi-d">{s.psugd} מ׳</span></div>
      )}
      {nearPois.length > 0 && (
        <div className="d-poi">
          <div className="d-poi-h">📍 ליד התחנה, עד כ-5 דקות הליכה <span className="d-poi-note">(~ מסמן הערכה בקו אווירי)</span>:</div>
          {nearPois.map(({ x, i }) => {
            let rt = (times && times[i]) || x.rt; // חי בבחירה > צרוב מראש > הערכה
            // אם המסלול ארוך בצורה לא-סבירה מהמרחק האווירי (מחסום/חוסר שביל ב-OSM) — חזרה להערכה
            if (rt && rt.d != null && rt.d > 4 * x.d + 300) rt = null;
            return (
              <div className="d-poi-row" key={i}>
                <span className="d-poi-n">{POI_ICON[x.k] || "•"} {x.n}</span>
                <span className="d-poi-d">
                  {rt
                    ? <span className="d-walk-real">🚶 {rt.min} דק׳{rt.d != null ? " · " + rt.d + " מ׳" : ""}</span>
                    : <span>{x.d} מ׳ · {walkMin(x.d)} 🚶</span>}
                </span>
                {onRoute && x.la != null && (
                  <button className="d-route-btn" disabled={routeBusy} onClick={() => onRoute(s, x)} title="הצג מסלול הליכה על המפה">
                    {routeBusy ? "…" : "מסלול ›"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {s.la != null && (
        <a className="gmap" href={"https://www.google.com/maps?q=" + s.la + "," + s.lo} target="_blank" rel="noopener noreferrer">
          פתח במפות Google ↗
        </a>
      )}
      <ShareLink code={s.c} />
      <CopyBtn label="📋 העתקת פרטי התחנה" make={() => stopText(s)} />
      {onReport && (
        <button className="rep-trigger" onClick={(e) => { e.stopPropagation(); onReport(s); }}>🚩 דווח על תחנה זו</button>
      )}
    </>
  );
}

function App() {
  const [data, setData] = useState(null);
  const [cat, setCat] = useState(() => (validCat(H0.get("cat")) ? H0.get("cat") : NS_FRESH && validCat(NS_P.cat) ? NS_P.cat : "all"));
  const [q, setQ] = useState(() => (NS_FRESH && NS_P.mycity && window.KBMyCity ? KBMyCity("next-station") : ""));
  const [sel, setSel] = useState(null);
  const [activeOnly, setActiveOnly] = useState(() => NS_P.active === true);
  const [route, setRoute] = useState(null); // {loading|err|ok, to, d, min}
  const [poiTimes, setPoiTimes] = useState(null); // זמני הליכה אמיתיים לנקודות, מיושרים ל-sel.p
  const [reportStop, setReportStop] = useState(null); // תחנה שמדווחים עליה
  const [hist, setHist] = useState(null); // היסטוריית ספירות למגמות
  const [chg, setChg] = useState(null); // יומן "תוקן!" — תחנות שתוקנו במקור
  const [catd, setCatd] = useState(null); // תחנות ששינו קטגוריה בריצה האחרונה
  const [trans, setTrans] = useState(null); // טעויות תרגום-לאנגלית (קטגוריה נפרדת)
  const [checks, setChecks] = useState(null); // בדיקות תחנות: תחנת יעד חסרה, סוג תחנה
  const [showCat, setShowCat] = useState(null); // איזה חץ-קטגוריה פתוח
  const [showFixed, setShowFixed] = useState(() => NS_P.fixed === true);
  const [letterCity, setLetterCity] = useState(null); // מחולל מכתב לרשות (null=סגור)
  // כמה שורות מציגים בפועל — מתחילים קטן (מהיר בטלפון) ומרחיבים בכפתור "הצגת עוד"
  const PAGE = 120;
  const [cap, setCap] = useState(PAGE);
  const mapRef = useRef(null);
  const markRef = useRef(null);
  const routeRef = useRef(null);
  const poiLayerRef = useRef(null);
  const roadsLayerRef = useRef(null);
  const OSRM = "https://routing.openstreetmap.de/routed-foot";

  // מסלול הליכה אמיתי מהתחנה לנקודת העניין — ניתוב חי בדפדפן (OSRM foot, FOSSGIS)
  // useCallback: פונקציה יציבה, כדי ששורות הרשימה הממורשות (React.memo) לא ייבנו מחדש לחינם
  const showRoute = useCallback(function (from, poi) {
    const m = mapRef.current;
    if (!m || from.la == null || poi.la == null) return;
    setSel(from);
    setRoute({ loading: true, to: poi.n });
    const url =
      "https://routing.openstreetmap.de/routed-foot/route/v1/foot/" +
      from.lo + "," + from.la + ";" + poi.lo + "," + poi.la +
      "?overview=full&geometries=geojson";
    fetch(url)
      .then((r) => r.json())
      .then((j) => {
        if (!j.routes || !j.routes[0]) throw new Error("no route");
        const rt = j.routes[0];
        if (routeRef.current) routeRef.current.remove();
        routeRef.current = L.geoJSON(rt.geometry, { style: { color: "#0891b2", weight: 5, opacity: 0.85, dashArray: "1 8", lineCap: "round" } }).addTo(m);
        m.fitBounds(routeRef.current.getBounds(), { padding: [50, 50], maxZoom: 17 });
        setRoute({ ok: true, to: poi.n, d: Math.round(rt.distance), min: Math.max(1, Math.round(rt.duration / 60)) });
      })
      .catch(() => setRoute({ err: true, to: poi.n }));
  }, []);
  function clearRoute() {
    if (routeRef.current) { routeRef.current.remove(); routeRef.current = null; }
    setRoute(null);
  }

  useEffect(() => {
    // טוקן יומי כדי שעדכוני-הנתונים האוטומטיים יגיעו למשתמשים תוך יום (ולא יישארו ב-cache)
    fetch("data.json?v=" + window.NS_BUILD + "-" + new Date().toISOString().slice(0, 10))
      .then((r) => r.json())
      .then((d) => {
        // מחרוזת-חיפוש מנורמלת אחת לכל תחנה, מחושבת פעם אחת בטעינה —
        // כך שכל הקלדה בחיפוש לא מנרמלת מחדש 4 שדות לכל תחנה (איטי מאוד בטלפון)
        (d.stops || []).forEach((s) => { s._q = nq([s.t, s.n, s.c, s.s].join("|")); });
        setData(d);
      })
      .catch(() => setData({ counts: {}, stops: [] }));
    // היסטוריית ספירות (רשומה ליום) — להצגת מגמה מאז הריצה הקודמת
    fetch("history.json?v=" + window.NS_BUILD + "-" + new Date().toISOString().slice(0, 10))
      .then((r) => (r.ok ? r.json() : null))
      .then(setHist)
      .catch(() => {});
    // יומן תיקונים במקור — תחנות ששמן/כתובתן שונו ב-GTFS ויצאו מרשימת השגיאות
    fetch("catdiff.json?v=" + window.NS_BUILD + "-" + new Date().toISOString().slice(0, 10))
      .then((r) => (r.ok ? r.json() : null))
      .then(setCatd)
      .catch(() => {});
    fetch("changes.json?v=" + window.NS_BUILD + "-" + new Date().toISOString().slice(0, 10))
      .then((r) => (r.ok ? r.json() : null))
      .then(setChg)
      .catch(() => {});
    // טעויות תרגום-לאנגלית — קטגוריה נפרדת (בדיקת שם↔תרגום, לא שם↔כתובת)
    fetch("translation-errors.json?v=" + window.NS_BUILD + "-" + new Date().toISOString().slice(0, 10))
      .then((r) => (r.ok ? r.json() : null))
      .then(setTrans)
      .catch(() => {});
    fetch("stop-checks.json?v=" + window.NS_BUILD + "-" + new Date().toISOString().slice(0, 10))
      .then((r) => (r.ok ? r.json() : null))
      .then(setChecks)
      .catch(() => {});
  }, []);

  // קישור ישיר לתחנה: פתיחה עם #stop=<מספר> בוחרת אותה אוטומטית
  // (‎&chk=<סוג>‎ — שורה מהבדיקות הנפרדות; מחכים לקובץ הבדיקות)
  const pendStop = useRef(H0.get("stop"));
  useEffect(() => {
    const c = pendStop.current;
    if (!c || !data) return;
    const ck = CHECK_CATS[H0.get("chk")] ? H0.get("chk") : null;
    if (ck) {
      if (!checks) return;
      const e = (checks[ck] || []).find((x) => x.c === c);
      if (e) setSel({ ...e, k: ck });
    } else {
      const s = data.stops.find((x) => x.c === c);
      if (s) setSel(s);
    }
    pendStop.current = null;
  }, [data, checks]);
  // שומר את התחנה הנבחרת בכתובת — כך שאפשר להעתיק/לשתף את הקישור מסרגל הדפדפן.
  // רק אחרי שהנתונים נטענו — אחרת ה-# של קישור עמוק נמחק לפני שהספקנו לקרוא אותו
  useEffect(() => {
    if (!data || (pendStop.current && !sel)) return;   // קישור עמוק שעוד מחכה לנתונים — לא לדרוס
    const u = nsHash(sel && sel.c, cat, sel && CHECK_CATS[sel.k] ? sel.k : null);
    if (u !== (window.location.hash || window.location.pathname + window.location.search)) {
      try { history.replaceState(null, "", u); } catch (e) { /* */ }
    }
  }, [sel, data, cat]);

  // אתחול מפה
  useEffect(() => {
    if (mapRef.current || !document.getElementById("map")) return;
    // מסך מגע: אצבע אחת גוללת את הדף, שתי אצבעות מזיזות את המפה —
    // אחרת המפה "חוטפת" כל גרירה והדף נראה תקוע (התוסף מציג הסבר קצר על המפה)
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    const m = L.map("map", {
      center: [31.6, 34.9], zoom: 8, zoomControl: true,
      gestureHandling: coarse, // אם התוסף לא נטען — האפשרות פשוט מתעלמת
      gestureHandlingOptions: { duration: 1500, text: { touch: T_("להזזת המפה — שתי אצבעות (אצבע אחת גוללת את הדף)"), scroll: T_("להגדלה — Ctrl + גלגלת"), scrollMac: T_("להגדלה — ⌘ + גלגלת") } },
    });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap", maxZoom: 19,
    }).addTo(m);
    mapRef.current = m;
  }, [data]);

  // מעבר לתחנה הנבחרת — מסמן את התחנה ואת המקומות הסמוכים, ומחשב זמני הליכה אמיתיים
  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;
    // ניקוי כל השכבות הקודמות — תמיד, גם במעבר בין תחנות וגם בביטול בחירה (מונע "שאריות")
    if (routeRef.current) { routeRef.current.remove(); routeRef.current = null; }
    if (poiLayerRef.current) { poiLayerRef.current.remove(); poiLayerRef.current = null; }
    if (roadsLayerRef.current) { roadsLayerRef.current.remove(); roadsLayerRef.current = null; }
    if (markRef.current) { markRef.current.remove(); markRef.current = null; }
    setRoute(null);
    setPoiTimes(null);
    if (!sel || sel.la == null) return;
    // סמן התחנה
    markRef.current = L.marker([sel.la, sel.lo])
      .addTo(m)
      .bindPopup((CHECK_CATS[sel.k] ? "<b>" : "<b translate=\"no\">") + esc(sel.n) + "</b><br>" + (CHECK_CATS[sel.k] ? "מס׳ תחנה " + esc(sel.c) : "רחוב בכתובת: <span translate=\"no\">" + esc(sel.s) + "</span>") + "<br>" + esc(sel.t));
    // "הצעות כלליות": נקודה מדויקת על כל רחוב, עם השם צמוד לנקודה.
    // כיוונים שונים (מעל/מתחת) — שהתוויות לא יכסו זו את זו או את הנקודה עצמה
    if (sel.k === "closer" && sel.roads) {
      const rg = L.layerGroup();
      const draw = (road, color, cls, dir) => {
        if (!road || !road.pt) return;
        L.circleMarker(road.pt, { radius: 7, color: "#fff", weight: 2, fillColor: color, fillOpacity: 1 })
          .addTo(rg)
          .bindTooltip("<span translate=\"no\">" + esc(road.n) + "</span>", { permanent: true, direction: dir, offset: [0, dir === "bottom" ? 6 : -6], className: "road-lbl " + cls });
      };
      draw(sel.roads.prim, "#64748b", "prim", "top");     // אפור — הרחוב הראשי (מעל)
      draw(sel.roads.cur, "#dc2626", "cur", "top");        // אדום — המצטלב שבשם כיום (רחוק מהאחרים)
      draw(sel.roads.sug, "#16a34a", "sug", "bottom");     // ירוק — הרחוב המוצע (מתחת)
      rg.addTo(m);
      roadsLayerRef.current = rg;
    }
    // סמן רק את נקודות העניין הקרובות (עד ~5 דק׳ הליכה)
    const withC = (sel.p || []).map((x, idx) => ({ x, idx })).filter((o) => o.x.la != null && effWalkMin(o.x) <= NEARBY_MAX_MIN);
    if (withC.length) {
      const grp = L.layerGroup();
      withC.forEach(({ x }) => {
        L.marker([x.la, x.lo], {
          icon: L.divIcon({ className: "poi-pin", html: "<div class='poi-pin-i'>" + (POI_ICON[x.k] || "📍") + "</div>", iconSize: [28, 28], iconAnchor: [14, 14] }),
        }).addTo(grp).bindPopup("<b>" + esc(x.n) + "</b><br>" + x.d + " מ׳ (קו אווירי)");
      });
      grp.addTo(m);
      poiLayerRef.current = grp;
      const b = L.latLngBounds([[sel.la, sel.lo], ...withC.map(({ x }) => [x.la, x.lo])]);
      m.fitBounds(b, { padding: [60, 60], maxZoom: 17 });
      // זמני הליכה אמיתיים בבת-אחת (OSRM table) — מרענן את הזמן הצרוב
      const pts = [[sel.lo, sel.la], ...withC.map(({ x }) => [x.lo, x.la])];
      fetch(OSRM + "/table/v1/foot/" + pts.map((c) => c.join(",")).join(";") + "?sources=0&annotations=duration,distance")
        .then((r) => r.json())
        .then((j) => {
          if (!j.durations || !j.durations[0]) return;
          const dur = j.durations[0], dis = (j.distances && j.distances[0]) || [];
          const res = (sel.p || []).map(() => null);
          withC.forEach(({ idx }, k0) => {
            const k = k0 + 1;
            if (dur[k] != null) res[idx] = { min: Math.max(1, Math.round(dur[k] / 60)), d: dis[k] != null ? Math.round(dis[k]) : null };
          });
          setPoiTimes(res);
        })
        .catch(() => {});
    } else {
      m.flyTo([sel.la, sel.lo], 17, { duration: 0.6 });
    }
    markRef.current.openPopup();
  }, [sel]);

  // סדר חומרה לקטגוריות — "ספק" תמיד אחרון
  const RANK = { mismatch: 0, reversal: 1, spelling: 2, streetvar: 3, uncertain: 4, closer: 5 };

  // useDeferredValue: תיבת החיפוש מגיבה מיד לכל הקלדה, והסינון הכבד רץ ברקע
  // (בלי זה כל אות "תוקעת" את המקלדת בטלפון עד שהסינון מסתיים)
  const dq = useDeferredValue(q);
  // סינון חדש (חיפוש/קטגוריה/פעילות) — חוזרים לעמוד הראשון
  useEffect(() => { setCap(PAGE); }, [cat, dq, activeOnly]);
  // החלפת קטגוריה — הרשימה הפנימית חוזרת לראשה (שלא ניתקע עמוק ברשימה שהתקצרה)
  useEffect(() => {
    const el = document.querySelector(".list");
    if (el && el.scrollTop) el.scrollTop = 0;
  }, [cat]);
  const filtered = useMemo(() => {
    if (!data) return [];
    const qn = nq(dq);
    const farness = (s) => (s.curd == null ? 1e9 : s.curd); // מצטלב לא-נמצא = הכי רחוק
    return data.stops
      .filter(
        (s) =>
          // "הכל" מציג רק קטגוריות-שגיאה; "הצעות כלליות" נפרדות ונבחרות בצ'יפ שלהן
          CATS[s.k] &&
          (cat === "all" ? s.k !== "closer" : s.k === cat) &&
          !(s.k === "closer" && walkBad(s)) && // מסתירים הצעות שההליכה הפריכה
          (!activeOnly || s.act !== false) &&
          (!qn || (s._q || "").indexOf(qn) >= 0)
      )
      .sort((a, b) =>
        (RANK[a.k] - RANK[b.k]) ||
        // בהצעות כלליות: מהרחוב המצטלב הרחוק ביותר אל הקרוב
        (a.k === "closer" ? farness(b) - farness(a) : Number(a.c) - Number(b.c))
      );
  }, [data, cat, dq, activeOnly]);

  // סינון טעויות-התרגום לפי החיפוש (שם עברי / אנגלי / עיר)
  const transFiltered = useMemo(() => {
    const list = (trans && trans.errors) || [];
    const qn = nq(dq);
    if (!qn) return list;
    return list.filter((e) => nq([e.he, e.en, e.enHe, (e.cities || []).join(" "), (e.stops || []).map((s) => s.c).join(" ")].join("|")).indexOf(qn) >= 0);
  }, [trans, dq]);

  // בדיקות התחנות — אותו חיפוש (שם / עיר / מספר / קו / סוג)
  const checkFiltered = useMemo(() => {
    if (!checks || !CHECK_CATS[cat]) return [];
    const list = (checks[cat] || []).map((e) => ({ ...e, k: cat }));
    const qn = nq(dq);
    if (!qn) return list;
    return list.filter((e) => nq([e.n, e.t, e.c, e.typ, e.hood, (e.ln || []).join(" ")].join("|")).indexOf(qn) >= 0);
  }, [checks, cat, dq]);

  const hasActiveInfo = !!(data && data.stops.some((s) => s.act === false));

  // הורדת התצוגה הנוכחית כקובץ אקסל (CSV עם BOM כדי שעברית תיפתח נכון ב-Excel)
  function downloadCSV() {
    const cols = ["מס׳ תחנה", "שם התחנה", "רחוב בכתובת", "עיר", "סוג", "רחוב לפי המפה", "מרחק (מ׳)", "שם מוצע"];
    const esc = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
    const rows = filtered.map((s) => [s.c, s.n, s.s, s.t || "", (CATS[s.k] && CATS[s.k].label) || s.k, s.ms || "", s.md == null ? "" : s.md, s.sug || ""].map(esc).join(","));
    const csv = "﻿" + cols.map(esc).join(",") + "\n" + rows.join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "תחנות-" + (cat === "all" ? "הכל" : (CATS[cat] ? CATS[cat].label : cat)) + ".csv";
    a.click();
  }

  if (!data) return <div className="boot">טוען נתונים…</div>;
  const inTrans = cat === "translation";
  const inCheck = !!CHECK_CATS[cat];
  const checkShown = checkFiltered.slice(0, cap);
  const shown = filtered.slice(0, cap);
  const transShown = transFiltered.slice(0, cap);
  // מספר "הצעות כלליות" שמוצגות בפועל = אלה שההליכה לא הפריכה
  const closerValid = data.stops.reduce((a, s) => a + (s.k === "closer" && !walkBad(s) ? 1 : 0), 0);

  return (
    <div className="app">
      <header className="hdr">
        <div className="brand">
          <div className="logo">🚏</div>
          <div className="brand-txt">
            <h1>התחנה הבאה</h1>
            <p>תחנות אוטובוס ששמן אינו תואם לרחוב שבכתובת הרשמית</p>
          </div>
        </div>
        <div className="src">
          משרד התחבורה{data.generated ? " · עודכן " + data.generated.split("-").reverse().join(".") : ""}
          {(() => {
            // תאריך עדכון נתוני המפה (OSM) — מציגים את הישן מבין POI/כבישים (הערבות הזהירה)
            const o = data.osm; if (!o) return "";
            const ds = [o.poi, o.roads].filter(Boolean).sort();
            return ds.length ? " · מפה: OSM " + ds[0].split("-").reverse().join(".") : "";
          })()}
          {" "}· נבנה ע"י שלמה הרטמן
        </div>
        {(() => {
          if (!hist || hist.length < 2) return null;
          const cur = hist[hist.length - 1];
          // תיקוני-מקור מאומתים (שינוי טקסט ב-GTFS) — מוצגים תמיד, גם כשהכללים השתנו
          const lastChg = chg && chg.length ? chg[chg.length - 1] : null;
          const fixedN = lastChg && lastChg.d === cur.d ? (lastChg.fixed || []).length : 0;
          // השוואת ספירות-קטגוריה — רק מול ריצה קודמת עם אותה גרסת-כללים (v),
          // כדי ששינויי סיווג שלנו לא יוצגו כאילו משרד התחבורה תיקן/קלקל.
          const prev = hist.slice(0, -1).reverse().find((e) => e.v && cur.v && e.v === cur.v);
          const diffs = prev
            ? Object.keys(CATS).map((k) => ({ k, d: (cur.c[k] || 0) - (prev.c[k] || 0) })).filter((x) => x.d !== 0)
            : null;
          const prevRun = hist[hist.length - 2]; // הריצה שמולה נמדדו התיקונים — להצגת התאריך
          return (
            <div className="trend">
              📈 מאז {(prevRun || cur).d.split("-").reverse().slice(0, 2).join(".")}:{" "}
              {fixedN > 0 ? (
                <button className="fixed-btn" onClick={() => setShowFixed(!showFixed)} title="תוקנו במאגר של משרד התחבורה">
                  <b>{fixedN.toLocaleString()}</b> תחנות תוקנו במשרד התחבורה {showFixed ? "▲" : "▼"}
                </button>
              ) : (
                <span><b>0</b> תחנות תוקנו במשרד התחבורה</span>
              )}
              {!prev && <span> · השוואת הקטגוריות תתחדש בריצה הבאה (כללי הזיהוי עודכנו)</span>}
              {prev && (diffs.length === 0
                ? " · ללא שינוי בקטגוריות"
                : diffs.map((x) => (
                    <span key={x.k}>
                      {" · "}
                      <button className="cat-btn" title="▲ נוספו ▼ ירדו מאז הבדיקה הקודמת. לחיצה פותחת את הרשימה"
                        onClick={() => setShowCat(showCat === x.k ? null : x.k)}>
                        {CATS[x.k].label}{" "}
                        <b className={x.d < 0 ? "down" : "up"}>{x.d < 0 ? "▼" : "▲"}{Math.abs(x.d).toLocaleString()}</b>
                      </button>
                    </span>
                  )))}
              {showCat && catd && catd.ch && (() => {
                const rel = catd.ch.filter((e) => e.f === showCat || e.t === showCat);
                const lbl = (k) => (k && CATS[k] ? CATS[k].label : "לא ברשימה");
                return (
                  <div className="fixed-list">
                    <div className="fixed-date">{lbl(showCat)} — תחנות ששונו בריצה של {catd.d.split("-").reverse().join(".")}</div>
                    {rel.length === 0 && <div className="fixed-row">אין פירוט לריצה הזו.</div>}
                    {rel.slice(0, 80).map((e, i) => (
                      <div className="fixed-row" key={e.c + "_" + i}>
                        <span className="code">{e.c}</span> <bdi translate="no">{e.n}</bdi> · <s>{lbl(e.f)}</s>{ARR}<b>{lbl(e.t)}</b>
                      </div>
                    ))}
                    {rel.length > 80 && <div className="fixed-row">ועוד {rel.length - 80}…</div>}
                  </div>
                );
              })()}
            </div>
          );
        })()}
      </header>

      <div className="stats">
        <a className={"stat" + (cat === "all" ? " on" : "")} href={nsHash(null, "all")} onClick={plain(() => setCat("all"))}
          title="כל החשודות, בלי הצעות כלליות ובדיקות נפרדות">
          <b>{(data.stops.length - (data.counts.closer || 0)).toLocaleString()}</b>
          <span>סה"כ חשודות</span>
        </a>
        {Object.keys(CATS).map((k) => (
          <a
            key={k}
            className={"stat" + (cat === k ? " on" : "")}
            style={{ "--c": CATS[k].color }}
            href={nsHash(null, cat === k ? "all" : k)}
            onClick={plain(() => setCat(cat === k ? "all" : k))}
            title={CATS[k].desc}
          >
            <b style={{ color: CATS[k].color }}>{((k === "closer" ? closerValid : data.counts[k]) || 0).toLocaleString()}</b>
            <span>{CATS[k].label}</span>
          </a>
        ))}
        {trans && trans.count > 0 && (
          <a
            className={"stat" + (cat === "translation" ? " on" : "")}
            style={{ "--c": TRANS_CAT.color }}
            href={nsHash(null, cat === "translation" ? "all" : "translation")}
            onClick={plain(() => setCat(cat === "translation" ? "all" : "translation"))}
            title={TRANS_CAT.desc}
          >
            <b style={{ color: TRANS_CAT.color }}>{trans.count.toLocaleString()}</b>
            <span>🌐 {TRANS_CAT.label}</span>
          </a>
        )}
        {checks && Object.keys(CHECK_CATS).map((k) => (checks[k] || []).length > 0 && (
          <a
            key={k}
            className={"stat" + (cat === k ? " on" : "")}
            style={{ "--c": CHECK_CATS[k].color }}
            href={nsHash(null, cat === k ? "all" : k)}
            onClick={plain(() => setCat(cat === k ? "all" : k))}
            title={CHECK_CATS[k].desc}
          >
            <b style={{ color: CHECK_CATS[k].color }}>{checks[k].length.toLocaleString()}</b>
            <span>{CHECK_CATS[k].icon} {CHECK_CATS[k].label}</span>
          </a>
        ))}
      </div>

      {chg && chg.length > 0 && (() => {
        const total = chg.reduce((a, e) => a + (e.fixed || []).length, 0);
        const totalRn = chg.reduce((a, e) => a + (e.renamed || []).length + (e.rn_more || 0), 0);
        if (!total && !totalRn) return null;
        return (
          <div className="fixedbar">
            <button className="fixedbar-h" onClick={() => setShowFixed(!showFixed)}>
              🔧 <b>{(total + totalRn).toLocaleString()}</b> תחנות שונו מאז {chg[0].d.split("-").reverse().slice(0, 2).join(".")} ({total.toLocaleString()} תיקונים) {showFixed ? "▲" : "▼"}
            </button>
            {showFixed && (
              <div className="fixed-list">
                <div className="fixed-legend">🔧 תחנה חשודה שתוקנה · ✏️ שם שהשתנה · ⚠️ השם בעברית השתנה והאנגלית נשארה כמו קודם</div>
                {chg.slice().reverse().map((e) => {
                  const rn = e.renamed || [];
                  const rnMore = Math.max(0, rn.length - 200) + (e.rn_more || 0);
                  return (
                    <div key={e.d}>
                      <div className="fixed-date">{e.d.split("-").reverse().join(".")} — {(e.fixed || []).length} תיקוני חשודות · {rn.length + (e.rn_more || 0)} שינויי שם</div>
                      {(e.fixed || []).map((f, i) => (
                        <div className="fixed-row" key={"f" + f.c + "_" + i}>
                          🔧 <span className="code">{f.c}</span> {f.t} · {f.on !== f.nn ? (<><s translate="no">{f.on}</s>{ARR}<b translate="no">{f.nn}</b></>) : (<b translate="no">{f.nn}</b>)}
                          {f.os !== f.ns && <span className="fixed-street"> (הכתובת שונתה: <s translate="no">{f.os}</s>{ARR}<b translate="no">{f.ns}</b>)</span>}
                        </div>
                      ))}
                      {rn.slice(0, 200).map((f, i) => (
                        <div className="fixed-row" key={"r" + f.c + "_" + i}>
                          ✏️ <span className="code">{f.c}</span> {f.t} · <s translate="no">{f.on}</s>{ARR}<b translate="no">{f.nn}</b>
                          {f.en && <span className="fixed-en" dir="ltr" translate="no"> · {f.en}</span>}
                          {f.ens ? <span className="fixed-ens" title="השם בעברית השתנה, והתרגום לאנגלית נשאר כמו שהיה"> ⚠️ האנגלית נשארה כמו קודם</span> : null}
                        </div>
                      ))}
                      {rnMore > 0 && <div className="fixed-row">ועוד {rnMore.toLocaleString()} שינויי שם…</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      <div className="body">
        <div className="panel">
          <input
            className="search"
            placeholder="חיפוש: עיר / שם תחנה / מספר…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {hasActiveInfo && !inTrans && !inCheck && (
            <label className="toggle">
              <input type="checkbox" checked={activeOnly} onChange={(e) => setActiveOnly(e.target.checked)} />
              <span>הסתר תחנות לא פעילות (שאינן בקו פעיל)</span>
            </label>
          )}
          <div className="count">
            {inCheck ? (
              <>מציג {checkShown.length.toLocaleString()} מתוך {checkFiltered.length.toLocaleString()} תחנות</>
            ) : inTrans ? (
              <>מציג {transShown.length.toLocaleString()} מתוך {transFiltered.length.toLocaleString()} טעויות תרגום</>
            ) : (
              <>
                מציג {shown.length.toLocaleString()} מתוך {filtered.length.toLocaleString()}
                <button className="dl-btn" onClick={downloadCSV} disabled={!filtered.length} title="הורדת התצוגה הנוכחית כקובץ אקסל">⬇ אקסל ({filtered.length.toLocaleString()})</button>
                <button className="dl-btn letter-btn" onClick={() => setLetterCity("")} title="יצירת מכתב פנייה לעירייה/משרד התחבורה עם רשימת הליקויים בעיר">📨 מכתב לרשות</button>
              </>
            )}
          </div>
          {inCheck ? (
            <div className="list">
              <div className="trans-note check-note">{CHECK_CATS[cat].icon} {CHECK_CATS[cat].note}. <b>לא נספר ב"סה"כ חשודות"</b>.</div>
              {checkShown.map((e) => (
                <CheckRow key={e.c} e={e} on={!!(sel && sel.c === e.c && sel.k === e.k)} onSel={setSel} />
              ))}
              {checkFiltered.length > checkShown.length && (
                <button className="more-btn" onClick={() => setCap(cap + PAGE)}>
                  הצגת עוד {Math.min(PAGE, checkFiltered.length - checkShown.length).toLocaleString()}
                </button>
              )}
              {checkShown.length === 0 && <div className="empty">לא נמצאו תחנות בסינון הנוכחי.</div>}
            </div>
          ) : inTrans ? (
            <div className="list">
              <div className="trans-note">🌐 שמות תחנה שהתרגום הרשמי שלהם לאנגלית שגוי. <b>לא נספר ב"סה"כ חשודות"</b>.</div>
              {transShown.map((e, i) => (
                <TransRow key={e.he + "_" + i} e={e} />
              ))}
              {transFiltered.length > transShown.length && (
                <button className="more-btn" onClick={() => setCap(cap + PAGE)}>
                  הצגת עוד {Math.min(PAGE, transFiltered.length - transShown.length).toLocaleString()} ({(transFiltered.length - transShown.length).toLocaleString()} נוספות בסינון הנוכחי)
                </button>
              )}
              {transShown.length === 0 && <div className="empty">לא נמצאו טעויות תרגום בסינון הנוכחי.</div>}
            </div>
          ) : (
            <div className="list">
              <div className="trans-note cat-note">
                {cat === "all"
                  ? <>כל החשודות, <b>בלי הצעות כלליות ובדיקות נפרדות</b>.</>
                  : CATS[cat] && <><b>{CATS[cat].label}</b> — {CATS[cat].desc}.{cat === "closer" ? " ההצעה מחליפה רק את הרחוב שאחרי הלוכסן." : ""}</>}
              </div>
              {shown.map((s) => (
                <Row
                  key={s.c}
                  s={s}
                  on={!!(sel && sel.c === s.c)}
                  times={sel && sel.c === s.c ? poiTimes : null}
                  onSel={setSel}
                  hcat={cat}
                  onRoute={showRoute}
                  routeBusy={!!(route && route.loading)}
                  onReport={setReportStop}
                />
              ))}
              {filtered.length > shown.length && (
                <button className="more-btn" onClick={() => setCap(cap + PAGE)}>
                  הצגת עוד {Math.min(PAGE, filtered.length - shown.length).toLocaleString()} תחנות ({(filtered.length - shown.length).toLocaleString()} נוספות בסינון הנוכחי)
                </button>
              )}
              {shown.length === 0 && <div className="empty">לא נמצאו תחנות בסינון הנוכחי.</div>}
            </div>
          )}
        </div>

        <div className="map-wrap">
          <div id="map"></div>
          {route && (
            <div className={"route-info" + (route.err ? " err" : "")}>
              <button className="d-x" onClick={clearRoute}>×</button>
              {route.loading && <span>🚶 מחשב מסלול הליכה ל«{route.to}»…</span>}
              {route.ok && <span>🚶 מסלול הליכה ל«<b>{route.to}</b>»: <b>{route.d} מ׳</b> · <b>{route.min} דק׳</b> (לאורך הרחובות)</span>}
              {route.err && <span>לא נמצא מסלול הליכה ל«{route.to}» (שירות הניתוב לא זמין כרגע)</span>}
            </div>
          )}
          {sel && (
            <div className="detail">
              <button className="d-x" onClick={() => setSel(null)}>×</button>
              <div className="d-name" translate={CHECK_CATS[sel.k] ? undefined : "no"}>{sel.n}</div>
              {CHECK_CATS[sel.k]
                ? <CheckDetails s={sel} />
                : <StopDetails s={sel} onRoute={showRoute} routeBusy={route && route.loading} times={poiTimes} onReport={setReportStop} />}
            </div>
          )}
        </div>
      </div>
      {reportStop && <ReportModal s={reportStop} onClose={() => setReportStop(null)} />}
      {letterCity !== null && <LetterModal data={data} initial={q.trim() || (window.KBMyCity ? KBMyCity("next-station") : "")} onClose={() => setLetterCity(null)} />}
    </div>
  );
}

// מחולל מכתב פנייה לרשות — רשימת הליקויים בעיר, מוכן להעתקה/הורדה
function LetterModal({ data, initial, onClose }) {
  const ERR = ["mismatch", "reversal", "spelling", "streetvar"];
  const cities = useMemo(() => {
    const m = new Map();
    data.stops.forEach((s) => { if (ERR.includes(s.k) && s.t) m.set(s.t, (m.get(s.t) || 0) + 1); });
    // העיר שלי (my-place.js) — ראשונה ברשימה
    const mc = window.KBMyCity ? KBMyCity("next-station") : "";
    return Array.from(m.entries()).sort((a, b) => (b[0] === mc) - (a[0] === mc) || b[1] - a[1]);
  }, [data]);
  const [city, setCity] = useState(() => (cities.some(([t]) => t === initial) ? initial : ""));
  const rows = city ? data.stops.filter((s) => ERR.includes(s.k) && s.t === city) : [];
  const MAX = 30;
  const letter = city ? [
    "לכבוד: עיריית/מועצת " + city + " · משרד התחבורה",
    "הנדון: ליקויים בשמות תחנות אוטובוס ב" + city,
    "",
    "שלום רב,",
    "בבדיקה שנערכה באמצעות האתר \"התחנה הבאה\" נמצאו ב" + city + " " + rows.length +
      " תחנות שבהן שם התחנה אינו תואם את הרחוב שבכתובת הרשמית (מקור: נתוני GTFS של משרד התחבורה" +
      (data.generated ? ", עדכון " + data.generated.split("-").reverse().join(".") : "") + "):",
    "",
    ...rows.slice(0, MAX).map((s) =>
      "• תחנה " + s.c + " — \"" + s.n + "\" (רחוב בכתובת: " + s.s + ", " + ((CATS[s.k] && CATS[s.k].label) || s.k) + ")" +
      (s.sug ? " — שם מוצע: " + s.sug : "")),
    ...(rows.length > MAX ? ["…ועוד " + (rows.length - MAX) + " תחנות. הרשימה המלאה זמינה באתר."] : []),
    "",
    "שמות תחנות מדויקים חיוניים להתמצאות הנוסעים. נודה לבדיקת הליקויים ולתיקונם מול מפעילי התחבורה הציבורית.",
    "",
    "נוצר באמצעות \"התחנה הבאה\": https://kavbochan.app/next-station/",
    "בברכה,",
  ].join("\n") : "";
  function copyLetter() { navigator.clipboard && navigator.clipboard.writeText(letter); }
  function downloadLetter() {
    const blob = new Blob(["﻿" + letter], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "מכתב-תחנות-" + city + ".txt";
    a.click();
  }
  return (
    <div className="rep-overlay" onClick={onClose}>
      <div className="rep-modal" onClick={(e) => e.stopPropagation()}>
        <button className="d-x" onClick={onClose}>×</button>
        <div className="rep-h">📨 מכתב לרשות</div>
        <label className="rep-l">בחרו עיר:</label>
        <div className="rep-sub">המכתב כולל רק טעויות ודאיות, בלי מקרים מסופקים ובלי הצעות.</div>
        <select className="rep-sel" value={city} onChange={(e) => setCity(e.target.value)}>
          <option value="">— בחרו עיר —</option>
          {cities.map(([t, n]) => <option key={t} value={t}>{t} ({n}){window.KBMyCity && t === KBMyCity("next-station") ? " · 📍 העיר שלי" : ""}</option>)}
        </select>
        {city && (
          <>
            <label className="rep-l">המכתב ({rows.length} תחנות):</label>
            <textarea className="rep-txt letter-txt" readOnly value={letter} />
            <div className="letter-actions">
              <button className="rep-btn" onClick={copyLetter}>📋 העתקה</button>
              <button className="rep-btn" onClick={downloadLetter}>⬇ הורדה</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// הערכת זמן הליכה ממרחק אווירי (~80 מ׳ לדקה ≈ 4.8 קמ"ש, כמו kavnav)
function walkMin(m) {
  if (m == null) return "";
  if (m < 80) return "פחות מדקה";
  return "~" + Math.round(m / 80) + " דק׳";
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// ===== דיווח משתמשים =====
const REPORT_TO = "shlomihartman@gmail.com"; // יעד ברירת-מחדל (mailto). אפשר לשדרג לטופס ע"י window.NS_REPORT_ENDPOINT

// "בדיקה אוטומטית" — הערכת המערכת את עצמה, להצגה למדווח ולצירוף לדיווח
function autoCheck(s) {
  if (s.k === "closer") {
    if (s.nocross)
      return { tone: "warn", text: "בדיקה אוטומטית: הרחוב «" + s.cur + "» שבשם התחנה לא נמצא במפה כלל בסביבתה (אזור ממופה היטב) — ייתכן ששם התחנה שגוי, או שהרחוב חסר במפה.",
        short: "«" + s.cur + "» לא נמצא במפה ליד התחנה." };
    const w = s.rw;
    if (w && w.cur && w.sug) {
      if (w.sug.d <= w.cur.d)
        return { tone: "ok", text: "בדיקה אוטומטית: גם בהליכה אמיתית הרחוב המוצע («" + s.ms + "» " + w.sug.d + " מ׳) קרוב יותר מהרחוב שבשם («" + s.cur + "» " + w.cur.d + " מ׳) — ההצעה כנראה מוצדקת.",
          short: "גם בדרך ההליכה «" + s.ms + "» קרוב יותר, אז ההצעה כנראה נכונה." };
      return { tone: "warn", text: "בדיקה אוטומטית: בהליכה אמיתית דווקא הרחוב שבשם קרוב יותר — ייתכן שאין כאן צורך בשינוי." };
    }
    return { tone: "neutral", text: "בדיקה אוטומטית: ההצעה מבוססת על מרחק אווירי (אין נתוני הליכה לרחוב זה)." };
  }
  if (s.lm)
    return { tone: "ok", text: "בדיקה אוטומטית: התחנה קרויה על-שם " + lmKind(s) + " ולא על-שם רחוב — ככל הנראה שם תקין." };
  if (s.k === "spelling" || s.k === "uncertain")
    return { tone: "warn", text: "בדיקה אוטומטית: ההבדל בין השם לכתובת הוא ברמת אות/כתיב — ייתכן שזו אותה מילה." };
  if (s.ms) return { tone: "neutral", text: "בדיקה אוטומטית: לפי המפה הרחוב הקרוב לתחנה הוא «" + s.ms + "» (" + s.md + " מ׳); בכתובת רשום «" + s.s + "»." };
  return { tone: "neutral", text: "בדיקה אוטומטית: הרחוב בכתובת («" + s.s + "») אינו מופיע בשם התחנה." };
}

function reportText(s, reason, note) {
  const cat = (CATS[s.k] && CATS[s.k].label) || s.k;
  return [
    "דיווח על תחנה — התחנה הבאה",
    "מספר תחנה: " + s.c,
    "שם: " + s.n,
    "עיר: " + (s.t || ""),
    "קטגוריה: " + cat,
    "רחוב בכתובת: " + s.s,
    s.ms ? "רחוב לפי המפה: " + s.ms + " (" + s.md + " מ׳)" : null,
    s.k === "closer" && s.sug ? "שם מוצע: " + s.sug : null,
    "",
    "סיבת הדיווח: " + reason,
    note ? "הערה: " + note : null,
    "",
    autoCheck(s).text,
    s.la != null ? "\nמפה: https://www.google.com/maps?q=" + s.la + "," + s.lo : null,
  ].filter((x) => x != null).join("\n");
}

function mailtoUrl(subject, body) {
  return "mailto:" + REPORT_TO + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
}

// קישור אישור מהמייל: פותח Issue מוכן-מראש ב-GitHub; שליחתו (ע"י בעל המאגר בלבד)
// מוסיפה את התחנה ל-overrides.json אוטומטית דרך ה-Action approve-report.
function approveIssueUrl(s, reason, note) {
  const title = "[אישור] תחנה " + s.c;
  const body =
    "code: " + s.c + "\n" +
    "name: " + s.n + "\n" +
    "note: " + reason + (note ? " — " + note : "") + "\n\n" +
    "לחיצה על Submit new issue תאשר את התחנה כ'לא תקלה' (האישור אוטומטי, תקף כל עוד שם התחנה לא השתנה).";
  return "https://github.com/Transit-Freak/kav-bochan/issues/new?title=" + encodeURIComponent(title) + "&body=" + encodeURIComponent(body);
}

function ReportModal({ s, onClose }) {
  const [reason, setReason] = useState("זו לא תקלה — השם/הרחוב תקין");
  const [note, setNote] = useState("");
  const [done, setDone] = useState(false);
  const ac = autoCheck(s);
  function submit() {
    const body = reportText(s, reason, note);
    const subject = "דיווח: תחנה " + s.c + " — " + s.n;
    const endpoint = typeof window !== "undefined" && window.NS_REPORT_ENDPOINT;
    if (endpoint) {
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ subject, code: s.c, name: s.n, city: s.t, category: s.k, addr: s.s, mapStreet: s.ms, suggested: s.sug, reason, note, autoCheck: ac.text, message: body, approveLink: approveIssueUrl(s, reason, note) }),
      })
        .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); setDone("sent"); })
        .catch(() => { window.location.href = mailtoUrl(subject, body); setDone("mail"); });
    } else {
      window.location.href = mailtoUrl(subject, body);
      setDone("mail");
    }
  }
  return (
    <div className="rep-overlay" onClick={onClose}>
      <div className="rep-modal" onClick={(e) => e.stopPropagation()}>
        <button className="d-x" onClick={onClose}>×</button>
        {done ? (
          <div className="rep-done">
            <div className="rep-done-h">תודה! הדיווח נשלח 🙏</div>
            <div className="rep-sub">
              {done === "sent"
                ? "הדיווח הגיע למנהל האתר וייבדק בהקדם."
                : "אם נפתחה תוכנת המייל — יש לשלוח את ההודעה כדי להשלים את הדיווח."}
            </div>
            <button className="rep-btn" onClick={onClose}>סגירה</button>
          </div>
        ) : (
          <>
            <div className="rep-h">דיווח על התחנה</div>
            <div className="rep-stop"><b translate="no">{s.n}</b> · {s.t} · מס׳ {s.c}</div>
            <div className={"rep-auto " + ac.tone}>🤖 {ac.short || ac.text.replace(/^בדיקה אוטומטית: /, "")}</div>
            <label className="rep-l">מה הבעיה?</label>
            <select className="rep-sel" value={reason} onChange={(e) => setReason(e.target.value)}>
              <option>זו לא תקלה — השם/הרחוב תקין</option>
              <option>ההצעה שגויה / השם המוצע לא מתאים</option>
              <option>טעות אחרת בפרטי התחנה</option>
              <option>אחר</option>
            </select>
            <label className="rep-l">פרטים (לא חובה):</label>
            <textarea className="rep-txt" value={note} onChange={(e) => setNote(e.target.value)} placeholder="כל מה שיעזור לי לבדוק…" />
            <button className="rep-btn" onClick={submit}>שליחת הדיווח</button>
            <div className="rep-foot">הדיווח נשלח לבדיקה ידנית של מנהל האתר.</div>
          </>
        )}
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
