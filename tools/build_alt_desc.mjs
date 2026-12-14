// תיאור החלופות של כל קו ("דרך שכונת…", "דרך רחוב…", "מתחיל ב…") — מחושב כאן, מראש,
// ולא בדפדפן (שלמה 26.09: "במקום לשמור אצלנו להכין את כל החלופות מראש, הוא עשה
// שהתוכנה תבדוק כשנכנסים לקו"). אותו קוד בדיוק שרץ בעמוד: הפונקציות נשלפות מ-
// קוד הדף (line-history/src), כך שכלל שמשתנה שם משתנה גם כאן.
// פלט: line-history/data/alt-desc/<2 ספרות ראשונות>.json = {משפחה: {מק"ט-וריאנט: תיאור}}
// לפי המצב העדכני של כל חלופה. מצב היסטורי (בחירת גרסה ישנה, מסלולי 2012) — עדיין בעמוד.
import fs from 'fs'; import vm from 'vm'; import zlib from 'zlib'; import path from 'path';
const DIR = process.env.OUTDIR || 'line-history/data';
const src = JSON.parse(fs.readFileSync('line-history/src/files.json', 'utf8')).map((f) => fs.readFileSync('line-history/src/' + f, 'utf8')).join('\n');   // כל חלקי הקוד של הדף, לפי הסדר
// שליפת הגדרה עליונה לפי שם (function X / const X =) עם איזון סוגריים
function grab(name) {
  // ההגדרות בקובץ הן ברמה העליונה: פונקציה נגמרת בשורה שהיא "}" בתחילת שורה,
  // הגדרת const בשורה אחת נגמרת בסוף השורה
  const L = src.split('\n');
  let i = L.findIndex((l) => new RegExp('^(async )?function ' + name + '\\b').test(l));
  if (i < 0) {
    i = L.findIndex((l) => new RegExp('^(const|let) ' + name + '\\b').test(l));
    if (i < 0) throw new Error('missing ' + name);
    if (/;\s*(\/\/.*)?$/.test(L[i])) return L[i];
  }
  // פונקציה בשורה אחת ("function fmtD(d) { return …; }") — רק השורה עצמה. בלי זה השליפה רצה עד
  // ה-"}" הבא בקובץ ולקחה איתה הגדרות שאחריה (19.10: NOTE_HOW הוגדר פעמיים והסריקה נפלה)
  const opened = (L[i].match(/\{/g) || []).length, closed = (L[i].match(/\}/g) || []).length;
  if (opened > 0 && opened === closed) return L[i];
  let j = i + 1;
  while (j < L.length && !/^\}\)?;?\s*$/.test(L[j])) j++;
  return L.slice(i, j + 1).join('\n');
}
const names = ['decodeShape', 'fsafe', 'hiddenEv', 'fmtD', 'gapDays', 'materializeLf', 'variantPart', 'variantDirection', 'variantSnapshot', 'variantOrientation',
  'variantBase', 'variantRingContains', 'variantBoundaryDistance', 'variantNeighborhood', 'variantStreet', 'VARIANT_RC', 'describeVariant'];
const extra = (process.env.EXTRA || '').split(',').filter(Boolean);
const parts = [...names, ...extra].map((n) => { const g = grab(n); if (process.env.DEBUG) console.log('== ' + n + ' ' + g.length + ' ' + JSON.stringify(g.slice(0, 80))); return g; });
const code = parts.join('\n') + '\nthis.api = { fsafe, materializeLf, variantSnapshot, variantBase, describeVariant };';
const ctx = vm.createContext({ console, Map, Set, Math, Number, String, Array, Object, JSON, Date, RegExp });
let STOP_STREETS = null;
try { STOP_STREETS = JSON.parse(fs.readFileSync(`${DIR}/stop-streets.json`, 'utf8')); } catch (e) {}
ctx.STOP_STREETS = STOP_STREETS;
try { ctx.STOP_CITIES = JSON.parse(fs.readFileSync(`${DIR}/stop-cities.json`, 'utf8')); } catch (e) { ctx.STOP_CITIES = null; }
vm.runInContext(code, ctx);
const { fsafe, materializeLf, variantSnapshot, variantBase, describeVariant } = ctx.api;

