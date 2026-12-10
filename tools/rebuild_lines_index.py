#!/usr/bin/env python3
# בונה מחדש את שורות lines.json מקובצי הקווים עצמם (lines/*.json) — הקבצים
# הם מקור האמת. רץ בצעד ה-commit של תהליכי העבודה אחרי מיזוג קבצים בין
# ריצות מקביליות, כדי שהאינדקס תמיד ישקף את מה שבאמת נמצא בקבצים
# (אותה גזירה כמו בזנב האינדקס של backfill_routes_exact.py).
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compact_lines import materialize  # noqa: E402
from ltype_index import apply_ltype  # noqa: E402

OUTDIR = os.environ.get('OUTDIR', 'line-history/data')


def jload(p, d):
    try:
        return json.load(open(p, encoding='utf-8'))
    except Exception:
        return d


idxp = f'{OUTDIR}/lines.json'
idx = jload(idxp, {})
if idx.get('lines') is None:
    raise SystemExit('אין אינדקס — מדלגים')

byrd = {e['rd']: e for e in idx['lines']}
ntr = jload(f'{OUTDIR}/line-trips.json', {})
# עוגן 2012 מוטמע בקובץ הקו עצמו (פאנל שלב ב, סעיף 13): עמוד הקו קורא
# אותו משם במקום להוריד 1.2MB של כל העוגנים בכל פתיחה. הכתיבה רק כשיש
# שינוי — אחרי ההטמעה החד-פעמית זו השוואה בלבד.
anchors = jload(f'{OUTDIR}/anchor-2012.json', {}).get('anchors', {})
# קובץ עוגנים ריק/פגום אינו הוראת-מחיקה: בלי השומר הזה תקלה בקובץ אחד
# הייתה מוחקת בשקט את מקטע 2012 מכל העמודים (ציד הבאגים, סבב ב)
KEEP_ANC = not anchors
n_anc = 0
n_new = 0
for fn in os.listdir(f'{OUTDIR}/lines'):
    if not fn.endswith('.json'):
        continue
    lf = jload(f'{OUTDIR}/lines/{fn}', {})
    rd = lf.get('rd')
    if not rd:
        continue
    a = anchors.get(rd)
    if (not KEEP_ANC) and a != lf.get('anc'):
        if a is None:
            lf.pop('anc', None)
        else:
            lf['anc'] = a
        json.dump(lf, open(f'{OUTDIR}/lines/{fn}', 'w', encoding='utf-8'),
                  ensure_ascii=False, separators=(',', ':'))
        n_anc += 1
    vs = [v for v in lf.get('versions', []) if not v.get('hid')]
    e = byrd.get(rd)
    if e is None:
        e = {'rd': rd, 'line': lf.get('line', ''), 'dest': lf.get('dest', '')[:80],
             'op': lf.get('op', ''), 'ty': lf.get('ty', '')}
        idx['lines'].append(e)
        byrd[rd] = e
        n_new += 1
    else:
        e['line'] = lf.get('line', e.get('line', ''))
        e['dest'] = (lf.get('dest') or e.get('dest', ''))[:80]
        e['op'] = lf.get('op', e.get('op', ''))
    # גם למחוק: חלופה מהארכיון שחזרה לפיד היומי מאבדת את הסימון בקובץ, ובלי
    # המחיקה האינדקס המשיך להציג אותה "מבוטלת (לא נצפה מאז 2017)"
    if lf.get('historicalOnly'):
        e['historicalOnly'] = True
    else:
        e.pop('historicalOnly', None)
    # ישובים בדרך לקווי הארכיון (אין להם מק"טים בחיפוש לפי עיר)
    if lf.get('towns'):
        e['tw'] = ' '.join(lf['towns'])
    else:
        e.pop('tw', None)
    # קו שמוכר רק מנתוני חופש המידע (2013–2017) — בחיפוש מוניות השירות שלו מקובצות לפי מספר הקו
    # (מק"ט 5104104 הוא קווים 4 ו-5א), ולא כרטיס אחד למק"ט
    if lf.get('foiOnly'):
        e['foi'] = 1
    else:
        e.pop('foi', None)
    if lf.get('observationOnly'):
        e['observationOnly'] = True
    else:
        e.pop('observationOnly',None)
    # סוג התחבורה — לסינון באתר. חובה גם למחוק: קו שחזר להיות אוטובוס רגיל
    # נמחק לו השדה בקובץ, ובלי השורה השנייה האינדקס נשאר עם הסיווג הישן
    # לנצח. כך קו 15 ברחובות הוצג כ"שירות לפי דרישה" שנים אחרי שחזר.
    if lf.get('tt'):
        e['tt'] = lf['tt']
    else:
        e.pop('tt', None)
    if lf.get('wa'):
        e['wa'] = lf['wa']
    # מספר הנסיעות שבתוקף — מבדיל בין קו שפורסם לקראת פתיחה לבין קו שנוסע.
    # מגיע מקובץ צדדי כי הוא משתנה יומית; מי שאינו בו נמחק, אחרת מספר ישן
    # של קו שבוטל היה נשאר תלוי באוויר.
    if rd in ntr:
        e['ntr'] = ntr[rd]
    else:
        e.pop('ntr', None)
    # 'times' (הלו"ז האחרון של קו מבוטל) הוא צילום-מידע, לא שינוי — לא קטגוריה
    ks = {v['k'] for v in vs if v['k'] not in ('baseline', 'times')}
    # הגדרת המשתמש: 'freq' (שינוי מספר הרכבים) = רק תגבור באותה דקה;
    # שינויי כמות/שעות רגילים נספרים תחת הלו"ז ('sched')
    if 'freq' in ks:
        ks.add('sched')
        if not any(v['k'] == 'freq' and 'תגבור' in (v.get('note') or '') for v in vs):
            ks.discard('freq')
    for v in vs:   # קטגוריות התחנות הנגזרות מההשוואות
        if (v.get('src') == 'ob' or v.get('gd')) and v.get('k') != 'removed':
            a, rr = v.get('add'), v.get('rem')
            if a and rr:
                ks.add('stops')
            elif a:
                ks.add('stops-add')
            elif rr:
                ks.add('stops-del')
    # שינוי שלא נכנס לפעול — קו שלם או שינוי תחנות (הקטגוריות באתר).
    # תוכנית שבסוף נכנסה לפעול כבר נמחקה (tools/repair_planned_entered.py).
    if 'planned-dropped' in ks:
        for v in vs:
            if v.get('k') == 'planned-dropped':
                if v.get('post'):   # נדחה ולא בוטל (repair_planned_entered.py, שלמה 10.12)
                    ks.add('planned-postponed')
                    continue
                ks.add('planned-new' if (v.get('pk') or ('new' if 'הווריאנט' in (v.get('note') or '') else 'route')) == 'new' else 'planned-route')
    # שינוי סוג הרכב ברישוי (linehistory_rishui.py): קטגוריה כשיש יותר ממצב אחד
    if len(lf.get('veh') or []) >= 2:
        ks.add('vehicle')
    if lf.get('vt'):
        e['vt'] = lf['vt']
    else:
        e.pop('vt', None)
    # שינוי סוג הקו / ייחודיות (linehistory_ltype.py) — אותו כלל כמו בריצה היומית
    apply_ltype(e, ks, lf)
    ks = sorted(ks)
    e['v'] = len(vs)
    if ks:
        e['ks'] = ks
    else:
        e.pop('ks', None)
    # הסטטוס נגזר מהרשומה האחרונה שאינה "תוכנן ולא נכנס לתוקף" — תוכנית שלא
    # התממשה אינה משנה אם הקו פעיל או מבוטל
    # מכל הגרסאות, גם המוסתרות (צילום "ללא שינוי" הוא תצפית) — כמו עמוד הקו
    # ו-linehistory.py; אחרת החיפוש הראה "לא נצפה מאז" מוקדם מהעמוד
    allv = lf.get('versions', [])
    real = [v for v in allv if v.get('k') != 'planned-dropped'] or allv
    if real:
        e['lk'] = real[-1]['k']
        e['ld'] = real[-1]['d']

