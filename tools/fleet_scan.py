#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""צי הרכבים — סריקת שידורי ה-SIRI של דאטאבוס: אילו רכבים פעלו אצל כל מפעיל ומתי.

הנסיעות נקראות מקובצי ה-SIRI הגולמיים ב-S3 של דאטאבוס (siri_s3.py, שלמה 30.10), ולא מה-API
שלהם (SRC=api — רק להשוואה).

לכל vehicle_ref (בדרך כלל לוחית הרישוי) נשמרים המפעיל, תאריך הצפייה
הראשון ותאריך הצפייה האחרון בשידורי ה-SIRI. המצב מצטבר בין ריצות
ב-fleet/data/fleet-state.json, כך שסריקה שבועית של הימים האחרונים
מאריכה את התמונה בלי לסרוק שוב את כל ההיסטוריה. Backfill לאחור נעשה
באותה ריצה עצמה עם FROM/TO.

FROM/TO (YYYY-MM-DD) · ברירת מחדל: 8 הימים האחרונים · MAX_MIN — עצירה
נקייה אחרי X דקות (0 = בלי מגבלה) · RETIRE_DAYS — כמה ימי היעדרות
נחשבים "ירד מהשירות" (ברירת מחדל 30 — חודש בלי פעילות).
"""
import datetime
import json
import os
import sys
import time
import urllib.parse
import urllib.request

API = 'https://open-bus-stride-api.hasadna.org.il'
OUTDIR = os.environ.get('OUTDIR', 'fleet/data')
STATE = f'{OUTDIR}/fleet-state.json'
OUT = f'{OUTDIR}/fleet.json'
TODAY = datetime.date.today()
FROM = os.environ.get('FROM') or (TODAY - datetime.timedelta(days=8)).isoformat()
# עד אתמול: היום עוד לא נגמר, ויום שנסרק חלקית נרשם כסרוק ולא הושלם לעולם
TO = os.environ.get('TO') or (TODAY - datetime.timedelta(days=1)).isoformat()
MAX_MIN = float(os.environ.get('MAX_MIN', '0'))
RETIRE_DAYS = int(os.environ.get('RETIRE_DAYS', '30'))
# מצב "חודשים בלבד": סריקה חוזרת של העבר שממלאת רק את מסיכת חודשי
# הפעילות של כל רכב, בלי לצבור שוב נסיעות/ימים שכבר נספרו בסריקה
# המקורית (צבירה חוזרת הייתה מכפילה את ממוצע הנסיעות ליום)
MONTHS_ONLY = os.environ.get('MONTHS_ONLY') == '1'
MBASE = 2020 * 12   # ביט 0 במסיכת החודשים = ינואר 2020
# עדכון-ביניים לאתר כל X ימים סרוקים (0 = רק בסוף); נקבע ב-workflow
FLUSH_DAYS = int(os.environ.get('FLUSH_DAYS', '0'))
# השהיה בין דפים במילוי היסטורי (שניות); fleet-months מעלה ל-1.0 — לא להעמיס על דאטאבוס
PAUSE = float(os.environ.get('PAUSE', '0.1'))
PAGE = 1000
# מקור הנסיעות: s3 — קובצי ה-SIRI הגולמיים (ברירת מחדל); api — /siri_rides/list (להשוואה בלבד)
def _src():
    if os.environ.get('SRC'):
        return os.environ['SRC']
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from siri_s3 import s3_open
    if s3_open():
        return 's3'
    print('הארכיון של דאטאבוס סגור — הנתונים מה-API שלהם', flush=True)
    return 'api'


SRC = _src()   # בלי הגדרה: s3, וכשהארכיון סגור (מ-23.12.2026) — api, כמו עד 30.10

# שמות מפעילים מובנים (גיבוי) — הרשימה המלאה נטענת בזמן ריצה מ-agency.txt
OPERATORS = {
    2: 'רכבת ישראל', 3: 'אגד', 4: 'אגד תעבורה', 5: 'דן', 6: 'ש.א.מ',
    7: 'נסיעות ותיירות', 8: 'גי.בי. טורס', 10: 'מועצה אזורית אילות',
    14: 'נתיב אקספרס', 15: 'מטרופולין', 16: 'סופרבוס', 18: 'קווים',
    20: 'כרמלית', 21: 'סיטיפס', 23: 'גלים', 24: 'מועצה אזורית גולן',
    25: 'אלקטרה אפיקים', 30: 'דן צפון', 31: 'דן בדרום', 32: 'דן באר שבע',
    33: 'כפיר', 34: 'תנופה', 35: 'בית שמש אקספרס', 37: 'אקסטרה',
    38: 'אקסטרה ירושלים', 91: 'מוניות שירות',
}

# לא חברות אוטובוסים — מסוננים לפי שם: רכבות, רק"ל, רכבל ומוניות
EXCLUDE_WORDS = ('רכבת', 'כרמלית', 'סיטיפס', 'רכבל', 'מוניות', 'כביש 6')
S3GTFS = ('https://openbus-stride-public.s3.eu-west-1.amazonaws.com'
          '/gtfs_archive/{y}/{m}/{d}/israel-public-transportation.zip')
NAMES = dict(OPERATORS)   # מועשר בזמן ריצה מ-agency.txt


def load_agency_names():
    """agency_id → שם המפעיל מתוך ה-GTFS היומי — הרשימה הרשמית המלאה."""
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from backfill_geo import central_dir, member_rows
        day = TODAY - datetime.timedelta(days=1)
        url = S3GTFS.format(y=day.year, m=f'{day.month:02d}', d=f'{day.day:02d}')
        c, rows = member_rows(url, central_dir(url), 'agency.txt')
        got = {int(r[c['agency_id']]): (r[c['agency_name']] or '').strip()
               for r in rows if (r[c['agency_id']] or '').strip().isdigit()}
        NAMES.update({k: v for k, v in got.items() if v})
        print(f'agency.txt: {len(got)} מפעילים רשמיים', flush=True)
    except Exception as e:  # noqa: BLE001 — נופלים לרשימה המובנית
        print(f'agency.txt לא נטען ({e}) — הרשימה המובנית בשימוש', flush=True)


def jdump(obj, path):
    tmp = f'{path}.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def get(path, **params):
    url = f'{API}{path}?' + urllib.parse.urlencode(params)
    # שרת דאטאבוס מחזיר לפעמים 500 לכמה דקות (07.10: הריצה נפלה אחרי 78 דקות) — המתנה
    # הולכת וגדלה עד 2 דקות, כ-9 דקות בסך הכול לפני ויתור
    for attempt in range(8):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'kav-bochan-fleet/1.0'})
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001 — רשת/‏5xx: ננסה שוב בהדרגה
            if attempt == 7:
                raise
            print(f'  retry {attempt + 1}: {e}', flush=True)
            time.sleep(min(120, 10 * 2 ** attempt))


def route_operator_map():
    """מיפוי siri_route.id → (operator_ref, line_ref) — פעם אחת לריצה."""
    m = {}
    offset = 0
    while True:
        rows = get('/siri_routes/list', limit=PAGE, offset=offset)
        for r in rows:
            m[r['id']] = (r.get('operator_ref'), r.get('line_ref'))
        if len(rows) < PAGE:
            break
        offset += PAGE
    print(f'route→operator: {len(m)} מסלולים', flush=True)
    return m


def rides_api(day, routes):
    """(מפעיל, קו, רכב, שעת יציאה) לכל נסיעת SIRI של היום — מה-API של דאטאבוס (SRC=api, להשוואה)."""
    # שעה אחר שעה ולא כל היום בבת אחת (07.10): דפדוף עמוק — עשרות אלפי שורות של יום שלם —
    # איטי בשרת של דאטאבוס ונכשל שם ב-500 (4.10 נכשל שוב ושוב). בחלון של שעה ההיסט נשאר קטן
    for h in range(24):
        frm, to = f'{day}T{h:02d}:00:00+02:00', f'{day}T{h:02d}:59:59+02:00'
        offset = 0
        while True:
            rows = get('/siri_rides/list', limit=PAGE, offset=offset,
                       scheduled_start_time_from=frm, scheduled_start_time_to=to,
                       order_by='id asc')
            for r in rows:
                ent = routes.get(r.get('siri_route_id'))
                if ent is not None:
                    yield ent[0], ent[1], (r.get('vehicle_ref') or '').strip(), r.get('scheduled_start_time') or ''
            if len(rows) < PAGE:
                break
            offset += PAGE
            if MONTHS_ONLY:
                time.sleep(PAUSE)   # מילוי היסטורי — בעדינות, לא להעמיס על דאטאבוס


def rides_s3(day):
    """אותו דבר מקובצי ה-SIRI הגולמיים ב-S3 (שלמה 30.10: בלי עומס על השרת של דאטאבוס)."""
    import siri_s3
    for r in siri_s3.day_rides(day):
        yield r['operator_ref'], r['line_ref'], r['vehicle_ref'], r['scheduled_start_time']


def day_rides(day, routes):
    """רשימת הנסיעות של היום — מ-S3 (ברירת המחדל) או מה-API (SRC=api)."""
    return list(rides_api(day, routes) if SRC == 'api' else rides_s3(day))


# כמה קווים נשמרים לכל רכב: רשימת הקווים (vals[4], לשיוך ערים) ורישום "קו → חודשים" (vals[6]).
# כשהרשימה מלאה יוצא הקו שהרכב לא שירת הכי הרבה זמן, כדי שקו חדש (עיר חדשה) תמיד ייכנס;
# vals[7] = 1 — קו כלשהו יצא או לא נכנס, כלומר הרשימה חלקית.
LINES_MAX = 40
LM_MAX = 60


def line_bits(ent):
    """מסיכת החודשים של רשומת "קו → חודשים": [ראשון, אחרון] — כל החודשים ביניהם (רשומה ישנה, או רצף בלי חורים);
    [ראשון, אחרון, מסיכה] — רק החודשים שבמסיכה (ביט 0 = החודש הראשון)."""
    a, b = ent[0], ent[1]
    if len(ent) > 2:
        return ent[2] << a
    return ((1 << (b + 1)) - 1) ^ ((1 << a) - 1)


def note_line(cur, line, mi):
    """הרכב שירת את הקו בחודש mi: רשימת הקווים (cur[4]) ורישום החודשים של הקו (cur[6])."""
    lm = cur[6]
    k = str(line)
    ent = lm.get(k)
    if ent is None:
        if len(lm) >= LM_MAX:
            old = min(lm, key=lambda x: (lm[x][1], lm[x][0]))
            if lm[old][1] >= mi:     # מילוי לאחור: הקו הישן לא דוחק קו שפעל מאוחר יותר
                cur[7] = 1
                ent = None
            else:
                del lm[old]
                cur[7] = 1
                ent = lm[k] = [mi, mi]
        else:
            ent = lm[k] = [mi, mi]
    elif not (ent[0] <= mi <= ent[1] and (len(ent) == 2 or ent[2] >> (mi - ent[0]) & 1)):
        a, b = min(ent[0], mi), max(ent[1], mi)
        rel = (line_bits(ent) | 1 << mi) >> a
        ent[:] = [a, b] if rel == (1 << (b - a + 1)) - 1 else [a, b, rel]
    if line in cur[4]:
        return
    if len(cur[4]) >= LINES_MAX:
        def last(x):
            e = lm.get(str(x))
            return e[1] if e else -1
        old = min(cur[4], key=last)
        if ent is None or last(old) >= mi:
            cur[7] = 1
            return
        cur[4].remove(old)
        cur[7] = 1
    cur[4].append(line)


def scan_day(day, routes, state):
    """כל נסיעות ה-SIRI של יום אחד → ראשון/אחרון + ספירת נסיעות לכל רכב."""
    n = 0
    today = {}   # key -> מספר נסיעות היום
    for op, line, v, _ in day_rides(day, routes):
        n += 1
        if not v or v == '0':
            continue
        if op is None:
            continue
        key = f'{op}:{v}'
        cur = state.get(key)
        if cur is None:
            cur = state[key] = [day, day, 0, 0, [], 0, {}, 0]
        else:
            if len(cur) < 8:   # מצב ישן — הרחבה הדרגתית
                while len(cur) < 7:
                    cur.append([] if len(cur) == 4 else ({} if len(cur) == 6 else 0))
                cur.append(1 if len(cur[4]) >= LINES_MAX or len(cur[6]) >= LM_MAX else 0)
            if day < cur[0]:
                cur[0] = day
            if day > cur[1]:
                cur[1] = day
        # באיזה חודש הרכב פעל — ביט במסיכה (לספירה חודשית בערים)
        mi = int(day[:4]) * 12 + int(day[5:7]) - 1 - MBASE
        cur[5] |= 1 << mi
        if line:
            note_line(cur, line, mi)
        today[key] = today.get(key, 0) + 1
    if not MONTHS_ONLY:
        for key, cnt in today.items():   # צבירה: סך נסיעות + ימי פעילות שנמדדו
            cur = state[key]
            cur[2] += cnt
            cur[3] += 1
    print(f'{day}: {n} נסיעות', flush=True)


def mark_lm_day(root, day):
    """מוסיף יום לרשימת טווחי הימים שנסרקו עם רישום החודשים לכל קו
    (root['lm_cov'] = [[מ, עד], ...] — טווחים רציפים, ממוזגים)."""
    cov = root.setdefault('lm_cov', [])
    d = datetime.date.fromisoformat(day)
    prev = (d - datetime.timedelta(days=1)).isoformat()
    nxt = (d + datetime.timedelta(days=1)).isoformat()
    for r in cov:
        if r[0] <= day <= r[1]:
            return
    for r in cov:
        if r[1] == prev:
            r[1] = day
            break
        if r[0] == nxt:
            r[0] = day
            break
    else:
        cov.append([day, day])
    cov.sort()
    # מיזוג טווחים שנפגשו
    merged = []
    for r in cov:
        if merged and (merged[-1][1] >= r[0] or
                       (datetime.date.fromisoformat(merged[-1][1])
                        + datetime.timedelta(days=1)).isoformat() == r[0]):
            merged[-1][1] = max(merged[-1][1], r[1])
        else:
            merged.append(list(r))
    root['lm_cov'] = merged


def build_output(state):
    """קיבוץ לפי מפעיל לקובץ שהאתר קורא. פורמט v2:
    [לוחית, ראשון, אחרון, ממוצע-נסיעות-ליום] + העשרה שנוספת אחר כך."""
    ops = {}
    for key, vals in state.items():
        first, last = vals[0], vals[1]
        rides = vals[2] if len(vals) > 2 else 0
        dcount = vals[3] if len(vals) > 3 else 0
        avg = round(rides / dcount, 1) if dcount else None
        op_s, v = key.split(':', 1)
        op = int(op_s)
        # רק מפעיל שמופיע ברשימה הרשמית, ושאינו רכבת/רק"ל/מונית
        name = NAMES.get(op)
        if not name or any(w in name for w in EXCLUDE_WORDS):
            continue
        ops.setdefault(op, []).append([v, first, last, avg])
    out = []
    for op, vehicles in sorted(ops.items()):
        vehicles.sort(key=lambda x: x[0])
        out.append({'ref': op, 'name': NAMES.get(op, f'מפעיל {op}'),
                    'vehicles': vehicles})
    return {'updated': TODAY.isoformat(), 'retire_days': RETIRE_DAYS,
            'v': 2, 'operators': out}


def flush_site(state):
    """עדכון ביניים באמצע ריצה ארוכה: בנייה, העשרה, קומיט ודחיפה לאתר.
    כל כשל כאן אינו מפיל את הסריקה — הנתונים ממשיכים להצטבר."""
    import subprocess
    jdump(build_output(state), OUT)
    try:
        subprocess.run([sys.executable, 'tools/fleet_enrich_gov.py'],
                       check=True, timeout=1500)
    except Exception as e:  # noqa: BLE001
        print(f'  העשרת-ביניים נכשלה: {e}', flush=True)
    try:
        # ניקוי rebase שנקטע בעדכון קודם — אחרת כל פעולות ה-git ייתקעו
        subprocess.run(['git', 'rebase', '--abort'],
                       check=False, capture_output=True)
        subprocess.run(['git', 'add', 'fleet/data'], check=True)
        subprocess.run(['git', '-c', 'user.name=fleet-bot',
                        '-c', 'user.email=noreply@github.com',
                        'commit', '-m', 'data: fleet — עדכון ביניים תוך כדי סריקה'],
                       check=True)
        subprocess.run(['git', 'pull', '--rebase', 'origin', 'main'], check=True)
        subprocess.run(['git', 'push'], check=True)
        print('  עדכון ביניים נדחף לאתר ✓', flush=True)
    except Exception as e:  # noqa: BLE001
        subprocess.run(['git', 'rebase', '--abort'],
                       check=False, capture_output=True)
        print(f'  דחיפת-ביניים לא בוצעה ({e}) — יתאחד בעדכון הבא', flush=True)


def main():
    os.makedirs(OUTDIR, exist_ok=True)
    root = {}
    if os.path.exists(STATE):
        with open(STATE, encoding='utf-8') as f:
            root = json.load(f)
    state = root.setdefault('vehicles', {})
    # ברירת המחדל של FROM: היום שאחרי האחרון שנסרק (scanned_to) — כך ריצה
    # חודשית מכסה בדיוק את החודש שעבר, בלי חפיפה שסופרת נסיעות פעמיים
    # ובלי חורים. גיבוי (מצב ישן בלי המצביע): 8 ימים אחורה, כמו פעם.
    frm = FROM
    if not os.environ.get('FROM') and root.get('scanned_to') and not MONTHS_ONLY:
        frm = (datetime.date.fromisoformat(root['scanned_to'])
               + datetime.timedelta(days=1)).isoformat()
    print(f'סריקה {frm} → {TO}{" (חודשים בלבד)" if MONTHS_ONLY else ""}'
          f' · מצב קיים: {len(state)} רכבים', flush=True)
    if frm > TO:
        print('אין ימים חדשים לסריקה', flush=True)
        return

    load_agency_names()
    # מיפוי המסלולים של ה-API נדרש רק במסלול ה-API (S3 נותן מפעיל וקו בכל רשומה)
    routes = route_operator_map() if SRC == 'api' else {}
    t0 = time.time()
    start = datetime.date.fromisoformat(frm)
    end = datetime.date.fromisoformat(TO)
    # מילוי החודשים רץ מהחדש לישן: כל עצירה משאירה רצף רציף מלמעלה,
    # והמצביע months_done מתקדם אחרי כל יום — ריצה איטית לעולם לא נתקעת
    day = end if MONTHS_ONLY else start
    step = -1 if MONTHS_ONLY else 1
    scanned = []
    while start <= day <= end:
        if MAX_MIN and (time.time() - t0) / 60 > MAX_MIN:
            print(f'MAX_MIN — עצירה נקייה לפני {day}', flush=True)
            break
        try:
            scan_day(day.isoformat(), routes, state)
        except Exception as e:  # noqa: BLE001
            # יום ישן שחסרים בו קבצים ב-S3 (תקלה אצל דאטאבוס) לא יתמלא לעולם: בלי זה הסריקה נתקעה עליו
            # כל יום מחדש (18.11.2026, 1392 קבצים מתוך 1440, חודש שלם בלי עדכון). יום כזה, אחרי שבוע, נסרק
            # עם מה שיש, בלי סף (19.11 היו רק 547), ומסומן כסרוק, והסריקה ממשיכה לימים שאחריו
            if not MONTHS_ONLY and (TODAY - day).days > 7 and 'קבצי דקה' in str(e):
                print(f'::warning::{day}: {e} — יום ישן, נסרק עם הקבצים שיש', flush=True)
                try:
                    import siri_s3
                    siri_s3.MIN_FILES = 0
                    scan_day(day.isoformat(), routes, state)
                finally:
                    siri_s3.MIN_FILES = 1400
                scanned.append(day.isoformat())
                mark_lm_day(root, day.isoformat())
                root['scanned_to'] = max(root.get('scanned_to') or '', day.isoformat())
                jdump(root, STATE)
                day += datetime.timedelta(days=step)
                continue
            # תקלה בשרת: עצירה נקייה ושמירת הימים שהושלמו. היום שנכשל לא מסומן כסרוק
            # ויסרק שוב בריצה הבאה; מה שנכתב ממנו (ראשון/אחרון, קווים, חודשים) לא משתנה
            # בסריקה חוזרת, וספירת הנסיעות נוספת רק בסוף יום שהושלם
            print(f'::warning::הנתונים של {day} לא נקראו ({e}) — שומר {len(scanned)} ימים שהושלמו וממשיך בריצה הבאה', flush=True)
            break
        scanned.append(day.isoformat())
        # אילו ימים כבר נסרקו עם רישום "קו → חודשים" (לכיסוי של מסך המעברים)
        mark_lm_day(root, day.isoformat())
        if MONTHS_ONLY:
            prev = root.get('months_done')
            root['months_done'] = min(prev, day.isoformat()) if prev else day.isoformat()
        else:
            root['scanned_to'] = max(root.get('scanned_to') or '', day.isoformat())
        # שמירת ביניים כל יום — ריצה שנקטעת לא מאבדת כלום
        jdump(root, STATE)
        # דחיפת עדכון חי לאתר תוך כדי הריצה
        if FLUSH_DAYS and len(scanned) % FLUSH_DAYS == 0:
            flush_site(state)
        day += datetime.timedelta(days=step)

    jdump(root, STATE)
    # במצב חודשים-בלבד אסור לכתוב את fleet.json: הכתיבה כאן דרסה את
    # הקובץ המועשר (שנתון/דגם/סוג מהמאגר הממשלתי) בגרסה חשופה, כי
    # ה-workflow של החודשים לא מריץ את שלב ההעשרה — "דגם נעלם" באתר
    if not MONTHS_ONLY:
        jdump(build_output(state), OUT)
    print(f'סיום: {len(state)} רכבים · {len(scanned)} ימים נסרקו', flush=True)


if __name__ == '__main__':
    sys.exit(main())