const areas = [];
for (let i = 0; i < 8; i++) areas.push(...JSON.parse(zlib.gunzipSync(fs.readFileSync(`${DIR}/neighborhoods/${i}.json.gz`)).toString('utf8')));
const idx = JSON.parse(fs.readFileSync(`${DIR}/lines.json`, 'utf8'));
let trips = {};
try { trips = JSON.parse(fs.readFileSync(`${DIR}/line-trips.json`, 'utf8')); } catch (e) {}
const lines = (idx.lines || idx).filter((l) => !l.hgroup).map((l) => ({ ...l, ntr: trips[l.rd] || 0 }));
const fam = new Map();
for (const l of lines) { const f = l.rd.split('-')[0]; if (!fam.has(f)) fam.set(f, []); fam.get(f).push(l); }
// מתי החלופה פועלת לעומת הראשית (לו"ז לשבוע הקרוב, data/sched): "רק בימי שישי", "רק בבוקר" (שלמה 27.09)
const schedCache = {};
const sched = (rd) => {
  const k = fsafe(rd).slice(0, 2);
  if (!(k in schedCache)) { try { schedCache[k] = JSON.parse(fs.readFileSync(`${DIR}/sched/${k}.json`, 'utf8')).lines || {}; } catch (e) { schedCache[k] = {}; } }
  return schedCache[k][rd] || null;
};
const DAYS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];
const mins = (t) => { const [h, m] = String(Array.isArray(t) ? t[0] : t).split(':').map(Number); return h * 60 + m; };   // ["16:30", 2] = שני רכבים באותה שעה
function when(rd, baseRd) {
  const a = sched(rd), b = baseRd && baseRd !== rd ? sched(baseRd) : null;
  if (!a || !b) return '';
  const da = DAYS.filter((d) => (a[d] || []).length), db = DAYS.filter((d) => (b[d] || []).length);
  const parts = [];
  if (da.length && da.length < db.length && da.every((d) => db.includes(d))) {
    const key = da.join('');
    const named = { 'ו': 'רק בימי שישי', 'ש': 'רק במוצאי שבת', 'וש': 'רק בסוף השבוע', 'אבגדה': 'רק בימי חול' }[key];
    // יותר מ-4 ימים — המשלים ("לא בימי שישי") (כלל 10)
    const off = db.filter((d) => !da.includes(d)), offKey = off.join('');
    const offNamed = { 'ו': 'לא בימי שישי', 'ש': 'לא במוצאי שבת', 'וש': 'לא בסוף השבוע' }[offKey];
    parts.push(named || (da.length > 4 ? offNamed || 'לא בימים ' + off.map((d) => d + "'").join(', ') : 'רק בימים ' + da.map((d) => d + "'").join(', ')));
  }
  const ta = da.flatMap((d) => a[d]).map(mins), tb = db.flatMap((d) => b[d]).map(mins);
  if (ta.length && tb.length) {
    const lo = Math.min(...ta), hi = Math.max(...ta), blo = Math.min(...tb), bhi = Math.max(...tb);
    if (hi < 10 * 60 && bhi >= 12 * 60) parts.push('רק בבוקר');
    else if (lo >= 18 * 60 && blo < 12 * 60) parts.push('רק בערב');
    else if (lo >= 12 * 60 && hi < 18 * 60 && blo < 10 * 60 && bhi >= 19 * 60) parts.push('רק בצהריים');
  }
  // לא שני "רק…" ברצף: "רק במוצאי שבת בערב" (כלל 10)
  if (parts.length === 2 && parts[0].startsWith('רק ') && parts[1].startsWith('רק ')) return parts[0] + ' ' + parts[1].slice(3);
  return parts.join(' · ');
}
// תיאורים שנכתבו בעזרת AI ונבדקו מול הנתונים (line-history/ai-alt-desc.json: {מק"ט-וריאנט: [תיאור, חתימת תחנות, חתימת לו"ז]}).
// נכנסים רק כשסדר התחנות, ימי הפעילות ושעות הנסיעה הראשונה והאחרונה לא השתנו מאז שנכתבו; אחרת — התיאור המחושב.
let AI = {}; try { AI = JSON.parse(fs.readFileSync('line-history/ai-alt-desc.json', 'utf8')); } catch (e) {}
const { createHash } = await import('crypto');
const sigOf = (it) => createHash('sha1').update((it.snapshot?.stops || []).map((x) => String(x[0])).join(',')).digest('hex').slice(0, 10);
const schedSig = (rd) => { const s = sched(rd) || {}; const h = (x) => String(Array.isArray(x) ? x[0] : x).split(':')[0];
  return DAYS.map((d) => { const t = s[d] || []; return t.length ? d + h(t[0]) + '-' + h(t[t.length - 1]) : ''; }).join(''); };
