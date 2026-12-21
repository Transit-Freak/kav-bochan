/* האזור האישי — האפשרויות של התחנה הבאה (genPanel ב-account-page.js). הכלי קורא אותן ב-next-station/app.jsx (NS_P).
   חלות כשנכנסים בלי קישור לתחנה או לקטגוריה. העיר שלי — בשורת העיר שמעל. */
window.KBPanels = window.KBPanels || {};
KBPanels['next-station'] = { sections: [
  { t: 'מה מסומן אוטומטית', note: 'המכתב לרשות נפתח תמיד על העיר שלי (מהשורה שמעל).', rows: [
    { k: 'mycity', l: 'לפתוח מסונן לעיר שלי', type: 'bool', def: false, hint: 'העיר נכתבת בחיפוש, ואפשר למחוק אותה' }]},
  { t: 'תצוגה', rows: [
    { k: 'cat', l: 'סוג טעות', type: 'select', o: [['all', 'הכל'], ['mismatch', 'אי-התאמה מלאה'], ['reversal', 'היפוך / ציון-דרך'], ['spelling', 'טעות כתיב'], ['streetvar', 'אי-התאמה ברחוב'], ['uncertain', 'ספק / כתיב חלופי'], ['closer', 'הצעות כלליות'], ['translation', 'טעויות תרגום לאנגלית'], ['nohs', 'חסרה תחנת יעד לפרסום'], ['stype', 'סוג תחנה לא מתאים']], def: 'all' },
    { k: 'active', l: 'תחנות לא פעילות', type: 'seg', o: [[false, 'להציג'], [true, 'להסתיר']], def: false },
    { k: 'fixed', l: 'רשימת התחנות שתוקנו', type: 'seg', o: [[false, 'סגורה'], [true, 'פתוחה']], def: false }]}
]};
