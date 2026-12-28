/* דף הדרגות באנגלית (ranks/, i18n/i18n.js). השמות של הדרגות, המשימות, הכלים והקבוצות — מ-ranks.js עצמו
   (המשימות שם באנגלית, ב-EN; ranks.js מוסיף אותן למילון). כאן — הטקסטים של הדף. */
(function (I) {
  if (!I) return;
  I.add({
    UI: {
      'הדרגות והמשימות שלי — הקו הבוחן': 'My ranks and missions · HaKav HaBochen',
      '→ הקו הבוחן': '← HaKav HaBochen',
      'נקודות על כל שימוש באתר, משימות קטנות בכל הכלים, ודרגה שעולה בדרך. רק אצלך, בלי טבלת מובילים.':
        'Points for every use of the site, small missions in all the tools, and a rank that goes up on the way. Only on your device, with no leaderboard.',
      'נקודות': 'points', 'משימת השבוע': 'Mission of the week', 'מאיפה הנקודות': 'Where the points come from',
      'להציג הודעות על משימות ודרגות': 'Show messages about missions and ranks',
      'הודעה קטנה בתחתית המסך כשמשלימים משימה או עולים בדרגה. בלי הודעות — הנקודות ממשיכות להיספר כרגיל.':
        'A small message at the bottom of the screen when you complete a mission or go up a rank. Without messages, points are still counted as usual.',
      'הכלים שניסית': 'Tools you tried', '· 10 נקודות על הפעם הראשונה בכל כלי': '· 10 points for the first time in each tool',
      'משימות': 'Missions', 'כלים שניסית': 'Tools you tried', 'ימים באתר': 'Days on the site', 'משימות השבוע': 'Missions of the week', 'ביחד': 'Total',
      'ההתקדמות נשמרת רק בדפדפן הזה, ולא נשלחת לשום מקום. הסמלים:': 'Your progress is kept only in this browser, and is not sent anywhere. Icons:',
      'מ-': 'from ', 'לאפס את ההתקדמות': 'Reset my progress', 'בטוח? כל הנקודות יימחקו — ללחוץ שוב': 'Sure? All points will be deleted. Click again',
      'לפתוח את הכלי': 'Open the tool', '20 נקודות · מתחלפת בכל יום ראשון.': '20 points · changes every Sunday.',
      '✓ בוצע · 20 נקודות. משימה חדשה ביום ראשון.': '✓ Done · 20 points. A new mission on Sunday.'
    },
    UIP: [
      [/^הכלי של השבוע: (.+)$/, function (m, a) { var x = I.part(a); return x === a ? m : 'Tool of the week: ' + x; }],
      [/^(.+) · עוד (\d+) ל(.+)$/, function (m, a, n, b) { var x = I.part(a), y = I.part(b); return x === a || y === b ? m : x + ' · ' + n + ' more points to ' + y; }],
      [/^(.+) · הדרגה הגבוהה ביותר$/, function (m, a) { var x = I.part(a); return x === a ? m : x + ' · the highest rank'; }],
      [/^מסלול הדרגות: (.+)\. הדרגה שלך: (.+), (\d+) נקודות$/, function (m, l, r, p) {
        var ok = true, ls = l.split(', ').map(function (x) { var y = I.part(x); if (y === x) ok = false; return y; }), rr = I.part(r);
        return ok && rr !== r ? 'The rank route: ' + ls.join(', ') + '. Your rank: ' + rr + ', ' + p + ' points' : m; }]
    ]
  });
})(window.KBI18N);