# שורה שאין לה קובץ (למשל אחרי איפוס של מילוי לאחור שמחק קבצים שנוצרו רק
# בשבילו) נמחקת — אחרת האתר מציג וריאנט שפתיחתו נכשלת
have = {fn[:-5] for fn in os.listdir(f'{OUTDIR}/lines') if fn.endswith('.json')}
before = len(idx['lines'])
idx['lines'] = [e for e in idx['lines'] if e['rd'].replace('#', 'H').replace('/', '_') in have]
n_gone = before - len(idx['lines'])
idx['lines'].sort(key=lambda x: (x.get('line', ''), x['rd']))
# תאריך הסריקה היומית (gen, "עודכן:" באתר). בשלב השמירה של line-history.yml הקובץ הזה נלקח
# מ-main כשמישהו אחר שינה אותו בינתיים — ואז התאריך של הסריקה הלך לאיבוד (05.10: נשאר 02.10
# אחרי סריקה שנשמרה). SCAN_DATE מחזיר אותו; אף פעם לא אחורה.
if os.environ.get('SCAN_DATE'):
    idx['gen'] = max(idx.get('gen') or '', os.environ['SCAN_DATE'])
json.dump(idx, open(idxp, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f'אינדקס נבנה מחדש: {len(idx["lines"])} שורות ({n_new} חדשות, {n_gone} בלי קובץ נמחקו) · עוגני 2012 שהוטמעו/עודכנו: {n_anc}')
