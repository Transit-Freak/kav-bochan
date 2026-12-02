/* מצגת לשינוי בקו — עריכה במקום: כל טקסט בשקף אפשר לשנות, למחוק, או להוסיף שורה אחריו.
   אפשר גם להוסיף תיבת טקסט לשקף, להוסיף שקף טקסט שלם, ולמחוק שקף.

   איך מזהים טקסט בין טעינות: מזהה = שקף | גיבוב של הטקסט המקורי | מספר ההופעה בשקף.
   כך העריכה נשארת במקומה גם כשהמצגת נבנית מחדש (עיצוב אחר, רענון הדף).
   העריכות (edits): t — טקסט שהשתנה (null = נמחק) · add — שורות שנוספו אחרי טקסט ·
   boxes — תיבות טקסט חופשיות לכל שקף · xslides — שקפי טקסט (ותמונה) שנוספו · off — שקפים שלא ייכללו ·
   imgs — תמונות על שקף: מיקום ורוחב באחוזים מגודל השקף (כך הן נשארות במקום גם כשהשקף מוקטן). */
var LCEdit = (function () {
  var SKIP = '.bdt,.bd-upd,.bd-ph,.bdx,.boff,.ibox,.s-img,table,.ttc,.tt-run,.tt-key,.smap,.inset,.dot,.segn,.segb,.sw,.lc-mk,.pg,.seam,.leaflet-container,svg,.ebar,.tbox-h,.tbox-r';
  // עד כאן מורידים אלמנטים ריקים אחרי מחיקה (לא את השקף, העמודות או הרשימה עצמה)
  var STOP = '.slide,.tt-body,.tt-blk,.s-tt,.alts,.instead,.side,.body,.cols,.grp,.two,ul,ol,.legend,.what,.owhat,.cards,.ocontact,.s-stops,.s-map,.s-one,.s-cover,.s-text,.s-close,.s-over,.s-sign,.s-signstops,.s-status,.sg-what,.sg-near,.sg-cols,.col,.sg-contact,.st-what,.st-foot';
  var MARKS = '.alts .badge,.side .segn,.side .segb,.side .dot,.side .sw,.s-stops .dot,.legend .dot,.legend .sw,.ohead .badge,.s-map .badge,.sg-near .dot,.sg-cols .dot';
  var FMT = { B: 1, STRONG: 1, EM: 1, U: 1, BR: 1, SUP: 1, SUB: 1, A: 1 };

  function hash(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }
  function isFmt(el) {
    if (FMT[el.tagName]) return true;
    if (el.tagName === 'SPAN' || el.tagName === 'I') return !el.className || /^(ltr|num)( |$)/.test(el.className);
    return false;
  }
  // עלה = אלמנט שכל מה שבתוכו (לכל העומק) הוא טקסט והדגשות. אם יש בפנים סימן (נקודה, צבע במקרא, מספר) —
  // כל טקסט בו נפרד, כדי שמחיקה תוריד גם את הסימן ששייך אליו
  function deepFmt(el) {
    if (!isFmt(el)) return false;
    for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (!deepFmt(c)) return false;
    return true;
  }
  function isLeaf(el) {
    if (!el.textContent.trim()) return false;
    for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (!deepFmt(c)) return false;
    return true;
  }
  /* מסמן את כל הטקסטים בשקף: אלמנט שכולו טקסט (עם הדגשות) — עלה; טקסט "חשוף" ליד אלמנטים אחרים נעטף ב-span */
  function collect(root) {
    var out = [];
    (function visit(el) {
      if (el.matches && el.matches(SKIP)) return;
      if (el !== root && isLeaf(el)) { out.push(el); return; }
      Array.prototype.slice.call(el.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          if (n.nodeValue.trim() && el !== root) {
            var sp = document.createElement('span');
            sp.className = 'etxt';
            el.insertBefore(sp, n); sp.appendChild(n);
            out.push(sp);
          }
        } else if (n.nodeType === 1) visit(n);
      });
    })(root);
    return out;
  }

  /* מחיל את העריכות על שקף אחד, ומחזיר את רשימת הטקסטים הניתנים לעריכה.
     lang — 'en' במצגת באנגלית: הטקסטים שנערכו ותיבות הטקסט נשמרים לכל שפה בנפרד (המזהה מתחיל ב-"en|"),
     כדי שעריכה בעברית לא תופיע במצגת באנגלית ולהפך */
  function apply(frame, sid, ed, lang) {
    var slide = frame.querySelector('.slide'), lp = lang === 'en' ? 'en|' : '';
    var els = collect(slide), seen = {};
    els.forEach(function (el) {
      var base = lp + sid + '|' + hash(el.textContent.replace(/\s+/g, ' ').trim());
      seen[base] = (seen[base] || 0) + 1;
      var id = base + '|' + seen[base];
      el.setAttribute('data-eid', id);
      el.classList.add('edt');
      var adds = ed.add && ed.add[id];
      if (adds && adds.length) {
        var after = el;
        adds.forEach(function (t, i) {
          if (!String(t || '').trim()) return;   // שורה שנוספה ונמחק כל הטקסט שלה
          var n = document.createElement(el.tagName === 'SPAN' ? 'div' : el.tagName);
          n.className = 'edt eadd' + (el.tagName === 'SPAN' ? ' ' + el.className.replace(/\bedt\b|\betxt\b/g, '') : '');
          n.setAttribute('data-eid', id + '+' + i);
          n.innerText = t;
          after.parentNode.insertBefore(n, after.nextSibling);
          after = n;
        });
      }
      if (ed.t && Object.prototype.hasOwnProperty.call(ed.t, id)) {
        if (ed.t[id] === null || !String(ed.t[id]).trim()) {
          // נמחק (או נמחק כל הטקסט): גם הסימן שלידו יורד — מספר, נקודה, צבע במקרא — כל עוד לא נשאר שם טקסט אחר
          var up = el.parentNode; el.remove();
          while (up && up !== slide && !up.matches(STOP) && !up.textContent.replace(/[\d\s·•,.()\-–—]+/g, '')) {
            var nx = up.parentNode; up.remove(); up = nx;
          }
        }
        else { el.innerText = ed.t[id]; el.classList.add('edited'); }
      }
    });
    // סימנים (מספר, נקודה, צבע במקרא) — אפשר להסתיר כל אחד בלחיצה במצב עריכה; מוסתר נשמר ב-hide
    var mk = 0;
    slide.querySelectorAll(MARKS).forEach(function (m) {
      var mid = sid + '|mk|' + (mk++);
      m.setAttribute('data-mk', mid); m.classList.add('emark');
      if (ed.hide && ed.hide[mid]) m.classList.add('mkoff');
    });
    // מפת ההתמצאות: אפשר לגרור (edits.inset — אחוזים מגודל המפה) ולהסתיר (✕, ב-hide כמו הסימנים)
    var ins = slide.querySelector('.inset');
    if (ins) {
      var iid = sid + '|inset', pos = ed.inset && ed.inset[sid];
      ins.setAttribute('data-ins', iid);
      if (pos) { ins.setAttribute('data-fx', pos.x); ins.setAttribute('data-fy', pos.y); }
      if (ed.hide && ed.hide[iid]) ins.classList.add('inoff');
      if (!ins.querySelector('.inset-x')) {
        var x = document.createElement('button');
        x.type = 'button'; x.className = 'inset-x noprint'; x.setAttribute('data-act', 'insetx');
        x.setAttribute('aria-label', 'הסתרת מפת ההתמצאות'); x.title = 'הסתרה / החזרה'; x.textContent = '✕';
        ins.appendChild(x);
      }
    }
    // תיבות טקסט חופשיות
    (ed.boxes && ed.boxes[lp + sid] || []).forEach(function (b) { slide.appendChild(boxEl(b)); });
    fit(frame);
  }
  function boxEl(b) {
    var d = document.createElement('div');
    d.className = 'tbox';
    d.setAttribute('data-box', b.id);
    d.style.left = b.x + 'px'; d.style.top = b.y + 'px'; d.style.width = (b.w || 420) + 'px';
    // גודל התיבה והכתב (ועד הר יונה, 01.12 — "כמו ב-Word"): h — גובה מינימלי (הטקסט נשבר לפי הרוחב), fs — גודל הכתב
    if (b.h) d.style.minHeight = b.h + 'px';
    if (b.fs) d.style.fontSize = b.fs + 'px';
    if (b.ff) d.style.fontFamily = "'" + b.ff + "', Heebo, Assistant, sans-serif";   // גופן שנבחר בסרגל
    d.innerHTML = '<span class="tbox-h noprint" aria-label="גרירה" title="גרירה">⠿</span><div class="tbox-t" data-boxt="' + b.id + '"></div>' +
      '<span class="tbox-r noprint" aria-label="שינוי גודל" title="שינוי גודל"></span>';
    d.querySelector('.tbox-t').innerText = b.text;
    return d;
  }

  /* טקסט ארוך: מקטינים את האזור עד 78%, ואם עדיין לא נכנס — אזהרה (לא מודפסת) */
  var FIT = '.s-cover .body,.s-map .side,.s-one .side,.s-stops,.s-alts,.s-tt,.s-over,.s-close,.s-text,.sg-what,.sg-cols,.st-what,.tt-body';
  function over(el) { return el.scrollHeight > el.clientHeight + 2; }
  function fit(frame) {
    var slide = frame.querySelector('.slide'), bad = false;
    slide.querySelectorAll(FIT).forEach(function (t) {
      t.style.zoom = '';
      var what = t.querySelector('.what');
      var tooBig = function () { return over(t) || (what && over(what)); };
      if (!tooBig()) return;
      // אותם צעדים כמו תמיד (0.96, 0.92 … 0.76), אבל מתחילים מהיחס בין הגובה לתוכן — בדיקה או שתיים במקום עד שש
      var need = Math.min(t.clientHeight / t.scrollHeight, what ? what.clientHeight / what.scrollHeight : 1);
      var n = Math.max(1, Math.min(6, Math.ceil((1 - need) / 0.04 - 1e-9)));
      var at = function (k) { t.style.zoom = (1 - 0.04 * k).toFixed(2); return !tooBig(); };
      var ok = at(n);
      if (ok) { while (n > 1) { if (at(n - 1)) n--; else { at(n); break; } } }   // אולי נכנס גם בצעד גדול יותר (שבירת שורות אחרת)
      else while (n < 6 && !(ok = at(++n))) { /* עוד צעד */ }
      if (!ok) bad = true;
    });
    frame.classList.toggle('toolong', bad);
  }

  /* תמונה על שקף: x, y, w — אחוזים מהשקף; r — רוחב/גובה של התמונה. W, H — גודל השקף בצורה הנוכחית.
     אם התמונה גבוהה מהשקף (למשל אחרי מעבר מסטטוס למצגת) — מקטינים אותה כך שתיכנס */
  function imgEl(b, src, W, H) {
    var w = b.w, maxW = 100 * H * b.r / W;
    if (w > maxW) w = maxW;
    var hP = w * W / b.r / H;
    var x = Math.max(0, Math.min(100 - w, b.x)), y = Math.max(0, Math.min(100 - hP, b.y));
    var d = document.createElement('div');
    d.className = 'ibox';
    d.setAttribute('data-ibox', b.id);
    d.setAttribute('role', 'group');
    d.setAttribute('aria-label', 'תמונה בשקף' + (b.alt ? ': ' + b.alt : '') + '. חיצים להזזה, פלוס ומינוס לשינוי גודל, Delete למחיקה');
    d.style.left = x + '%'; d.style.top = y + '%'; d.style.width = w + '%'; d.style.aspectRatio = String(b.r);
    d.innerHTML = '<img alt="" draggable="false"><button type="button" class="ibox-x noprint" data-act="imgdel" aria-label="מחיקת התמונה" title="מחיקת התמונה">✕</button>' +
      '<button type="button" class="ibox-a noprint" data-act="imgalt" aria-label="תיאור התמונה לקוראי מסך" title="תיאור התמונה">תיאור</button>' +
      '<span class="ibox-r noprint" aria-hidden="true" title="שינוי גודל"></span>';
    d.querySelector('img').src = src;
    d.querySelector('img').alt = b.alt || '';
    return d;
  }

  return { apply: apply, fit: fit, boxEl: boxEl, imgEl: imgEl };
})();
