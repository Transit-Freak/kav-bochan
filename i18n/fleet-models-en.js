/* יצרן ודגם של אוטובוס מהרישוי באנגלית — משותף לצי הרכבים (fleet) ולאוטובוס הבא (live-bus):
   <script src="../i18n/i18n.js" data-dict="fleet-models fleet">. יצרנים וארצות — בכתיב האנגלי המקובל, מספרי הדגם כמו שהם. */
(function (I) {
  if (!I) return;
  /* יצרן ודגם מהרישוי: "יוטונג סין ZK6121HQ" → "Yutong China ZK6121HQ". המילים בעברית — יצרן, ארץ או מילה קבועה;
     מילה בעברית שאין לה תרגום — כל הדגם נשאר כמו שהוא (null) */
  var MK = {
    'וולבו': 'Volvo', 'וולוו': 'Volvo', 'גולדן דרגון': 'Golden Dragon', 'הייגר': 'Higer', 'יוטונג': 'Yutong', 'אוובוס': 'EvoBus',
    'מרצדס בנץ': 'Mercedes-Benz', 'מרצדס': 'Mercedes', 'מאן': 'MAN', 'איסוזו': 'Isuzu', 'אוטוקאר': 'Otokar', 'סולאריס': 'Solaris',
    'סקניה': 'Scania', 'בי ווי די': 'BYD', 'זונגטונג': 'Zhongtong', "ז'ונגטונג": 'Zhongtong', 'גרי': 'Gree', 'דיימלר קרייזלר': 'DaimlerChrysler',
    'טמסה': 'Temsa', 'וויסדום': 'Wisdom', 'איריזר': 'Irizar', 'קינג לונג': 'King Long', 'וי די אל': 'VDL', 'קרסאן': 'Karsan',
    'סאנווין': 'Sunwin', 'איווקו': 'Iveco', 'אנקאיי': 'Ankai', 'פוטון': 'Foton', 'דאף': 'DAF', 'סי אר אר סי': 'CRRC',
    'פולקסווגן': 'Volkswagen', 'רנו': 'Renault', 'אר אר': 'RR',
    // ארצות (גם בקיצור של הרישוי: "סי", "גרמנ", "פולי")
    'סין': 'China', 'סי': 'China', 'שבדיה': 'Sweden', 'ספרד': 'Spain', 'טורקיה': 'Turkey', 'גרמניה': 'Germany', 'גרמנ': 'Germany',
    'פולין': 'Poland', 'פולי': 'Poland', 'צרפת': 'France', 'בלגיה': 'Belgium', 'הולנד': 'Netherlands', 'ישראל': 'Israel', 'איטליה': 'Italy',
    'יפן': 'Japan', 'פורטוגל': 'Portugal', 'אנגליה': 'England', 'הונגריה': 'Hungary', "צ'כיה": 'Czech Republic', 'קוריאה': 'Korea',
    'בריטניה': 'Britain', 'אוסטריה': 'Austria',
    // מילים בתוך שם הדגם
    'מנוע': 'engine', 'סיטרו': 'Citaro', 'פיונר': 'Pioneer', 'רטנירפס': 'SPRINTER'
  };
  var HEW = /[\u0590-\u05FF]/;
  function mdl(s) {
    var t = String(s).replace(/\s+/g, ' ').trim(), w = t.split(' '), out = [], any = false;
    for (var i = 0; i < w.length;) {
      if (!HEW.test(w[i])) { out.push(w[i]); i++; continue; }
      var hit = 0;
      for (var n = Math.min(4, w.length - i); n > 0 && !hit; n--) {
        var ph = w.slice(i, i + n).join(' '), m = /^(-?)(.*?)$/.exec(ph);
        if (MK[m[2]]) { out.push(m[1] + MK[m[2]]); hit = n; }
        else if (m[2].indexOf('-') > 0 && n === 1) {   // "דאף-הולנד"
          var q = m[2].split('-'), ok = q.every(function (x) { return MK[x]; });
          if (ok) { out.push(m[1] + q.map(function (x) { return MK[x]; }).join('-')); hit = 1; }
        }
      }
      if (!hit) return null;
      any = true; i += hit;
    }
    return any ? out.join(' ') : null;
  }
  I.fleetModel = mdl;
  I.fleetMK = MK;
  var UI = {};
  for (var c in MK) if (!/^(סי|פולי|גרמנ|אר אר|מנוע|סיטרו|פיונר|רטנירפס)$/.test(c)) UI[c] = MK[c];
  I.add({ UI: UI, UIP: [[/^(.+)$/, function (m, x) { var y = mdl(x); return y == null ? m : y; }]] });
})(window.KBI18N);
