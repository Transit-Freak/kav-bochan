/* מספר גרסה ו"מה חדש" בתחתית כל כלי (שלמה 09.10): שורה קטנה "גרסה 4.1", ולחיצה עליה פותחת כרטיס
   עם מה שהשתנה בגרסה הזו; הגרסאות הקודמות בתוך הכרטיס, וכל אחת נפתחת בלחיצה.
   הנתונים ב-versions.json שליד הקובץ. הכלי נקבע לפי data-tool בתגית הסקריפט, ואם אין — לפי הכתובת.
   קו באג (ריפו נפרד) טוען את הקובץ מ-kavbochan.app עם data-tool="kavbug". */
(function () {
  "use strict";
  var me = document.currentScript;
  var base = (me && me.src) ? me.src.replace(/[^/]*$/, "") : "/";
  function toolOf() {
    var t = me && me.getAttribute("data-tool");
    if (t) return t;
    var p = location.pathname;
    if (/\/rail\/reception\//.test(p)) return "reception";
    var m = p.match(/\/(line-history|fleet|bus-speed|bus|light-rail|rail|fares|ratzif|skip-stops|next-station|feeder|alerts)\//);
    if (m) return m[1];
    // קו פח והקו המוזהב: מסך הבחירה כותב ‎#kavpach / #golden‎, וקישור לקו — ‎#פח/… / #מוזהב/…‎ (שלמה 29.10:
    // בכניסה מהמסך נפתח "מה חדש" של האתר כולו)
    var h = ""; try { h = decodeURIComponent(location.hash || ""); } catch (e) { h = location.hash || ""; }
    return /^#(פח|מוזהב|kavpach|golden)(\/|$)/.test(h) ? "kavpach" : "home";
  }
  var DATA = null;
  // דף שבחר אנגלית (data-kb-lang="en" — היום רק "מצגת לשינוי בקו" בממשק באנגלית, ui-en.js): הטקסטים באנגלית, משמאל לימין,
  // ו"מה חדש" מ-en שליד items ב-versions.json (בלי en — העברית). כל שאר הדפים — כמו קודם
  var EN = document.documentElement.getAttribute("data-kb-lang") === "en";
  var L = EN ? { ver: "Version ", whatsNew: "What's new", close: "Close", prev: "Previous versions", tip: "What changed in this version", at: " at ", gtfs: "Ministry of Transport lines file updated on ", arch: " (from the daily archive)" }
    : { ver: "גרסה ", whatsNew: "מה חדש", close: "סגירה", prev: "גרסאות קודמות", tip: "מה השתנה בגרסה הזו", at: " בשעה ", gtfs: "קובץ הקווים של משרד התחבורה עודכן ב-", arch: " (מהארכיון היומי)" };
  function items(v) { return EN && v.en && v.en.length ? v.en : v.items; }
  function nameOf(T) { return EN && T.name_en ? T.name_en : T.name; }
  var CSS = "#kb-ver{display:flex;flex-direction:column;align-items:center;gap:6px;padding:14px 12px 22px;direction:rtl}" +
    "#kb-ver .kb-gtfs{font:500 12px/1.5 Heebo,Arial,sans-serif;color:#64748b;text-align:center}" +
    "html.kb-dark #kb-ver .kb-gtfs{color:#97a2b8}" +
    "#kb-ver button{all:unset;cursor:pointer;font:600 12.5px/1.4 Heebo,Arial,sans-serif;color:#64748b;border:1px solid #e2e8f0;background:#fff;border-radius:999px;padding:5px 13px}" +
    "#kb-ver button:hover,#kb-ver button:focus-visible{color:#5b21b6;border-color:#c4b5fd;outline:none}" +
    "#kb-ver-ov{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:100000;display:flex;align-items:flex-end;justify-content:center;direction:rtl}" +
    "@media(min-width:640px){#kb-ver-ov{align-items:center}}" +
    "#kb-ver-card{background:#fff;color:#0f172a;width:100%;max-width:460px;max-height:82vh;overflow:auto;border-radius:18px 18px 0 0;padding:18px 18px 22px;font:15px/1.6 Heebo,Arial,sans-serif;box-shadow:0 -8px 30px rgba(15,23,42,.25)}" +
    "@media(min-width:640px){#kb-ver-card{border-radius:18px}}" +
    "#kb-ver-card h2{margin:0;font-size:18px;font-weight:800;display:flex;align-items:center;gap:8px}" +
    "#kb-ver-card .vx{all:unset;cursor:pointer;margin-inline-start:auto;font-size:20px;color:#94a3b8;padding:0 4px}" +
    "#kb-ver-card .vd{color:#64748b;font-size:13px;margin:2px 0 10px}" +
    "#kb-ver-card ul{margin:0;padding-inline-start:20px}#kb-ver-card li{margin:3px 0}" +
    "#kb-ver-card .vold{margin-top:14px;border-top:1px solid #eef0f4;padding-top:8px}" +
    "#kb-ver-card .vold h3{margin:4px 0 6px;font-size:13px;color:#64748b;font-weight:700}" +
    "#kb-ver-card .vrow{all:unset;box-sizing:border-box;cursor:pointer;display:flex;width:100%;gap:8px;align-items:center;padding:8px 2px;border-bottom:1px solid #f1f5f9;font-weight:700;font-size:14px}" +
    "#kb-ver-card .vrow small{color:#94a3b8;font-weight:500;margin-inline-start:auto}" +
    "#kb-ver-card .vbody{padding:4px 2px 8px;font-size:14px;color:#334155}" +
    "#kb-ver-card .vtag{background:#ede9fe;color:#5b21b6;border-radius:999px;padding:1px 10px;font-size:13px;font-weight:800}" +
    (EN ? "#kb-ver,#kb-ver-ov{direction:ltr}" : "");
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function fmtD(d) { var p = String(d || "").split("-"); return p.length === 3 ? (+p[2]) + "." + (+p[1]) + "." + p[0] : ""; }
  function list(items) { return "<ul>" + (items || []).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>"; }
  function close() { var o = document.getElementById("kb-ver-ov"); if (o) o.remove(); document.removeEventListener("keydown", onKey); var b = document.querySelector("#kb-ver button"); if (b) b.focus(); }
  function onKey(e) { if (e.key === "Escape") close(); }
  function open(t) {
    var T = DATA && DATA[t]; if (!T) return;
    var vs = T.versions || [], cur = vs[0];
    var ov = document.createElement("div"); ov.id = "kb-ver-ov"; ov.style.zIndex = "2147483600";   // מעל החלון של בוחני
    ov.innerHTML = '<div id="kb-ver-card" role="dialog" aria-modal="true" aria-label="' + L.whatsNew + '">' +
      '<h2>' + esc(nameOf(T)) + ' <span class="vtag">' + L.ver + esc(cur.v) + '</span><button class="vx" aria-label="' + L.close + '">✕</button></h2>' +
      '<div class="vd">' + fmtD(cur.d) + '</div>' + list(items(cur)) +
      (vs.length > 1 ? '<div class="vold"><h3>' + L.prev + '</h3>' + vs.slice(1).map(function (v, i) {
        return '<button class="vrow" aria-expanded="false" data-i="' + (i + 1) + '">' + L.ver + esc(v.v) + '<small>' + fmtD(v.d) + ' ⌄</small></button><div class="vbody" hidden>' + list(items(v)) + '</div>';
      }).join("") + '</div>' : '') + '</div>';
    ov.addEventListener("click", function (e) { if (e.target === ov) close(); });
    ov.querySelector(".vx").addEventListener("click", close);
    [].forEach.call(ov.querySelectorAll(".vrow"), function (b) {
      b.addEventListener("click", function () {
        var body = b.nextElementSibling, on = body.hidden;
        body.hidden = !on; b.setAttribute("aria-expanded", on ? "true" : "false");
        b.querySelector("small").textContent = fmtD(vs[+b.getAttribute("data-i")].d) + (on ? " ⌃" : " ⌄");
      });
    });
    if (!document.getElementById("kb-ver-font")) {   // הגופן בכל המשקלים — בחלק מהדפים נטען רק Heebo עבה, והטקסט יצא מודגש
      var lf = document.createElement("link"); lf.id = "kb-ver-font"; lf.rel = "stylesheet";
      lf.href = "https://fonts.googleapis.com/css2?family=Heebo:wght@400;600;700;800&display=swap";
      document.head.appendChild(lf);
    }
    document.body.appendChild(ov);
    document.addEventListener("keydown", onKey);
    ov.querySelector(".vx").focus();
  }
  // בוחני מראה את הגרסה שלו בכותרת החלון (שלמה 20.12): מפתח bochani ב-versions.json
  window.kbVersion = { open: open, current: function (t) { var T = DATA && DATA[t]; return T && T.versions && T.versions[0] ? T.versions[0].v : ""; } };
  // The static homepage can lag behind a tool release. Keep its card and
  // navigation label in sync, including when the choice screen is remounted.
  function busCard() {
    if (!window.KBH || !DATA || !DATA.bus || !DATA.bus.card) return;
    var T = DATA.bus, name = nameOf(T), desc = EN ? T.card.en : T.card.he;
    var catalog = (window.KBH.ALL || []).find(function (t) { return t.k === "bus"; });
    if (catalog) { catalog.n = name; catalog.d = desc; }
    document.querySelectorAll('.kbh [data-k="bus"]').forEach(function (el) {
      var orb = el.classList.contains("orb");
      var label = el.querySelector(orb ? "b" : "h2");
      var info = el.querySelector("p");
      var img = el.querySelector('[data-icon="bus"] img');
      if (label && label.textContent !== name) label.textContent = name;
      if (info && info.textContent !== desc) info.textContent = desc;
      if (orb) el.setAttribute("aria-label", name);
      if (img) img.src = base + "bus/icon-180.png?v=100b";
    });
  }
  function render() {
    busCard();
    var t = toolOf(), T = DATA && DATA[t];
    var box = document.getElementById("kb-ver");
    if (!T || !(T.versions || []).length) { if (box) box.remove(); return; }
    if (!box) {
      box = document.createElement("div"); box.id = "kb-ver";
      document.body.appendChild(box);
    }
    box.innerHTML = '<button type="button" title="' + L.tip + '">' + esc(nameOf(T)) + ' · ' + L.ver + esc(T.versions[0].v) + '</button>';
    box.querySelector("button").onclick = function () { open(t); };
    if (GTFS) box.insertAdjacentHTML("beforeend", '<div class="kb-gtfs">' + esc(GTFS) + "</div>");
  }
  // מתי משרד התחבורה עדכן את קובץ הקווים (GTFS) שנסרק בפעם האחרונה — נרשם ב-line-history.yml (שלמה 23.11.2026)
  var GTFS = "";
  function il(iso) {
    try {
      var p = {}; new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
        .formatToParts(new Date(iso)).forEach(function (x) { p[x.type] = x.value; });
      return p.day + "." + p.month + L.at + p.hour + ":" + p.minute;
    } catch (e) { return ""; }
  }
  function loadGtfs() {
    fetch(base + "line-history/data/gtfs-info.json?v=" + Math.floor(Date.now() / 6e5)).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (g) {
        if (!g || !g.mot) return;
        var when = il(g.mot); if (!when) return;
        GTFS = L.gtfs + when + (g.source === "archive" ? L.arch : "");
        if (DATA) render();
      }).catch(function () { /* בלי השורה — לא מפריע */ });
  }
  function start() {
    var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    loadGtfs();
    fetch(base + "versions.json?v=" + Math.floor(Date.now() / 36e5)).then(function (r) { return r.json(); })
      .then(function (d) {
        DATA = d; render(); window.addEventListener("hashchange", render);
        // קו פח והקו המוזהב מחליפים את דף הבית בלי לשנות את הכתובת — והשורה נמחקת יחד איתו.
        // אם היא נעלמה מהדף, מחזירים אותה (שלמה 18.11: בקו פח לא היה איפה לראות את הגרסה)
        var pend = 0;
        new MutationObserver(function (events) {
          if (window.KBH && events.some(function (e) {
            return Array.prototype.some.call(e.addedNodes, function (n) {
              return n.nodeType === 1 && (n.matches(".kbh") || n.querySelector(".kbh"));
            });
          })) busCard();
          if (pend || document.getElementById("kb-ver")) return;
          pend = requestAnimationFrame(function () { pend = 0; if (!document.getElementById("kb-ver")) render(); });
        }).observe(document.body, { childList: true, subtree: true });
      })
      .catch(function () { /* בלי גרסה — לא מפריע לשום דבר אחר בדף */ });
  }
  // בוחני (בטא, שלמה 15.12): העוזר נטען בכל דפי האתר. לא במשחק, ולא כשהקובץ נטען מאתר אחר (קו באג):
  // השאלות לשרת עובדות רק מתוך kavbochan.app
  function bochani() {
    if (!/(^|\.)kavbochan\.app$|^localhost$|^127\.0\.0\.1$/.test(location.hostname)) return;
    if (/\/game\//.test(location.pathname) || (me && me.getAttribute("data-tool") === "kavbug") || document.querySelector(".kbb")) return;
    var s = document.createElement("script"); s.src = base + "bochani/bot.js?v=20261231-knowledge"; s.defer = true; s.setAttribute("data-root", base);
    document.body.appendChild(s);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { start(); bochani(); }); else { start(); bochani(); }
})();
