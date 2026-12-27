#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""מדד אמינות הרכבת — מנתוני דאטאבוס, בקשת שלמה 04.09.2026.

מקור הנתונים (שלמה 30.10): ארכיון ה-GTFS וקובצי ה-SIRI הגולמיים של דאטאבוס ב-S3 (fetch_day_s3),
בלי עומס על ה-API שלהם. RAIL_SRC=api — המסלול הישן מול ה-API, להשוואה בלבד.

לכל יום נשלפות כל נסיעות רכבת ישראל שבלו"ז (GTFS, מפעיל 2) עם תחנותיהן
וזמני ההגעה המתוכננים, וכל שידורי המיקום של הרכבות (SIRI, מפעיל 2). שידורי
כל נסיעה מוצמדים לנסיעת הלו"ז שלה (לפי המזהה שדאטאבוס קבע, ובהיעדרו לפי
קו + שעת יציאה), ולכל תחנה נאמד זמן ההגעה בפועל: השידור הראשון בנקודת
ההתקרבות הקרובה ביותר לתחנה (עד 150 מ' מהמרחק המזערי, בחלון של ±45 דקות
סביב הזמן המתוכנן, ורק אם ההתקרבות עד 500 מ'). האיחור = ההגעה שנאמדה פחות
המתוכנן. שידורי הרכבות מקוטעים (המיקום נתקע, קטעים בלי שידור, והשידור
נפסק לרוב לפני היעד), לכן "איחור הנסיעה" הוא האיחור בתחנה האחרונה שנמדדה,
והקובץ מציין עד איזו תחנה נמדדה. רכבת נחשבת "בזמן" באיחור של עד 5 דקות.

תוצרים (rail/data):
  days/YYYY-MM-DD.json — פירוט הנסיעות והתחנות של היום (לעמוד היום/הנסיעה)
  index.json           — סיכום יומי מצטבר: שיעור בזמן, איחור ממוצע/חציוני,
                         התפלגות, לפי קו/תחנה/שעה
  stations.json        — קוד תחנה → שם ומיקום
  state.json           — כמה ימים נותרו בטווח שהתבקש (לשרשור ריצות)

FROM/TO (YYYY-MM-DD; ברירת מחדל: משלושה ימים אחורה עד אתמול, שעון ישראל;
ימים שכבר קיימים מדולגים) · MAX_MIN — עצירה
נקייה אחרי X דקות (0 = בלי מגבלה) · DRY=1 — ניתוח והדפסה בלי כתיבה ·
REDO=1 — חישוב מחדש גם לימים שכבר קיימים.
"""
import concurrent.futures
import datetime
import json
import math
import os
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

IL = ZoneInfo('Asia/Jerusalem')
API = 'https://open-bus-stride-api.hasadna.org.il'
OUTDIR = os.environ.get('OUTDIR', 'rail/data')
DAYS = f'{OUTDIR}/days'
INDEX = f'{OUTDIR}/index.json'
STATIONS = f'{OUTDIR}/stations.json'
STATE = f'{OUTDIR}/state.json'
# המפעילים: '2' — רכבת ישראל (ברירת המחדל). הרכבות הקלות (שלמה 28.11): RAIL_OPS=21,22 — כפיר
# (ירושלים, נכנס ל-SIRI הציבורי רק בערב 18.11; ייכנס לבד כשישדר) ותבל (גוש דן), עם OUTDIR=unreleased/light-rail/data
OP = os.environ.get('RAIL_OPS', '2')
OPS = set(OP.split(','))
LIGHT = OPS != {'2'}
LR_CITY = {'21': 'ירושלים', '22': 'גוש דן'}
PAGE = 10000
# בלמים כלפי דאטאבוס (שלמה 04.09): בקשה אחת בכל פעם, המתנה קצרה בין בקשות,
# ועצירה מיידית על שגיאת עומס (503/429) במקום ניסיונות חוזרים
WORKERS = int(os.environ.get('RAIL_WORKERS', '1'))
PAUSE = float(os.environ.get('RAIL_PAUSE', '0.5'))
MAX_MIN = float(os.environ.get('MAX_MIN', '0'))
DRY = os.environ.get('DRY') == '1'
REDO = os.environ.get('REDO') == '1'
NOW_IL = datetime.datetime.now(IL)
YESTERDAY = (NOW_IL - datetime.timedelta(days=1)).date()
# ברירת המחדל מתחילה שלושה ימים אחורה: יום שנכשל או יצא ריק (דאטאבוס עדיין לא
# קלט אותו, כמו 06.09) מושלם בריצה הבאה; ימים שכבר קיימים מדולגים (needs)
FROM = datetime.date.fromisoformat(os.environ.get('FROM') or (YESTERDAY - datetime.timedelta(days=3)).isoformat())
TO = datetime.date.fromisoformat(os.environ.get('TO') or YESTERDAY.isoformat())

# כללי ההצמדה
MAX_DIST = 2000       # מ' — שידור רחוק מזה אינו "ליד התחנה"
NEAR_BUFFER = 150     # מ' — כל השידורים עד כאן מעל המרחק המזערי הם "בתחנה"
# התקרבות רחוקה מזה אינה נספרת. האבחון (03.09) הראה שהמיקום "נתקע" לעיתים
# בתחנה לחצי שעה בזמן שהרכבת כבר נוסעת, ונקודה תקועה כזו נמדדה גם בתחנה
# השכנה (1.6 ק"מ). 500 מ' מבטיח שהשידור באמת מהתחנה עצמה.
SOLID_DIST = 500
TIME_WIN = 45 * 60    # שניות — חלון סביב הזמן המתוכנן
ONTIME_MAX = 5.0      # דקות — "בזמן": איחור עד 5 דקות
# גרסת מבנה הקובץ היומי — יום שנכתב בגרסה ישנה מחושב מחדש מעצמו. ברכבת הקלה 3 (27.12): הימים שחושבו מה-API
# של דאטאבוס כשהארכיון היה סגור (24.12–26.12), שבהם רוב נסיעות כפיר לא הוצמדו (split_zero_rides), יחושבו מחדש.
# 4 (27.12): סיכום לכל עיר ב-index.json (cities) ועיר לכל תחנה ב-stations.json — לבורר העיר בדף.
# 5 (27.12): הגעות מוקדמות (e) וקווים שפועלים בלי לשדר (dark)
FMT = 5 if LIGHT else 2
BUCKETS = ((-1e9, 5), (5, 10), (10, 20), (20, 1e9))   # דקות; הראשון = בזמן
# הרכבת הקלה (שלמה 27.12): "הקדימו" — הגיעו יותר מ-3 דקות לפני הזמן בלו"ז. נספרות גם בתוך "בזמן" (BUCKETS
# לא משתנים), כדי שהמדד הראשי יישאר כמו שהיה; הגעה מוקדמת ליעד מראה בדרך כלל זמן עודף בלו"ז
EARLY_MIN = 3.0
T0 = time.time()
# מקור הנתונים: s3 — ארכיון ה-GTFS וקובצי ה-SIRI של דאטאבוס ב-S3 (ברירת מחדל); api — ה-API שלהם (להשוואה)
def _src():
    if os.environ.get('RAIL_SRC'):
        return os.environ['RAIL_SRC']
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from siri_s3 import s3_open
    if s3_open():
        return 's3'
    print('הארכיון של דאטאבוס סגור — הנתונים מה-API שלהם', flush=True)
    return 'api'


SRC = _src()   # בלי הגדרה: s3, וכשהארכיון סגור (מ-23.12.2026) — api, כמו עד 30.10


def log(*a):
    print(*a, flush=True)


def elapsed_min():
    return (time.time() - T0) / 60


def jload(p, d):
    try:
        return json.load(open(p, encoding='utf-8'))
    except Exception:  # noqa: BLE001
        return d


def jdump(obj, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = f'{path}.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def get(path, **params):
    url = f'{API}{path}?' + urllib.parse.urlencode(params)
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'kav-bochan-rail/1.0'})
            with urllib.request.urlopen(req, timeout=300) as r:
                data = json.load(r)
            time.sleep(PAUSE)
            return data
        except urllib.error.HTTPError as e:
            body = ''
            try:
                body = e.read().decode('utf-8', 'ignore')[:400]
            except Exception:  # noqa: BLE001
                pass
            # עומס בשרת (503/429) — לא ממשיכים להציק: הריצה נכשלת והלילה הבא ינסה שוב
            if e.code in (429, 503):
                raise RuntimeError(f'השרת מאותת על עומס (HTTP {e.code}) — עצירה') from None
            # שגיאת לקוח (4xx) לא תשתפר בניסיון חוזר — נכשלים מיד עם הסבר השרת
            if 400 <= e.code < 500 or attempt == 5:
                raise RuntimeError(f'HTTP {e.code} {url[:200]} … {body}') from None
            log(f'  retry {attempt + 1}: HTTP {e.code} {body[:120]}')
            time.sleep(5 * (attempt + 1))
        except Exception as e:  # noqa: BLE001 — רשת/‏5xx: ננסה שוב בהדרגה
            if attempt == 5:
                raise
            log(f'  retry {attempt + 1}: {e}')
            time.sleep(5 * (attempt + 1))


def fetch_all(path, **params):
    """כל הרשומות — בעמודים של PAGE לפי מזהה עולה."""
    out = []
    offset = 0
    while True:
        rows = get(path, limit=PAGE, offset=offset, order_by='id asc', **params)
        out.extend(rows)
        if len(rows) < PAGE:
            return out
        offset += PAGE


def iso(dt):
    return dt.isoformat(timespec='seconds')


def ts(s):
    """זמן ISO של דאטאבוס → שניות מאז epoch (None כשאין)."""
    if not s:
        return None
    try:
        return datetime.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
    except ValueError:
        return None


def hav(lat1, lon1, lat2, lon2):
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


# ---------------------------------------------------------------- שליפה
def fetch_scheduled_stops(ride_ids, start, end):
    stops = []
    for i in range(0, len(ride_ids), 30):
        batch = ride_ids[i:i + 30]
        rows = fetch_all('/gtfs_ride_stops/list',
                         gtfs_ride_ids=','.join(map(str, batch)),
                         # ה-API מחייב חלון זמן בשליפה של כמה נסיעות יחד.
                         arrival_time_from=iso(start),
                         arrival_time_to=iso(end + datetime.timedelta(hours=3)))
        missing = set(batch) - {r.get('gtfs_ride_id') for r in rows}
        if missing:
            raise ValueError(f'חסרות תחנות ל-{len(missing)} נסיעות — היום לא יפורסם חלקית')
        stops.extend(rows)
        log(f'  תחנות: {min(i + 30, len(ride_ids))}/{len(ride_ids)} נסיעות')
    return stops


def archive_schedule(d, start):
    """הלו"ז של הרכבת ליום d מקובץ ה-GTFS היומי בארכיון של דאטאבוס (S3), באותו מבנה כמו
    gtfs_ride_stops של ה-API. גיבוי: לפעמים דאטאבוס לא טוען את הלו"ז של יום שלם למאגר שלו
    (8.10 — "אין נסיעות רכבת", בפעם השלישית, שלמה 09.10), בזמן שהקובץ עצמו כבר בארכיון.
    מזהי הנסיעות שליליים (אינם של דאטאבוס) — שידורי ה-SIRI מוצמדים לפי קו + שעת יציאה."""
    import re
    import gtfs_zip as gz
    url = gz.archive_url(d)
    m = gz.central_dir(url)
    h, rows = gz.member_rows(url, m, 'routes.txt')
    routes = {r[h['route_id']]: r for r in rows if r[h['agency_id']].strip() in OPS}
    rh = h
    h, rows = gz.member_rows(url, m, 'calendar.txt')
    ymd, wd = d.strftime('%Y%m%d'), ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'][d.weekday()]
    active = {r[h['service_id']] for r in rows if r[h['start_date']] <= ymd <= r[h['end_date']] and r[h[wd]] == '1'}
    h, rows = gz.member_rows(url, m, 'trips.txt')
    trips = {r[h['trip_id']]: r[h['route_id']] for r in rows if r[h['route_id']] in routes and r[h['service_id']] in active}
    log(f'  ארכיון GTFS: {len(routes)} מסלולי רכבת, {len(trips)} נסיעות ביום הזה')
    if not trips:
        return []
    keys = {t.encode() for t in trips}
    h, st = gz.member_lines(url, m, 'stop_times.txt', lambda k: k in keys)
    need = {r[h['stop_id']] for r in st}
    sh, rows = gz.member_rows(url, m, 'stops.txt')
    stops = {}
    for r in rows:
        if r[sh['stop_id']] in need:
            desc = r[sh['stop_desc']] if 'stop_desc' in sh else ''
            cm = re.search(r'עיר:\s*(.*?)\s*(?:רציף:|קומה:|$)', desc)
            stops[r[sh['stop_id']]] = (r[sh.get('stop_code', sh['stop_id'])], r[sh['stop_name']],
                                       float(r[sh['stop_lat']]), float(r[sh['stop_lon']]), cm.group(1) if cm else '')

    # ברכבת הקלה לכל תחנה שני רציפים (מק"ט לכל כיוון) באותו שם — תחנה אחת בדף, לפי שם ועיר.
    # המיקום בכל נסיעה נשאר של הרציף שלה; רק המק"ט מאוחד
    canon = {}
    if LIGHT:
        for sid, sp in sorted(stops.items(), key=lambda kv: str(kv[1][0])):
            k = (sp[1], sp[4])
            canon.setdefault(k, sp[0])
            stops[sid] = (canon[k],) + sp[1:]

    def line_name(rid):
        long = routes[rid][rh['route_long_name']]
        if not LIGHT:
            return long
        # "גוש דן · קו 1 · תחנה מרכזית פתח תקווה<->הקוממיות" — אותו מספר קו קיים בשתי הערים
        long = re.sub(r'-\d+#?$', '', long.strip())   # "…-בת ים-10" — קוד הכיוון והחלופה בסוף התיאור
        city = LR_CITY.get(routes[rid][rh['agency_id']].strip(), '')
        return f"{city} · קו {routes[rid][rh['route_short_name']].strip()} · {long}"

    def at(hms):
        hh, mm, ss = (int(x) for x in hms.strip().split(':'))
        return (start + datetime.timedelta(hours=hh, minutes=mm, seconds=ss)).isoformat()

    by_trip = {}
    for r in st:
        by_trip.setdefault(r[h['trip_id']], []).append(r)
    out = []
    for n, (tid, rs) in enumerate(sorted(by_trip.items())):
        rs.sort(key=lambda r: int(r[h['stop_sequence']]))
        rid = trips[tid]
        first = at(rs[0][h['departure_time']])
        for r in rs:
            sp = stops.get(r[h['stop_id']])
            if not sp:
                continue
            out.append({'gtfs_ride_id': -(n + 1), 'stop_sequence': int(r[h['stop_sequence']]),
                        'arrival_time': at(r[h['arrival_time']]), 'departure_time': at(r[h['departure_time']]),
                        'gtfs_ride__start_time': first, 'gtfs_route__line_ref': int(rid),
                        'gtfs_route__route_long_name': line_name(rid),
                        'gtfs_stop__code': int(sp[0]) if str(sp[0]).isdigit() else sp[0], 'gtfs_stop__name': sp[1],
                        'gtfs_stop__lat': sp[2], 'gtfs_stop__lon': sp[3], 'gtfs_stop__city': sp[4]})
    return out


def fetch_day_s3(d):
    """אותו יום בלי ה-API של דאטאבוס (שלמה 30.10): הלו"ז מקובץ ה-GTFS היומי שבארכיון ב-S3
    (archive_schedule), והשידורים מקובצי ה-SIRI הגולמיים ב-S3 (siri_s3). נסיעת SIRI מוצמדת
    לנסיעת הלו"ז לפי קו + שעת יציאה (LineRef = route_id, OriginAimedDepartureTime = היציאה מהמוצא)."""
    import siri_s3
    start = datetime.datetime.combine(d, datetime.time(0), tzinfo=IL)
    end = start + datetime.timedelta(days=1)
    stops = archive_schedule(d, start)
    s0, s1 = start.timestamp(), end.timestamp()
    stops = [s for s in stops if s0 - 1 <= (ts(s.get('gtfs_ride__start_time')) or 0) < s1]
    log(f'  לו"ז (ארכיון GTFS): {len(stops)} תחנות-נסיעה ({elapsed_min():.1f} דק׳)')
    if not stops:
        raise ValueError('אין נסיעות רכבת בקובץ ה-GTFS של היום בארכיון — ננסה שוב בריצה הבאה')
    locs = siri_s3.vehicle_locations(OP, start, end)
    log(f'  שידורים: {len(locs)} ({elapsed_min():.1f} דק׳)')
    return start, stops, locs


def ride_name(first):
    """שם הקו של נסיעה מתחנת-הנסיעה הראשונה שלה. ברכבת הקלה מה-API של דאטאבוס השם בלי העיר (archive_schedule
    מוסיף אותה) — בלעדיה הנסיעה לא שייכת לעיר בדף."""
    raw = (first.get('gtfs_route__route_long_name') or '').strip()
    if LIGHT and not ride_city(raw) and LR_CITY.get(str(first.get('gtfs_route__operator_ref'))):
        short = str(first.get('gtfs_route__route_short_name') or '').strip()
        raw = f"{LR_CITY[str(first.get('gtfs_route__operator_ref'))]} · קו {short} · {raw}"
    return raw


def live_lines(stops, locs):
    """הרכבת הקלה: קו שלא שידר כלל באותו יום (קו 2 של תבל, הקווים החדשים בירושלים) — לא "רכבות בלי שידור"
    אלא קו שאין לו זמן אמת בכלל; בלעדיו הוא היה נספר כמחצית מהנסיעות. כשיתחיל לשדר — ייכנס לבד.
    מחזיר (התחנות של הקווים ששידרו, הקווים שלא שידרו). הקווים שלא שידרו — לפי עיר ומספר קו (שני הכיוונים
    יחד): [{'c': עיר, 'ln': מספר הקו, 'rides': נסיעות בלו"ז}], ו-'part': 1 כשכיוון אחר של אותו קו כן שידר.
    ברכבת ישראל — (stops, None) בלי שינוי."""
    if not LIGHT:
        return stops, None
    live = {l.get('siri_route__line_ref') for l in locs}
    n0 = len({s.get('gtfs_route__line_ref') for s in stops})
    names, rides = {}, {}
    for s in stops:
        lr = s.get('gtfs_route__line_ref')
        if lr not in names:
            p = ride_name(s).split(' · ')
            names[lr] = (p[0] if ride_city(p[0]) else '', p[1].replace('קו', '', 1).strip() if len(p) > 2 else p[0])
        rides.setdefault(lr, set()).add(s.get('gtfs_ride_id'))
    dark = {}
    for lr, key in names.items():
        o = dark.setdefault(key, {'c': key[0], 'ln': key[1], 'rides': 0, 'dark': 0, 'live': 0})
        if lr in live:
            o['live'] += 1
        else:
            o['dark'] += 1
            o['rides'] += len(rides[lr])
    dark = [dict({k: o[k] for k in ('c', 'ln', 'rides')}, **({'part': 1} if o['live'] else {}))
            for _, o in sorted(dark.items(), key=lambda kv: (kv[0][0], kv[0][1].zfill(4))) if o['dark']]
    stops = [s for s in stops if s.get('gtfs_route__line_ref') in live]
    log(f'  קווים עם שידורים: {len({s.get("gtfs_route__line_ref") for s in stops})} מתוך {n0}'
        + (' · בלי שידור: ' + ', '.join(f"{x['c']} {x['ln']}" for x in dark) if dark else ''))
    if not stops:
        raise ValueError('אף קו של הרכבת הקלה לא שידר ביום הזה')
    return stops, dark


def fetch_day(d):
    if SRC != 'api':
        return fetch_day_s3(d)
    start = datetime.datetime.combine(d, datetime.time(0), tzinfo=IL)
    end = start + datetime.timedelta(days=1)
    # מזהי הנסיעות מצמצמים את שאילתת התחנות לפני צירוף טבלאות המסלולים.
    # סינון תחנות לפי קו+מפעיל+תאריך בלבד גרם ל-statement timeout (23.09).
    scheduled = fetch_all('/gtfs_rides/list', gtfs_route__operator_refs=OP,
                          gtfs_route__date_from=d.isoformat(), gtfs_route__date_to=d.isoformat())
    s0, s1 = start.timestamp(), end.timestamp()
    scheduled = [r for r in scheduled if s0 - 1 <= (ts(r.get('start_time')) or 0) < s1]
    ride_ids = sorted({r['id'] for r in scheduled})
    line_refs = sorted({r['gtfs_route__line_ref'] for r in scheduled
                        if r.get('gtfs_route__line_ref') is not None})
    log(f'  נסיעות רכבת בלו"ז: {len(ride_ids)} ({len(line_refs)} מזהי קו)')
    stops = fetch_scheduled_stops(ride_ids, start, end) if ride_ids else []
    if not stops:
        # דאטאבוס לא טען את הלו"ז של היום (גם 06.09, 08.10) — הלו"ז נבנה מקובץ ה-GTFS שבארכיון
        log('  דאטאבוס בלי לו"ז ליום הזה — בונה אותו מקובץ ה-GTFS היומי שבארכיון')
        try:
            stops = archive_schedule(d, start)
        except Exception as e:  # noqa: BLE001
            log(f'  קריאת הארכיון נכשלה: {e!r}')
            stops = []
        line_refs = sorted({s['gtfs_route__line_ref'] for s in stops})
        if not stops:
            raise ValueError('אין נסיעות רכבת ביום הזה, גם לא בארכיון — ננסה שוב בריצה הבאה')
    s0, s1 = start.timestamp(), end.timestamp()
    stops = [s for s in stops if (ts(s.get('gtfs_ride__start_time')) or 0) >= s0 - 1
             and (ts(s.get('gtfs_ride__start_time')) or 0) < s1]
    log(f'  לו"ז: {len(stops)} תחנות-נסיעה ({elapsed_min():.1f} דק׳)')
    if not stops:
        # 06.09: 685 מסלולים אבל 0 תחנות-נסיעה — דאטאבוס עדיין לא קלט את היום.
        # לא כותבים יום ריק; הריצה הבאה תנסה שוב
        raise ValueError('אין תחנות-נסיעה בלו"ז — דאטאבוס עדיין לא קלט את היום, ננסה שוב בריצה הבאה')

    # השידורים: קודם רשימת נסיעות ה-SIRI של היום (בקשה אחת), ואז השידורים
    # בקבוצות של 25 נסיעות — כ-30 בקשות במקום אחת לכל רכבת (שלמה 04.09:
    # לא להעמיס על דאטאבוס). אם השרת מסרב — נפילה חזרה לשליפה לפי קו.
    locs = []
    try:
        rides = fetch_all('/siri_rides/list', siri_route__operator_refs=OP,
                          scheduled_start_time_from=iso(start), scheduled_start_time_to=iso(end))
        ids = sorted({r['id'] for r in rides if r.get('id') is not None})
        if not ids:
            raise ValueError('אין נסיעות SIRI')
        batches = [ids[i:i + 25] for i in range(0, len(ids), 25)]
        with concurrent.futures.ThreadPoolExecutor(max_workers=WORKERS) as ex:
            for rows in ex.map(lambda b: fetch_all('/siri_vehicle_locations/list',
                                                   siri_rides__ids=','.join(map(str, b))), batches):
                locs.extend(rows)
        log(f'  שידורים: {len(locs)} ל-{len(ids)} נסיעות SIRI ב-{len(batches)} בקשות ({elapsed_min():.1f} דק׳)')
    except Exception as e:  # noqa: BLE001
        log(f'  שליפה לפי קבוצות נסיעות נכשלה ({e!r}) — חזרה לשליפה לפי קו')
        locs = []

        def locs_of(lr):
            return fetch_all('/siri_vehicle_locations/list',
                             siri_routes__line_ref=str(lr), siri_routes__operator_ref=OP,
                             siri_rides__scheduled_start_time_from=iso(start),
                             siri_rides__scheduled_start_time_to=iso(end))

        with concurrent.futures.ThreadPoolExecutor(max_workers=WORKERS) as ex:
            for rows in ex.map(locs_of, line_refs):
                locs.extend(rows)
        log(f'  שידורים: {len(locs)} ({elapsed_min():.1f} דק׳)')
    return start, stops, locs


# ---------------------------------------------------------------- הצמדה
def split_zero_rides(siri, by_ride):
    """הרכבת הקלה מה-API של דאטאבוס: כפיר משדר DatedVehicleJourneyRef "0", ודאטאבוס מאחד את כל הנסיעות של
    קרון בקו ביום לנסיעת SIRI אחת ('<יום>-0', כ-4 שעות), עם שעת היציאה של הראשונה. מפצלים אותה לנסיעות:
    נסיעה חדשה אחרי הפסקה של 8 דקות (הקרון בכיוון השני) או כשהמרחק מתחילת הנסיעה מתאפס. היציאה = השידור
    האחרון לפני שהקרון התרחק 150 מ׳ מהמוצא, ומצמידים לנסיעת הלו"ז של הקו שיצאה הכי קרוב (עד 10 דקות)."""
    starts = {}
    for rid, v in by_ride.items():
        t = ts(v[0].get('departure_time')) or ts(v[0].get('gtfs_ride__start_time'))
        if t is not None:
            starts.setdefault(v[0].get('gtfs_route__line_ref'), []).append((t, rid))
    out, cand = {}, []
    for sid, sr in siri.items():
        if not str(sr.get('jr') or '').endswith('-0'):
            out[sid] = sr
            continue
        fx = sorted(sr['fx'])
        pieces, cur = [], []
        for f, d in zip(fx, [sr['dist'].get(f[0]) for f in fx]):
            if cur and (f[0] - cur[-1][0][0] > 8 * 60 or (d is not None and cur[-1][1] is not None and d < cur[-1][1] - 1000)):
                pieces.append(cur)
                cur = []
            cur.append((f, d))
        if cur:
            pieces.append(cur)
        for k, pc in enumerate(pieces):
            dep = pc[0][0][0]
            for f, d in pc:
                if d is not None and d > 150:
                    break
                dep = f[0]
            for t, rid in starts.get(sr['line'], ()):
                if abs(t - dep) <= 600:
                    cand.append((abs(t - dep), rid, (sid, k), pc, sr))
    used, taken = set(), set()
    for _, rid, key, pc, sr in sorted(cand, key=lambda c: c[0]):
        if rid in used or key in taken:
            continue
        used.add(rid)
        taken.add(key)
        out[key] = dict(sr, g=rid, fx=[f for f, _ in pc])
    return out



def build_rides(stops, locs):
    by_ride = {}
    for s in stops:
        rid = s.get('gtfs_ride_id')
        if rid is None or s.get('gtfs_stop__lat') is None:
            continue
        by_ride.setdefault(rid, []).append(s)
    for v in by_ride.values():
        v.sort(key=lambda s: s.get('stop_sequence') or 0)
    # גיבוי להצמדה: קו + שעת יציאה מתוכננת (כשדאטאבוס לא קבע gtfs_ride_id)
    bykey = {}
    for rid, v in by_ride.items():
        first = v[0]
        for t in (ts(first.get('gtfs_ride__start_time')), ts(first.get('arrival_time')),
                  ts(first.get('departure_time'))):
            if t is not None:
                bykey.setdefault((first.get('gtfs_route__line_ref'), int(t)), rid)
    siri = {}
    for l in locs:
        sid = l.get('siri_ride__id')
        if sid is None or l.get('lat') is None or l.get('lon') is None:
            continue
        t = ts(l.get('recorded_at_time'))
        if t is None:
            continue
        sr = siri.setdefault(sid, {'g': l.get('siri_ride__gtfs_ride_id'),
                                   'line': l.get('siri_route__line_ref'),
                                   'st': ts(l.get('siri_ride__scheduled_start_time')),
                                   'veh': l.get('siri_ride__vehicle_ref'), 'fx': [],
                                   'jr': l.get('siri_ride__journey_ref'), 'dist': {}})
        sr['fx'].append((t, l['lat'], l['lon']))
        sr['dist'][t] = l.get('distance_from_journey_start')
    if LIGHT:
        siri = split_zero_rides(siri, by_ride)
    fixes = {}
    vehs = {}
    n_unmatched = 0
    n_bykey = 0
    for sr in siri.values():
        rid = sr['g'] if sr['g'] in by_ride else None
        if rid is None and sr['st'] is not None:
            rid = bykey.get((sr['line'], int(sr['st'])))
            if rid is not None:
                n_bykey += 1
        if rid is None:
            n_unmatched += 1
            continue
        fixes.setdefault(rid, []).extend(sr['fx'])
        if sr['veh']:
            vehs.setdefault(rid, sr['veh'])
    for v in fixes.values():
        v.sort()
        # כפילויות (אותו שידור בשני snapshots) מסולקות
        w = []
        for f in v:
            if not w or f != w[-1]:
                w.append(f)
        v[:] = w
    log(f'  נסיעות בלו"ז: {len(by_ride)} · נסיעות SIRI: {len(siri)} '
        f'(הוצמדו לפי קו+שעה: {n_bykey}, בלי הצמדה: {n_unmatched}) · עם שידורים: {len(fixes)}')
    return by_ride, fixes, vehs


def station_timing(stop, fx):
    """אומדן הגעה/יציאה בתחנה מתוך השידורים: (הגעה, יציאה, מרחק מזערי, ob)."""
    pt = ts(stop.get('arrival_time'))
    if pt is None:
        return None
    lat, lon = stop['gtfs_stop__lat'], stop['gtfs_stop__lon']
    cands = []
    for t, la, lo in fx:
        if abs(t - pt) > TIME_WIN:
            continue
        dist = hav(lat, lon, la, lo)
        if dist <= MAX_DIST:
            cands.append((dist, t))
    if not cands:
        return None
    near = min(d for d, _ in cands)
    close = [t for d, t in cands if d <= near + NEAR_BUFFER]
    # השיטה של דאטאבוס (לשם השוואה בלוג): השידור האחרון עד 200 מ' מעל המזערי
    ob = max(t for d, t in cands if d <= min(near + 200, MAX_DIST))
    return min(close), max(close), near, ob


def analyse_ride(v, fx):
    """שורות התחנות של נסיעה: [קוד, זמן מתוכנן, איחור הגעה, מרחק מזערי] —
    הזמן בשניות epoch (מומר אחר כך לדקות מתחילת היום), האיחור בדקות.
    נמדדת רק ההגעה (השידור הראשון בנקודת ההתקרבות): זמן היציאה אינו אמין,
    כי המיקום נתקע לעיתים בתחנה גם אחרי שהרכבת יצאה. בתחנת המוצא אין מדידה."""
    rows = []
    obs = []
    for i, s in enumerate(v):
        pa = ts(s.get('arrival_time'))
        if i == 0:
            pa = ts(s.get('departure_time')) or pa
        row = [s.get('gtfs_stop__code'), pa, None, None]
        tm = station_timing(s, fx) if (fx and i > 0) else None
        if tm and tm[2] <= SOLID_DIST:
            arr, dep, near, ob = tm
            row[2] = round((arr - pa) / 60, 1)
            row[3] = int(near)
            obs.append(((ob - pa) / 60, i == len(v) - 1))
        rows.append(row)
    return rows, obs


def day_minutes(t, start):
    return None if t is None else int(round((t - start.timestamp()) / 60))


def pretty_name(long):
    """'ירושלים/יצחק נבון-ירושלים<->הרצליה-הרצליה' → 'ירושלים/יצחק נבון ← הרצליה'
    (שם התחנה בלי העיר שאחרי המקף האחרון; החץ בכיוון הנסיעה בקריאה מימין)."""
    long = (long or '').strip()
    if '<->' not in long:
        return long
    a, b = long.split('<->', 1)

    def side(x):
        x = x.strip()
        return x.rsplit('-', 1)[0].strip() if '-' in x else x
    return f'{side(a)} ← {side(b)}'


def diagnose(by_ride, fixes):
    """אבחון (DIAG=1): איפה נופלים השידורים ביחס לתחנות — לכיול כללי ההצמדה."""
    def q(vals, p):
        if not vals:
            return None
        vals = sorted(vals)
        return round(vals[min(len(vals) - 1, int(len(vals) * p))], 1)

    pos_stats = {'first': [], 'mid': [], 'last': []}
    last_gap_t, last_gap_d, first_gap_t, spans, nfix = [], [], [], [], []
    for rid, v in by_ride.items():
        fx = fixes.get(rid, [])
        if not fx:
            continue
        nfix.append(len(fx))
        pa0, paN = ts(v[0].get('departure_time')), ts(v[-1].get('arrival_time'))
        if pa0 and paN:
            first_gap_t.append((fx[0][0] - pa0) / 60)
            last_gap_t.append((fx[-1][0] - paN) / 60)
            spans.append((fx[-1][0] - fx[0][0]) / 60)
            last_gap_d.append(hav(v[-1]['gtfs_stop__lat'], v[-1]['gtfs_stop__lon'], fx[-1][1], fx[-1][2]))
        for i, s in enumerate(v):
            pt = ts(s.get('arrival_time'))
            near = min((hav(s['gtfs_stop__lat'], s['gtfs_stop__lon'], la, lo)
                        for t, la, lo in fx if abs(t - pt) <= TIME_WIN), default=None)
            key = 'first' if i == 0 else 'last' if i == len(v) - 1 else 'mid'
            pos_stats[key].append(near if near is not None else 1e9)
    log(f'  אבחון: שידורים לנסיעה חציון {q(nfix, .5)} · משך שידור חציון {q(spans, .5)} דק׳')
    log(f'  שידור ראשון מול יציאה מתוכננת (דק׳): 10%={q(first_gap_t, .1)} 50%={q(first_gap_t, .5)} 90%={q(first_gap_t, .9)}')
    log(f'  שידור אחרון מול הגעה מתוכננת ליעד (דק׳): 10%={q(last_gap_t, .1)} 50%={q(last_gap_t, .5)} 90%={q(last_gap_t, .9)}')
    log(f'  מרחק השידור האחרון מתחנת היעד (מ׳): 10%={q(last_gap_d, .1)} 50%={q(last_gap_d, .5)} 90%={q(last_gap_d, .9)}')
    for key, vals in pos_stats.items():
        n = len(vals)
        if not n:
            continue
        log(f'  תחנה {key}: n={n} · מרחק מזערי בחלון ±45: ≤300מ׳ {sum(1 for x in vals if x <= 300) / n:.0%} · '
            f'≤1000 {sum(1 for x in vals if x <= 1000) / n:.0%} · ≤2000 {sum(1 for x in vals if x <= 2000) / n:.0%} · '
            f'אין שידור בחלון {sum(1 for x in vals if x >= 1e9) / n:.0%} · חציון {q([x for x in vals if x < 1e9], .5)}')
    # שלוש נסיעות לדוגמה — התחנות והשידורים הקרובים
    for rid, v in list(by_ride.items())[:3]:
        fx = fixes.get(rid, [])
        log(f'  דוגמה {rid} {v[0].get("gtfs_route__route_long_name")} · {len(fx)} שידורים · '
            f'{datetime.datetime.fromtimestamp(fx[0][0], IL).strftime("%H:%M") if fx else "-"}–'
            f'{datetime.datetime.fromtimestamp(fx[-1][0], IL).strftime("%H:%M") if fx else "-"}')
        for s in v:
            pt = ts(s.get('arrival_time'))
            tm = station_timing(s, fx) if fx else None
            log(f'     {s.get("gtfs_stop__name")[:22]:<22} מתוכנן {datetime.datetime.fromtimestamp(pt, IL).strftime("%H:%M")} · '
                + (f'הגעה {datetime.datetime.fromtimestamp(tm[0], IL).strftime("%H:%M")} יציאה {datetime.datetime.fromtimestamp(tm[1], IL).strftime("%H:%M")} מרחק {int(tm[2])}מ׳' if tm else 'אין שידור ≤2000מ׳ בחלון'))


def process_day(d, stations, fetched=None):
    """fetched — (start, stops, locs) מוכנים ("היום עד עכשיו", fetch_today); בלעדיו — fetch_day."""
    start, stops, locs = fetched or fetch_day(d)
    dark = None
    if stops:
        stops, dark = live_lines(stops, locs)
    by_ride, fixes, vehs = build_rides(stops, locs)
    if os.environ.get('DIAG') == '1':
        diagnose(by_ride, fixes)
    rides = []
    ob_final = []
    for rid, v in sorted(by_ride.items(), key=lambda kv: ts(kv[1][0].get('arrival_time')) or 0):
        first = v[0]
        for s in v:
            code = s.get('gtfs_stop__code')
            if code is not None and code not in stations:
                stations[code] = [s.get('gtfs_stop__name') or '', round(s['gtfs_stop__lat'], 5),
                                  round(s['gtfs_stop__lon'], 5), s.get('gtfs_stop__city') or '']
        fx = fixes.get(rid, [])
        rows, obs = analyse_ride(v, fx)
        ob_final.extend(x for x, last in obs if last)
        srows = [[r[0], day_minutes(r[1], start), r[2], r[3]] for r in rows]
        raw = ride_name(first)
        ride = {'id': rid, 'ln': first.get('gtfs_route__line_ref'), 'nm': pretty_name(raw),
                'tn': vehs.get(rid) or '', 'fx': len(fx), 's': srows}
        if raw != ride['nm']:
            ride['rn'] = raw     # השם המקורי — לקישור לעמוד הרכבת בדאטאבוס
        # התחנה האחרונה שנמדדה — האיחור בה הוא "איחור הנסיעה" (היעד עצמו
        # נמדד רק במיעוט הנסיעות: השידור נפסק לרוב לפני ההגעה אליו)
        measured = [i for i, r in enumerate(srows) if r[2] is not None]
        if measured:
            ride['fi'] = measured[-1]
        rides.append(ride)
    day = {'d': d.isoformat(), 'fmt': FMT, 'rides': rides,
           'n_fix': len(locs), 'built': iso(datetime.datetime.now(IL))}
    if dark is not None:
        day['dark'] = dark      # הרכבת הקלה: קווים שפעלו לפי הלו"ז ולא שידרו מיקום כלל
    summ = summarize(day, stations)
    if ob_final:
        ob_on = sum(1 for x in ob_final if -1 <= x <= 5) / len(ob_final)
        log(f'  השוואה לשיטת דאטאבוס ביעד הסופי: ממוצע {statistics.mean(ob_final):.1f} דק׳, '
            f'בזמן (−1..5) {ob_on:.0%} · אצלנו: ממוצע {summ.get("avg", 0):.1f}, בזמן {summ.get("on", 0):.0%}')
    return day, summ


# ---------------------------------------------------------------- סיכום
def _agg(vals):
    """סטטיסטיקה של רשימת איחורים ביעד: n, בזמן, ממוצע, חציון, התפלגות."""
    if not vals:
        return None
    vals = sorted(vals)
    n = len(vals)
    return {'n': n, 'on': round(sum(1 for x in vals if x <= ONTIME_MAX) / n, 3),
            'avg': round(statistics.mean(vals), 1), 'med': round(vals[n // 2], 1),
            'p90': round(vals[int(n * 0.9) if n > 1 else 0], 1),
            'b': [sum(1 for x in vals if lo < x <= hi) for lo, hi in BUCKETS],
            **({'e': sum(1 for x in vals if x < -EARLY_MIN)} if LIGHT else {})}


def ride_city(nm):
    """הרכבת הקלה: העיר בתחילת שם הקו ("ירושלים · קו 1 · …"), או '' כשאין."""
    c = str(nm or '').split(' · ', 1)[0]
    return c if c in LR_CITY.values() else ''


def city_blocks(rides, stations):
    """הרכבת הקלה (שלמה 27.12, בורר העיר): לכל עיר אותם שדות כמו סיכום היום, ולפי שעה. החציון ו-90%
    לא מצטברים, ולכן מחושבים כאן ולא בדף. בדרך — העיר של כל תחנה נרשמת ב-stations.json (האיבר החמישי)."""
    by = {}
    for r in rides:
        c = ride_city(r.get('nm'))
        if not c:
            continue
        by.setdefault(c, []).append(r)
        for row in r['s']:
            for k in (row[0], str(row[0])):
                v = stations.get(k)
                if isinstance(v, list) and len(v) >= 4:
                    v[4:] = [c]
    out = {}
    for c, rs in sorted(by.items()):
        finals, by_hour = [], {}
        o = {'rides': len(rs), 'fix': 0, 'meas': 0, 'term': 0}
        for r in rs:
            s = r['s']
            o['fix'] += bool(r['fx'])
            fi = r.get('fi')
            fd = s[fi][2] if fi is not None else None
            if fd is not None:
                finals.append(fd)
                o['meas'] += 1
                o['term'] += fi == len(s) - 1
            if s and s[0][1] is not None:
                by_hour.setdefault((s[0][1] // 60) % 24, []).append(fd)
        o.update(_agg(finals) or {})
        o['hours'] = {str(h): {'rides': len(v), **(_agg([x for x in v if x is not None]) or {})}
                      for h, v in sorted(by_hour.items())}
        out[c] = o
    return out


def summarize(day, stations):
    rides = day['rides']
    finals = []          # איחור בתחנה האחרונה שנמדדה
    by_line = {}
    by_hour = {}
    by_station = {}
    n_fix = 0
    n_final = 0
    n_term = 0           # נסיעות שנמדדו ביעד עצמו
    for r in rides:
        s = r['s']
        if r['fx']:
            n_fix += 1
        fi = r.get('fi')
        fd = s[fi][2] if fi is not None else None
        h = (s[0][1] // 60) % 24 if s and s[0][1] is not None else None
        if fd is not None:
            finals.append(fd)
            n_final += 1
            if fi == len(s) - 1:
                n_term += 1
        by_line.setdefault(r['nm'], []).append(fd)
        if h is not None:
            by_hour.setdefault(h, []).append(fd)
        for i, row in enumerate(s):
            code = row[0]
            if code is None or i == 0:
                continue
            by_station.setdefault(code, []).append(row[2])
    out = {'d': day['d'], 'rides': len(rides), 'fix': n_fix, 'meas': n_final, 'term': n_term}
    a = _agg(finals)
    if a:
        out.update(a)
    out['lines'] = {k: {'rides': len(v), **(_agg([x for x in v if x is not None]) or {})}
                    for k, v in sorted(by_line.items())}
    out['hours'] = {str(h): {'rides': len(v), **(_agg([x for x in v if x is not None]) or {})}
                    for h, v in sorted(by_hour.items())}
    out['stations'] = {str(k): {'rides': len(v), **(_agg([x for x in v if x is not None]) or {})}
                       for k, v in sorted(by_station.items())}
    if LIGHT:
        out['cities'] = city_blocks(rides, stations)
        out['fmt'] = FMT          # סיכום בגרסה אחרת נבנה מחדש מקובץ היום (main)
        if 'dark' in day:
            out['dark'] = day['dark']
    return out


# ---------------------------------------------------------------- היום עד עכשיו (--partial)
# ריצה כל 10 דקות על היום הנוכחי (.github/workflows/rail-today.yml): אותו חישוב בדיוק (process_day,
# summarize), רק על נסיעות שלפי הלו"ז הגיעו ליעד לפחות PARTIAL_MARGIN דקות לפני "עכשיו" — נסיעה שעוד
# בדרך הייתה נמדדת רק על חלק מהתחנות. הפלט באותם מבנים כמו הריצה הלילית: day.json (כמו days/D.json)
# ו-summary.json (רשומה של index.json, ועוד partial/updated/now/until ו-st — התחנות של היום).
PARTIAL_MARGIN = 45     # דקות — כמו TIME_WIN: כל השידורים שיכולים להיספר ביעד כבר נקלטו


def finished_stops(stops, cutoff):
    """רק התחנות של נסיעות שההגעה המתוכננת לתחנה האחרונה שלהן עד cutoff (שניות epoch)."""
    last = {}
    for s in stops:
        t = ts(s.get('arrival_time'))
        rid = s.get('gtfs_ride_id')
        if t is not None and (rid not in last or t > last[rid]):
            last[rid] = t
    return [s for s in stops if s.get('gtfs_ride_id') in last and last[s.get('gtfs_ride_id')] <= cutoff]


def fetch_today(d, now, siri_dir, sched_cache='', margin=PARTIAL_MARGIN):
    """כמו fetch_day_s3, עד now: הלו"ז מהמטמון (או מהארכיון, ונשמר), השידורים מקובצי הדקה במטמון
    המקומי (siri_s3.sync_minutes מוריד רק את החסרים). מחזיר (start, stops, locs) של הנסיעות שהסתיימו."""
    import gzip
    import siri_s3
    start = datetime.datetime.combine(d, datetime.time(0), tzinfo=IL)
    end = start + datetime.timedelta(days=1)
    if sched_cache and os.path.exists(sched_cache):
        with gzip.open(sched_cache, 'rt', encoding='utf-8') as f:
            stops = json.load(f)
        log(f'  לו"ז מהמטמון {sched_cache}')
    else:
        stops = archive_schedule(d, start)
        s0, s1 = start.timestamp(), end.timestamp()
        stops = [s for s in stops if s0 - 1 <= (ts(s.get('gtfs_ride__start_time')) or 0) < s1]
        if not stops:
            raise ValueError('אין נסיעות רכבת בקובץ ה-GTFS של היום בארכיון')
        if sched_cache:
            os.makedirs(os.path.dirname(sched_cache) or '.', exist_ok=True)
            with gzip.open(sched_cache + '.tmp', 'wt', encoding='utf-8') as f:
                json.dump(stops, f, ensure_ascii=False, separators=(',', ':'))
            os.replace(sched_cache + '.tmp', sched_cache)
    cutoff = now - datetime.timedelta(minutes=margin)
    stops = finished_stops(stops, cutoff.timestamp())
    log(f'  לו"ז: {len(stops)} תחנות-נסיעה בנסיעות שהסתיימו עד {cutoff.astimezone(IL):%H:%M}')
    siri_s3.sync_minutes(OP, siri_dir, start, now)
    locs = siri_s3.vehicle_locations(OP, start, end, upto=now, rows_of=siri_s3.cached_rows(siri_dir))
    return start, stops, locs        # live_lines — ב-process_day


def partial_main(argv):
    import argparse
    ap = argparse.ArgumentParser(description='מדד אמינות הרכבת — היום עד עכשיו')
    ap.add_argument('--partial', action='store_true')
    ap.add_argument('--now', default='', help='"עכשיו" (ISO עם אזור זמן); ברירת מחדל — לפני 2 דקות, מעוגל לדקה')
    ap.add_argument('--day', default='', help='ברירת מחדל — התאריך בישראל של now')
    ap.add_argument('--siri', required=True, help='תיקיית המטמון של קובצי הדקה (רק רכבת ישראל)')
    ap.add_argument('--sched-cache', default='', help='הלו"ז של היום (json.gz): נקרא אם קיים, אחרת נכתב')
    ap.add_argument('--margin', type=int, default=PARTIAL_MARGIN)
    ap.add_argument('--out', default='rail-today', help='תיקיית הפלט: summary.json ו-day.json')
    a = ap.parse_args(argv)
    if a.now:
        now = datetime.datetime.fromisoformat(a.now.replace('Z', '+00:00'))
    else:
        now = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(minutes=2)).replace(second=0, microsecond=0)
    d = datetime.date.fromisoformat(a.day) if a.day else now.astimezone(IL).date()
    hm = lambda t: t.astimezone(IL).strftime('%H:%M')  # noqa: E731
    until = now - datetime.timedelta(minutes=a.margin)
    log(f'{d} עד {hm(now)} — נסיעות שהגיעו ליעד לפי הלו"ז עד {hm(until)}')
    stations = {}
    day, summ = process_day(d, stations, fetch_today(d, now, a.siri, a.sched_cache, a.margin))
    log(f'  נסיעות {summ["rides"]} · עם שידור {summ["fix"]} · נמדדו {summ["meas"]} · '
        f'בזמן {summ.get("on", 0):.0%} · ממוצע {summ.get("avg", 0)} דק׳ ({elapsed_min():.1f} דק׳)')
    if not day['rides']:
        log('  עוד אין נסיעות שהסתיימו — אין פלט')
        return 0
    extra = {'partial': True, 'now': hm(now), 'until': hm(until)}
    day.update(extra)
    summ.update(extra, updated=iso(datetime.datetime.now(IL)), st={str(k): v for k, v in sorted(stations.items(), key=lambda kv: str(kv[0]))})
    jdump(day, f'{a.out}/day.json')
    jdump(summ, f'{a.out}/summary.json')
    return 0


def main():
    if '--partial' in sys.argv[1:]:
        return partial_main(sys.argv[1:])
    os.makedirs(DAYS, exist_ok=True)
    stations = jload(STATIONS, {})
    index = jload(INDEX, {'days': []})

    if LIGHT and not DRY:
        # ימים שהסיכום שלהם בגרסה ישנה (לפני בורר העיר, לפני ההגעות המוקדמות) — הסיכום נבנה מחדש מקובץ היום,
        # בלי להוריד שוב את השידורים. הקווים שלא שידרו (dark) לא נשמרו בקובצי היום הישנים, ולכן אין להם
        n_re = 0
        for i, x in enumerate(index['days']):
            p = f"{DAYS}/{x['d']}.json"
            if x.get('fmt') != FMT and os.path.exists(p):
                day = jload(p, None)
                if day and day.get('rides'):
                    index['days'][i] = summarize(day, stations)
                    n_re += 1
        if n_re:
            log(f'הסיכום נבנה מחדש מקובצי היום (גרסה {FMT}): {n_re} ימים')
            index['updated'] = iso(datetime.datetime.now(IL))
            jdump(index, INDEX)
            jdump(stations, STATIONS)

    def needs(d):
        p = f'{DAYS}/{d.isoformat()}.json'
        if REDO or not os.path.exists(p):
            return True
        try:
            with open(p, encoding='utf-8') as f:
                head = f.read(120)
                # 'fmt' נכתב בראש הקובץ; יום ריק (בלי נסיעות) מחושב מחדש
                return f'"fmt":{FMT},' not in head or '"rides":[]' in head
        except OSError:
            return True

    todo = []
    d = FROM
    while d <= TO:
        if needs(d):
            todo.append(d)
        d += datetime.timedelta(days=1)
    log(f'ימים לעיבוד: {len(todo)} ({FROM}…{TO}) · MAX_MIN={MAX_MIN} · DRY={DRY}')
    done = 0
    for d in todo:
        if MAX_MIN and elapsed_min() > MAX_MIN:
            log('תקציב הזמן נגמר — עצירה נקייה')
            break
        log(f'{d}:')
        try:
            day, summ = process_day(d, stations)
        except Exception as e:  # noqa: BLE001 — יום שנכשל לא עוצר את השאר
            log(f'  נכשל: {e!r}')
            continue
        log(f'  נסיעות {summ["rides"]} · עם שידור {summ["fix"]} · נמדדו {summ["meas"]} (ביעד עצמו {summ["term"]}) · '
            f'בזמן {summ.get("on", 0):.0%} · ממוצע {summ.get("avg", 0)} דק׳ · חציון {summ.get("med", 0)}')
        done += 1
        if DRY:
            continue
        jdump(day, f'{DAYS}/{d.isoformat()}.json')
        index['days'] = [x for x in index['days'] if x['d'] != summ['d']] + [summ]
        index['days'].sort(key=lambda x: x['d'])
        index['updated'] = iso(datetime.datetime.now(IL))
        jdump(index, INDEX)
        jdump(stations, STATIONS)
    remaining = len(todo) - done
    if not DRY:
        jdump({'from': FROM.isoformat(), 'to': TO.isoformat(), 'remaining': remaining,
               'updated': iso(datetime.datetime.now(IL))}, STATE)
    log(f'סיום: {done} ימים עובדו, {remaining} נותרו ({elapsed_min():.1f} דק׳)')


if __name__ == '__main__':
    sys.exit(main())
