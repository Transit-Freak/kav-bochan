# -*- coding: utf-8 -*-
"""קו פח והקו המוזהב — המרת קובץ הריידרשיפ של משרד התחבורה (xlsx) לקובצי הנתונים של האתר.

הקובץ (מגיע פעם ברבעון): גיליונות "מורחב" (נסיעה לפי שעה), "מצומצם" (שורה לכל מק"ט וכיוון),
"תחנות" ו"עלות לנוסע". כותב data-main.json, data-schedule.json, data-stops.json ו-data-benchmark.json
באותו מבנה ש-xlsx-worker.js (parseJSON) קורא. בחירת העמודות כמו ב-parseXLSX, כדי שהתוצאה תהיה זהה
להעלאת הקובץ באתר.

הרצה: python3 tools/kavpach_from_xlsx.py <הקובץ.xlsx> [תיקיית יעד, ברירת מחדל: שורש המאגר]
"""
import json, os, sys
import openpyxl

SRC = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
BENCH_KEYS = {'ארצי': 'כל הארץ', 'גולן גליל ועמקים': 'גולן גליל עמקים', 'מזרח ירושלים': 'מזרח י-ם'}
BENCH_GROUPS = ['אזורי', 'בינעירוני ארוך', 'בינעירוני קצר', 'לילה', 'מזינים', 'עירוני תדירות גבוהה', 'עירוני תדירות נמוכה', 'תלמידים']

wb = openpyxl.load_workbook(SRC, read_only=True)


def sheet(name):
    rows = wb[name].iter_rows(values_only=True)
    head = [str(h or '').strip() for h in next(rows)]
    return head, rows


def col(head, *names):
    for n in names:
        if n in head:
            return head.index(n)
    raise SystemExit(f'חסרה עמודה: {names[0]}')


def s(v):
    return '' if v is None else str(v).strip()


def f(v, nd):
    try:
        return round(float(v), nd)
    except (TypeError, ValueError):
        return 0


def mk(v):
    return s(v).replace('.0', '').lstrip('0')


# ---- מצומצם → data-main.json
# [0]=makat [1]=lineNum [2]=direction [3]=origin [4]=dest [5]=district [6]=lineType [7]=uniqueness
# [8]=opGroup [9]=distance [10]=tripCount [11]=cost [12]=weeklyKm [13]=busSize [14]=exclusiveStops
# [15]=תיקופים יומי [16]=תיקופים שבועי
h, rows = sheet('מצומצם')
c = {k: col(h, *v) for k, v in {
    'mk': ['מקט'], 'line': ['קו', 'מספר קו'], 'dir': ['כיוון'], 'od': ['מוצא_יעד מאוחד'],
    'o': ['שם יישוב מוצא'], 'd': ['שם יישוב יעד'], 'dist': ['מחוז'], 'type': ['סוג קו'],
    'uniq': ['ייחודיות הקו'], 'grp': ['קבוצת יעילות תפעולית'], 'len': ['אורך מסלול (קמ) חלופה ראשית'],
    'trips': ['כמות נסיעות שבועיות'], 'cost': ['עלות תפעולית לנוסע'], 'km': ['ק"מ שבועי'],
    'size': ['גודל אוטובוס'], 'excl': ['תחנות שקו זה משרת בבלעדיות'], 'day': ['תיקופים יומי (ג)'],
    'week': ['תיקופים שבועי']}.items()}
main = []
for r in rows:
    m = mk(r[c['mk']])
    if not m:
        continue
    o, d = s(r[c['o']]), s(r[c['d']])
    od = s(r[c['od']])
    if od:   # כמו ב-parseXLSX: המוצא והיעד מהעמודה המאוחדת, באותו סדר לשני הכיוונים
        p = od.split('_') if '_' in od else od.split('-') if '-' in od else [od]
        o = p[0].strip()
        d = p[1].strip() if len(p) > 1 else o
    try:
        excl = int(float(r[c['excl']] or 0))
    except (TypeError, ValueError):
        excl = 0
    main.append([m, s(r[c['line']]), s(r[c['dir']]), o or 'לא ידוע', d or 'לא ידוע', s(r[c['dist']]) or 'כללי',
                 s(r[c['type']]) or 'עירוני', s(r[c['uniq']]), s(r[c['grp']]), f(r[c['len']], 1),
                 int(f(r[c['trips']], 0)), f(r[c['cost']], 2), f(r[c['km']], 1), s(r[c['size']]) or 'אוטובוס',
                 excl, f(r[c['day']], 1), f(r[c['week']], 1)])

# ---- מורחב → data-schedule.json
# [0]=makat [1]=direction [2]=time [3]=timeMins [4]=days [5]=ridership [6]=peakLoad [7]=tripCount
h, rows = sheet('מורחב')
c = {k: col(h, *v) for k, v in {
    'mk': ['מקט'], 'dir': ['כיוון'], 'time': ['שעת רישוי'], 'days': ['ימי פעילות'], 'ride': ['ממוצע תיקופים'],
    'peak': [n for n in h if n.startswith('אומדן ממשיכים')][:1] or ['אומדן ממשיכים'],
    'trips': ['מספר נסיעות בשבוע (מעיד גם על נסיעות כפולות)']}.items()}
sched = []
for r in rows:
    m = mk(r[c['mk']])
    if not m:
        continue
    t = s(r[c['time']])
    try:
        hh, mm = t.split(':')[:2]
        tm = int(hh) * 60 + int(mm)
    except ValueError:
        tm = None
    days = s(r[c['days']])
    sched.append([m, s(r[c['dir']]), t, tm, f'[{days}]' if days else '', f(r[c['ride']], 1),
                  int(round(f(r[c['peak']], 4))), int(f(r[c['trips']], 0)) or 1])

# ---- תחנות → data-stops.json: [makat, stopId, city, name]
h, rows = sheet('תחנות')
c = {k: col(h, *v) for k, v in {'mk': ['Route_Id'], 'id': ['Stop_id'], 'name': ['Stop_name']}.items()}
stops = []
for r in rows:
    m = mk(r[c['mk']])
    if not m:
        continue
    nm = s(r[c['name']])
    city, _, name = nm.partition(' - ')
    if not name:
        city, name = '', nm
    stops.append([m, mk(r[c['id']]), city.strip(), name.strip()])

# ---- עלות לנוסע → data-benchmark.json (הטבלה העליונה, כמו parseBenchmark)
h, rows = sheet('עלות לנוסע')
bench = {}
for r in rows:
    g = s(r[0])
    if g in ('סכום כולל', 'קבוצת יעילות תפעולית'):
        break
    if g not in BENCH_GROUPS:
        continue
    rec = {}
    for i in range(1, len(h)):
        if h[i] and isinstance(r[i], (int, float)) and r[i] > 0:
            rec[BENCH_KEYS.get(h[i], h[i])] = round(float(r[i]), 2)
    bench[g] = rec

assert len(main) > 3000 and len(sched) > 100000 and len(stops) > 100000 and len(bench) >= 6, 'הקובץ נראה חסר'
for name, data in [('data-main.json', main), ('data-schedule.json', sched), ('data-stops.json', stops), ('data-benchmark.json', bench)]:
    with open(os.path.join(OUT, name), 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, separators=(',', ':'))
print(f'קווים {len(main):,} · נסיעות {len(sched):,} · תחנות {len(stops):,} · קבוצות עלות {len(bench)}')