let nAi = 0, nAiStale = 0;
const shards = {}; let nFam = 0, nVar = 0, nMiss = 0;
const t0 = process.hrtime.bigint();
const famItems = new Map();
for (const [f, sibs] of fam) {
  if (sibs.length < 2) continue;
  famItems.set(f, sibs.map((s) => {
    let lf = null;
    try { lf = materializeLf(JSON.parse(fs.readFileSync(`${DIR}/lines/${fsafe(s.rd)}.json`, 'utf8'))); } catch (e) { nMiss++; }
    return { ...s, snapshot: lf ? variantSnapshot(lf, null, false) : null };
  }));
}
// כלל 6: "יישוב" ב-stop_desc שהתחנות שלו פזורות על פני שטח גדול (≥3 מקומות נפרדים, כל אחד ≥3 ק"מ מהאחרים) — מועצה אזורית
{
  const pts = new Map();
  for (const items of famItems.values()) for (const it of items) for (const st of it.snapshot?.stops || []) {
    const c = ctx.STOP_CITIES && ctx.STOP_CITIES[String(st[0])]; const y = +st[2], x = +st[3];
    if (!c || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (!pts.has(c)) pts.set(c, new Map()); pts.get(c).set(String(st[0]), [x, y]);
  }
  const rc = new Set();
  for (const [c, m] of pts) {
    // אשכולות של 3 ק"מ; מועצה = ≥3 אשכולות ואף אחד מהם לא מחזיק רוב התחנות (לעיר יש מרכז צפוף)
    const cl = [];
    for (const [x, y] of m.values()) { const k = cl.find((o) => Math.hypot((x - o[0]) * 94000, (y - o[1]) * 111320) < 3000); if (k) k[2]++; else cl.push([x, y, 1]); }
    if (cl.length >= 3 && m.size < 150 && Math.max(...cl.map((o) => o[2])) * 2 <= m.size) rc.add(c);
  }
  ctx.REGIONAL_COUNCILS = rc;
  if (process.env.DEBUG_RC) console.log([...rc].join(', '));
}
for (const [f, items] of famItems) {
  const out = {};
  // אותו סדר תחנות = אותו מסלול (הבדל בשרטוט בלבד, למשל בכיכר, אינו חלופה אחרת) — "אותו מסלול כמו חלופה X" (שלמה 27.09)
  const seqKey = (it) => (it.snapshot?.stops || []).map((x) => String(x[0])).join(',');
  const partOf = (rd) => rd.split('-')[2];
  for (const it of items) {
    const base = variantBase(it, items, false);
    let t = describeVariant(it, base, areas);
    const k = seqKey(it);
    if (k && base && base.rd !== it.rd) {
      const twin = seqKey(base) === k ? base : items.find((x) => x.rd !== it.rd && x.rd !== base.rd && x.rd.split('-')[1] === it.rd.split('-')[1] && seqKey(x) === k && x.rd < it.rd);
      if (twin) t = twin === base ? 'אותו מסלול כמו הראשית' : 'אותו מסלול כמו חלופה ' + partOf(twin.rd);
    }
    const w = when(it.rd, base && base.rd);
    if (w) t = t === 'חלופה ראשית' ? t : w + ' · ' + t;
    const ai = AI[it.rd];
    if (ai && it.snapshot) { if (ai[1] === sigOf(it) && ai[2] === schedSig(it.rd)) { t = ai[0]; nAi++; } else nAiStale++; }
    out[it.rd] = t;
  }
  (shards[f.slice(0, 2).padStart(2, '0')] ||= {})[f] = out;
  nFam++; nVar += items.length;
}
fs.mkdirSync(`${DIR}/alt-desc`, { recursive: true });
for (const old of fs.readdirSync(`${DIR}/alt-desc`)) fs.unlinkSync(`${DIR}/alt-desc/${old}`);
for (const [k, v] of Object.entries(shards)) fs.writeFileSync(`${DIR}/alt-desc/${k}.json`, JSON.stringify(v));
console.log(`תיאורי חלופות: ${nFam} משפחות, ${nVar} חלופות, AI ${nAi} (לא בתוקף ${nAiStale}), ${Object.keys(shards).length} שברים, קבצים חסרים ${nMiss}, ${Number(process.hrtime.bigint() - t0) / 1e9 | 0} שנ׳`);
