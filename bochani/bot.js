/* בוחני · העוזר של הקו הבוחן (בטא). נטען מ-version.js בכל דפי האתר */
(function () {
  'use strict';
  if (window.__kbBot) return; window.__kbBot = 1;
  const ROOT = (document.currentScript && document.currentScript.dataset.root) || '/';
  // השרת של ה-AI (bochani_ai.py). כשהוא כבוי (אין מפתח) הוא עונה 503, והצ'אט עובר לתשובות הקבועות
  const AI_URL = (document.currentScript && document.currentScript.dataset.ai) || 'https://api.kavbochan.app/ask';
  let aiOff = false;
  let hist = []; try { hist = JSON.parse(sessionStorage.getItem('kbbHist') || '[]'); } catch (e) {}
  const remember = (role, content) => { hist.push({ role, content }); hist = hist.slice(-8); try { sessionStorage.setItem('kbbHist', JSON.stringify(hist)); } catch (e) {} };
  const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TOOLS = [
    ['live-bus/', 'האוטובוס הבא', ['האוטובוס הבא', 'שיבוץ', 'מתי מגיע', 'זמן אמת']],
    ['fleet/', 'צי הרכבים', ['צי', 'רכבים', 'צי הרכבים']],
    ['line-history/', 'הקו בזמן', ['הקו בזמן', 'היסטוריה', 'היסטוריית', 'השתנה', 'שינויים בקו', 'מסלול']],
    ['bus/', 'כל ידע', ['כל ידע', 'אמינות הקווים', 'דיוק', 'מדד דיוק', 'אמינות האוטובוס']],
    ['bus-speed/', 'איפה האוטובוס נתקע', ['נתקע', 'מהירות', 'פקקים']],
    ['alerts/', 'הקו המודיע', ['המודיע', 'עבודות', 'חסימות', 'שינויים זמניים']],
    ['fares/', 'המחירון', ['מחירון', 'מחיר', 'כמה עולה', 'תעריף']],
    ['ratzif/', 'רציף כפול', ['רציף']],
    ['skip-stops/', 'הקו המדלג', ['מדלג', 'מדלגים']],
    ['next-station/', 'התחנה הבאה', ['התחנה הבאה', 'שם תחנה']],
    ['line-changes/', 'מצגת לשינוי בקו', ['מצגת', 'שינוי בקו', 'שלט']],
    ['rail/', 'מדד אמינות הרכבת', ['רכבת', 'אמינות הרכבת']],
    ['light-rail/', 'מדד אמינות הרכבת הקלה', ['רכבת קלה', 'רכבת הקלה', 'רקל']],
    ['rail/reception/', 'קליטה ברכבת', ['קליטה', 'סלולר']],
    ['feeder/', 'הקו המזין', ['מזין']],
    ['#פח', 'קו פח', ['קו פח', 'פח', 'ריקים']],
  ];

  // ---------- הבנת הבקשה (בלי AI) ----------
  // קישורים ל״כל ידע״. מספר קו אינו מזהה מסלול. כשחסר המזהה בוחרים יעד בדף הקו.
  function busLink(period, page, id = '', query = {}) {
    const qs = new URLSearchParams(query).toString();
    return 'bus/#v1/' + period + '/' + page + '/' + encodeURIComponent(id) + (qs ? '?' + qs : '');
  }
  function busLine(period, line, report = '', agency = '') {
    const q = {q:line};
    if (report) q.report = report;
    if (agency) q.agency = agency;
    return busLink(period, 'line', '', q);
  }
  // גם תשובות שנשמרו לפני החלפת המדד צריכות להיפתח באותו תאריך ובאותו קו.
  function modernPath(path) {
    if (typeof path !== 'string' || !path.startsWith('bus/#') || path.startsWith('bus/#v1/')) return path;
    const old = path.slice(5);
    const m = /^(7|30|\d{4}-\d\d-\d\d(?:~\d{4}-\d\d-\d\d)?)(?:-(wk|fri|sat))?(?:\/([^/]+)\/?(.*))?$/.exec(old);
    if (!m) return path;
    const d = (m[1].length <= 2 ? 'last' + m[1] : m[1].replaceAll('-', '').replace('~', '-')) + (m[2] ? '~'+m[2] : '');
    const page = m[3] || 'overview', value = m[4] || '';
    if (page === 'line' && /^line=\d+$/.test(value)) return busLink(d, 'route', value.slice(5));
    if (page === 'stop' && /^st=\d+$/.test(value)) return busLink(d, 'station', value.slice(3));
    if (page === 'city' && /^city=.+/.test(value)) {
      try { return busLink(d, 'town', decodeURIComponent(decodeURIComponent(value.slice(5)))); } catch (e) {}
    }
    if (!value && /^(overview|line|city|stop|agency|reports)$/.test(page)) return busLink(d, page === 'overview' ? 'home' : page);
    return 'bus/classic.html#' + old;
  }
  function knowledgeHelp(q) {
    const s = q.replace(/[״"׳'?!,]/g,' ').replace(/\s+/g,' ').trim();
    const line = (s.match(/קו\s*(?:מספר\s*)?(\d{1,4}[א-ת]?)(?!\d)/) || [])[1];
    const stop = (s.match(/תחנה\s*(?:מספר\s*)?(\d{3,6})(?!\d)/) || [])[1];
    const brand = /כל ידע|אמינות הקווים|מדד (?:ה)?דיוק|מדד (?:ה)?אמינות/.test(s);
    const result = (go, goLabel, text) => ({go, goLabel, text, pointer:'כל ידע'});
    if (/רכבת קלה|רכבת הקלה/.test(s)) {
      const settings = /אישי|הגדרות|העדפות/.test(s);
      return result(settings?'account/#t=light-rail':'light-rail/','מדד אמינות הרכבת הקלה','במדד הרכבת הקלה אפשר לבחור בין ירושלים לגוש דן. באזור האישי אפשר לשמור אזור, תקופה, מסך פתיחה וקווים.');
    }
    if (/רכבת|רכבות/.test(s)) return null;
    if (brand && /אזור (?:ה)?אישי|הגדרות (?:של )?כל ידע/.test(s)) return result('account/#t=bus','כל ידע באזור האישי','אפשר לבחור מסך פתיחה, תקופה, סינון ומיון קווים, ולפתוח את היעדים ששמרתם.');
    if (/(?:אתר|מדד|גרסה|גירסה|גרסת) (?:ה)?ישנ|(?:אתר|מדד) (?:ה)?ישן|גרסה קלאסית|מדד (?:ה)?(?:דיוק|אמינות)(?: האוטובוסים)? הישן/.test(s) && (brand || !/צי |רכבת|פח|הקו בזמן|הקו הבוחן/.test(s)))
      return result('bus/classic.html','למדד הדיוק הישן','הגרסה הישנה של מדד דיוק האוטובוסים נשמרה בנפרד.');
    if (/מצגת|כרז|מודע[הת] שינוי|קו בזמן|היסטורי[הת] מסלול|מתי מגיע|בזמן אמת|צי הרכב/.test(s)) return null;
    const period = /30 ה?ימים|שלושים ה?ימים/.test(s) ? 'last30' : /7 ה?ימים|שבעת הימים/.test(s) ? 'last7' : '';
    const travel = /זמנ?י? (?:ה)?נסיע|משך (?:ה)?נסיע|לפני ואחרי/.test(s);
    if (!travel && /שינויים (?:עתידיים|קרובים|מתוכננים|בקווים)|שינוי.{0,20}(?:עתידי|קרוב|מתוכנן)|תחנות (?:שיתווספו|שיבוטלו)|מפת (?:ה)?שינוי/.test(s))
      return result('bus/changes/' + (line ? '?q='+encodeURIComponent(line) : ''),'לשינויים בקווים','בחרו שינוי כדי לראות את המסלול לפני ואחרי, תחנות שנוספו או ירדו ושינויים ברציף או באיסוף ובהורדה.');
    const topics = [
      [/תיקו[פף]|תיקו?פים|רב.?קו/, 'tickets', 'תיקופים', 'אפשר להשוות חודשים או רבעונים. בפירוט הרבעוני לפי יציאה מוצגים נתונים מצטברים לפי שעת יציאה וקבוצת ימים, ולא ספירה של נסיעה בודדת בתאריך מסוים.'],
      [/קבלנ|קבלן/, 'contract', 'נסיעות קבלן', 'קבלן מציין מי ביצע את הנסיעה. בדוח היציאות אפשר לסנן לנסיעות קבלן ביום הנבחר כשיש מידע.'],
      [/חריג.{0,16}(?:רכב|אוטובוס)|רכב.{0,12}תכנון/, 'exceptions', 'חריגות בסוג הרכב', 'הדוח משווה את הסוג והגודל שתוכננו לרכב שנצפה. נסיעות שחסר בהן סיווג להשוואה מוצגות בנפרד.'],
      [/סוגי? (?:ה)?רכב|רכב בפועל|דו.?קומתי|קומתיים|מיניבוס|מידיבוס|מפרקי/, 'bodies', 'סוגי רכב', 'אפשר לבדוק אילו כלי רכב נצפו ולראות את ההתפלגות לפי סוג הרכב.'],
      [/עדכניות (?:ה)?דיווח|גיל (?:ה)?דיווח/, 'fresh', 'עדכניות דיווחי המיקום', 'המדד בודק כמה זמן עבר מרגע מדידת מיקום הרכב ועד קבלת הדיווח. הוא מתייחס לדיווחי המיקום לאורך הנסיעה.'],
      [/התקבצו|צמדי אוטובוסים/, 'bunch', 'התקבצות אוטובוסים'],
      [/זמן המתנה|המתנה עודפת/, 'wait', 'זמן המתנה עודף'],
      [/הפסקות|סדרנים/, 'lay', 'הפסקות בין נסיעות'],
      [/רצף שידור|הפסקת שידור/, 'vanish', 'רצף שידורים'],
      [/אמינות (?:ה)?שידור|דיוק המיקום/, 'gps', 'אמינות השידורים'],
      [/יציא.{0,12}מוקדמ|הקדמות/, 'early', 'יציאות מוקדמות'],
      [/יציאות|שעת יציאה|לפי יציאה/, 'depart', 'יציאות ונסיעות'],
      [/הנסיעות שאיחרו|איחורים חריגים/, 'worst', 'הנסיעות שאיחרו'],
      [/זמנ?י? (?:ה)?נסיע|משך (?:ה)?נסיע|לפני ואחרי/, 'changes', 'השוואת זמני נסיעה', 'בוחרים שינוי מסלול ומשווים בין הזמן המתוכנן לממוצע שנמדד לפני השינוי ואחריו, בהתאם לכיסוי הנתונים.'],
      [/דירוג|קווים מובילים|הכי הרבה איחורים/, 'leaders', 'דירוג קווים'],
      [/דיוק לפי שעה|אמינות לפי שעה/, 'hours', 'דיוק לפי שעה'],
      [/תחנות לאורך הקו|תחנות הקו/, 'stops', 'תחנות לאורך הקו']
    ];
    const topic = topics.find(t => t[0].test(s));
    if (!brand && !topic && !/אמינ|דיוק|איחורים|דוחות כלליים|איחר|מאחר/.test(s)) return null;
    let [, report, label, info] = topic || [null, '', 'כל ידע', 'כל ידע מחליף את מדד דיוק האוטובוסים. אפשר לבדוק אמינות לפי קו, תחנה, עיר או מפעיל ולבחור תקופה. נסיעה שלא נצפתה לא בהכרח בוטלה.'];
    const runs = report === 'tickets' && /לפי (?:נסיעה|יציאה)|שעת יציאה/.test(s);
    if (line) {
      if (report === 'exceptions' || report === 'bodies') report = 'vehicle';
      if (runs) report = 'runs';
      if (report === 'leaders') report = '';
      return result(busLine(period,line,report),label+' · קו '+line,(topic && info ? info+' ' : '')+'בחרו את המפעיל ואת היעד של קו '+line+' כדי לפתוח את הדוח.');
    }
    if (stop) return result(busLink(period,'station',stop),'לתחנה '+stop,'בחרו תקופה כדי לבדוק את נתוני התחנה.');
    const filters = {};
    if (report === 'bodies') {
      const body = [[/קומתי/,'double'],[/מיניבוס/,'mini'],[/מידיבוס/,'midi'],[/מפרקי/,'artic'],[/בין.?עירוני/,'intercity'],[/עירוני/,'urban']].find(t=>t[0].test(s));
      if (body) filters.body = body[1];
    }
    if (['bodies','contract','exceptions'].includes(report) && /לפי (?:חברה|מפעיל)/.test(s)) filters.group = 'companies';
    if (report === 'leaders' && /איחור/.test(s)) filters.focus = 'late';
    if (runs || ['hours','stops'].includes(report)) return result(busLink(period,'line','',{report:runs?'runs':report}),'לבחירת קו ויעד',info || 'בחרו מספר קו ויעד.');
    if (!report) {
      report = /לפי קו/.test(s) ? 'line' : /לפי תחנה/.test(s) ? 'stop' : /לפי עיר|לפי יישוב/.test(s) ? 'city' : /לפי מפעיל|לפי חברה/.test(s) ? 'agency' : /דוחות/.test(s) ? 'reports' : 'home';
    }
    return result(busLink(period,report,'',filters),'פתיחת '+label,info || 'בדוח ״'+label+'״ אפשר לבדוק את הנתונים לתקופה שנבחרה.');
  }
  function directKnowledge(q) {
    // Only explicit navigation and short definitions. Data queries still go to the assistant.
    if (!/^(?:בבקשה )?(?:(?:תוכל |אפשר )?(?:ל?פת[ו]?ח|תפתח|הצג לי את הדוח|תראה לי איפה|שלח|תשלח|קישור|לינק)|איפה (?:רואים|מוצאים|נמצא|אפשר|יש)|איך (?:מגיעים|פותחים|מוצאים|רואים|בודקים)|מה (?:זה|זאת|הכוונה ב) ?(?:כל ידע|עדכניות הדיווחים|עדכניות דיווחי המיקום)[?!. ]*$)/.test(q.trim())) return null;
    if (/כמה|מה אחוז|השווה|תשווה|האם|למה|אתמול|מחר|היום|\d{1,2}[./]\d{1,2}/.test(q)) return null;
    return knowledgeHelp(q);
  }

  function intent(q) {
    const reply = knowledgeHelp(q);
    if (reply) return {go:reply.go, name:reply.pointer, say:reply.goLabel};
    const s = q.replace(/[״"׳'?!.,]/g, ' ').replace(/\s+/g, ' ').trim();
    let m;
    if ((m = s.match(/(?:רכב|רישוי|לוחית|אוטובוס)\s*(?:מספר\s*)?(\d[\d-]{5,10}\d)/)) || (m = s.match(/^(\d{2,3}-?\d{2,3}-?\d{2,3})$/))) {
      const p = m[1].replace(/-/g, '');
      if (/צי|דגם|שנה|פרטים/.test(s)) return { go: 'fleet/#v=' + p, say: 'פותח את רכב ' + p + ' בצי הרכבים' };
      return { go: 'live-bus/#v=' + p, say: 'בודק לאיזו נסיעה רכב ' + p + ' משובץ' };
    }
    if ((m = s.match(/תחנה\s*(?:מספר\s*)?(\d{3,6})/)) || (m = s.match(/^(\d{4,6})$/)))
      return { go: 'live-bus/#s=' + m[1], say: 'מה מגיע עכשיו לתחנה ' + m[1] };
    if ((m = s.match(/קו\s*(\d{1,3}[א-ת]?)/))) {
      if (/היסטור|מסלול|השתנ|שינוי|חלופ/.test(s)) return { go: 'line-history/', name: 'הקו בזמן', say: 'פותח את הקו בזמן. חפשו שם קו ' + m[1] };
      return { go: 'live-bus/#l=' + encodeURIComponent(m[1]), name: 'האוטובוס הבא', say: 'הנסיעות הקרובות של קו ' + m[1] };
    }
    if (/השתנ|שינויים בקווים|קווים חדשים|בוטל/.test(s)) return { go: 'line-history/', name: 'הקו בזמן', say: 'פותח את הקו בזמן' };
    const hit = TOOLS.map(t => [t, Math.max(0, ...t[2].filter(w => s.includes(w)).map(w => w.length))]).sort((a, b) => b[1] - a[1])[0];
    if (hit && hit[1]) return { go: hit[0][0], name: hit[0][1], say: 'פותח את ' + hit[0][1] };
    if (/בית|ראשי|הכלים/.test(s)) return { go: '#tools', name: 'כל הכלים בדף הבית', say: 'כל הכלים בדף הבית' };
    return null;
  }

  // ---------- נתונים (נטענים רק כששואלים) ----------
  const cache = {};
  let cacheUntil = 0;
  function data(path) {
    if (Date.now() >= cacheUntil) {
      for (const key of Object.keys(cache)) delete cache[key];
      cacheUntil = Date.now() + 15 * 60 * 1000;
    }
    return cache[path] || (cache[path] = fetch(ROOT + path, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { delete cache[path]; throw e; }));
  }
  const dmy = d => d ? d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4) : '';
  const num = n => Number(n).toLocaleString('he-IL');
  const TYPE = { 'צבורי עירוני': 'עירוני', 'צבורי בין-עירוני': 'בין-עירוני', 'צבורי להסע מיוחד': 'הסעה מיוחדת', 'צבורי לסיור': 'תיור',
    'צבורי עיר מפרק': 'עירוני מפרקי', 'זעיר צבורי': 'מיניבוס', 'צבורי בע קומתים': 'דו-קומתי', 'זעצ הסעות מיוחדות': 'מיניבוס להסעות', 'פרטי': 'פרטי' };
  const typeName = t => TYPE[t] || (t || 'לא ידוע').replace(/^צבורי\s*/, '');

  // החברות שהשאלה מזכירה: קודם שם מלא ("דן" ולא "דן בדרום"), אחרת מילה מהשם ("אפיקים" → שתי החברות של אפיקים)
  const GENERIC = new Set(['תחבורה', 'בעמ', 'איחוד', 'אקספרס', 'מועצה', 'אזורית', 'ירושלים', 'טורס', 'ותיירות', 'נסיעות']);
  function findOperators(s, ops) {
    const words = s.split(' ').flatMap(w => [w, w.replace(/^[בלהמשו]/, '')]);
    const full = ops.filter(o => { const n = o.name.replace(/["״]/g, ''); return n.length > 1 && (' ' + s + ' ').match(new RegExp('[ בלהמשו]' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' ')); });
    if (full.length) { const L = Math.max(...full.map(o => o.name.length)); return full.filter(o => o.name.length === L); }
    let best = 0, out = [];
    for (const o of ops) {
      const hits = o.name.split(/[\s-]+/).filter(t => t.length > 2 && !GENERIC.has(t) && words.includes(t)).length;
      if (hits > best) { best = hits; out = [o]; } else if (hits && hits === best) out.push(o);
    }
    return out;
  }

  const pct = (a, b) => b ? Math.round(100 * a / b) + '%' : '—';
  // "תחנה-עיר<->תחנה-עיר-1#": העיר היא החלק האחרון, אחרי שמורידים את קוד הכיוון שבסוף
  const endsOf = long => { const p = String(long || '').split('<->').map(x => x.trim().replace(/-[0-9#]{1,3}$/, '').split('-').pop().trim()); return p[0] === p[1] ? p[0] : p.join(' ↔ '); };
  const cityWords = s => s.split(' ').flatMap(w => [w, w.replace(/^[בלהמשו]/, '')]).filter(w => w.length > 2);
  const KIND = { new: 'וריאנט חדש', route: 'שינוי מסלול', redraw: 'תיקון שרטוט', terminal: 'שינוי קצה המסלול', extend: 'הארכת קו', shorten: 'קיצור קו',
    'stops-add': 'תחנות נוספו', 'stops-del': 'תחנות ירדו', stops: 'שינוי תחנות', removed: 'הקו ירד', 'planned-dropped': 'תוכנן ולא נכנס לפעול',
    operator: 'החלפת מפעיל', dest: 'שינוי יעד', renum: 'שינוי מספר', returned: 'בוטל וחזר', platform: 'שינוי רציף' };

  // מספרי העמודות בקובצי הנתונים שבוחני קורא, במקום אחד. tests/bochani-columns.test.mjs קורא את COL מכאן ובודק
  // שבכל עמודה בנתונים האמיתיים יש את מה שמצופה (שנה, דגם, תאריך...) — כדי ששינוי בסדר העמודות ייכשל בבדיקה ולא בשקט בתשובה.
  // COL-JSON-START
  const COL = {"route": {"id": 0, "sched": 1, "obs": 2, "meas": 3, "arr": 4, "dep": 6},
    "meta": {"rd": 0, "line": 1, "name": 2, "op": 3, "via": 8},
    "veh": {"plate": 0, "first": 1, "last": 2, "year": 4, "model": 5, "type": 7},
    "fl": {"op": 0, "line": 1, "name": 2, "veh": 3, "trips": 4, "models": 5, "elec": 6}};
  // COL-JSON-END
  const CR = COL.route, CM = COL.meta, CV = COL.veh, CL = COL.fl;

  // דיוק ואמינות של קו: כל ידע, 30 הימים האחרונים
  async function reliability(s, line) {
    const [P, R, f] = await Promise.all([data('bus/data/periods/30.json'), data('bus/data/routes.json'), data('fleet/data/fleet.json')]);
    const ops = findOperators(s, f.operators).map(o => o.name), words = cityWords(s);
    const groups = {};
    for (const r of P.routes) {
      const meta = R[r[CR.id]]; if (!meta || meta[CM.line] !== line) continue;
      if (ops.length && !ops.includes(meta[CM.op])) continue;
      const k = meta[CM.op] + '|' + meta[CM.rd];
      const g = groups[k] || (groups[k] = { ids: [], op: meta[CM.op], ends: endsOf(meta[CM.name]), text: meta[CM.name] + ' ' + (meta[CM.via] || ''), sched: 0, obs: 0, meas: 0, onTime: 0, o: [0, 0, 0, 0, 0] });
      g.ids.push(String(r[CR.id]));
      g.sched += r[CR.sched]; g.obs += r[CR.obs]; g.meas += r[CR.meas]; g.onTime += r[CR.arr][1]; r[CR.dep].forEach((x, i) => g.o[i] += x);
    }
    let list = Object.values(groups);
    const byCity = list.filter(g => words.some(w => g.text.includes(w)));
    if (byCity.length) list = byCity;
    if (!list.length) return { text: `לא מצאתי מדידות לקו ${line} ב-30 הימים האחרונים.`, src: 'כל ידע', go: busLine('',line), goLabel: 'לחיפוש הקו בכל ידע' };
    list.sort((a, b) => b.sched - a.sched);
    const days = P.days || [];
    const period = days.length && days.every(d => /^\d{4}-\d\d-\d\d$/.test(d)) ? [days[0],days[days.length-1]].join('~').replaceAll('-','').replace('~','-') : 'last30';
    const one = list.length === 1 && list[0];
    const go = one && one.ids.length === 1 ? busLink(period,'route',one.ids[0]) : busLine(period,line,'',one ? one.op : '');
    return { blocks: list.slice(0, 3).map(g => {
      const oT = g.o.reduce((a, b) => a + b, 0);
      return { title: `קו ${line} · ${g.op} · ${g.ends}`,
        text: `נצפו ${num(g.obs)} מתוך ${num(g.sched)} נסיעות בלו״ז (${pct(g.obs, g.sched)}).`,
        head: ['מדד', 'ערך'],
        rows: [['יצאו בזמן מהתחנה הראשונה', oT ? pct(g.o[1], oT) : '—'], ['יצאו באיחור', oT ? pct(g.o[2] + g.o[3] + g.o[4], oT) : '—'], ['הגיעו בזמן לתחנות', pct(g.onTime, g.meas)]] };
    }), more: list.length > 3 ? `ועוד ${list.length - 3} קווים באותו מספר. כתבו גם עיר או חברה.` : '',
      src: `כל ידע, מ-${dmy(days[0])} עד ${dmy(days[days.length - 1])}. "בזמן" = עד 2 דק׳ לפני הלו״ז ועד 5 אחריו`,
      go, goLabel: 'קו '+line+' בכל ידע' };
  }

  // שינויים בקווים: הקו בזמן, השבועיים האחרונים
  async function changes(s, line) {
    const D = await data('line-history/data/digest.json'), words = cityWords(s);
    let items = D.items.filter(x => (!line || x.line === line) && x.k !== 'redraw');   // תיקון שרטוט הוא לא שינוי בקו
    const byCity = items.filter(x => (x.ct || []).some(c => words.some(w => c.includes(w))));
    if (byCity.length) items = byCity;
    const seen = new Set(); items = items.filter(x => { const k = x.d + x.rd + x.k; if (seen.has(k)) return false; seen.add(k); return true; });
    const when = `בשבועיים האחרונים (עד ${dmy(D.gen)})`;
    if (!items.length) return { text: line ? `לא היו שינויים בקו ${line} ${when}.` : `לא מצאתי שינויים ${when}.`, src: 'הקו בזמן', go: 'line-history/', goLabel: 'לחפש בהיסטוריה המלאה בהקו בזמן' };
    items.sort((a, b) => b.d < a.d ? -1 : 1);
    const rows = items.slice(0, 10).map(x => [x.d.slice(8, 10) + '.' + x.d.slice(5, 7), line ? KIND[x.k] || x.k : 'קו ' + x.line, line ? (x.ct || []).join(' ↔ ') : (KIND[x.k] || x.k) + ' · ' + (x.ct || []).join(' ↔ ')]);
    return { title: line ? `קו ${line}: ${items.length} שינויים ${when}` : `${items.length} שינויים בקווים ${when}`,
      head: line ? ['תאריך', 'מה השתנה', 'ערים'] : ['תאריך', 'קו', 'מה השתנה'], rows,
      more: items.length > 10 ? `ועוד ${items.length - 10}.` : '', src: 'הקו בזמן',
      go: line ? 'line-history/#' + encodeURIComponent(items[0].rd) : 'line-history/', goLabel: line ? 'לפתוח את הקו בהקו בזמן' : 'לפתוח את הקו בזמן' };
  }

  // תשובה: { text, rows?: [[...]], head?: [...], src, go?, goLabel }
  async function answer(q) {
    const s = q.replace(/[״"׳'?!.,]/g, ' ').replace(/\s+/g, ' ').trim();
    let m;
    const ln = (s.match(/קו\s*(\d{1,3}[א-ת]?)/) || [])[1];
    const help = knowledgeHelp(q);
    if (help && help.go.startsWith("light-rail/")) return help;
    if (help && (directKnowledge(q) || /תיקו|קבל|שינוי.{0,20}(?:מסלול|עתיד)|רכב|מיקום|קומתי|המתנה|הדיווח|התקבצ|נסיע.{0,16}מוקדמ|זמני נסיע|אתר הישן|לפי שעה/.test(s) || !ln)) return help;
    if (/אמינ|דיוק|בזמן|איחור|מאחר|מקדים|יצאו בפועל|לא יצא/.test(s) && ln && !/שבועיים|השתנ/.test(s)) return reliability(s, ln);
    if (/השתנ|שינוי|שינויים|בוטל|ירד|חדש|הוארך|קוצר/.test(s) && (ln || /קווים/.test(s))) return changes(s, ln);
    // רכב לפי מספר רישוי
    if ((m = s.match(/(?:רכב|רישוי|לוחית|אוטובוס)\s*(?:מספר\s*)?(\d[\d-]{5,10}\d)/)) || (m = s.match(/^(\d[\d-]{5,10}\d)$/))) {
      const p = m[1].replace(/-/g, '');
      const f = await data('fleet/data/fleet.json');
      for (const o of f.operators) for (const v of o.vehicles) if (v[CV.plate] === p) {
        return { text: `רכב ${p}: ${v[CV.model] || 'דגם לא ידוע'}, שנתון ${v[CV.year] || '?'}, ${typeName(v[CV.type])}. של ${o.name}, נראה בקווים מ-${dmy(v[CV.first])} עד ${dmy(v[CV.last])}.`,
          src: 'צי הרכבים, עדכון ' + dmy(f.updated), go: 'fleet/#v=' + p, goLabel: 'לפתוח את הרכב בצי הרכבים',
          go2: 'live-bus/#v=' + p, go2Label: 'לאיזו נסיעה הוא משובץ עכשיו' };
      }
      return { text: `רכב ${p} לא נמצא בצי הרכבים. אולי הוא לא נסע בקו ב-${f.retire_days} הימים האחרונים, או שהמספר שגוי.`, src: 'צי הרכבים, נכון ל-' + dmy(f.updated) };
    }
    // אילו אוטובוסים נוסעים בקו
    if ((m = s.match(/קו\s*(\d{1,3}[א-ת]?)/)) && !/השתנ|היסטור|מסלול|שינוי|חלופ|מגיע|תחנה/.test(s)) {
      const L = await data('fleet/data/fleet-lines.json'), f = await data('fleet/data/fleet.json');
      const opName = {}; for (const o of f.operators) opName[o.ref] = o.name;
      const ops = findOperators(s, f.operators), refs = new Set(ops.map(o => o.ref));
      let hits = L.lines.filter(l => l[CL.line] === m[1] && (!refs.size || refs.has(l[CL.op])));
      const words = s.split(' ').map(w => w.replace(/^[בלמה]/, '')).filter(w => w.length > 2);
      const byCity = hits.filter(l => words.some(w => l[CL.name].includes(w)));
      if (byCity.length) hits = byCity;
      if (!hits.length) return { text: `לא מצאתי נסיעות של קו ${m[1]}${ops.length ? ' של ' + ops.map(o => o.name).join(' / ') : ''} בין ${dmy(L.from)} ל-${dmy(L.to)}.`, src: 'צי הרכבים · לפי קו' };
      hits.sort((a, b) => b[CL.trips] - a[CL.trips]);
      const out = [];
      for (const l of hits.slice(0, 3)) {
        const models = l[CL.models].slice().sort((a, b) => b[2] - a[2]).slice(0, 4).map(x => [L.models[x[0]] || 'לא ידוע', num(x[1]), num(x[2])]);
        out.push({ title: `קו ${l[CL.line]} · ${opName[l[CL.op]] || ''} · ${l[CL.name]}`,
          text: `${num(l[CL.veh])} רכבים שונים ב-${num(l[CL.trips])} נסיעות.` + (l[CL.elec][0] ? ` ${num(l[CL.elec][0])} חשמליים (${num(l[CL.elec][1])} נסיעות).` : ' אף רכב חשמלי.'),
          head: ['דגם', 'רכבים', 'נסיעות'], rows: models });
      }
      return { blocks: out, more: hits.length > 3 ? `ועוד ${hits.length - 3} קווים באותו מספר. כתבו גם עיר או חברה.` : '',
        src: `צי הרכבים · לפי קו, מ-${dmy(L.from)} עד ${dmy(L.to)}`, go: 'fleet/#m=line&q=' + encodeURIComponent(hits[0][CL.line]), goLabel: 'לפתוח את "לפי קו" בצי הרכבים' };
    }
    // הצי של חברה
    const f0 = /צי|רכבים|אוטובוסים|חשמלי|דגמ|שנתון|גיל/.test(s) ? await data('fleet/data/fleet.json') : null;
    const ops = f0 ? findOperators(s, f0.operators) : [];
    if (ops.length) {
      let seen = ''; for (const o of f0.operators) for (const v of o.vehicles) if (v[CV.last] > seen) seen = v[CV.last];
      const last = new Date(seen); last.setDate(last.getDate() - f0.retire_days);
      const act = ops.flatMap(o => o.vehicles).filter(v => v[CV.last] && new Date(v[CV.last]) >= last);
      const op = { name: ops.map(o => o.name).join(' + ') };
      const types = {}, models = {}; let ys = 0, yn = 0;
      for (const v of act) { const t = typeName(v[CV.type]); types[t] = (types[t] || 0) + 1; models[v[CV.model] || 'לא ידוע'] = (models[v[CV.model] || 'לא ידוע'] || 0) + 1; if (v[CV.year]) { ys += v[CV.year]; yn++; } }
      const age = yn ? (new Date(f0.updated).getFullYear() - ys / yn).toFixed(1) : '?';
      return { title: op.name,
        text: `${num(act.length)} רכבים פעילים (נסעו בקו ב-${f0.retire_days} הימים שלפני ${dmy(seen)}). גיל ממוצע ${age} שנים. ` + Object.entries(types).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t}: ${num(n)}`).join(', ') + '.',
        head: ['דגם', 'רכבים'], rows: Object.entries(models).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => [k, num(n)]),
        src: 'צי הרכבים, שידורים עד ' + dmy(seen), go: 'fleet/', goLabel: 'לפתוח את צי הרכבים' };
    }
    // עוד אין תשובה כאן: מראים איפה היא נמצאת
    const it = intent(q);
    if (it) return { pointer: it.name, text: 'על זה עוד לא יודע לענות כאן בצ׳אט. התשובה נמצאת בכלי: ' + it.name + '.', go: it.go, goLabel: 'לפתוח את ' + it.name };
    return null;
  }

  // ---------- עיצוב ----------
  const css = `
  .kbb,.kbb *{box-sizing:border-box;font-family:Assistant,Rubik,system-ui,sans-serif}
  .kbb .kbb-fab>svg,.kbb .kbb-h>span>svg,.kbb-car>svg{display:block;width:100%;height:100%;max-width:none;max-height:none;flex:none}
  .kbb .kbb-fab{display:grid;place-items:center;line-height:0;min-width:0;min-height:0}
  .kbb-fab{position:fixed;inset-inline-start:calc(16px + env(safe-area-inset-left,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:2147483000;width:64px;height:64px;border:0;border-radius:18px;background:none;box-shadow:0 8px 24px #0f172a55;cursor:pointer;padding:0}
  @media (max-width:760px){.kbb-fab{width:50px;height:50px;border-radius:14px;bottom:calc(12px + env(safe-area-inset-bottom,0px));inset-inline-start:calc(12px + env(safe-area-inset-left,0px));transition:transform .25s ease,opacity .25s ease}.kbb-fab.kbb-away{transform:translateY(90px);opacity:0;pointer-events:none}}
  @media (max-width:760px) and (prefers-reduced-motion:reduce){.kbb-fab{transition:none}}
  .kbb-in{color:inherit;text-decoration:underline;text-underline-offset:2px;font-weight:600}
  .kbb-fab:focus-visible{outline:3px solid #f59e0b;outline-offset:3px}
  .kbb-panel{position:fixed;inset-inline-start:calc(16px + env(safe-area-inset-left,0px));bottom:calc(92px + env(safe-area-inset-bottom,0px));z-index:2147483000;width:min(360px,calc(100vw - 32px));max-height:min(520px,70vh);display:flex;flex-direction:column;background:#fff;color:#0f172a;border-radius:18px;box-shadow:0 18px 50px #0f172a40;overflow:hidden;direction:rtl}
  .kbb-panel[hidden]{display:none}
  .kbb-h{display:flex;align-items:center;gap:8px;padding:12px 14px;background:#0f172a;color:#fff;font-weight:700}
  .kbb-ver{all:unset;cursor:pointer;font-weight:400;font-size:12.5px;opacity:.75;margin-inline-start:auto;padding:2px 6px;border-radius:6px}.kbb-ver:hover,.kbb-ver:focus-visible{opacity:1;outline:1px solid rgba(255,255,255,.5)}
  .kbb-new{background:none;border:1px solid rgba(255,255,255,.35);color:#fff;border-radius:999px;padding:3px 10px;font:inherit;font-size:12.5px;font-weight:400;cursor:pointer}.kbb-new:focus-visible{outline:2px solid #f59e0b}
  .kbb-x{background:none;border:0;color:#fff;font-size:20px;cursor:pointer}
  .kbb-log{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:#f8fafc}
  .kbb-m{max-width:85%;padding:8px 12px;border-radius:14px;line-height:1.4;font-size:15px}
  .kbb-m.b{background:#fff;border:1px solid #e2e8f0;align-self:flex-start}
  .kbb-m.u{background:#0f172a;color:#fff;align-self:flex-end}
  .kbb-card{max-width:100%;width:100%;display:flex;flex-direction:column;gap:6px}
  .kbb-card b{font-size:15px}.kbb-card p{margin:0;white-space:pre-wrap}.kbb-card small{color:#64748b;font-size:12.5px}
  .kbb-tw{overflow-x:auto}.kbb-card table{border-collapse:collapse;width:100%;font-size:13.5px}
  .kbb-card th{text-align:start;color:#64748b;font-weight:600;border-bottom:1px solid #e2e8f0;padding:3px 4px}
  .kbb-card td{padding:3px 4px;border-bottom:1px solid #f1f5f9}.kbb-card .n{text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap}
  .kbb-fb{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:13px;color:#475569}.kbb-vote{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.kbb-fb button{border:1px solid #cbd5e1;background:#fff;border-radius:999px;padding:3px 10px;font-size:14px;cursor:pointer;color:#0f172a}.kbb-fb input{flex:1;min-width:0;border:1px solid #cbd5e1;border-radius:8px;padding:5px 8px;font:inherit;font-size:13.5px}
  .kbb-go{align-self:flex-start;border:1px solid #0f172a;background:#fff;color:#0f172a;border-radius:999px;padding:5px 12px;font-size:13.5px;cursor:pointer}
  .kbb-go:hover{background:#0f172a;color:#fff}
  .kbb-chips{display:flex;flex-wrap:wrap;gap:6px}.kbb-follow{margin-top:8px}
  .kbb-ready-t{width:100%;font-size:13px;opacity:.75;margin-top:4px}.kbb-tpl{border-style:dashed!important}
  .kbb-chip{border:1px solid #cbd5e1;background:#fff;border-radius:999px;padding:4px 10px;font-size:13px;cursor:pointer;color:#0f172a}
  .kbb-f{display:flex;gap:6px;padding:10px;border-top:1px solid #e2e8f0;background:#fff}
  .kbb-f input{flex:1;min-width:0;border:1px solid #cbd5e1;border-radius:10px;padding:9px 10px;font-size:16px;direction:rtl}
  .kbb-priv{font-size:12px;color:#64748b;line-height:1.45;margin:2px 4px 8px}
  .kbb-priv label{display:flex;align-items:center;gap:6px;margin-top:4px;color:#334155;cursor:pointer}
  .kbb-st-h{display:block;margin-top:10px}
  .kbb-steps{margin:6px 0 0;padding-inline-start:20px}
  .kbb-steps li{margin-bottom:8px}
  .kbb-steps p{margin:0 0 4px}
  .kbb-clip{display:flex;align-items:center;padding:0 4px;color:#64748b;cursor:pointer}
  .kbb-att{display:flex;align-items:center;gap:6px;padding:6px 10px 0;font-size:13px;color:#334155}
  .kbb-att span{background:#fef3c7;border-radius:8px;padding:3px 8px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .kbb-att button{border:0;background:none;font-size:16px;cursor:pointer;color:#64748b}
  .kbb-dl{display:inline-block;margin-top:8px;padding:6px 10px;border-radius:9px;background:#0ea5e9;color:#fff;font-weight:700;text-decoration:none}
  .kbb-f button{border:0;border-radius:10px;background:#f59e0b;color:#0f172a;font-weight:700;padding:0 14px;cursor:pointer}
  .kbb-car{transform-origin:50% 50%;position:fixed;z-index:2147483001;width:140px;height:70px;pointer-events:none;top:0;left:0;will-change:transform}
  .kbb-arm{position:fixed;left:0;top:0;z-index:2147483002;pointer-events:none;transform-origin:0 0;width:0;height:0}
  .kbb-arm i{position:absolute;left:0;top:-3px;height:6px;background:linear-gradient(#cbd5e1,#64748b);border-radius:3px;box-shadow:0 1px 2px #0f172a55}
  .kbb-arm b{position:absolute;left:-6px;top:-6px;width:12px;height:12px;border-radius:50%;background:#475569;border:2px solid #e2e8f0}
  .kbb-arm svg{position:absolute;top:-16px;width:44px;height:32px;transform:scaleX(-1);transition:scale .12s;filter:drop-shadow(0 2px 2px #0f172a55)}
  .kbb-arm.press svg{scale:.82}
  .kbb-mark{position:fixed;z-index:2147482990;border:3px solid #f59e0b;border-radius:12px;pointer-events:none;box-shadow:0 0 0 4px rgba(245,158,11,.25);animation:kbbMk 1s ease-in-out infinite alternate}
  .kbb-mark span{position:absolute;top:-30px;inset-inline-start:0;background:#f59e0b;color:#111;font:700 13px/1.2 system-ui,sans-serif;padding:5px 9px;border-radius:8px;white-space:nowrap}
  @keyframes kbbMk{from{box-shadow:0 0 0 2px rgba(245,158,11,.2)}to{box-shadow:0 0 0 9px rgba(245,158,11,.35)}}
  @media (prefers-reduced-motion:reduce){.kbb-mark{animation:none}}
  .kbb-rip{position:fixed;z-index:2147483001;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid #f59e0b;pointer-events:none;animation:kbbRip .7s ease-out forwards}
  .kbb-ew,.kbb-pu,.kbb-sm{transform-box:fill-box;transform-origin:center;transition:transform .5s cubic-bezier(.45,0,.25,1),opacity .4s ease}
  .kbb.kbb-think .kbb-pu{animation:kbbRoll 1.1s linear infinite}
  @keyframes kbbRoll{0%,100%{transform:translate(2.3px,0)}25%{transform:translate(0,2px)}50%{transform:translate(-2.3px,0)}75%{transform:translate(0,-2px)}}
  .kbb.kbb-oops .kbb-pu{transform:translate(-1.2px,2.6px)}
  .kbb-bulb{opacity:0;transition:opacity .2s}.kbb-os{opacity:0;transform-box:fill-box;transform-origin:50% 0;transform:scale(.8,.15);transition:opacity .2s ease,transform .5s cubic-bezier(.34,1.45,.5,1)}.kbb-bulb{transform-box:fill-box;transform-origin:50% 100%}
  .kbb.kbb-yay .kbb-sm{opacity:0}
  .kbb.kbb-yay .kbb-ew{transform:scale(1.08)}.kbb.kbb-yay .kbb-bulb{opacity:1;animation:kbbPop .45s cubic-bezier(.3,1.6,.5,1)}.kbb.kbb-yay .kbb-os{opacity:1;transform:none}
  @keyframes kbbPop{from{transform:scale(0) rotate(-20deg)}to{transform:scale(1) rotate(0)}}
  @media (prefers-reduced-motion:reduce){.kbb.kbb-think .kbb-pu{animation:none}.kbb-ew,.kbb-pu,.kbb-sm,.kbb-os,.kbb-bulb{transition:none!important;animation:none!important}}
  @keyframes kbbRip{from{transform:scale(.2);opacity:1}to{transform:scale(1.6);opacity:0}}
  @media (prefers-color-scheme:dark){:root:not([data-theme=light]) .kbb-panel{background:#0b1220;color:#e2e8f0}:root:not([data-theme=light]) .kbb-log{background:#0f172a}:root:not([data-theme=light]) .kbb-m.b,:root:not([data-theme=light]) .kbb-chip,:root:not([data-theme=light]) .kbb-f,:root:not([data-theme=light]) .kbb-f input{background:#111a2e;color:#e2e8f0;border-color:#24324d}}
  :root[data-theme=dark] .kbb-panel{background:#0b1220;color:#e2e8f0}:root[data-theme=dark] .kbb-log{background:#0f172a}:root[data-theme=dark] .kbb-m.b,:root[data-theme=dark] .kbb-chip,:root[data-theme=dark] .kbb-f,:root[data-theme=dark] .kbb-f input{background:#111a2e;color:#e2e8f0;border-color:#24324d}`;

  // בוחני מלפנים, בסגנון האייקונים של האתר: גוף לבן-אפור, שלט יעד כהה עם לד ענבר, שמשה כהה, ושתי עיניים כמו העין של הקו הבוחן
  function bochani(id, o = {}) {
    const look = o.look || 0, tile = o.tile !== false;
    return `<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false"><defs>
  <linearGradient id="${id}bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1e3f8a"/><stop offset="1" stop-color="#0a1226"/></linearGradient>
  <linearGradient id="${id}sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".26"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d6dde8"/></linearGradient>
  <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#46669a"/><stop offset="1" stop-color="#121d36"/></linearGradient>
  <radialGradient id="${id}ir" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#7dd3fc"/><stop offset=".6" stop-color="#0ea5e9"/><stop offset="1" stop-color="#0369a1"/></radialGradient>
  <clipPath id="${id}cl"><rect width="120" height="120" rx="28"/></clipPath></defs>
  ${tile ? `<g clip-path="url(#${id}cl)"><rect width="120" height="120" fill="url(#${id}bg)"/><circle cx="22" cy="10" r="62" fill="#fff" opacity=".07"/><rect width="120" height="64" fill="url(#${id}sh)"/></g>` : ''}
  <ellipse cx="60" cy="104" rx="38" ry="4" fill="#000" opacity=".35"/>
  <path d="M22 26 q-8 0 -8 8 v6" stroke="#94a3b8" stroke-width="2.4" fill="none" stroke-linecap="round"/><rect x="10" y="38" width="7" height="13" rx="2.5" fill="#1f2937"/>
  <path d="M98 26 q8 0 8 8 v6" stroke="#94a3b8" stroke-width="2.4" fill="none" stroke-linecap="round"/><rect x="103" y="38" width="7" height="13" rx="2.5" fill="#1f2937"/>
  <rect x="28" y="92" width="14" height="13" rx="4" fill="#0f172a"/><rect x="78" y="92" width="14" height="13" rx="4" fill="#0f172a"/>
  <rect x="21" y="16" width="78" height="82" rx="16" fill="url(#${id}b)" stroke="#94a3b8" stroke-width="1.2"/>
  <rect x="33" y="18.2" width="54" height="1.8" rx=".9" fill="#fff"/>
  <rect x="30" y="22" width="60" height="11" rx="4" fill="#0f172a"/><text x="60" y="30.6" font-size="8.2" font-weight="800" fill="#fbbf24" text-anchor="middle" font-family="Assistant,Rubik,system-ui,sans-serif">בוחני</text>
  <rect x="26" y="36" width="68" height="23" rx="6" fill="url(#${id}g)"/>
  <path d="M31 59 L46 36 h8 L39 59z" fill="#fff" opacity=".12"/>
  <g class="kbb-ew"><circle cx="46" cy="47" r="8.5" fill="#fff"/></g><g class="kbb-ew"><circle cx="74" cy="47" r="8.5" fill="#fff"/></g><g class="kbb-pu"><circle cx="${47 + look}" cy="48" r="5.2" fill="#0ea5e9"/><circle cx="${47 + look}" cy="48" r="2.6" fill="#0f172a"/><circle cx="${48.6 + look}" cy="46.2" r="1.4" fill="#fff"/></g><g class="kbb-pu"><circle cx="${75 + look}" cy="48" r="5.2" fill="#0ea5e9"/><circle cx="${75 + look}" cy="48" r="2.6" fill="#0f172a"/><circle cx="${76.6 + look}" cy="46.2" r="1.4" fill="#fff"/></g>
  <path class="kbb-sm" d="M51 66 Q55.5 69.5 60 69.5 Q64.5 69.5 69 66" stroke="#0f172a" stroke-width="2.6" fill="none" stroke-linecap="round"><animate class="kbb-toSad" attributeName="d" begin="indefinite" dur=".55s" fill="freeze" to="M52 68.5 Q56 65.5 60 68.5 Q64 71.5 68 68.5" calcMode="spline" keyTimes="0;1" keySplines=".45 0 .25 1"/><animate class="kbb-toSmile" attributeName="d" begin="indefinite" dur=".55s" fill="freeze" to="M51 66 Q55.5 69.5 60 69.5 Q64.5 69.5 69 66" calcMode="spline" keyTimes="0;1" keySplines=".45 0 .25 1"/></path><g class="kbb-os"><path d="M48 64 q12 2 24 0 q-2 9.5 -12 9.5 q-10 0 -12 -9.5z" fill="#0f172a"/><path d="M54 70.5 q6 -3.2 12 0 q-6 3 -12 0z" fill="#f87171"/><path d="M49.5 64.4 q10.5 1.6 21 0 v1.6 q-10.5 1.6 -21 0z" fill="#fff"/></g>
  <rect x="21" y="73" width="78" height="5" fill="#ffc23d"/>
  <circle cx="31" cy="86" r="4.6" fill="#fef9c3" stroke="#e2e8f0"/><circle cx="89" cy="86" r="4.6" fill="#fef9c3" stroke="#e2e8f0"/>
  <g class="kbb-bulb"><g transform="translate(96 22)"><circle r="12" fill="#fde047" opacity=".25"/><path d="M-6.5 3 a8 8 0 1 1 13 0 c-1.6 1.6 -2.4 3 -2.4 4.6 h-8.2 c0 -1.6 -.8 -3 -2.4 -4.6z" fill="#fde047" stroke="#ca8a04" stroke-width="1.3"/><rect x="-4" y="8.2" width="8" height="2.2" rx="1" fill="#94a3b8"/><rect x="-3.2" y="11" width="6.4" height="2" rx="1" fill="#64748b"/><path d="M-1.8 2 l1.8 -3 l1.8 3" stroke="#ca8a04" stroke-width="1" fill="none"/><path d="M0 -13 v-3.5 M9.5 -9.5 l2.5 -2.5 M-9.5 -9.5 l-2.5 -2.5 M13 -1 h3 M-13 -1 h-3" stroke="#fde047" stroke-width="2.2" stroke-linecap="round"/></g></g><rect x="47" y="82" width="26" height="8" rx="1.6" fill="#FACC15" stroke="#0b1220" stroke-width="1"/><rect x="47.5" y="82.5" width="4" height="7" rx="1" fill="#1d4ed8"/>
  </svg>`;
  }
  // בוחני מהצד, באותו סגנון; החזית מימין
  const SIDE = `<svg viewBox="0 0 170 84" width="100%" height="100%" aria-hidden="true"><defs>
<linearGradient id="kbsB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d6dde8"/></linearGradient>
<linearGradient id="kbsG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#46669a"/><stop offset="1" stop-color="#121d36"/></linearGradient></defs>
<ellipse cx="85" cy="78" rx="74" ry="4" fill="#000" opacity=".25"/><g class="kbb-bd">
<rect x="6" y="8" width="156" height="58" rx="13" fill="url(#kbsB)" stroke="#94a3b8" stroke-width="1.4"/>
<rect x="16" y="11" width="64" height="7" rx="3" fill="#0f172a"/><rect x="22" y="13.5" width="12" height="2" rx="1" fill="#fbbf24"/><rect x="37" y="13.5" width="36" height="2" rx="1" fill="#fbbf24" opacity=".75"/>
<rect x="14" y="22" width="26" height="19" rx="4" fill="url(#kbsG)"/><rect x="44" y="22" width="26" height="19" rx="4" fill="url(#kbsG)"/><rect x="74" y="22" width="26" height="19" rx="4" fill="url(#kbsG)"/>
<rect x="106" y="18" width="10" height="38" rx="3" fill="url(#kbsG)"/>
<rect x="120" y="16" width="38" height="27" rx="7" fill="url(#kbsG)"/>
<circle cx="142" cy="29" r="6.5" fill="#fff"/><circle cx="143.4" cy="30" r="4" fill="#0ea5e9"/><circle cx="143.4" cy="30" r="2" fill="#0f172a"/><circle cx="144.6" cy="28.6" r="1.1" fill="#fff"/>
<path d="M130 38 q5 3 10 0" stroke="#e2e8f0" stroke-width="1.6" fill="none" stroke-linecap="round"/>
<rect x="6" y="45" width="156" height="5" fill="#ffc23d"/><rect x="0" y="44" width="8" height="5" rx="2" fill="#475569"/>
<rect x="150" y="53" width="9" height="6" rx="2" fill="#fef9c3" stroke="#e2e8f0"/>
</g><g class="kbw" data-c="40 66"><circle cx="40" cy="66" r="11.5" fill="#0f172a"/><circle cx="40" cy="66" r="10.2" fill="none" stroke="#334155" stroke-width="1.2" stroke-dasharray="2.2 2.2"/><circle cx="40" cy="66" r="6.4" fill="#cbd5e1"/><path d="M40 60.2V71.8M34.2 66H45.8M35.9 61.9l8.2 8.2M44.1 61.9l-8.2 8.2" stroke="#64748b" stroke-width="1.3" stroke-linecap="round"/><circle cx="40" cy="66" r="2.2" fill="#475569"/><circle cx="38" cy="63.6" r="1.1" fill="#fff" opacity=".7"/></g><g class="kbw" data-c="130 66"><circle cx="130" cy="66" r="11.5" fill="#0f172a"/><circle cx="130" cy="66" r="10.2" fill="none" stroke="#334155" stroke-width="1.2" stroke-dasharray="2.2 2.2"/><circle cx="130" cy="66" r="6.4" fill="#cbd5e1"/><path d="M130 60.2V71.8M124.2 66H135.8M125.9 61.9l8.2 8.2M134.1 61.9l-8.2 8.2" stroke="#64748b" stroke-width="1.3" stroke-linecap="round"/><circle cx="130" cy="66" r="2.2" fill="#475569"/><circle cx="128" cy="63.6" r="1.1" fill="#fff" opacity=".7"/></g></svg>`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  // מחוץ ל-body, כדי שהאוטובוס לא יזוז יחד עם הדף כשגוררים אותו
  const host = document.createElement('div'); host.className = 'kbb'; document.documentElement.appendChild(host);
  host.innerHTML = `<button class="kbb-fab" type="button" aria-label="בוחני, העוזר של הקו הבוחן" aria-expanded="false">${bochani('kbbF')}</button>
  <section class="kbb-panel" hidden aria-label="בוחני, העוזר של הקו הבוחן"><div class="kbb-h"><span style="width:30px;height:30px;display:inline-block;flex:none">${bochani('kbbH')}</span>בוחני <button class="kbb-ver" type="button" title="מה חדש בבוחני">בטא</button><button class="kbb-new" type="button" aria-label="שיחה חדשה" title="שיחה חדשה">↻ שיחה חדשה</button><button class="kbb-x" type="button" aria-label="סגירה">×</button></div>
  <div class="kbb-log" aria-live="polite"></div>
  <div class="kbb-att" hidden></div>
  <form class="kbb-f"><label class="kbb-clip" title="צירוף קובץ CSV או Excel" aria-label="צירוף קובץ CSV או Excel"><input type="file" accept=".csv,.xlsx" hidden><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></label><input id="kbb-q" autocomplete="off" placeholder="למשל: באילו אוטובוסים נוסע קו 794 ברכסים" aria-label="מה לחפש"><button>שלח</button></form></section>`;
  const fab = host.querySelector('.kbb-fab'), panel = host.querySelector('.kbb-panel'), log = host.querySelector('.kbb-log'), inp = host.querySelector('#kbb-q');

  // קובץ מצורף: נשלח עם כל שאלה עד שמסירים אותו (בוחני לא שומר אותו אחרי התשובה)
  let upFile = null;
  // "לא לשמור": בקשות ורעיונות לא נרשמים לצוות האתר (נשמר בדפדפן הזה בלבד)
  let noSave = false; try { noSave = localStorage.getItem('kbbNoSave') === '1'; } catch (e) {}
  // מגבלת השאלות: בפתיחה רק המספר; הבקשה לעזרה במימון מופיעה רק למי שהגיע למכסה
  function limitNote() { msg('אפשר לשאול את בוחני עד 10 שאלות ביום.'); }
  function limitReached() {
    const d = document.createElement('div'); d.className = 'kbb-m b';
    d.append('זהו לשאלות של היום. אפשר להמשיך מחר, או לחפש ישירות בכלים. הקו הבוחן הוא פרויקט התנדבותי, ומי שרוצה לעזור במימון כדי שבוחני יענה ליותר אנשים מוזמן לכתוב ל-');
    const a = document.createElement('a'); a.href = 'mailto:shlomihartman@gmail.com'; a.textContent = 'shlomihartman@gmail.com'; a.dir = 'ltr';
    d.append(a); log.appendChild(d); log.scrollTop = 1e9;
  }
  // הניהול יכול להחליף מודל גם כשהשיחה כבר פתוחה.
  const modelNames = {
    'gpt-6.2-sol': 'GPT-6.2 Sol', 'gpt-6.1-terra': 'GPT-6.1 Terra', 'gpt-6-luna': 'GPT-6 Luna',
    'claude-opus-5-5': 'Claude Opus 5.5'
  };
  let modelRequest = 0;
  function showProcessor(model) {
    const el = log.querySelector('.kbb-processor');
    if (!el) return;
    const provider = /^gpt-/.test(model) ? 'OpenAI' : /^claude-/.test(model) ? 'Anthropic' : '';
    el.textContent = provider
      ? 'עיבוד שאלות בעזרת ⁦' + (modelNames[model] || model) + '⁩ של ⁦' + provider + '⁩.'
      : 'שאלות עשויות להישלח לעיבוד ב־OpenAI או ב־Anthropic לפי המודל הפעיל.';
  }
  async function refreshProcessor() {
    if (panel.hidden || document.hidden) return;
    const id = ++modelRequest;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 6000);
    try {
      const url = AI_URL.replace(/\/?$/, '/health');
      const res = await fetch(url, { cache: 'no-store', signal: ctl.signal });
      const status = res.ok ? await res.json() : {};
      if (id === modelRequest) showProcessor(status.model);
    } catch (_) {
      if (id === modelRequest) showProcessor(null);
    } finally { clearTimeout(timer); }
  }
  document.addEventListener('visibilitychange', refreshProcessor);
  let processorTimer;
  function privacyNote(top) {
    const d = document.createElement('div'); d.className = 'kbb-priv';
    const t = document.createElement('span');
    t.textContent = 'כשמשהו חסר באתר, כששאלה נשארת בלי תשובה, כשמציעים רעיון או כשמתברר שטעיתי, אני רושם ליוצר האתר את השאלה בקצרה, בלי פרטים מזהים. כשמסמנים 👍 או 👎 מתחת לתשובה, השאלה והתשובה נשלחות אליו.';
    const l = document.createElement('label'); const c = document.createElement('input'); c.type = 'checkbox'; c.checked = noSave;
    c.onchange = () => { noSave = c.checked; try { localStorage.setItem('kbbNoSave', noSave ? '1' : '0'); } catch (e) {} };
    l.appendChild(c); l.appendChild(document.createTextNode(' לא לשמור את הבקשות, הרעיונות והתיקונים שלי'));
    const processor = document.createElement('span');
    processor.className = 'kbb-processor';
    t.append(' ', processor);
    d.appendChild(t); d.appendChild(l); if (top) log.prepend(d); else log.appendChild(d);
    showProcessor(null);
  }
  const att = host.querySelector('.kbb-att'), fileIn = host.querySelector('.kbb-clip input');
  function showAtt() {
    att.hidden = !upFile; att.textContent = '';
    if (!upFile) return;
    const n = document.createElement('span'); n.textContent = 'מצורף: ' + upFile.name; att.appendChild(n);
    const x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'הסרת הקובץ');
    x.onclick = () => { upFile = null; showAtt(); }; att.appendChild(x);
  }
  fileIn.onchange = () => {
    const f = fileIn.files[0]; fileIn.value = '';
    if (!f) return;
    if (!/\.(csv|xlsx)$/i.test(f.name)) { msg('אפשר לצרף רק קובץ CSV או Excel (xlsx).'); return; }
    if (f.size > 1e6) { msg('הקובץ גדול מ-1MB. נסו קובץ קטן יותר, עד 5,000 שורות.'); return; }
    const rd = new FileReader();
    rd.onload = () => { upFile = { name: f.name, b64: String(rd.result).split(',')[1] || '' }; showAtt(); inp.placeholder = 'מה לעשות עם הקובץ? למשל: תשלים דגם ושנה לכל רכב'; inp.focus(); };
    rd.onerror = () => msg('לא הצלחתי לקרוא את הקובץ.');
    rd.readAsDataURL(f);
  };
  function download(file) {
    try {
      const bin = atob(file.b64), u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const a = document.createElement('a'); a.className = 'kbb-dl';
      a.href = URL.createObjectURL(new Blob([u8], { type: 'text/csv;charset=utf-8' }));
      a.download = file.name; a.textContent = 'להורדת ' + file.name;
      return a;
    } catch (e) { return null; }
  }

  function msg(t, who = 'b') { const d = document.createElement('div'); d.className = 'kbb-m ' + who; d.textContent = t; log.appendChild(d); log.scrollTop = 1e9; return d; }
  // שאלות מוכנות: לחיצה כותבת את השאלה בתיבה, והסמן עומד במקום שצריך להשלים
  const READY = ['מה עושה רכב מספר …', 'באילו אוטובוסים נוסע קו …', 'האם קו … מגיע בזמן', 'כמה אוטובוסים יש ל…'];
  function readyChips() {
    const d = document.createElement('div'); d.className = 'kbb-chips';
    const t = document.createElement('div'); t.className = 'kbb-ready-t'; t.textContent = 'לוחצים על שאלה, משלימים ושולחים:'; d.appendChild(t);
    const prompts = /\/bus\//.test(location.pathname) ? ['איפה רואים תיקופים לפי יציאה בקו …', 'איפה רואים נסיעות קבלן בקו …', 'איפה רואים שינויים עתידיים בקו …', READY[2]] : READY;
    for (const c of prompts) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'kbb-chip kbb-tpl'; b.textContent = c;
      b.onclick = () => { const at = c.indexOf('…'); inp.value = c.replace('…', c[at + 1] === ' ' || at === c.length - 1 ? '' : ' '); inp.focus(); inp.setSelectionRange(at, at); };
      d.appendChild(b);
    }
    log.appendChild(d); log.scrollTop = 1e9;
  }
  function open(on) { panel.hidden = !on;
    clearInterval(processorTimer);
    if (on) processorTimer = setInterval(refreshProcessor, 60000);
    fab.setAttribute('aria-expanded', on); if (on) { if (!log.children.length) { msg('היי, אני בוחני. אני עוזר לחקור את התחבורה הציבורית בעזרת הכלים של הקו הבוחן: צי רכבים, קווים, אמינות, עומסים ומחירים. שאלו שאלה, ואחפש את התשובה במאגרים. אני עדיין בבטא ויכול לטעות, אז כדאי לבדוק מספרים חשובים בכלי עצמו.'); limitNote(); readyChips(); privacyNote(); } refreshProcessor(); inp.focus(); } }
  fab.onclick = () => open(panel.hidden);
  // בטלפון האוטובוס מסתיר תוכן: נעלם כשגוללים למטה, וחוזר כשגוללים למעלה או מגיעים לסוף הדף
  let lastY = scrollY;
  addEventListener('scroll', () => {
    const y = scrollY, end = y + innerHeight >= document.documentElement.scrollHeight - 40;
    if (!matchMedia('(max-width:760px)').matches || !panel.hidden) { fab.classList.remove('kbb-away'); lastY = y; return; }
    if (Math.abs(y - lastY) < 8) return;
    fab.classList.toggle('kbb-away', y > lastY && y > 80 && !end); lastY = y;
  }, { passive: true });
  // מספר הגרסה של בוחני (versions.json, דרך version.js): "בטא 0.4", ולחיצה פותחת את מה שהשתנה
  const verBtn = host.querySelector('.kbb-ver');
  const showVer = () => { const v = window.kbVersion && window.kbVersion.current('bochani'); if (v) verBtn.textContent = 'בטא ' + v; };
  showVer(); setTimeout(showVer, 1500); fab.addEventListener('click', showVer);
  verBtn.onclick = () => { if (window.kbVersion) window.kbVersion.open('bochani'); };
  host.querySelector('.kbb-x').onclick = () => open(false);
  // שיחה חדשה: בוחני שוכח את מה שנשאל עד עכשיו, והחלון מתחיל מההתחלה
  host.querySelector('.kbb-new').onclick = () => {
    hist = []; upFile = null; showAtt();
    try { ['kbbHist', 'kbbLog', 'kbbUi'].forEach(k => sessionStorage.removeItem(k)); } catch (e) {}
    log.textContent = ''; open(true); inp.focus();
  };
  host.querySelector('form').onsubmit = e => { e.preventDefault(); const q = inp.value.trim(); if (q) { inp.value = ''; ask(q); } };

  // [מילים](נתיב) מהשרת: קישור לדף באתר בלבד (נתיב יחסי, בלי כתובת חיצונית). השאר טקסט רגיל
  function rich(p, text) {
    const re = /\[([^\[\]\n]{1,120})\]\(([^()\s\x00-\x1f\x85]{1,900})\)/g; let i = 0, m;
    while ((m = re.exec(text))) {
      p.appendChild(document.createTextNode(text.slice(i, m.index))); i = re.lastIndex;
      const path = modernPath(m[2]), label = m[1];
      let okp = !/^[a-z][\w+.-]*:|^[\/\\]/i.test(path);
      try { okp = okp && new URL(ROOT + path, location.href).origin === new URL(ROOT, location.href).origin; } catch (e) { okp = false; }
      if (!okp) { p.appendChild(document.createTextNode(label)); continue; }
      const l = document.createElement('a'); l.className = 'kbb-in'; l.href = ROOT + path; l.textContent = label;
      l.onclick = e => { e.preventDefault(); tow(path, label); };
      p.appendChild(l);
    }
    p.appendChild(document.createTextNode(text.slice(i)));
  }
  function card(a, restoring) {
    const d = document.createElement('div'); d.className = 'kbb-m b kbb-card';
    d._card = Object.assign({}, a, { file: null, hadFile: !!(a.file || a.hadFile) });   // נשמר בין הדפים בלי הקובץ (הוא יכול להיות גדול)
    const blocks = a.blocks || [a];
    for (const b of blocks) {
      if (b.title) { const h = document.createElement('b'); h.textContent = b.title; d.appendChild(h); }
      if (b.text) { const p = document.createElement('p'); rich(p, b.text); d.appendChild(p); }
      if (b.rows && b.rows.length) {
        const w = document.createElement('div'); w.className = 'kbb-tw'; const t = document.createElement('table');
        const isN = c => /^[\d,.%—]+$/.test(String(c));
        const tr0 = t.insertRow(); b.head.forEach((h, i) => { const th = document.createElement('th'); th.textContent = h; if (isN(b.rows[0][i])) th.className = 'n'; tr0.appendChild(th); });
        for (const r of b.rows) { const tr = t.insertRow(); for (const c of r) { const td = tr.insertCell(); td.textContent = c; if (isN(c)) td.className = 'n'; } }
        w.appendChild(t); d.appendChild(w);
      }
    }
    if (a.more) { const p = document.createElement('p'); p.textContent = a.more; d.appendChild(p); }
    if (a.file) { const dl = download(a.file); if (dl) d.appendChild(dl); }
    else if (a.hadFile) { const p = document.createElement('small'); p.textContent = 'הקובץ היה להורדה בדף הקודם. אפשר לבקש אותו שוב.'; d.appendChild(p); }
    if (a.steps && a.steps.length) {
      // "איך הגעתי לזה": השלבים לפי הסדר. כל שלב פותח את הדף שלו, והצ'אט נשאר פתוח עם השלבים
      const h = document.createElement('b'); h.className = 'kbb-st-h'; h.textContent = 'איך הגעתי לזה, שלב אחרי שלב'; d.appendChild(h);
      const ol = document.createElement('ol'); ol.className = 'kbb-steps';
      a.steps.forEach((st, i) => {
        const li = document.createElement('li'); const p = document.createElement('p'); p.textContent = st.explain; li.appendChild(p);
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'kbb-go';
        btn.textContent = (i ? 'לשלב ' + (i + 1) : 'להתחיל כאן') + ' ←';
        btn.onclick = () => tow(st.path, 'שלב ' + (i + 1)); li.appendChild(btn); ol.appendChild(li);
      });
      d.appendChild(ol);
    }
    if (a.src) { const p = document.createElement('small'); p.textContent = 'מקור: ' + a.src; d.appendChild(p); }
    if (a.ui && a.ui.length) for (const t of a.ui) {
      // "להראות לך": בוחני נוסע אל הכפתור או ההגדרה בדף, מסמן אותו, ולוחץ עליו כשזה מה שעוזר
      if (!t || typeof t.sel !== 'string' || typeof t.path !== 'string') continue;
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'kbb-go kbb-ui';
      btn.textContent = (t.action === 'click' ? 'ללחוץ בשבילך: ' : 'להראות לך: ') + (t.label || '') + ' ←';
      btn.onclick = () => point(t); d.appendChild(btn);
    }
    for (const [go, label] of [[a.go, a.goLabel], [a.go2, a.go2Label]]) if (go) {
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'kbb-go'; btn.textContent = label + ' ←';
      btn.onclick = () => tow(go, label); d.appendChild(btn);
    }
    if (a.follow && a.follow.length && !a.followUsed) {
      // שאלות המשך שבוחני מציע: לחיצה שולחת אותן כשאלה חדשה
      const c = document.createElement('div'); c.className = 'kbb-chips kbb-follow';
      for (const q of a.follow) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'kbb-chip'; b.textContent = q;
        b.onclick = () => ask(q);
        c.appendChild(b);
      }
      d.appendChild(c);
    }
    if (a.ai && a.text) feedback(d, a, !restoring);
    log.appendChild(d); log.scrollTop = 1e9; if (!restoring) save();
  }

  // 👍 / 👎 מתחת לכל תשובה של ה-AI. 👎 שולח ליוצר האתר את השאלה והתשובה (ואם ביקשו לא לשמור: רק שהייתה בעיה)
  function feedback(d, a, vote) {
    const f = document.createElement('div'); f.className = 'kbb-fb';
    // העתקת התשובה (שלמה 30.12): הטקסט והמקור, כדי להדביק במייל או בהודעה
    const cp = document.createElement('button'); cp.type = 'button'; cp.textContent = 'העתקה'; cp.setAttribute('aria-label', 'העתקת התשובה');
    cp.onclick = async () => {
      const txt = a.text + (a.src ? '\n\nמקור: ' + a.src : '');
      let ok = false;
      try { await navigator.clipboard.writeText(txt); ok = true; } catch (e) {
        const t = document.createElement('textarea'); t.value = txt; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
        document.body.appendChild(t); t.select();
        try { ok = document.execCommand('copy'); } catch (e2) {}
        t.remove();
      }
      cp.textContent = ok ? 'הועתק ✓' : 'לא הצלחתי להעתיק';
      setTimeout(() => { cp.textContent = 'העתקה'; }, 2000);
    };
    f.appendChild(cp);
    if (!vote) { d.appendChild(f); return; }
    const v = document.createElement('span'); v.className = 'kbb-vote';
    const send = (vote, note) => {
      v.textContent = vote === 'up' ? 'תודה!' : 'תודה, העברתי ליוצר האתר.';
      fetch(AI_URL.replace(/\/?$/, '/feedback'), { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(noSave ? { vote, no_save: true } : { vote, q: (a.q || '').slice(0, 2000), a: (a.text || '').slice(0, 4000), note: (note || '').slice(0, 1000) }) }).catch(() => {});
    };
    const up = document.createElement('button'); up.type = 'button'; up.textContent = '👍'; up.setAttribute('aria-label', 'התשובה עזרה');
    const dn = document.createElement('button'); dn.type = 'button'; dn.textContent = '👎'; dn.setAttribute('aria-label', 'התשובה לא טובה');
    up.onclick = () => send('up');
    dn.onclick = () => {
      v.textContent = '';
      const i = document.createElement('input'); i.type = 'text'; i.maxLength = 300; i.placeholder = 'מה לא היה טוב? (לא חובה)';
      const b = document.createElement('button'); b.type = 'button'; b.textContent = 'שליחה';
      b.onclick = () => send('down', i.value.trim()); i.onkeydown = e => { if (e.key === 'Enter') b.click(); };
      v.append(i, b); i.focus();
    };
    v.append(up, dn); f.appendChild(v); d.appendChild(f);
  }

  async function askAI(q, onStep) {
    remember('user', q);
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 90000);
    const rid = Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2, '0')).join('');
    let polling = true;
    (async () => {   // מה בוחני עושה עכשיו, כל שתי שניות
      while (polling) {
        await new Promise(res => setTimeout(res, 2000));
        if (!polling) break;
        try { const p = await (await fetch(AI_URL.replace(/\/?$/, '/progress') + '?rid=' + rid)).json(); if (polling && p.step && onStep) onStep(p.step); } catch (e) {}
      }
    })();
    try {
      const r = await fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ messages: hist, rid, page: (location.pathname + location.search + location.hash).slice(0, 300), title: (document.title || '').slice(0, 120) }, upFile ? { file: upFile } : {}, noSave ? { no_save: true } : {})), signal: ctl.signal });
      if (r.status === 503) {
        const j = await r.json().catch(() => ({}));
        hist.pop();
        if (j.error === 'maintenance' && j.answer) { return { maint: j.answer }; }   // בוחני בבדיקה: הודעה אחת יחד עם התשובה הקבועה
        aiOff = true; return null;
      }
      if (r.status === 429) {
        const j = await r.json().catch(() => ({}));
        hist.pop();
        if (j.error === 'minute' || j.error === 'hour') { msg(j.answer || 'הרבה שאלות בבת אחת. חכו דקה ונסו שוב.'); return { skip: true }; }   // רק לחכות דקה: לא מכבים את ה-AI
        aiOff = true; if (j.error === 'limit') limitReached(); else msg(j.answer || 'הגענו למספר השאלות ל-AI להיום. אמשיך לענות עם התשובות הקבועות.'); return null;
      }
      const j = await r.json().catch(() => ({}));
      if (!r.ok && !j.answer) { hist.pop(); return null; }
      if (r.ok && j.model) { ++modelRequest; showProcessor(j.model); }
      if (r.ok) remember('assistant', j.answer);
      const links = j.links || [];
      return { q, text: j.answer, found: j.found, ai: true, file: j.file || null, steps: j.steps || null, go: links[0] && links[0].path, goLabel: links[0] && links[0].label, go2: links[1] && links[1].path, go2Label: links[1] && links[1].label, ui: Array.isArray(j.ui) ? j.ui.slice(0, 2) : null, follow: Array.isArray(j.follow) ? j.follow.filter(x => typeof x === 'string').slice(0, 3) : null };
    } catch (e) { hist.pop(); return null; } finally { polling = false; clearTimeout(t); }
  }

  // מצא תשובה: נורה וחיוך
  let thinking = 0;   // כמה שאלות מחכות לתשובה עכשיו
  const morph = cls => host.querySelectorAll(cls).forEach(a => { if (RM()) a.parentNode.setAttribute('d', a.getAttribute('to')); else if (a.beginElement) a.beginElement(); });
  function happyFace() {
    clearTimeout(happyFace.t); unsad(); host.classList.add('kbb-yay');
    happyFace.t = setTimeout(() => host.classList.remove('kbb-yay'), 2000);
  }
  // עוצרים את גלגול העיניים מהמקום שבו הן נמצאות, בלי קפיצה
  function stopRoll() {
    const pu = [...host.querySelectorAll('.kbb-pu')];
    const at = pu.map(e => getComputedStyle(e).transform);
    pu.forEach((e, i) => { e.style.transition = 'none'; e.style.transform = at[i] === 'none' ? '' : at[i]; });
    host.classList.remove('kbb-think');
    void host.offsetWidth;
    requestAnimationFrame(() => pu.forEach(e => { e.style.transition = ''; e.style.transform = ''; }));
  }
  function sadFace() {   // לא מצא: מסתכל למטה, פה עקום קטן
    clearTimeout(happyFace.t); host.classList.remove('kbb-yay'); host.classList.add('kbb-oops');
    morph('.kbb-toSad'); sadFace.on = true;   // החיוך מתעקם לגל
    happyFace.t = setTimeout(unsad, 2400);
  }
  function unsad() {
    host.classList.remove('kbb-oops');
    if (sadFace.on) { sadFace.on = false; morph('.kbb-toSmile'); }
  }
  async function ask(q) {
    // שאלה חדשה: כפתורי ההמשך של התשובות הקודמות כבר לא שייכים לשיחה
    log.querySelectorAll('.kbb-follow').forEach(c => { const d = c.closest('.kbb-card'); if (d && d._card) d._card.followUsed = true; c.remove(); });
    msg(q, 'u');
    const direct = !upFile && directKnowledge(q);
    if (direct) { remember('user', q); remember('assistant', direct.text+' ['+direct.goLabel+']('+direct.go+')'); card(direct); return; }
    const wait = msg('מחפש…');
    // מספר רכב: תשובה מיידית מצי הרכבים, בלי AI
    if (/^(?:מה עושה |מה עם |מה )?(?:רכב|אוטובוס)\s*(?:מספר\s*)?\d[\d-]{5,10}\d\s*\??$/.test(q.trim())) {
      let a = null;
      try { a = await answer(q); } catch (e) { a = null; }
      if (a && a.text && !a.pointer) { wait.remove(); remember('user', q); remember('assistant', a.text); card(a); return; }
    }
    let note = '';
    if (!aiOff) {
      try { clearTimeout(happyFace.t); unsad(); host.classList.remove('kbb-yay'); host.classList.add('kbb-think'); thinking++; } catch (e) {}   // העיניים מתגלגלות בזמן החיפוש
      const r = await askAI(q, s => { wait.textContent = s + '…'; }).finally(() => { if (--thinking <= 0) { thinking = 0; try { stopRoll(); } catch (e) { host.classList.remove('kbb-think'); } } });
      if (r && r.text && !thinking) setTimeout(() => { try { if (r.found === 'no') sadFace(); else if (r.found === 'yes') happyFace(); } catch (e) {} });   // אחרי שהתשובה מוצגת. חלקית: בלי פרצוף
      if (r && r.skip) { wait.remove(); return; } if (r && r.maint) note = r.maint; else if (r) { wait.remove(); card(r); return; } }
    if (upFile) { wait.textContent = note || 'כרגע אני לא מחובר ל-AI, ולכן לא יכול לעבוד עם קבצים. אפשר לשאול אותי בלי קובץ.'; return; }
    let a = null;
    try { a = await answer(q); } catch (e) { wait.textContent = 'לא הצלחתי לטעון את הנתונים. נסו שוב בעוד רגע.'; return; }
    wait.remove();
    if (note) {
      if (a && a.pointer) { a.text = note + ' בינתיים התשובה נמצאת בכלי: ' + a.pointer + '.'; card(a); return; }
      msg(note);
      if (!a) return;
    }
    if (!a) { msg('לא הבנתי עד הסוף. נסו לכתוב אחרת, או בחרו:'); readyChips(); return; }
    card(a);
  }

  // ---------- האנימציה ----------
  const car = document.createElement('div'); car.className = 'kbb-car'; car.innerHTML = SIDE;
  // יד קטנה עם כפפה, מצביעה שמאלה
  const HAND = `<svg viewBox="0 0 30 22" width="30" height="22" aria-hidden="true"><rect x="21" y="5" width="8" height="12" rx="2.5" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.4"/><rect x="9" y="3.5" width="14" height="15" rx="6" fill="#fff" stroke="#0f172a" stroke-width="1.4"/><rect x="1" y="7.5" width="13" height="5.4" rx="2.7" fill="#fff" stroke="#0f172a" stroke-width="1.4"/><path d="M13 3.8 q-1-3 2.5-3 q2.4 .3 2 3" fill="#fff" stroke="#0f172a" stroke-width="1.4"/><path d="M12.5 13.5h6M12.5 16h5" stroke="#cbd5e1" stroke-width="1" stroke-linecap="round"/></svg>`;
  const arm = document.createElement('div'); arm.className = 'kbb-arm'; arm.innerHTML = '<i></i><b></b>' + HAND;
  // הזרוע: מ-(x0,y0) אל (x1,y1), נפתחת לפי p
  function armTo(x0, y0, x1, y1, p) { const L = Math.hypot(x1 - x0, y1 - y0) * p, a = Math.atan2(y1 - y0, x1 - x0); arm.style.transform = `translate(${x0}px,${y0}px) rotate(${a}rad)`; arm.querySelector('i').style.width = Math.max(0, L - 30) + 'px'; arm.querySelector('svg').style.left = (L - 40) + 'px'; arm.querySelector('svg').style.opacity = p > .05 ? 1 : 0; }
  function ripple(x, y) { const r = document.createElement('div'); r.className = 'kbb-rip'; r.style.left = x + 'px'; r.style.top = y + 'px'; host.appendChild(r); setTimeout(() => r.remove(), 700); }
  let lx = null, ly = 0, rot = 0, dist = 0, tilt = 0;
  const pos = (el, x, y, flip, sq = 1) => {
    const sx = typeof flip === 'number' ? flip : (flip ? -1 : 1);
    el.style.transform = `translate(${x}px,${y}px)` + (el === car && tilt ? ` rotate(${tilt.toFixed(2)}deg)` : '') + ` scale(${(sx * (2 - sq)).toFixed(3)},${sq})`;
    if (el !== car) return;
    if (lx !== null) { const d = Math.hypot(x - lx, y - ly); rot += d / 9.5 * 57.3; dist += d; }
    lx = x; ly = y;
    car.querySelectorAll('.kbw').forEach(g => g.setAttribute('transform', `rotate(${rot % 360} ${g.dataset.c})`));
    const bd = car.querySelector('.kbb-bd'); if (bd) bd.setAttribute('transform', `translate(0 ${(Math.sin(dist / 7) * .9).toFixed(2)})`);
  };
  function anim(dur, f) { return new Promise(r => { const t0 = performance.now(); const k = t => { const p = Math.min(1, (t - t0) / dur); f(p < .5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2); p < 1 ? requestAnimationFrame(k) : r(); }; requestAnimationFrame(k); }); }

  const body = () => document.body;
  const off = x => { body().style.transform = x ? `translateX(${x}px)` : ''; };
  const BW = 140;
  // נסיעה בין שתי נקודות, עם הפנים לכיוון הנסיעה (פונה במקום אם צריך)
  let face = 1;
  async function turn(to) { if (to === face) return; const [x, y] = cur; await anim(240, p => pos(car, x, y, face + (to - face) * p || .01)); face = to; pos(car, x, y, face); }
  let cur = [0, 0];
  // נוסע בקו ישר; בעלייה או בירידה הוא נוטה לפי השיפוע, כמו על רמפה
  async function drive(x, y, ms) {
    const [x0, y0] = cur, dx = x - x0, dy = y - y0;
    if (Math.abs(dx) > 4) await turn(dx < 0 ? -1 : 1);
    const th = Math.abs(dx) > 4 ? -face * Math.atan2(-dy, Math.abs(dx)) * 57.3 : 0;
    await anim(ms || Math.max(250, Math.hypot(dx, dy) * 1.1), p => { const e = Math.min(1, p / .18, (1 - p) / .18); tilt = th * e; pos(car, x0 + dx * p, y0 + dy * p, face); });
    tilt = 0; cur = [x, y]; pos(car, x, y, face);
  }
  // עלייה מהכביש אל נקודה, ברמפה של עד 40 מעלות, מהצד שממנו הגיע
  function rampX(bx, by, road, from) { const h = road - by; const run = Math.max(h / Math.tan(40 / 57.3), 30); return Math.max(4, Math.min(innerWidth - BW - 4, bx + (from > bx ? run : -run))); }

  async function tow(go, say) {
    go = modernPath(go);
    const u = new URL(ROOT + go, location.href);
    if (!/^https?:$/.test(u.protocol)) return;
    if (u.origin !== location.origin) { window.open(u.href, '_blank', 'noopener'); return; }   // דף בדיקה מחוץ לאתר: הדף נפתח בלשונית חדשה והצ'אט נשאר
    const same = u.pathname === location.pathname && u.search === location.search;
    const leave = () => { save();
      if (same && go.startsWith('bus/')) {
        open(false);
        if (u.hash !== location.hash) goTo(u);
        return;
      }
      if (same) { const el = u.hash && document.getElementById(decodeURIComponent(u.hash.slice(1))); if (el) el.scrollIntoView({ behavior: RM() ? 'auto' : 'smooth' }); if (u.hash && u.hash !== location.hash) { goTo(u); return; } open(true); } else location.href = u.href; };
    let link = null;
    try { link = [...document.querySelectorAll('a[href]')].find(a => { if (host.contains(a)) return false; const h = a.getAttribute('href'); return h === go || h === ROOT + go || (go && a.href === u.href); }); } catch (e) {}
    if (RM() || !link) { leave(); return; }
    if (busy) return; busy = true;
    try { await reach(link, true); } finally { busy = false; }
    leave();
  }
  // נוסע אל אלמנט בדף, היד יוצאת מהחזית ומצביעה עליו (press — גם לוחצת), וחוזר לפינה
  // סוף הנסיעה (גם אחרי תקלה באמצע): האוטובוס והיד יורדים מהמסך והכפתור חוזר
  function done() { arm.remove(); arm.classList.remove('press'); car.remove(); fab.style.visibility = ''; tilt = 0; }
  async function reach(link, press) {
    try { await reachGo(link, press); } catch (e) { } finally { done(); }
  }
  async function reachGo(link, press) {
    open(false);
    link.scrollIntoView({ block: 'center', behavior: 'instant' });
    const W = innerWidth, H = innerHeight, BH = 70, FX = BW * 158 / 170, FY = BH * 34 / 84, GAP = 56;
    const fr = fab.getBoundingClientRect(), road = H - BH - 12;
    const r = link.getBoundingClientRect(), ty = r.top + r.height * .5;
    // חונה ליד הקישור, בצד שבו יש מקום, החזית אליו. אלמנט רחב שאין לידו מקום (כרטיס, שורה בטבלה):
    // חונה מתחתיו או מעליו, בקצה המסך, והיד יוצאת מהחזית קדימה אל תוך האלמנט — אף פעם לא מאחורי האוטובוס
    const roomL = r.left - GAP - FX, roomR = W - r.right - GAP - FX;
    let left, bx, by, px, py = ty;
    if (roomL > 8 || roomR > 8) {
      left = roomL >= roomR;
      bx = left ? roomL : r.right + GAP - (BW - FX);
      by = Math.max(10, Math.min(road, ty - FY));
      px = left ? r.left + Math.min(26, r.width / 3) : r.right - Math.min(26, r.width / 3);
    } else {
      left = r.left + r.width / 2 >= W / 2;
      bx = left ? 4 : W - BW - 4;
      const fx = left ? bx + FX : bx + (BW - FX);
      const below = r.bottom + 10 + BH <= road + BH;
      by = below ? Math.min(road, r.bottom + 10) : Math.max(10, r.top - BH - 10);
      px = Math.max(r.left + 6, Math.min(r.right - 6, fx + (left ? 1 : -1) * GAP));
      py = Math.max(8, Math.min(H - 8, below ? r.bottom - Math.min(10, r.height / 3) : r.top + Math.min(10, r.height / 3)));
    }
    const want = left ? 1 : -1;
    host.append(car); fab.style.visibility = 'hidden'; lx = null;
    cur = [fr.left - (BW - 64) / 2, fr.top]; face = -1; pos(car, cur[0], cur[1], face);
    // 1. יורד לכביש בתחתית, נוסע עד מתחת לקישור, ועולה אליו
    await drive(cur[0], road, 220);
    const rx = rampX(bx, by, road, cur[0]);
    await drive(rx, road);
    await drive(bx, by);
    await turn(want);
    // 2. היד יוצאת מהחזית ולוחצת
    const ax = want > 0 ? bx + FX : bx + (BW - FX), ay = by + FY;
    host.appendChild(arm);
    if ((px - ax) * want < 14) px = ax + want * 14;     // היד תמיד קדימה, מהחזית
    await anim(340, p => armTo(ax, ay, px, py, p));
    const st0 = [link.style.transition, link.style.transform];
    if (press) { arm.classList.add('press'); ripple(px, py); link.style.transition = 'transform .12s'; link.style.transform = 'scale(.94)'; }
    await anim(press ? 200 : 650, () => {}); arm.classList.remove('press'); [link.style.transition, link.style.transform] = st0;
    await anim(260, p => armTo(ax, ay, px, py, 1 - p)); arm.remove();
    // 3. חוזר לכביש ולפינה
    const home = fr.left - (BW - 64) / 2;
    await drive(rampX(bx, by, road, home), road);
    await drive(home, road);
    await drive(fr.left - (BW - 64) / 2, fr.top, 220);
  }

  // מעבר לכתובת אחרת באותו דף. דפים שקוראים את הכתובת רק בטעינה צריכים טעינה מחדש — אבל רק כשההבדל הוא אחרי ה-#:
  // הקו בזמן מוסיף "?" לכתובת, ואז location.href מתחיל ניווט, ו-reload מיד אחריו היה טוען שוב את הקו הקודם
  function goTo(u) {
    if (u.href.split('#')[0] === location.href.split('#')[0]) { location.hash = u.hash; location.reload(); }
    else location.href = u.href;
  }
  // ---------- להראות דברים בדף (ui מבוחני: {path, sel, action, label}) ----------
  const samePage = u => u.pathname === location.pathname && u.search === location.search;
  let busy = false;
  const handOff = t => { try { sessionStorage.setItem('kbbUi', JSON.stringify(Object.assign({}, t, { ts: Date.now() }))); } catch (e) {} };
  async function point(t) {
    if (busy) return;
    if (t.path.startsWith('bus/#') && !t.path.startsWith('bus/#v1/')) {
      const updated = modernPath(t.path);
      if (updated !== t.path) { tow(updated,t.label); return; }
    }
    const u = new URL(ROOT + t.path, location.href);
    if (u.origin !== location.origin || !/^https?:$/.test(u.protocol)) return;   // רק דפים של האתר
    if (!samePage(u)) { handOff(t); tow(t.path, t.label); return; }   // דף אחר: עוברים אליו, והסימון קורה שם אחרי הטעינה
    // אותו דף עם כתובת אחרת (גם דף הבית, שהכתובת שלו בלי #): יש דפים שקוראים את הכתובת רק בטעינה — טוענים מחדש
    if (u.hash !== location.hash && !(u.hash === '' && location.hash === '#')) { handOff(t); save(); goTo(u); return; }
    pointHere(t);
  }
  const shown = el => !!el && el.isConnected && el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0;
  // פותח את ה-<details> הסגורים שמעל האלמנט (לא את זה של ה-summary עצמו: לחיצה עליו תפתח אותו)
  function unfold(el) {
    let p = el.tagName === 'SUMMARY' ? el.parentElement && el.parentElement.parentElement : el.parentElement;
    for (; p; p = p.parentElement) if (p.tagName === 'DETAILS' && !p.open) p.open = true;
  }
  const find = sel => { try { return document.querySelector(sel); } catch (e) { return null; } };
  async function pointHere(t) {
    if (busy) return; busy = true;
    const wait = msg('מחפש בדף…'); wait.classList.add('kbb-tmp');
    try {
      let el = null;
      for (let i = 0; i < 50; i++) {   // הדף יכול להיטען לאט: מחכים עד 10 שניות שהאלמנט יופיע ויהיה גלוי
        el = find(t.sel);
        if (el) unfold(el);
        if (shown(el)) break;
        // כותרת של חלונית שבמסך רחב כבר פתוחה ונסתרת: מסמנים את החלונית עצמה
        if (el && el.tagName === 'SUMMARY' && el.parentElement && el.parentElement.open && shown(el.parentElement)) { el = el.parentElement; t = Object.assign({}, t, { action: 'highlight' }); break; }
        el = null; await anim(200, () => {});
      }
      wait.remove();
      if (!el) { open(true); msg('לא מצאתי בדף את "' + (t.label || '') + '". אולי צריך קודם לבחור בדף קו, תחנה או עיר.'); return; }
      // לחיצה רק על מה שבטוח: לא בתוך טופס, לא כפתור שליחה, לא בצ'אט עצמו
      let click = t.action === 'click' && !el.closest('form, .kbb, #kbb') && !(el.matches && el.matches('[type=submit], input[type=file]'));
      if (click && el.tagName === 'SUMMARY' && el.parentElement && el.parentElement.open) click = false;   // כבר פתוח
      if (!RM()) await reach(el, click); else el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const el2 = find(t.sel); if (el2 && el2 !== el && shown(el2)) el = el2;   // דף שמצייר מחדש (React): האלמנט העדכני
      if (!shown(el)) { open(true); msg('האלמנט "' + (t.label || '') + '" השתנה בדף בזמן שהגעתי אליו. נסו שוב.'); return; }
      let opened = true;
      if (click) {
        // לוחצים על החלק הלחיץ באמת (קישור, כפתור, לשונית) — גם כשהסימון הוא על העטיפה שלו
        const CL = 'a[href],button,summary,[role=button],[role=tab],label,select,[onclick]';
        const tgt = el.tagName === 'DETAILS' ? el : (el.matches && el.matches(CL)) ? el : (el.closest && el.closest(CL)) || (el.querySelector && el.querySelector(CL)) || el;
        // שינוי של class על הכפתור עצמו או על מה שמעליו נחשב (כפתור הפעלה שנצבע), לא רק תוכן חדש
        let changed = 0; const mo = new MutationObserver(ms => { for (const m of ms) if (!host.contains(m.target) && (m.type === 'childList' || /^(open|hidden|aria-expanded|aria-selected|aria-pressed|aria-hidden)$/.test(m.attributeName || '') || (m.attributeName === 'class' && m.target.contains && m.target.contains(tgt)))) changed++; }); const href0 = location.href;
        try { mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }); } catch (e) {}
        try { if (tgt.tagName === 'DETAILS') tgt.open = true; else if (!(tgt.tagName === 'SUMMARY' && tgt.parentElement && tgt.parentElement.open)) tgt.click(); } catch (e) {}
        await anim(1500, () => {}); mo.disconnect();
        opened = changed > 0 || location.href !== href0;
      }
      requestAnimationFrame(() => requestAnimationFrame(() => mark(el, t.label)));
      const say = !click ? 'זה כאן: "' + (t.label || '') + '".' : opened ? 'לחצתי על "' + (t.label || '') + '".' : 'לחצתי על "' + (t.label || '') + '", אבל נראה שלא נפתח כלום. סימנתי לך איפה זה.';
      if (innerWidth >= 700) { open(true); msg(say); } else msg(say);   // בטלפון הצ'אט מסתיר את הדף: נשאר סגור
    } finally { busy = false; }
  }
  // מסגרת מהבהבת סביב האלמנט עם שם קטן; זזה עם הגלילה, ונעלמת בלחיצה או אחרי 6 שניות
  function mark(el, label) {
    document.querySelectorAll('.kbb-mark').forEach(x => x.remove());
    const m = document.createElement('div'); m.className = 'kbb-mark';
    if (label) { const b = document.createElement('span'); b.textContent = label; m.appendChild(b); }
    const place = () => { if (!el.isConnected) return off(); const r = el.getBoundingClientRect(); Object.assign(m.style, { left: (r.left - 6) + 'px', top: (r.top - 6) + 'px', width: (r.width + 12) + 'px', height: (r.height + 12) + 'px' }); };
    const off = () => { m.remove(); removeEventListener('scroll', place, true); removeEventListener('resize', place); removeEventListener('pointerdown', off, true); };
    place(); host.appendChild(m);
    addEventListener('scroll', place, true); addEventListener('resize', place);
    setTimeout(() => addEventListener('pointerdown', off, true), 300);
    setTimeout(off, 6000);
  }

  // ---------- השיחה נשמרת בין הדפים ----------
  // כרטיסים נשמרים כנתונים (טבלאות, כפתורים, שלבים), ולא רק כטקסט, כדי שיחזרו כמו שהיו אחרי מעבר דף
  function save() { try { sessionStorage.setItem('kbbLog', JSON.stringify([...log.querySelectorAll('.kbb-m:not(.kbb-tmp)')].map(d => d._card ? ['c', d._card] : [d.className.includes(' u') ? 'u' : 'b', d.textContent])) ); sessionStorage.setItem('kbbOpen', '1'); } catch (e) {} }
  try {
    const L = JSON.parse(sessionStorage.getItem('kbbLog') || 'null'), was = sessionStorage.getItem('kbbOpen');
    sessionStorage.removeItem('kbbOpen');
    if (L && L.length) { L.forEach(([w, t]) => w === 'c' ? card(t, true) : msg(t, w)); privacyNote(true); if (was) { open(true); msg('הגענו ✓').classList.add('kbb-tmp'); } }
  } catch (e) {}
  try {
    const P = JSON.parse(sessionStorage.getItem('kbbUi') || 'null'); sessionStorage.removeItem('kbbUi');
    if (P && P.sel && Date.now() - (P.ts || 0) < 30000 && samePage(new URL(ROOT + P.path, location.href))) setTimeout(() => pointHere(P), 600);
  } catch (e) {}
})();
