#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""מדד דיוק האוטובוסים — מ-SIRI גולמי של דאטאבוס ו-GTFS של משרד התחבורה.

מקור בזמן אמת: stride-siri-requester ב-S3 של דאטאבוס — תשובת משרד התחבורה
(SIRI SM) לכל דקה, כל הרכבים בארץ: קובץ Brotli לדקה (~230KB דחוס בשיא, ~4MB
פרוס, ~8,500 רכבים). לכל רכב: LineRef (= route_id ב-GTFS), DatedVehicleJourneyRef
(= trip_id בלי סיומת התאריך), OriginAimedDepartureTime, VehicleLocation,
MonitoredCall {StopPointRef = מק"ט התחנה הבאה, Order = מספרה הסידורי, DistanceFromStop
במטרים}. הורדה מ-S3 אינה מעמיסה על שרת ה-API של דאטאבוס (אישור המיזם 06.09).

שיטה: לכל נסיעה (מפתח: קו + יציאה מתוכננת + רכב) עוקבים אחרי Order: כשהוא
עולה מ-k ל-k+1 הרכב עבר את תחנה k בין שתי הדגימות, וזמן המעבר משוערך
בקו ישר לפי DistanceFromStop והמרחק בין התחנות (shape_dist_traveled).
דגימה עם DistanceFromStop קטן ממש היא הגעה (הזמן משוערך לפי המרחק בדגימה
הקודמת). בתחנת המוצא נמדדת היציאה — הדגימה האחרונה שבה הרכב עוד עמד
בתחנה — ולא ההגעה (הרכב ממתין במסוף לפני היציאה). איחור = זמן המעבר פחות
הזמן המתוכנן ב-stop_times. קטגוריות: מוקדם (<-2 דק׳), בזמן (-2..5),
5–10, 10–20, מעל 20. ההצמדה ללו"ז: route_id + שעת היציאה המתוכננת (מזהה
הנסיעה של SIRI אינו trip_id — בדיקה 06.09). רק אוטובוסים (route_type 3).

    python3 tools/bus_reliability.py --day 2026-09-01 --gtfs gtfs.zip --siri siri/ --out bus/data

ב-siri/ מצופים קבצי YYYYMMDDHH/MM.br (שעת UTC) מ-00:00 בישראל של היום ועד 02:59 UTC של מחרת —
הרשימה: --siri-list (siri_hours). נסיעות אחרי חצות שייכות ליום השירות הקודם — לפי DataFrameRef,
כך שנסיעות של אתמול שעוד נוסעות אחרי חצות לא נספרות היום.
פלט: bus/data/days/YYYY-MM-DD.json (מצומצם), bus/data/routes.json (קטלוג),
bus/data/index.json.
"""
import argparse
import collections
import csv
import datetime
import io
import json
import math
import os
import re
import statistics
import zoneinfo
import sys
import zipfile
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gtfs_zip  # noqa: E402

try:
    import brotli
except ImportError:  # noqa
    brotli = None

FMT = 1
EARLY, ONTIME, L5, L10, L20 = range(5)          # אינדקסים בקטגוריות
BUCKETS = [(-120, 'early'), (300, 'ontime'), (600, 'l5'), (1200, 'l10'), (10 ** 9, 'l20')]
MAX_ABS = 150 * 60                               # איחור/הקדמה מעבר לשעתיים וחצי — זו לא הנסיעה שבלו"ז (רכב שהוסב לנסיעה אחרת)
SPIKE = 20 * 60                                  # מדידה בודדת שרחוקה מזה משתי שכנותיה — תקלה, לא איחור
RELABEL_MIN = 45 * 60                            # יציאה מאוחרת מזה, כשיש נסיעה אחרת בלו"ז באותו זמן — הנסיעה האחרת
ARRIVE_M = 25                                    # DistanceFromStop עד כאן = הגעה
MIN_STOPS_RIDE = 2
BUS_TYPES = {'3'}                                # route_type של אוטובוס (רכבת=2, רכבת קלה=0 — לא כאן)
# התקבצות (bus bunching): שתי נסיעות עוקבות של אותו מסלול שאמורות להגיע לתחנה
# בהפרש של עד 20 דק׳, ומגיעות בפועל בהפרש של פחות מ-30% מהמתוכנן (או שהשנייה
# עוקפת את הראשונה). "רווח כפול": ההפרש בפועל לפחות פי 2 מהמתוכנן.
HUBS_D = []   # (שם מרחב, מחוז) — ממולא אחרי HUBS
BUNCH_MAX_SCHED = 20 * 60
BUNCH_MIN_SCHED = 60
BUNCH_RATIO = 0.3
GAP_RATIO = 2.0
EWT_MAX_SCHED = 15 * 60   # סדירות: רק רצפים שבהם הלו"ז מתוכנן כל 15 דקות או פחות (קו תדיר)
EWT_MIN_COVER = 0.9       # רק תחנה שנמדדו בה 90% מהנסיעות של הקו לפחות — אחרת נסיעה חסרה נראית כמו פער
# הקו המזין (14.10): זמני המעבר בפועל בכל תחנת אוטובוס
# עד FEED_M מטר מתחנת רכבת נשמרים ל-bus/data/feeder/D.json, והדף feeder/ משווה אותם לזמני
# הרכבות בפועל (rail/data/days). FEED_M רחב — המרחק נשמר, והדף מסנן.
FEED_M = 600
# אזורים גיאוגרפיים (קול קורא דאטאבוס, ספטמבר 2026): כל תחנה משויכת למרחב לפי
# המוקד הקרוב אליה, וכל מרחב למחוז. הגעה נספרת באזור של התחנה שבה נמדדה —
# כך קו ירושלים–באר שבע נספר בירושלים על התחנות שבירושלים ובנגב על אלה שבנגב,
# בלי להחליט "למי הוא שייך".
HUBS = [
    ('ירושלים והסביבה', 'ירושלים', 31.78, 35.21), ('בית שמש ומטה יהודה', 'ירושלים', 31.75, 34.99),
    ('תל אביב וגוש דן', 'תל אביב', 32.07, 34.79), ('חולון ובת ים', 'תל אביב', 32.01, 34.77), ('פתח תקווה ובקעת אונו', 'תל אביב', 32.09, 34.89),
    ('נתניה והשרון', 'המרכז', 32.32, 34.86), ('הרצליה ורעננה', 'המרכז', 32.17, 34.84), ('ראשון לציון ורחובות', 'המרכז', 31.93, 34.80),
    ('מודיעין ולוד', 'המרכז', 31.92, 34.95), ('אשדוד ואשקלון', 'הדרום', 31.72, 34.62),
    ('באר שבע והנגב', 'הדרום', 31.25, 34.79), ('דימונה וערד', 'הדרום', 31.07, 35.03), ('אילת והערבה', 'הדרום', 29.56, 34.95),
    ('חיפה והקריות', 'חיפה', 32.80, 35.02), ('חדרה והכרמל', 'חיפה', 32.44, 34.92),
    ('נצרת והעמקים', 'הצפון', 32.70, 35.30), ('טבריה והכנרת', 'הצפון', 32.79, 35.53), ('צפת וקריית שמונה', 'הצפון', 33.10, 35.55),
    ('עכו, נהריה וכרמיאל', 'הצפון', 32.93, 35.15), ('בית שאן', 'הצפון', 32.50, 35.50),
    ('אריאל והשומרון', 'יהודה ושומרון', 32.10, 35.18), ('מעלה אדומים וגוש עציון', 'יהודה ושומרון', 31.70, 35.20),
]
HUBS_D = [(h[0], h[1]) for h in HUBS]


def cat(delay):
    if delay < -120:
        return EARLY
    if delay <= 300:
        return ONTIME
    if delay <= 600:
        return L5
    if delay <= 1200:
        return L10
    return L20


def hms(s):
    """"HH:MM:SS" (יכול לעבור 24) → שניות מחצות של יום השירות."""
    h, m, sec = s.split(':')
    return int(h) * 3600 + int(m) * 60 + int(sec)


def hav(a, b):
    r = 6371000.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = p2 - p1, math.radians(b[1] - a[1])
    x = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(x))


# ---------------------------------------------------------------- GTFS
def load_gtfs(path, day):
    z = zipfile.ZipFile(path)

    def rows(name):
        with z.open(name) as f:
            yield from gtfs_zip.dict_rows(io.TextIOWrapper(f, encoding='utf-8-sig'), name)

    d = datetime.date.fromisoformat(day)
    wd = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][(d.weekday() + 1) % 7]
    ymd = day.replace('-', '')
    services = set()
    for r in rows('calendar.txt'):
        if r['start_date'] <= ymd <= r['end_date'] and r.get(wd) == '1':
            services.add(r['service_id'])
    try:
        for r in rows('calendar_dates.txt'):
            if r['date'] == ymd:
                (services.add if r['exception_type'] == '1' else services.discard)(r['service_id'])
    except KeyError:
        pass
    agencies = {r['agency_id']: r['agency_name'] for r in rows('agency.txt')}
    routes = {}
    for r in rows('routes.txt'):
        desc = (r.get('route_desc') or '').split('-')
        routes[r['route_id']] = {
            'mkt': desc[0] if desc else '', 'dir': desc[1] if len(desc) > 1 else '', 'alt': desc[2] if len(desc) > 2 else '',
            'short': r.get('route_short_name') or '', 'long': r.get('route_long_name') or '',
            'agency': agencies.get(r['agency_id'], r['agency_id']), 'agency_id': r['agency_id'], 'type': r.get('route_type') or '',
            'color': (r.get('route_color') or '').upper(),
        }
    trips = {}          # trip_id → route_id (רק שירותים פעילים היום, רק אוטובוסים)
    for r in rows('trips.txt'):
        if r['service_id'] in services and routes.get(r['route_id'], {}).get('type') in BUS_TYPES:
            trips[r['trip_id']] = r['route_id']
    stops = {}
    for r in rows('stops.txt'):
        desc = r.get('stop_desc') or ''
        city = ''
        if 'עיר:' in desc:
            city = desc.split('עיר:', 1)[1].split('רציף:')[0].split('קומה:')[0].strip()
        stops[r['stop_id']] = (r['stop_code'], r['stop_name'], float(r['stop_lat'] or 0), float(r['stop_lon'] or 0), city)
    return {'routes': routes, 'trips': trips, 'stops': stops, 'zip': z, 'agencies': agencies}


def load_clusters(path):
    """ClusterToLine של משרד התחבורה (txt או zip; בארכיון היומי של דאטאבוס לצד
    ה-GTFS): מק"ט → [אשכול, סוג קו, תת-אזור]. 73 אשכולות מכרז ("חשמונאים",
    "הגליל", "שרון"…), כל קו באשכול אחד; סוג: עירוני / אזורי / בינעירוני.
    (משוב שהגיע לשלמה 07.09: "אין נתונים לפי עיר או אשכול".)"""
    if not path:
        return {}
    if path.lower().endswith('.zip'):
        with zipfile.ZipFile(path) as z:
            name = next(n for n in z.namelist() if n.lower().endswith('.txt'))
            txt = z.read(name).decode('utf-8-sig')
    else:
        txt = open(path, encoding='utf-8-sig').read()
    out = {}
    for r in csv.DictReader(io.StringIO(txt)):
        mkt = (r.get('OfficeLineId') or '').strip()
        if mkt:
            out[mkt] = [(r.get('ClusterName') or '').strip(), (r.get('LineTypeDesc') or '').strip(), (r.get('ClusterSubDesc') or '').strip()]
    return out


def apply_clusters(catalog, clusters):
    """מצרף לכל שורת קטלוג [8]=אשכול [9]=סוג קו [10]=תת-אזור; שומר ערך ישן כשאין חדש."""
    n = 0
    for row in catalog.values():
        while len(row) < 11:
            row.append('')
        cl = clusters.get(row[0])
        if cl:
            row[8:11] = cl
            n += 1
    return n


def load_stop_times(g, want_trips):
    """רצף התחנות של הנסיעות המבוקשות (כל הנסיעות הפעילות היום — ~4 מיליון
    שורות מתוך קובץ של ~800MB): trip_id → רשימה לפי stop_sequence של
    (seq, stop_id, arrival_sec, departure_sec, shape_dist)."""
    z = g['zip']
    st = collections.defaultdict(list)
    with z.open('stop_times.txt') as f:
        ix, rd = gtfs_zip.rows(io.TextIOWrapper(f, encoding='utf-8-sig'), 'stop_times.txt')
        it, ia, idp, isid, iseq = ix['trip_id'], ix['arrival_time'], ix['departure_time'], ix['stop_id'], ix['stop_sequence']
        ish = ix.get('shape_dist_traveled')
        for row in rd:
            tid = row[it]
            if tid not in want_trips:
                continue
            sh = row[ish] if ish is not None and row[ish] else ''
            st[tid].append((int(row[iseq]), row[isid], hms(row[ia]), hms(row[idp]), float(sh) if sh else None))
    gaps = 0
    for tid, lst in st.items():
        lst.sort()
        if lst[0][0] != 1 or lst[-1][0] != len(lst):
            gaps += 1
    if gaps:
        print(f'אזהרה: {gaps:,} נסיעות עם stop_sequence לא רציף (Order של SIRI ממופה לפי מיקום ברשימה)', flush=True)
    return st


# ---------------------------------------------------------------- סוגי רכב
VRANK = {'מיניבוס': 1, 'מידיבוס': 2, 'אוטובוס': 3, 'מפרקי': 4}


CKAN = 'https://data.gov.il/api/3/action'


def ckan_get(url, timeout=120):
    import urllib.request
    req = urllib.request.Request(url, headers={'User-Agent': 'kav-bochan-bus/1.0', 'Referer': 'https://data.gov.il/'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode('utf-8'))


def norm_size(t):
    t = str(t or '')
    if 'מפרק' in t:
        return 'מפרקי'
    if 'מיני' in t:
        return 'מיניבוס'
    if 'מידי' in t:
        return 'מידיבוס'
    if 'אוטובוס' in t:
        return 'אוטובוס'
    return None


def load_rishui_sizes(day, details=None):
    """גודל הרכב שנקבע לכל מק"ט ליום נתון, ממאגר "רישוי מערך האוטובוסים" של משרד
    התחבורה ב-data.gov.il (שורה לכל מק"ט לכל יום: VehicleSize_nm, trips_count).
    המקור הרשמי היומי (שלמה 06.09) במקום העמודה בקובץ הידני. אם אין שורות ליום —
    היום הקודם הקרוב (עד שבוע). מחזיר (מק"ט → גודל, תאריך המקור) או ({}, None)."""
    import urllib.parse
    year = day[:4]
    pkg = ckan_get(f'{CKAN}/package_show?id=licensing_bus_system')['result']
    rid = None
    for r in pkg.get('resources', []):
        if (r.get('format') or '').upper() == 'CSV' and year in (r.get('name') or '') and r.get('datastore_active'):
            rid = r['id']
    if not rid:
        raise RuntimeError(f'אין משאב רישוי לשנת {year}')
    # הקובץ מתמלא במהלך היום והיום האחרון בו חלקי (מאות שורות במקום אלפים; בשבת
    # יש כמחצית משורות יום חול — וזה מלא). לכן קודם סופרים: יום שיש אחריו יום עם
    # שורות — מלא; היום האחרון עם שורות — רק אם יש בו לפחות 70% מהיום הגדול בשבוע.
    d0 = datetime.date.fromisoformat(day)
    totals = []
    for back in range(0, 8):
        d = (d0 - datetime.timedelta(days=back)).isoformat()
        if d[:4] != year:
            break
        flt = urllib.parse.quote(json.dumps({'rishui_date': d}))
        res = ckan_get(f'{CKAN}/datastore_search?resource_id={rid}&filters={flt}&fields=office_line_id&limit=1')['result']
        totals.append((d, int(res.get('total') or 0)))
    mx = max((n for _, n in totals), default=0)
    latest = next((d for d, n in totals if n > 0), None)
    used = next((d for d, n in totals if n > 0 and (d != latest or n >= 0.7 * mx)), None)
    print('שורות רישוי לפי יום: ' + ' · '.join(f'{d}:{n:,}' for d, n in totals), flush=True)
    if not used:
        return {}, None
    flt = urllib.parse.quote(json.dumps({'rishui_date': used}))
    rows, offset = [], 0
    while True:
        res = ckan_get(f'{CKAN}/datastore_search?resource_id={rid}&filters={flt}&fields=office_line_id,VehicleSize_nm,VehicleType_nm,trips_count&limit=32000&offset={offset}')['result']
        recs = res.get('records', [])
        rows.extend(recs)
        if len(recs) < 32000:
            break
        offset += 32000
    sizes = {}
    labels = collections.defaultdict(set)
    size_options = collections.defaultdict(set)
    raw = collections.Counter()
    for r in rows:
        raw[str(r.get('VehicleSize_nm'))] += 1
        s = norm_size(r.get('VehicleSize_nm'))
        if s and r.get('office_line_id') is not None:
            mkt = str(r['office_line_id'])
            size_options[mkt].add(s)
            kind = str(r.get('VehicleType_nm') or '').strip()
            labels[mkt].add(s + (' ' + kind if kind and kind not in ('לא ידוע', 'לא מוגדר') else ' · סוג לא ידוע'))
    sizes = {mkt: next(iter(options)) for mkt, options in size_options.items() if len(options) == 1}
    if details is not None:
        details.update({mkt: {'labels': sorted(values), 'date': used, 'source': 'רישוי מערך האוטובוסים'} for mkt, values in labels.items()})
    print(f'רישוי {used}: {len(rows):,} שורות · גדלי רכב במקור: {dict(raw.most_common(8))}', flush=True)
    return sizes, used


def load_vehicle_classes(site, day=None, details=None):
    """הסוג שנקבע לכל קו (מק"ט → מיניבוס/מידיבוס/אוטובוס/מפרקי): קודם המקור הרשמי
    היומי (רישוי מערך האוטובוסים ב-data.gov.il), ובהיעדרו קובץ הקווים של האתר
    (data-main.json עמודה 13). הסוג של כל רכב לפי מספרו: קודם מאגר "ציי רכב
    אוטובוסים" של המשרד (fleet-official.json, שדה 5, אותו אוצר מילים), ובהיעדרו
    סיווג הרישוי (fleet.json: 'מפרק' → מפרקי, 'זעיר' → מיניבוס, אחרת אוטובוס)."""
    plan, veh = {}, {}
    src_date = None
    if day:
        try:
            plan, src_date = load_rishui_sizes(day, details)
        except Exception as e:  # noqa: BLE001
            print(f'אזהרה: מאגר הרישוי לא נטען ({e}) — נופלים לקובץ הקווים של האתר', flush=True)
    if not plan:
        try:
            for r in json.load(open(os.path.join(site, 'data-main.json'), encoding='utf-8')):
                if len(r) > 13 and r[13] in VRANK:
                    plan[str(r[0])] = r[13]
            src_date = 'data-main.json'
        except Exception as e:  # noqa: BLE001
            print(f'אזהרה: data-main.json לא נטען ({e})', flush=True)
    print(f'מקור סוג הרכב שנקבע לקו: {src_date}', flush=True)
    try:
        fl = json.load(open(os.path.join(site, 'fleet/data/fleet.json'), encoding='utf-8'))
        off = 1 if fl.get('v') == 2 else 0
        for op in fl.get('operators', []):
            for v in op.get('vehicles', []):
                t = str(v[6 + off] or '') if len(v) > 6 + off else ''
                if not t:
                    continue
                veh[str(v[0])] = 'מפרקי' if 'מפרק' in t else 'מיניבוס' if 'זעיר' in t or 'זעצ' in t else 'אוטובוס'
    except Exception as e:  # noqa: BLE001
        print(f'אזהרה: fleet.json לא נטען ({e})', flush=True)
    try:
        of = json.load(open(os.path.join(site, 'fleet/data/fleet-official.json'), encoding='utf-8')).get('of', {})
        for plate, row in of.items():
            t = str(row[5] or '') if len(row) > 5 else ''
            cls = 'מפרקי' if t.startswith('מפרקי') else t if t in VRANK else None
            if cls:
                veh[str(plate)] = cls
    except Exception as e:  # noqa: BLE001
        print(f'אזהרה: fleet-official.json לא נטען ({e})', flush=True)
    return plan, veh


def load_vehicle_types(site):
    """Keep the official urban/interurban classification; never infer it from size."""
    try:
        data = json.load(open(os.path.join(site, 'fleet/data/fleet-official.json'), encoding='utf-8'))
        types = {}
        for plate, row in data.get('of', {}).items():
            size = norm_size(row[5]) if len(row) > 5 else None
            kind = row[4] if len(row) > 4 else None
            if size and kind in ('עירוני', 'בינעירוני'):
                types[str(plate)] = size + ' ' + kind
        return types, data.get('gov_updated') or data.get('updated')
    except (OSError, ValueError, TypeError) as e:
        print(f'אין פירוט סוגי רכב רשמי: {e}', flush=True)
        return {}, None


# ---------------------------------------------------------------- SIRI
RTQ_AHEAD, RTQ_STALE = 60, 300   # איכות הזמנים בזמן אמת: דיווח שזמנו יותר מדקה אחרי זמן התשובה, או ישן מ-5 דקות


def acc_ewt(acc, run):
    """רצף נסיעות בתחנה (מתוכנן, בפועל) → מוסיף ל-acc את סכומי הרווחים לפי הלו"ז ובפועל (ראו EWT)"""
    hs = [b[0] - a[0] for a, b in zip(run, run[1:])]
    act = sorted(x[1] for x in run)
    ha = [b - a for a, b in zip(act, act[1:])]
    if sum(hs) <= 0 or sum(ha) <= 0:
        return
    acc[0] += 1
    acc[1] += sum(hs)
    acc[2] += round(sum(h * h for h in hs) / 60)
    acc[3] += sum(ha)
    acc[4] += round(sum(h * h for h in ha) / 60)


def parse_minute(args):
    """קובץ דקה → (רשומות מצומצמות, איכות הזמנים לפי מפעיל).
    רשומה: (ref, line, op, dep, veh, t_sec, order, dist, stopcode).
    איכות (שלמה 30.12, רעיון מ-Moltbook): לכל OperatorRef [דיווחים, זמן הדיווח בעתיד, דיווח ישן] מול
    ResponseTimestamp של משרד התחבורה באותו קובץ. רכב שתקוע על אותו דיווח נספר כישן בכל דקה שהוא חוזר."""
    fn, day = args
    try:
        raw = open(fn, 'rb').read()
        j = json.loads(brotli.decompress(raw))
    except Exception:  # noqa: BLE001
        return [], {}
    out, q = [], {}
    sd = j.get('Siri', {}).get('ServiceDelivery', {}) or {}
    try:
        rs = il_sec(sd['ResponseTimestamp'], day) if sd.get('ResponseTimestamp') else None
    except Exception:  # noqa: BLE001
        rs = None
    for dlv in sd.get('StopMonitoringDelivery', []) or []:
        for v in dlv.get('MonitoredStopVisit', []) or []:
            m = v.get('MonitoredVehicleJourney') or {}
            fr = (m.get('FramedVehicleJourneyRef') or {})
            if fr.get('DataFrameRef') != day:
                continue
            call = m.get('MonitoredCall') or {}
            try:
                t = il_sec(v['RecordedAtTime'], day)
                order = int(call.get('Order') or 0)
                dist = int(call.get('DistanceFromStop') or 0)
            except Exception:  # noqa: BLE001
                continue
            op = m.get('OperatorRef') or ''
            out.append((fr.get('DatedVehicleJourneyRef') or '0', m.get('LineRef') or '', op,
                        m.get('OriginAimedDepartureTime') or '', m.get('VehicleRef') or '', t, order, dist,
                        str(call.get('StopPointRef') or '')))
            if rs is not None:
                x = q.get(op)
                if x is None:
                    x = q[op] = [0, 0, 0]
                x[0] += 1
                if t - rs > RTQ_AHEAD:
                    x[1] += 1
                elif rs - t > RTQ_STALE:
                    x[2] += 1
    return out, q


IL_TZ = zoneinfo.ZoneInfo('Asia/Jerusalem')


def il_sec(ts, day):
    """זמן ISO (עם אזור זמן) → שניות לפי השעון בישראל מחצות של יום השירות (כמו בלו"ז: 25:10 = 01:10 למחרת).
    לפי השעון על הקיר — נכון גם בשעון חורף (+02:00) וגם ביום המעבר. (עד 11.2026 היה כאן +03:00 קבוע.)"""
    t = datetime.datetime.fromisoformat(ts)
    if t.tzinfo is None:
        t = t.replace(tzinfo=IL_TZ)
    t = t.astimezone(IL_TZ)
    d0 = datetime.date.fromisoformat(day)
    return (t.date() - d0).days * 86400 + t.hour * 3600 + t.minute * 60 + t.second


SIRI_TAIL_UTC = 3   # מחר: קבצי ה-UTC של 00:00–02:59 (בישראל 02:00/03:00 עד 04:59/05:59) — נסיעות מאוחרות של היום


def siri_hours(day, tail_utc=SIRI_TAIL_UTC):
    """שעות ה-UTC של קובצי ה-SIRI (stride-siri-requester/YYYY/MM/DD/HH, שעון UTC) ליום השירות day:
    מ-00:00 בישראל של היום (22:00 או 21:00 UTC של אתמול, לפי שעון חורף/קיץ) ועד tail_utc:00 UTC של מחר.
    (עד 25.11.2026 ההורדה התחילה ב-00:00 UTC של היום — 02:00/03:00 בישראל — והנסיעות שיצאו בין חצות ל-02:00/03:00 לא נקראו.)"""
    d = datetime.date.fromisoformat(day)
    utc = datetime.timezone.utc
    t = datetime.datetime(d.year, d.month, d.day, tzinfo=IL_TZ).astimezone(utc)
    n = d + datetime.timedelta(days=1)
    end = datetime.datetime(n.year, n.month, n.day, tail_utc, tzinfo=utc)
    out = []
    while t < end:
        out.append(t)
        t += datetime.timedelta(hours=1)
    return out


def siri_list(day, folder='siri'):
    """שורה לכל קובץ דקה: "נתיב ב-S3 נתיב מקומי". התיקייה המקומית לפי שעת UTC (YYYYMMDDHH, כמו בלולאת היום)
    כדי שהמיון יישאר כרונולוגי גם כשהיום מתחיל באתמול."""
    return [f'stride-siri-requester/{h:%Y/%m/%d/%H}/{m:02d}.br {folder}/{h:%Y%m%d%H}/{m:02d}.br'
            for h in siri_hours(day) for m in range(60)]


def dep_sec(dep, day):
    """OriginAimedDepartureTime → שניות מחצות של יום השירות."""
    try:
        return il_sec(dep, day)
    except Exception:  # noqa: BLE001
        return None


# ---------------------------------------------------------------- מעברי תחנות
FRAC = collections.Counter()   # אבחון: איפה נפל המרחק של GTFS בתוך קטע הדגימות שבו Order התקדם


def passages(recs, seq, codes=None):
    """מרשומות (t, order, dist, code) ממוינות ורצף תחנות GTFS — זמן המעבר בכל תחנה.
    מחזיר {stop_sequence: t_sec}.

    הסמנטיקה של השידור (מהרשומות הגולמיות, 06.09): DistanceFromStop הוא המרחק
    שהרכב נסע מתחילת הנסיעה (עולה בהתמדה לאורך כל הנסיעה), ו-Order הוא התחנה
    האחרונה שהרכב ביקר בה (לא הבאה). לפני היציאה המרחק 0 ו-Order לא אמין.
    codes: מק"ט התחנה לכל מקום ברצף — Order לא תמיד תואם stop_sequence, ולכן
    התחנה נקבעת לפי המק"ט ששודר, הקרוב ביותר ל-Order."""
    out = {}
    n = len(seq)
    if n < 2:
        return out
    fixed = []
    for rec in recs:
        t, order, dist = rec[0], rec[1], rec[2]
        code = rec[3] if len(rec) > 3 else ''
        if codes and code and not (1 <= order <= n and codes[order - 1] == code):
            cands = [i + 1 for i, c in enumerate(codes) if c == code]
            if cands:
                order = min(cands, key=lambda k: abs(k - order))
        fixed.append((t, order, dist))
    # רשומה "תקועה" (אותו RecordedAtTime חוזר בכמה קובצי דקה כשאין GPS חדש) — פעם אחת
    samples = []
    last_t = None
    for t, order, dist in sorted(fixed):
        if t == last_t:
            continue
        last_t = t
        samples.append((t, float(dist), order))
    if len(samples) < 2:
        return out
    cum = [0.0] * n     # מרחק מצטבר לאורך המסלול לפי GTFS (מטרים)
    for i in range(1, n):
        a, b = seq[i - 1], seq[i]
        if a[4] is not None and b[4] is not None and b[4] >= a[4]:
            cum[i] = cum[i - 1] + (b[4] - a[4])
        else:
            cum[i] = cum[i - 1] + 400.0   # אין shape_dist — הערכה גסה

    def sched_at(p):
        """הזמן שבלו"ז במיקום p לאורך המסלול (שיערוך ליניארי בין תחנות)."""
        if p <= 0:
            return seq[0][3]
        for i in range(1, n):
            if p <= cum[i]:
                seg = max(cum[i] - cum[i - 1], 1.0)
                return seq[i - 1][3] + (seq[i][2] - seq[i - 1][3]) * (p - cum[i - 1]) / seg
        return seq[-1][2]

    has_dist = max(s[1] for s in samples) > ARRIVE_M
    dep = None
    first_i = 0
    if has_dist:
        # --- יציאה מהמוצא: הרכב עמד בתחילת המסלול (שתי דגימות לפחות עם אותו מרחק) ואז
        # המרחק התחיל לגדול. דגימה בודדת "במרחק 0" לא נחשבת — המשרד מציב את הרכב
        # בתחנה 5 דק׳ לפני היציאה (בדיקה 06.09: שיא של 20,849 נסיעות ב-5 דק׳ "מוצא").
        # נלקחת העמידה האחרונה בתוך 300 המטרים הראשונים (רכב שזז בין רציפים במסוף),
        # ואיפוס מרחק (ירידה של 100+ מ׳ לפני היציאה — ערכים ישנים מנסיעה קודמת) מתחיל מחדש.
        prev = None
        stat = False
        cand = None
        first_i = 0
        for i, (t, p, o) in enumerate(samples):
            if prev is not None:
                t0, p0 = prev
                if p0 - p > 300 and (p0 <= 3000 or i < 10):
                    # איפוס מרחק בתחילת הנסיעה — ערכים ישנים (גם מעל 3 ק"מ, דוגמה 06.09:
                    # 2682 → 6354 → 395); מתחילים מחדש מכאן
                    prev = (t, p)
                    stat = False
                    cand = None
                    first_i = i
                    continue
                if p0 <= 300 and abs(p - p0) <= 30:
                    stat = True
                elif p - p0 > 30 and stat:
                    if t - t0 <= 120:
                        cand = t0 + min(30, (t - t0) // 2)
                    else:
                        # פער בשידור בין העמידה לנסיעה: לפי מהירות הלו"ז מהמיקום הראשון בדרך
                        cand = max(t0, min(t, t - (sched_at(p) - seq[0][3])))
                    stat = False
            prev = (t, p)
            if p > 3000 and i >= 10:
                break
        dep = cand
        if dep is None:
            t, p, o = samples[first_i]
            if ARRIVE_M < p <= 3000:
                # השידור התחיל כשהרכב כבר בדרך, קרוב למוצא: שיערוך אחורה — לפי המהירות
                # שנצפתה בדגימות הבאות, ואם אין — לפי הלו"ז
                v = None
                for t2, p2, o2 in samples[first_i + 1:first_i + 4]:
                    if t2 - t >= 30 and p2 > p:
                        v = (p2 - p) / (t2 - t)
                        break
                if v is not None and 2 <= v <= 30:
                    dep = t - p / v
                else:
                    dep = t - (sched_at(p) - seq[0][3])
        if dep is not None:
            out[1] = int(dep)

    # --- מעברים בתחנות 2..n. עיקרי: חציית המרחק המצטבר של GTFS על ידי המרחק ששודר
    # (מתחילת הנסיעה), בשיערוך ליניארי בין שתי הדגימות — ובתנאי ש-Order (התחנה
    # האחרונה שבוקרה) מאשר בהמשך שהרכב אכן ביקר בתחנה. Order לבדו הוא לא אמין מיד
    # אחרי היציאה (בדיקה 06.09: "ביקר ב-2" במרחק 50 מ׳ מהמוצא) — ערך Order שכבר
    # הופיע לפני היציאה לא נחשב למעבר. כשהחצייה ומעבר ה-Order רחוקים זה מזה ביותר
    # מ-5 דק׳ (מרחק שנתקע), מעבר ה-Order קובע. בלי מרחק — מעבר Order, אמצע הקטע.
    start_i = first_i if has_dist else 0    # אחרי איפוס מרחק — הדגימות שלפניו לא נחשבות
    pre_o = 1
    if has_dist:
        while start_i < len(samples) and samples[start_i][1] <= ARRIVE_M and (dep is None or samples[start_i][0] <= dep):
            pre_o = max(pre_o, samples[start_i][2])
            start_i += 1
    sufmax = [0] * (len(samples) + 1)
    for i in range(len(samples) - 1, -1, -1):
        sufmax[i] = max(sufmax[i + 1], samples[i][2])
    # זמן לפי מעבר Order: תחנה k → (t1, p1, t, p) של הקטע שבו Order הגיע ל-k לראשונה
    t_ord = {}
    prev = (dep, 0.0, 1) if dep is not None else None
    for j in range(start_i, len(samples)):
        t, p, o = samples[j]
        if prev is not None:
            t1, p1, o1 = prev
            if 1 <= o1 < o and t > t1:
                # קפיצת Order לא סבירה — יותר משתי תחנות בלי שהמרחק התקדם, או מהירות
                # משתמעת מעל 30 מ׳/שנ׳: לא מעבר אמיתי אלא תקלת שידור (שלמה 08.09:
                # 20 תחנות ב"17:52" ואז זמנים שהולכים אחורה). התחנות שבקפיצה לא נמדדות.
                span = cum[min(o, n) - 1] - cum[min(o1, n) - 1]   # Order של SIRI יכול לחרוג מאורך הרצף
                if o - o1 > 2 and ((has_dist and p <= p1 + 30) or span / max(t - t1, 1) > 30):
                    FRAC['implausible'] += 1
                    prev = (t, p, o)
                    continue
                for k in range(o1 + 1, min(o, n) + 1):
                    frac = 0.5
                    if has_dist and p > p1:
                        frac = min(max((cum[k - 1] - p1) / (p - p1), 0.0), 1.0)
                    t_ord[k] = int(t1 + (t - t1) * frac)
                    if has_dist and j > 0:
                        FRAC[('off', max(-1000, min(1000, int((cum[k - 1] - p) // 250) * 250)))] += 1
        if prev is None or o >= prev[2]:
            prev = (t, p, o)
    if has_dist:
        k = 2
        t1, p1 = (dep, 0.0) if dep is not None else (None, None)
        for j in range(start_i, len(samples)):
            t, p, o = samples[j]
            if t1 is not None and p > p1 and t > t1 and p - p1 > 500 and (p - p1) / (t - t1) > 30:
                # קפיצת מרחק לא סבירה (מעל 30 מ׳/שנ׳): לא נסיעה אלא איפוס/תקלה — התחנות
                # שבקטע לא נמדדות, והקטע הבא מתחיל מהמיקום החדש (שלמה 08.09)
                FRAC['implausible'] += 1
                while k <= n and cum[k - 1] <= p:
                    k += 1
            elif t1 is not None and p > p1 and t > t1:
                while k <= n and cum[k - 1] <= p:
                    if cum[k - 1] >= p1 and sufmax[max(j - 1, 0)] >= k:
                        tc = int(t1 + (t - t1) * (cum[k - 1] - p1) / (p - p1))
                        to = t_ord.get(k)
                        if to is not None and k > pre_o and abs(tc - to) > 300:
                            out[k] = to
                            FRAC['conflict'] += 1
                        else:
                            out[k] = tc
                            FRAC['dist'] += 1
                    k += 1
            if t1 is None or p >= p1:
                t1, p1 = t, p
    for k, to in t_ord.items():
        if k not in out and (not has_dist or k > pre_o):
            out[k] = to
            FRAC['order'] += 1
    # הזמן לאורך המסלול לא הולך אחורה: מעבר שמוקדם ביותר מדקה מהמעבר שלפניו —
    # שני מקורות שיערוך שהסתכסכו — מושמט (הדוגמה של שלמה 08.09: 17:52 ואז 17:47)
    last = None
    for k in sorted(out):
        if last is not None and out[k] < last - 60:
            del out[k]
            FRAC['nonmono'] += 1
        else:
            last = out[k]
    return out


# ---------------------------------------------------------------- ריצה
# ---------------------------------------------------------------- תדירות שידור GPS
GPS_GAP_MAX = 600    # פער של יותר מ-10 דקות בין שני דיווחים באותה נסיעה = הרכב מחוץ לשירות/ללא קליטה — לא נספר
GPS_SLOW = 90        # רכב "איטי": ממוצע מעל 90 שנ׳; מרווח "חסר": 90 שנ׳ ומעלה (הדגימה של SIRI היא פעם בדקה, כך ש-60 הוא הרצפה)
GPS_SLOW_SHARE = 0.5  # רכב "איטי" (שלמה 29.09): לפחות 50% מהמרווחים שלו חסרים — קורה באופן קבוע, לא מדי פעם
GPS_DAYS = 14        # חלון הצבירה לקובץ gps.json
# "כל כמה זמן הרכב משדר" כבויה (שלמה 23.11.2026): הדאטאבוס שומר תמונה אחת בדקה, כך שזה לא מודד את הרכב, והאתר
# כבר לא מציג את זה (SHOW_GPS_FREQ בדפים). בלי GPS_FREQ=1 לא מחשבים ולא שומרים days/D.gps.json ו-gps.json.
# הקוד נשאר — GPS_FREQ=1 יחזיר את החישוב, אם יהיה לנו שרת שקורא את משרד התחבורה כל 15 שניות.
GPS_FREQ = os.environ.get('GPS_FREQ') == '1'


def gps_day(journeys, meta):
    """לכל רכב ביום אחד: [מפעיל (agency_id), דיווחים שונים, מרווחים, סכום מרווחים, מרווחים של GPS_SLOW ומעלה, חציון (סלים של 5 שנ׳)].
    דיווח = RecordedAtTime שונה באותה נסיעה (אותו זמן שחוזר בכמה קובצי דקה נספר פעם אחת).
    מגבלה: קובצי SIRI נאספים פעם בדקה, ולכן מרווח קצר מדקה נראה כ~60 שנ׳."""
    V = {}
    for key, recs in journeys.items():
        veh = meta[key][3]
        if not veh:
            continue
        ts = sorted({r[0] for r in recs})
        e = V.setdefault(veh, [meta[key][1], 0, 0, 0, collections.Counter()])
        e[1] += len(ts)
        for x, y in zip(ts, ts[1:]):
            d = y - x
            if 0 < d <= GPS_GAP_MAX:
                e[2] += 1
                e[3] += d
                e[4][min(d // 5, GPS_GAP_MAX // 5)] += 1
    def med(h, tot):
        acc = 0
        for k in sorted(h):
            acc += h[k]
            if acc * 2 >= tot:
                return k * 5 + 2
    # שורה קומפקטית ליום (הקובץ נשמר ב-git): בלי ההיסטוגרמה — רק החציון ומספר המרווחים האיטיים
    return {v: [e[0], e[1], e[2], e[3], sum(c for k, c in e[4].items() if k * 5 >= GPS_SLOW), med(e[4], e[2])]
            for v, e in V.items() if e[2]}


def name_cities(long_name):
    """הערים משני קצות שם המסלול ("תחנה-עיר<->תחנה-עיר-12165-1#"), כמו ב-fleet_cities.py."""
    out = set()
    for side in (long_name or '').split('<->'):
        side = re.sub(r'(-\d+[א-ת]?#?\s*)+$', '', side).strip()
        if '-' in side:
            city = side.rsplit('-', 1)[1].strip()
            if city:
                out.add(city)
    return out


def fleet_day(day, meta, routes, catalog, R, stops):
    """כמה אוטובוסים עבדו ביום הזה — לפי אשכול ולפי עיר (אלעזר פינדר דרך שלמה, 06.10: "כמה
    אוטובוסים משמשים את מודיעין ומודיעין עילית ביום רגיל וכמה בסופ"ש, כדי להבין אם יש היגיון
    בחלוקת האשכול לשני מכרזים"). רכב = מפעיל + מספר רכב בשידור. רכב נספר בעיר אם נסע באותו יום
    בקו שעובר בה (קצות שם הקו + התחנות שנמדדו בו). לכל אשכול נשמרות "חתימות" — באילו מערי
    האשכול עבד כל רכב — כך שהעמוד יכול לחשב לכל שתי ערים: רק כאן, רק שם, בשתיהן."""
    rcity = {}
    def cities_of(rid):
        if rid not in rcity:
            c = name_cities(routes.get(rid, {}).get('long'))
            for sid in (R.get(rid) or {}).get('stops', {}):
                ct = stops.get(sid, ('', '', 0, 0, ''))[4]
                if ct:
                    c.add(ct)
            rcity[rid] = c
        return rcity[rid]
    veh = collections.defaultdict(set)          # רכב → מסלולים
    vop = {}
    for line, op, dep, v in meta.values():
        if not v or v == '0' or routes.get(line, {}).get('type') not in BUS_TYPES:
            continue
        k = f'{op}:{v}'
        veh[k].add(line)
        vop[k] = routes.get(line, {}).get('agency') or op
    city = collections.Counter()
    ops = collections.Counter(vop.values())
    cl = {}
    for k, rids in veh.items():
        allc = set()
        bycl = collections.defaultdict(set)
        bylt = collections.defaultdict(set)     # אשכול → סוגי הקווים שבהם נסע (עירוני/בינעירוני/אזורי)
        # ערי הקצה בלבד (מוצא ויעד בשם הקו), לפיצול האשכול. אלעזר פינדר (11.10): "כנראה 'עבדו בשתיהן'
        # משבש" — קו 885 מודיעין עילית–בית שמש עוצר בשדרות החשמונאים במודיעין, ולכן כל רכב שעשה בו
        # נסיעה אחת נספר כרכב משותף. במכרז הקו שייך לערי הקצה שלו, לא לכל עיר שהוא עובר בה.
        bycl_t = collections.defaultdict(set)
        for rid in rids:
            cs = cities_of(rid)
            allc |= cs
            row = catalog.get(rid) or []
            name = row[8] if len(row) > 8 and row[8] else 'ללא אשכול'
            bycl[name] |= cs
            bycl_t[name] |= (name_cities(routes.get(rid, {}).get('long')) & cs) or cs
            if len(row) > 9 and row[9]:
                bylt[name].add(row[9])
        for c in allc:
            city[c] += 1
        for name, cs in bycl.items():
            x = cl.setdefault(name, {'n': 0, 'c': [], 'sig': collections.Counter(), 'op': collections.Counter(), 'v': []})
            x['n'] += 1
            x['op'][vop[k]] += 1
            for c in cs:
                if c not in x['c']:
                    x['c'].append(c)
            sig = ','.join(str(i) for i in sorted(x['c'].index(c) for c in cs))
            x['sig'][sig] += 1
            # כל רכב: מספר הרכב (= לוחית הרישוי, לסוג הרכב מהרישוי בעמוד), החתימה, סוגי הקווים
            # וחתימת ערי הקצה —
            # אלעזר פינדר דרך שלמה (11.10): "כמה עירוני וכמה בינעירוני" בכל צד של הפיצול
            sig_t = ','.join(str(i) for i in sorted(x['c'].index(c) for c in bycl_t[name]))
            x['v'].append([k.split(':', 1)[1], sig, '+'.join(sorted(bylt[name])), sig_t])
    wd = datetime.date.fromisoformat(day).isoweekday() % 7    # 0 = ראשון … 6 = שבת
    return {'d': day, 'wd': wd, 'n': len(veh), 'ops': dict(ops.most_common()), 'city': dict(city.most_common()),
            'cl': {name: {'n': x['n'], 'c': x['c'], 's': dict(x['sig']), 'op': dict(x['op'].most_common()), 'v': x['v']}
                   for name, x in cl.items()}}


BLAME_COLS = ['trips', 'origin measured', 'dispatch late sec (sum of positive origin delay)', 'departed on time (-1..+3 min)',
              'departed early (< -1 min)', 'departed late (> +3 min)', 'planning sec (sum)', 'traffic sec (sum)',
              'traffic beyond same city+hour, sec (sum)', 'trips compared to city+hour', 'final delay sec (sum)', 'trips with en-route split']


def blame_day(BT, catalog):
    """מי אשם באיחור (שלמה 07.10: "מי אשם — הפקקים או הסדרנים, וציון לכל חברה"). לכל נסיעה:
    - סדרנים: האיחור ביציאה מתחנת המוצא (יציאה בזמן = בין דקה לפני ל-3 דקות אחרי).
    - תכנון: מה שהקו מאחר בדרך גם בשעה הכי טובה שלו (חציון האיחור שנוסף בדרך בשעה עם הכי
      מעט איחור, 3 נסיעות לפחות) — זמן נסיעה שבלו"ז קצר מדי, לא פקק ולא נהג.
    - פקקים: מה שנוסף בדרך מעבר לזה.
    - חריגה מול העיר: הפקק של הנסיעה פחות הממוצע של כל המפעילים מאותה עיר מוצא באותה שעה —
      חיובי = החברה מאבדת בדרך יותר מאחרות באותו מקום ובאותה שעה.
    הכול סכומים (שניות) ומונים, כך שאפשר לחבר ימים ולחלק בעמוד."""
    per = collections.defaultdict(lambda: collections.defaultdict(list))
    for ag, rid, h, do, d0, d1, span, city in BT:
        if span >= 3:
            per[rid][h].append(d1 - d0)
    base = {}
    for rid, hh in per.items():
        meds = [statistics.median(v) for v in hh.values() if len(v) >= 3]
        if meds:
            base[rid] = max(0.0, min(meds))
    ch = collections.defaultdict(lambda: [0, 0.0])
    for ag, rid, h, do, d0, d1, span, city in BT:
        if span >= 3 and rid in base and city:
            x = ch[(city, h)]
            x[0] += 1
            x[1] += (d1 - d0) - base[rid]
    agg = lambda: [0] * len(BLAME_COLS)
    A, C, T = collections.defaultdict(agg), collections.defaultdict(agg), agg()
    for ag, rid, h, do, d0, d1, span, city in BT:
        row = catalog.get(rid) or []
        cl = row[8] if len(row) > 8 and row[8] else ''
        for x in (A[ag], T) + ((C[cl],) if cl else ()):
            x[0] += 1
            x[10] += d1
            if do is not None:
                x[1] += 1
                x[2] += max(0, do)
                x[3] += -60 <= do <= 180
                x[4] += do < -60
                x[5] += do > 180
            if span >= 3 and rid in base:
                tr = (d1 - d0) - base[rid]
                x[11] += 1
                x[6] += base[rid]
                x[7] += tr
                c = ch.get((city, h))
                if c and c[0] >= 20:
                    x[8] += tr - c[1] / c[0]
                    x[9] += 1
    rnd = lambda v: [int(round(n)) for n in v]
    return {'cols': BLAME_COLS, 'tot': rnd(T), 'agencies': {k: rnd(v) for k, v in A.items()},
            'clusters': {k: rnd(v) for k, v in C.items() if v[0] >= 30}}


_LAY_BLOCK = ["trips followed by the same vehicle's next trip (from within 1.5 km of its end, up to 90 min after)",
              "time given sec (sum): next trip's scheduled departure minus this trip's scheduled departure",
              'official trip time sec (sum): scheduled end minus scheduled departure',
              'trips with measured departure and end', 'actual trip time sec (sum, of those)',
              'bus reached the end 1+ min before the next scheduled departure',
              'next trip departure measured', 'of them: departed on time (-1..+3 min)']
LAY_COLS = ['peak (06-09, 15-19): ' + c for c in _LAY_BLOCK] + ['off-peak: ' + c for c in _LAY_BLOCK]
LAY_GAP = 90 * 60     # הנסיעה הבאה של אותו רכב: עד 90 דק' אחרי סוף הנסיעה (יותר — הפסקה או חניון)
LAY_READY = 60        # "הספיק": האוטובוס הגיע לסוף לפחות דקה לפני היציאה הבאה שלו
PEAK_H = set(range(6, 9)) | set(range(15, 19))


def _km(p1, p2):
    if not p1 or not p2:
        return None
    dy = (p1[0] - p2[0]) * 111.0
    dx = (p1[1] - p2[1]) * 111.0 * math.cos(math.radians(p1[0]))
    return (dx * dx + dy * dy) ** 0.5


def layover_day(DQ, catalog):
    """האם הסדרנים מתחשבים בפקקים (שלמה 11.10: "בקרית מלאכי בשעות השיא נותנים לקו 2 30–40 דקות
    לנהג... לא יותר זמן במסוף, יותר זמן בקו"). בלוח הזמנים הרשמי לנסיעה יש זמן קבוע (קו 2: 21 דק'
    כל היום), אבל החברה מחליטה מתי האוטובוס יוצא לנסיעה הבאה שלו — וזה הזמן שהיא נותנת לנסיעה.
    לכל נסיעה, לפי מספר הרכב: הנסיעה הבאה של אותו רכב (עד 90 דק' אחרי הסוף, עד 1.5 ק"מ מתחנת
    הסיום). זמן שניתן = היציאה הבאה המתוכננת פחות היציאה המתוכננת של הנסיעה. בפועל = מהיציאה
    שנמדדה עד הסוף שנמדד. "הספיק" = הגיע לסוף לפחות דקה לפני היציאה הבאה. שיא לפי שעת היציאה."""
    byv = collections.defaultdict(list)
    for t in DQ:
        if t[6] and t[6] != '0':
            byv[t[6]].append(t)
    nb = len(_LAY_BLOCK)
    agg = lambda: [0] * len(LAY_COLS)
    A, C, T = collections.defaultdict(agg), collections.defaultdict(agg), agg()
    L = collections.defaultdict(agg)
    for lst in byv.values():
        lst.sort(key=lambda t: t[2])
        for cur, nxt in zip(lst, lst[1:]):
            ag, rid, sdep, send, do, fin, veh, opos, epos = cur
            if fin is None:
                continue
            gap = nxt[2] - send
            if gap < 0 or gap > LAY_GAP:
                continue
            km = _km(epos, nxt[7])
            if km is None or km > 1.5:
                continue
            arr = send + fin
            o = 0 if (sdep // 3600) % 24 in PEAK_H else nb
            row = catalog.get(rid) or []
            cl = row[8] if len(row) > 8 and row[8] else ''
            for x in (A[ag], T, L[rid]) + ((C[cl],) if cl else ()):
                x[o] += 1
                x[o + 1] += nxt[2] - sdep
                x[o + 2] += send - sdep
                if do is not None:
                    x[o + 3] += 1
                    x[o + 4] += arr - (sdep + do)
                x[o + 5] += arr <= nxt[2] - LAY_READY
                if nxt[4] is not None:
                    x[o + 6] += 1
                    x[o + 7] += -60 <= nxt[4] <= 180
    return {'cols': LAY_COLS, 'tot': T, 'agencies': dict(A), 'clusters': {k: v for k, v in C.items() if v[0] + v[nb] >= 30},
            'lines': {k: v for k, v in L.items() if v[0] + v[nb] >= 3}}


_CAUSE_BLOCK = ['departures with measured origin departure', 'departed late (> +3 min)', 'late: delay sec (sum)',
                'late, a: vehicle came late from its previous trip (previous trip ended after scheduled departure - 1 min)',
                'late, a: delay sec (sum)', 'of a: the previous trip had itself departed late (> +3 min)',
                'late, b: vehicle was at the terminal 1+ min before scheduled departure but left late', 'late, b: delay sec (sum)',
                "late, c: no chainable previous trip (vehicle's first trip that day, from depot / elsewhere, or vehicle swap)",
                'late, c: delay sec (sum)', "late, d: previous trip found but its end wasn't measured", 'late, d: delay sec (sum)']
CAUSE_COLS = ['peak (06-09, 15-19): ' + c for c in _CAUSE_BLOCK] + ['off-peak: ' + c for c in _CAUSE_BLOCK]
CAUSE_LATE = 180      # יצאה באיחור = יותר מ-3 דק' אחרי הזמן (כמו "יציאה בזמן" = בין דקה לפני ל-3 אחרי)
# נסיעה מנהלית (ריקה) מסוף הנסיעה הקודמת למוצא של הבאה, כשהן רחוקות (שלמה 23.11). האוטובוס לא משדר
# בדרך, ולכן הזמן הוא הערכה: מרחק בקו אווירי × מקדם כביש / מהירות ממוצעת.
DH_NEAR_KM = 1.5      # עד כאן — אותו מסוף, בלי נסיעה מנהלית
DH_MAX_KM = 40        # מעבר לזה לא משרשרים (כמעט תמיד רכב אחר או מספר רכב שגוי)
DH_ROAD = 1.3         # הערכה: כמה הדרך בכביש ארוכה מהקו האווירי
DH_KMH = 30           # הערכה: מהירות ממוצעת בנסיעה מנהלית
DH_MIN_SHARE = 0.5    # משרשרים רק אם לפי הלו"ז יש לפחות חצי מהזמן המשוער לנסיעה המנהלית —
                      # פחות מזה זו כנראה לא אותה משמרת (בין חצי לכולו: נספר, ובעיית תכנון של הסדרנים)
_DH_BLOCK = ['departed late (> +3 min), all — same as the main block, for days that have this array',
             'of them: came by deadhead (previous trip of the vehicle ended 1.5-40 km away)', 'of them: delay sec (sum)',
             'of them, a: came late (previous trip measured end + estimated deadhead > scheduled departure - 1 min)',
             'of them, a: delay sec (sum)',
             "of a: the schedule didn't leave even the estimated deadhead time (scheduled end + deadhead > scheduled departure)",
             'departures with measured origin departure that came by deadhead (late or not)']
DH_COLS = ['peak (06-09, 15-19): ' + c for c in _DH_BLOCK] + ['off-peak: ' + c for c in _DH_BLOCK]


def deadhead_sec(km):
    """זמן משוער לנסיעה מנהלית (שניות). עד DH_NEAR_KM — אפס (אותו מסוף)."""
    return 0 if km <= DH_NEAR_KM else km * DH_ROAD / DH_KMH * 3600


def _trim0(v):
    while v and not v[-1]:
        v = v[:-1]
    return v


def cause_day(DQ, catalog):
    """למה הנסיעה יצאה באיחור מתחנת המוצא (שלמה 23.11: "מה גרם לאיחורים והאם הסדרנים עשו עבודה טובה,
    כי רואים איזה רכב זה ואיפה הוא"). לכל נסיעה שיצאה יותר מ-3 דק' אחרי הזמן — הנסיעה הקודמת של אותו
    רכב (הסוף המתוכנן שלה עד 90 דק' לפני היציאה המתוכננת; עד 1.5 ק"מ — אותו מסוף, ועד 40 ק"מ — נסיעה
    מנהלית בזמן משוער, אם הלו"ז נותן לפחות חצי ממנו):
    a. הרכב הגיע באיחור מהנסיעה הקודמת — סיים (ועוד הנסיעה המנהלית) אחרי (היציאה המתוכננת פחות דקה). ומתוכן: הקודמת יצאה
       בעצמה באיחור (אחרת — איבדה זמן בדרך).
    b. הרכב חיכה במסוף (הגיע לפחות דקה לפני) ובכל זאת יצא באיחור — הסדרן או הנהג.
    c. אין נסיעה קודמת שמתחברת — הנסיעה הראשונה של הרכב ביום, הגיע מחניון או ממקום אחר, או רכב שהוחלף.
    d. יש נסיעה קודמת אבל הסוף שלה לא נמדד — לא ידוע.
    מונים וסכומי שניות, בשיא ובשאר היום, כך שאפשר לחבר ימים ולחלק בעמוד. הנסיעות המנהליות בנפרד
    ב-'dh' (DH_COLS) — כך שהעמודות של הבלוק הראשי נשארות כמו בקבצים הישנים."""
    byv = collections.defaultdict(list)
    for t in DQ:
        if t[6] and t[6] != '0':
            byv[t[6]].append(t)
    nb = len(_CAUSE_BLOCK)
    agg = lambda: [0] * len(CAUSE_COLS)
    A, C, T = collections.defaultdict(agg), collections.defaultdict(agg), agg()
    L = collections.defaultdict(agg)
    nd = len(_DH_BLOCK)
    dagg = lambda: [0] * len(DH_COLS)
    DA, DC, DT = collections.defaultdict(dagg), collections.defaultdict(dagg), dagg()

    def add(t, prev, dh):
        ag, rid, sdep, send, do, fin, veh, opos, epos = t
        if do is None:
            return
        o = 0 if (sdep // 3600) % 24 in PEAK_H else nb
        late = do > CAUSE_LATE
        k = None
        if late:
            if prev is None:
                k = 8
            elif prev[5] is None:
                k = 10
            elif prev[3] + prev[5] + dh > sdep - LAY_READY:
                k = 3
            else:
                k = 6
        row = catalog.get(rid) or []
        cl = row[8] if len(row) > 8 and row[8] else ''
        for x in (A[ag], T, L[rid]) + ((C[cl],) if cl else ()):
            x[o] += 1
            if late:
                x[o + 1] += 1
                x[o + 2] += do
                x[o + k] += 1
                x[o + k + 1] += do
                if k == 3 and prev[4] is not None and prev[4] > CAUSE_LATE:
                    x[o + 5] += 1
        od = 0 if o == 0 else nd
        for x in (DA[ag], DT) + ((DC[cl],) if cl else ()):
            if late:
                x[od] += 1
            if prev is None or not dh:
                continue
            x[od + 6] += 1
            if late:
                x[od + 1] += 1
                x[od + 2] += do
                if k == 3:
                    x[od + 3] += 1
                    x[od + 4] += do
                    if prev[3] + dh > sdep:
                        x[od + 5] += 1

    for lst in byv.values():
        lst.sort(key=lambda t: t[2])
        prv = None
        for cur in lst:
            p, dh = None, 0
            if prv is not None:
                gap = cur[2] - prv[3]
                km = _km(prv[8], cur[7])
                if 0 <= gap <= LAY_GAP and km is not None and km <= DH_MAX_KM:
                    dh = deadhead_sec(km)
                    if gap >= dh * DH_MIN_SHARE:
                        p = prv
                    else:
                        dh = 0
            add(cur, p, dh)
            prv = cur
    # נסיעות בלי מספר רכב — אי אפשר לשרשר; לא נספרות (אחרת היו נראות כ"אין נסיעה קודמת")
    return {'cols': CAUSE_COLS, 'tot': T, 'agencies': dict(A),
            'clusters': {k: v for k, v in C.items() if v[0] + v[nb] >= 30},
            'lines': {k: _trim0(v) for k, v in L.items() if v[0] + v[nb] >= 3},
            'dh': {'cols': DH_COLS, 'tot': DT, 'agencies': dict(DA), 'clusters': {k: v for k, v in DC.items() if k in C and C[k][0] + C[k][nb] >= 30}}}


# דוח יציאות לקו (אלעזר פינדר 23.11: "זמני היציאה חשובים — זה יכול להחליף את הדוח החצי-שנתי של המשרד").
# לכל נסיעה בלו"ז של היום: שעת היציאה המתוכננת ומה נמדד במוצא. days/D.dep.json =
# {route_id: [דקה מתוכננת, מצב, דקה, מצב, …]} לפי סדר היציאה. מצב: איחור במוצא בשניות (מספר),
# DEP_SEEN = נצפתה ונמדדה בדרך אבל היציאה מהמוצא לא נמדדה, None = לא נצפתה (לא בוצעה או בלי שידור).
DEP_SEEN = 's'
DEP_KEEP = 40     # ימים — מספיק לתקופה של 30 יום; הישנים נמחקים (כמו deadhead)


def departures_day(st, trips, dep_of):
    """st: trip_id → רצף תחנות (seq, stop_id, arr, dep, dist); trips: trip_id → route_id;
    dep_of: trip_id → איחור במוצא בשניות, או DEP_SEEN לנסיעה שנצפתה בלי מדידה במוצא"""
    by_route = collections.defaultdict(list)
    for tid, lst in st.items():
        rid = trips.get(tid)
        if not lst or rid is None:
            continue
        v = dep_of.get(tid)
        by_route[rid].append((lst[0][3], v if v == DEP_SEEN or v is None else int(round(v))))
    out = {}
    for rid, rows in by_route.items():
        rows.sort(key=lambda x: (x[0], str(x[1])))
        flat = []
        for sec, v in rows:
            flat += [sec // 60, v]
        out[rid] = flat
    return out


# ---------------------------------------------------------------- היום עד עכשיו (--partial)
# ריצה כל 10 דקות על היום הנוכחי (.github/workflows/bus-today.yml): רק נסיעות שהסתיימו לפי הלו"ז עד
# "עכשיו פחות מרווח" נספרות — נסיעה שעוד בדרך הייתה נמדדת רק על חלק מהתחנות, ומטה את התמונה.
# הפלט: אותם קובצי יום של הריצה הלילית (days/D.json, .stops, .dep, .cover, .cities, .regions, .deadhead)
# תחת --out, ועוד days/D.cat.json (מסלולים ושמות תחנות שאין בקטלוג של האתר) ו-today.json (אינדקס קטן).
# בלי קטלוג, בלי index.json, בלי תקופות ובלי הקו המזין / צי יומי — הדף בוחר את היום כמו כל יום אחר.
PARTIAL_MARGIN = 15     # דקות אחרי הסיום המתוכנן — גם נסיעה באיחור קל הספיקה להגיע
PARTIAL_FILES = ('json', 'stops.json', 'dep.json', 'cover.json', 'cities.json', 'regions.json', 'cat.json')   # מה שהדף קורא ליום


def finished_trips(st, cutoff):
    """trip_id של הנסיעות שהסיום המתוכנן שלהן (ההגעה לתחנה האחרונה) עד cutoff (שניות מחצות של יום השירות)."""
    return {tid for tid, lst in st.items() if lst and lst[-1][2] <= cutoff}


def today_index(day, now_sec, cutoff, updated, minutes, tot, files):
    """today.json: מתי ועד מתי, שורת היום כמו ב-index.json (sched, obs, meas, c, s, o) ורשימת הקבצים."""
    hm = lambda s: f'{s // 3600:02d}:{s % 3600 // 60:02d}'  # noqa: E731
    return {'d': day, 'fmt': 2, 'partial': True, 'updated': updated, 'now': hm(now_sec), 'until': hm(cutoff), 'minutes': minutes,
            'day': {'d': day, **{k: tot[k] for k in ('sched', 'obs', 'meas', 'c', 's', 'o') if k in tot}},
            'files': [f'days/{day}.{f}' for f in files]}


def gps_aggregate(out, agency_names, updated, bus_ops=None):
    """צבירת GPS_DAYS הימים האחרונים (days/D.gps.json) → gps.json: לכל רכב ולכל מפעיל."""
    ds = sorted(f[:-9] for f in os.listdir(f'{out}/days') if f.endswith('.gps.json'))[-GPS_DAYS:]
    V = {}
    for d0 in ds:
        try:
            dj = json.load(open(f'{out}/days/{d0}.gps.json', encoding='utf-8'))
        except Exception:  # noqa: BLE001
            continue
        for veh, (op, n, ni, sm, ns, md) in dj.get('v', {}).items():
            e = V.setdefault(veh, [collections.Counter(), 0, 0, 0, [], 0, 0])
            e[0][op] += ni
            e[1] += n
            e[2] += ni
            e[3] += sm
            e[4].append((md, ni))
            e[5] += 1
            e[6] += ns

    def med(pairs, tot):
        # חציון משוקלל של החציונים היומיים (משקל = מספר המרווחים באותו יום)
        acc = 0
        for m, w in sorted(pairs):
            acc += w
            if acc * 2 >= tot:
                return m
        return None

    def median(xs):
        xs = sorted(xs)
        return xs[len(xs) // 2] if xs else None
    rows = []
    ops = collections.defaultdict(list)
    for veh, e in V.items():
        if e[2] < 20:     # מעט מדי מרווחים לנתון יציב
            continue
        op = e[0].most_common(1)[0][0]
        # אוטובוסים בלבד (שלמה 29.09: "רכבת לא"): מפעיל נכלל רק אם יש לו קווי אוטובוס (route_type 3) ב-GTFS.
        # כך נופלות גם הרכבות הקלות — תבל (22) וכפיר (21) הופיעו כ"מפעיל 22" עם רכבים "4", "33" (30.09)
        if str(op) == '2' or (bus_ops and str(op) not in bus_ops):
            continue
        mean = round(e[3] / e[2])
        md = med(e[4], e[2])
        slow = round(e[6] / e[2], 3)
        rows.append([veh, op, mean, md, e[1], e[5], slow])
        ops[op].append((mean, md, slow))
    agencies = []
    for op, lst in ops.items():
        agencies.append([op, agency_names.get(op, op), len(lst), round(sum(x[0] for x in lst) / len(lst)),
                         median([x[1] for x in lst]), round(sum(1 for x in lst if x[2] >= GPS_SLOW_SHARE) / len(lst), 3),
                         round(sum(x[2] for x in lst) / len(lst), 3)])
    agencies.sort(key=lambda x: -x[2])
    rows.sort(key=lambda x: -x[2])
    json.dump({'days': ds, 'updated': updated, 'gapMax': GPS_GAP_MAX, 'slow': GPS_SLOW, 'slowShare': GPS_SLOW_SHARE,
               'cols': {'agencies': ['agency_id', 'name', 'vehicles', 'avg of vehicle means sec', 'median of vehicle medians sec', 'share of vehicles with >= slowShare intervals >= slow', 'avg share of intervals >= slow'],
                        'v': ['vehicle (plate)', 'agency_id', 'mean interval sec', 'median interval sec (weighted median of daily medians, 5s bins)', 'distinct reports', 'days seen', 'share of intervals >= slow']},
               'agencies': agencies, 'v': rows},
              open(f'{out}/gps.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'GPS: {len(rows):,} רכבים · {len(agencies)} מפעילים · {len(ds)} ימים', flush=True)



# קובץ ציבורי יציב לשימוש חיצוני (דאטאבוס / open-bus-map-search, נובמבר 2026).
# זה חוזה: השדות והמבנה כאן לא משתנים, גם כשהאינדקס הפנימי (index.json) משתנה.
# שינוי שאינו תואם — רק בקובץ חדש עם v אחר, לא כאן.
PUBLIC_V = 1
PUBLIC_CATS = ['early', 'ontime', 'late_5_10', 'late_10_20', 'late_20_plus']


def public_origin(days, updated):
    """יציאות מתחנת המוצא לכל יום: o = מספר הנסיעות בכל קטגוריה, לפי PUBLIC_CATS."""
    return {
        'v': PUBLIC_V,
        'source': 'https://kavbochan.app/bus/',
        'updated': updated,
        'def': 'Departures from the first stop vs. the timetable, per Israel service day. '
               'o = trip counts per category in "cats" order. early = left more than 2 min before schedule; '
               'ontime = up to 5 min late; then 5-10, 10-20, 20+ min late. measured = sum(o).',
        'cats': PUBLIC_CATS,
        'days': [{'d': x['d'], 'o': [int(n) for n in x['o']]} for x in sorted(days, key=lambda x: x['d'])
                 if isinstance(x.get('o'), list) and len(x['o']) == len(PUBLIC_CATS)],
    }


def has_samples(report):
    # A genuinely quiet day can have zero recorded trips. Distinguish it
    # from an unavailable source, without dropping legacy days without counters.
    return report.get('minutes') != 0 and report.get('records') != 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--day', default='')
    ap.add_argument('--gtfs', default='')
    ap.add_argument('--siri', default='', help='תיקייה עם YYYYMMDDHH/MM.br (מ-00:00 בישראל עד תחילת מחר) — ראו --siri-list')
    ap.add_argument('--out', default='bus/data')
    ap.add_argument('--workers', type=int, default=4)
    ap.add_argument('--site', default='.', help='שורש האתר — לקובצי סוגי הרכב (data-main.json, fleet/data)')
    ap.add_argument('--no-rishui', action='store_true', help='בלי מאגר הרישוי של המשרד (data.gov.il) לסוג הרכב שנקבע לקו')
    ap.add_argument('--dump-rides', default='', help='קובץ JSON עם שורה לכל נסיעה שנמדדה (להשוואה מול נתוני המשרד)')
    ap.add_argument('--clusters', default='', help='ClusterToLine (txt/zip) של המשרד — אשכול וסוג לכל קו בקטלוג')
    ap.add_argument('--clusters-only', action='store_true', help='רק לעדכן את האשכולות בקטלוג הקיים (בלי יום, בלי SIRI)')
    ap.add_argument('--partial', action='store_true', help='היום עד עכשיו: רק נסיעות שהסתיימו; קובצי היום תחת --out ו-today.json')
    ap.add_argument('--now', default='', help='עם --partial: "עכשיו" (ISO עם אזור זמן); ברירת מחדל — השעון')
    ap.add_argument('--margin', type=int, default=PARTIAL_MARGIN, help='עם --partial: דקות אחרי הסיום המתוכנן')
    ap.add_argument('--summary', default='', help='עם --partial: האינדקס (ברירת מחדל: OUT/today.json)')
    ap.add_argument('--st-cache', default='', help='pickle של ה-GTFS ורצפי התחנות של היום: נקרא אם קיים, אחרת נכתב')
    ap.add_argument('--siri-list', action='store_true', help='רק להדפיס את רשימת קובצי ה-SIRI ליום (--day) להורדה, ולצאת')
    a = ap.parse_args()
    if a.siri_list:
        print('\n'.join(siri_list(a.day)))
        return
    if a.clusters_only:
        catalog_path = f'{a.out}/routes.json'
        catalog = json.load(open(catalog_path, encoding='utf-8'))
        n = apply_clusters(catalog, load_clusters(a.clusters))
        json.dump(catalog, open(catalog_path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print(f'אשכולות: {n:,} מתוך {len(catalog):,} מסלולים בקטלוג קיבלו אשכול')
        return
    for k in ('day', 'gtfs', 'siri'):
        if not getattr(a, k):
            ap.error(f'--{k} נדרש')
    day = a.day
    t0 = datetime.datetime.now()
    if a.partial:
        now_iso = a.now or datetime.datetime.now(datetime.timezone.utc).isoformat()
        now_sec = il_sec(now_iso.replace('Z', '+00:00'), day)
        cutoff = now_sec - a.margin * 60
        print(f'היום עד עכשיו: {day} עד {now_sec // 3600:02d}:{now_sec % 3600 // 60:02d} — נסיעות שהסתיימו בלו"ז עד {cutoff // 3600:02d}:{cutoff % 3600 // 60:02d}', flush=True)

    files = []
    for hh in sorted(os.listdir(a.siri)):
        p = os.path.join(a.siri, hh)
        if os.path.isdir(p):
            files += [os.path.join(p, f) for f in sorted(os.listdir(p)) if f.endswith('.br')]
    print(f'קבצי SIRI: {len(files)}', flush=True)

    # --- SIRI: רשומות לפי נסיעה (בזרימה, בסדר כרונולוגי) ---
    journeys = collections.defaultdict(list)   # key → [(t, order, dist)]
    meta = {}                                  # key → (line, op, dep, veh, stopcode_sample)
    n_rec = 0
    RTQ = {}                                   # OperatorRef → [דיווחים, בעתיד, ישנים]
    with Pool(a.workers) as pool:
        for recs, q in pool.imap(parse_minute, [(f, day) for f in files], chunksize=4):
            for op, v in q.items():
                x = RTQ.setdefault(op, [0, 0, 0])
                for i in range(3):
                    x[i] += v[i]
            for ref, line, op, dep, veh, t, order, dist, code in recs:
                n_rec += 1
                # מפתח הנסיעה: קו + יציאה מתוכננת + רכב (+ מזהה הנסיעה של SIRI, שאינו
                # trip_id של GTFS — הבדיקה 06.09: רק 0.2% תואמים — ולכן משמש רק להפרדה)
                key = (line, dep, veh, ref)
                journeys[key].append((t, order, dist, sys.intern(code)))
                if key not in meta:
                    meta[key] = (line, op, dep, veh)
    print(f'רשומות: {n_rec:,} · נסיעות (מפתחות): {len(journeys):,} · {(datetime.datetime.now() - t0).seconds} שנ׳', flush=True)
    if not has_samples({'minutes': len(files), 'records': n_rec}):
        raise SystemExit('אין נתוני SIRI ליום הזה. לא נפרסם מדד ריק ולא נחליף נתונים קודמים.')
    gps_v = gps_day(journeys, meta) if GPS_FREQ else None
    if GPS_FREQ:
        print(f'GPS: {len(gps_v):,} רכבים עם מרווחי שידור', flush=True)

    st = None
    if a.st_cache and os.path.exists(a.st_cache):
        import pickle
        with open(a.st_cache, 'rb') as f:
            g, st = pickle.load(f)
        print(f'GTFS ורצפי התחנות מהמטמון {a.st_cache}', flush=True)
    else:
        g = load_gtfs(a.gtfs, day)
    print(f'GTFS: {len(g["trips"]):,} נסיעות פעילות · {len(g["routes"]):,} מסלולים · {len(g["stops"]):,} תחנות', flush=True)
    plan_details = {}
    plan_cls, veh_cls = load_vehicle_classes(a.site, None if a.no_rishui else day, plan_details)
    vehicle_types, vehicle_types_date = load_vehicle_types(a.site)
    print(f'סוגי רכב: {len(plan_cls):,} מק"טים עם סוג שנקבע · {len(veh_cls):,} רכבים עם סוג ידוע', flush=True)
    # רצפי התחנות של כל הנסיעות הפעילות היום — נדרש גם להצמדה (שעת היציאה
    # של התחנה הראשונה) וגם למדידה
    if st is None:
        st = load_stop_times(g, set(g['trips']))
        if a.st_cache:
            import pickle
            with open(a.st_cache + '.tmp', 'wb') as f:
                pickle.dump(({k: v for k, v in g.items() if k != 'zip'}, st), f, protocol=pickle.HIGHEST_PROTOCOL)
            os.replace(a.st_cache + '.tmp', a.st_cache)
    print(f'stop_times: {sum(len(v) for v in st.values()):,} שורות ל-{len(st):,} נסיעות · {(datetime.datetime.now() - t0).seconds} שנ׳', flush=True)
    # מעברים מתוכננים בכל תחנה של כל מסלול — המכנה של "מהמתוכנן" בטבלת "תחנה אחרי תחנה"
    # (שלמה 17.09: "לתת לכמות כאן גם אחוז מתכנון")
    plan_stop = collections.defaultdict(collections.Counter)
    # היום עד עכשיו: נסיעה שעוד לא הסתיימה בלו"ז לא נספרת בשום מכנה (מעברים מתוכננים, נסיעות בלו"ז, דוח היציאות)
    fin = finished_trips(st, cutoff) if a.partial else None
    for tid, lst in st.items():
        if fin is not None and tid not in fin:
            continue
        rid_ = g['trips'].get(tid)
        for s_ in lst:
            plan_stop[rid_][s_[1]] += 1
    # הצמדה: LineRef של SIRI = route_id של GTFS, ו-OriginAimedDepartureTime = שעת
    # היציאה המתוכננת מהתחנה הראשונה. (route_id, שנייה) → trip_id; ואם אין
    # התאמה מדויקת — הנסיעה הקרובה ביותר באותו מסלול עד 3 דקות.
    by_dep = {}
    deps_by_route = collections.defaultdict(list)
    for tid, lst in st.items():
        if lst:
            rid = g['trips'].get(tid)
            by_dep.setdefault((rid, lst[0][3]), tid)
            deps_by_route[rid].append((lst[0][3], tid))
    for v in deps_by_route.values():
        v.sort()
    jt = {}
    unmatched = collections.Counter()
    used = set()
    diag_dd = collections.Counter()      # מרחק ההצמדה (שניות) — אבחון
    diag_near = collections.Counter()    # לא הוצמדו: הנסיעה הקרובה ביותר (דקות)
    for key in journeys:
        line, dep = key[0], key[1]
        ds = dep_sec(dep, day)
        if ds is None or line not in deps_by_route:
            unmatched['no_route' if line not in deps_by_route else 'no_dep'] += 1
            continue
        tid = by_dep.get((line, ds))
        if tid is not None:
            diag_dd[0] += 1
        else:
            best = None
            for sec, t2 in deps_by_route[line]:
                dd = abs(sec - ds)
                if best is None or dd < best[0]:
                    best = (dd, t2)
            if best and best[0] <= 180:
                tid = best[1]
                diag_dd[60 if best[0] <= 60 else 180] += 1
            else:
                diag_near[min(best[0] // 60, 30) if best else -1] += 1
        if tid is None:
            unmatched['no_trip'] += 1
            continue
        jt[key] = tid
        used.add(tid)
    print(f'אבחון הצמדה — מדויק/עד דקה/עד 3 דק׳: {dict(sorted(diag_dd.items()))} · לא הוצמדו, הקרובה ביותר בדקות: {dict(sorted(diag_near.items()))}', flush=True)
    # כמה שידורים לאותה נסיעה (רכב תגבור, או רכב ששידר תחת שני מזהים) — נמדד
    # השידור הארוך ביותר בלבד, כדי שנסיעה בלו"ז תיספר פעם אחת
    by_tid = collections.defaultdict(list)
    for key, tid in jt.items():
        by_tid[tid].append(key)
    dup = 0
    for tid, keys in by_tid.items():
        if len(keys) > 1:
            keys.sort(key=lambda k: -len(journeys[k]))
            for k in keys[1:]:
                del jt[k]
                dup += 1
    if a.partial:
        # נסיעה שעוד לא הסתיימה בלו"ז לא נספרת (גם לא במכנה — sched_per_route למטה)
        n_unf = sum(1 for tid in jt.values() if tid not in fin)
        jt = {k: tid for k, tid in jt.items() if tid in fin}
        print(f'היום עד עכשיו: {len(fin):,} נסיעות בלו"ז הסתיימו · {n_unf:,} נסיעות ששודרו ועוד לא הסתיימו — לא נספרות', flush=True)
    print(f'הוצמדו ל-GTFS: {len(jt):,} נסיעות SIRI ({len(used):,} נסיעות GTFS שונות, {dup:,} שידורים כפולים הושמטו) · לא: {dict(unmatched)} · {(datetime.datetime.now() - t0).seconds} שנ׳', flush=True)

    # --- מדידה ---
    routes = g['routes']
    stops = g['stops']
    # הקו המזין: תחנות אוטובוס ליד תחנות רכבת (קואורדינטות התחנות — מקובץ מדד הרכבת)
    feed_near = {}      # stop_id → [(קוד תחנת רכבת, מרחק במטרים)]
    try:
        rail_st = {} if a.partial else json.load(open(f'{a.site}/rail/data/stations.json', encoding='utf-8'))
    except (OSError, ValueError):
        rail_st = {}
    for sid, st_ in stops.items():
        if not st_[2]:
            continue
        for rc, rv in rail_st.items():
            if abs(rv[1] - st_[2]) > 0.006 or abs(rv[2] - st_[3]) > 0.007:
                continue
            dm = hav((rv[1], rv[2]), (st_[2], st_[3]))
            if dm <= FEED_M:
                feed_near.setdefault(sid, []).append((rc, int(dm)))
    FEED = collections.defaultdict(list)   # stop_id → [[route_id, מקום ברצף (0 מוצא, 1 באמצע, 2 סוף), מתוכנן, בפועל]]
    # מצברים
    # reach — עד איפה לאורך המסלול נראה האוטובוס: [עד הסוף, חלק מהדרך, רק בהתחלה, שודר ולא זז]
    # (שלמה 17.09, "נסיעות מזויפות": המשרד בודק רק בתחנת המוצא; כאן כל תחנה).
    # cov — כיסוי GPS: [תחנות שהרכב ודאי עבר (בין הראשונה לאחרונה שנמדדו), מהן נמדדו]
    R = collections.defaultdict(lambda: {'obs': 0, 'meas': 0, 'c': [0] * 5, 'd': [], 'o': [0] * 5, 'on': 0, 'reach': [0] * 4, 'cov': [0, 0],
                                         'hours': collections.defaultdict(lambda: [0, 0]), 'stops': collections.defaultdict(lambda: [0, 0.0, 0, 10 ** 9, 0])})
    A = collections.defaultdict(lambda: {'sched': 0, 'obs': 0, 'meas': 0, 'c': [0] * 5, 'd': [], 'o': [0] * 5, 'reach': [0] * 4, 'cov': [0, 0]})
    C = collections.defaultdict(lambda: {'meas': 0, 'c': [0] * 5, 'd': []})
    RG = collections.defaultdict(lambda: {'meas': 0, 'c': [0] * 5, 'd': [], 'o': [0] * 5})   # מרחב → כמו עיר, גם יציאות מהמוצא
    region_routes = collections.defaultdict(lambda: collections.defaultdict(lambda: [0, 0, 0.0]))   # מרחב → route_id → [הגעות, בזמן, סכום איחור]
    stop_region = {}

    def region_of(sid):
        r = stop_region.get(sid)
        if r is None:
            st_ = stops.get(sid)
            if not st_ or not st_[2]:
                r = ''
            else:
                r = min(HUBS, key=lambda h: (h[2] - st_[2]) ** 2 + ((h[3] - st_[3]) * 0.85) ** 2)[0]
            stop_region[sid] = r
        return r
    BP = collections.defaultdict(list)   # (route_id, stop_id) → [(מתוכנן, בפועל)] — להתקבצות
    H = collections.defaultdict(lambda: [0, 0, 0])   # שעה → [הגעות, בזמן, מוקדם]
    tot = {'sched': 0, 'obs': 0, 'meas': 0, 'c': [0] * 5, 'd': [], 'o': [0] * 5, 'reach': [0] * 4, 'cov': [0, 0]}
    COV = collections.defaultdict(lambda: [0, 0, set(), 0])   # תחנה → [עברו, נמדדו, מפעילים, נסיעות שנעלמו אחריה] — "חורי GPS" שמשותפים לכולם
    # סוג הרכב מול מה שנקבע לקו: [נסיעות עם רכב וקו מזוהים, רכב קטן יותר, רכב גדול יותר]
    VT = collections.defaultdict(lambda: [0, 0, 0, collections.Counter()])   # route_id
    actual_types = collections.defaultdict(collections.Counter)
    VA = collections.defaultdict(lambda: [0, 0, 0])                          # מפעיל
    vt_tot = [0, 0, 0]
    far = 0             # נסיעות ששודרו אך רוב מדידותיהן רחוקות מהלו"ז ביותר משעה
    beyond = 0          # מדידות בודדות מעבר לשעה בנסיעות שנשמרו
    diag_o = collections.Counter()       # היסטוגרמת איחור במוצא (דקות) — אבחון
    diag_mx = collections.Counter()      # היסטוגרמת האיחור המרבי לנסיעה (5 דק׳)
    diag_mx_o = collections.Counter()    # נסיעות עם מרבי ≥55 דק׳: האיחור במוצא (10 דק׳)
    diag_ex = []                         # דוגמאות של נסיעות כאלה שיצאו בזמן
    rides_dump = []                      # --dump-rides: [מק"ט, כיוון, חלופה, trip, יציאה מתוכננת, איחור במוצא, איחור אחרון, תחנה אחרונה, מדידות, רכב, זמן יציאה, זמן אחרון]
    # נסיעות תפעוליות במסווה (שלמה 18.09): אותו רכב, לפי מספרו, מגיע לקצה
    # הקו וחוזר בכיוון ההפוך תוך 15 דקות. לכל נסיעה שנמדדה: [רכב, מק"ט, כיוון,
    # יציאה, זמן אחרון, הגיע לסוף?, route_id]
    veh_rides = []
    # המרווח במסוף לפני כל נסיעה (שלמה 11.10: "בקרית מלאכי בשעות השיא נותנים לקו 2 30–40 דקות
    # לנהג עד הקו הבא"): [מפעיל, route_id, יציאה מתוכננת, סיום מתוכנן, איחור במוצא (או None),
    # איחור בסוף (רק נסיעה שנמדדה עד הסוף, אחרת None), רכב, מיקום תחנת המוצא, מיקום תחנת הסיום]
    DQ = []
    diag_raw, diag_raw2, diag_raw3 = [], [], []   # רשומות גולמיות לאבחון המוצא, ונסיעות טיפוסיות
    spikes = 0
    relabeled = 0       # נסיעות שסומנו בשעת יציאה ישנה — בפועל נסיעה אחרת בלו"ז
    cut = 0             # נסיעות שנחתכו בקפיצת איחור (המשך = סיבוב הבא של הרכב)
    n_rides = 0
    hms_ = lambda s: f'{s // 3600:02d}:{s % 3600 // 60:02d}'  # noqa: E731
    worst = []
    sched_per_route = collections.Counter(g['trips'].values())
    if a.partial:
        sched_per_route = collections.Counter(rid for tid, rid in g['trips'].items() if tid in fin)
    for rid, n in sched_per_route.items():
        A[routes.get(rid, {}).get('agency', '?')]['sched'] += n
        tot['sched'] += n
    DEP = {}  # trip_id → איחור במוצא (שנ׳) או DEP_SEEN — לדוח היציאות (days/D.dep.json)
    BT = []   # מי אשם (שלמה 07.10): לכל נסיעה שנמדדה — [מפעיל, מסלול, שעת יציאה, איחור במוצא, איחור בתחנה הראשונה/האחרונה שנמדדו, כמה תחנות ביניהן, עיר המוצא]
    for key, tid in jt.items():
        seq = st.get(tid)
        if not seq:
            continue
        recs = sorted(journeys[key])
        rid = g['trips'].get(tid)
        pas = passages(recs, seq, [stops.get(s[1], ('',))[0] for s in seq])
        ag = routes.get(rid, {}).get('agency', '?')
        if len(pas) < MIN_STOPS_RIDE:
            # שודרה (5 דגימות ומעלה = 5 דקות לפחות) אבל לא נראתה מתקדמת לאורך המסלול —
            # בבדיקה של המשרד (תחנת המוצא בלבד) זו נסיעה שבוצעה; כאן היא נספרת בנפרד
            if len(recs) >= 5:
                for acc in (R[rid], A[ag], tot):
                    acc['reach'][3] += 1
            continue
        meas = []
        n_beyond = 0
        for k, t in pas.items():
            s = seq[k - 1]
            sched = s[3] if k == 1 else s[2]
            delay = t - sched
            if abs(delay) <= MAX_ABS:
                meas.append((k, s, sched, delay))
            else:
                n_beyond += 1
        # רוב המעברים רחוקים מהלו"ז ביותר משעה וחצי — זו לא הנסיעה שבלו"ז
        if len(meas) < MIN_STOPS_RIDE or n_beyond > len(meas):
            far += 1
            continue
        beyond += n_beyond
        # יצאה 45+ דק׳ אחרי הלו"ז, ובדיוק אז (±3 דק׳) יש נסיעה אחרת בלו"ז של אותו
        # מסלול — זו הנסיעה האחרת, שהמפעיל דיווח עליה עם שעת יציאה ישנה (שלמה 08.09:
        # "יציאה 15:30", בפועל 17:22, +112 דק׳ לאורך כל הדרך). לא נמדדת.
        meas.sort()
        d0 = meas[0][3]
        if d0 >= RELABEL_MIN:
            est = seq[0][3] + d0
            if any(abs(sec - est) <= 180 and t2 != tid for sec, t2 in deps_by_route.get(rid, [])):
                relabeled += 1
                continue
        # מדידה בודדת שקופצת ביותר מ-20 דק׳ משתי שכנותיה (שדומות זו לזו) — תקלת
        # מק"ט/שיערוך ולא איחור; מושמטת (דוגמה 06.09: +7, +56, +5)
        meas.sort()
        if len(meas) >= 3:
            keep = []
            last = len(meas) - 1
            for i, m in enumerate(meas):
                if 0 < i < last:
                    da, db = meas[i - 1][3], meas[i + 1][3]
                    if abs(m[3] - da) > SPIKE and abs(m[3] - db) > SPIKE and abs(da - db) < SPIKE / 2:
                        spikes += 1
                        continue
                elif i == last and m[3] - meas[i - 1][3] > SPIKE:
                    # תחנה אחרונה שקופצת ב-20+ דק׳ מהקודמת: הרכב חנה במסוף ליד התחנה
                    # ועבר אותה שוב הרבה אחר כך (דוגמאות 06.09: +5 ואז +80)
                    spikes += 1
                    continue
                elif i == 0 and m[3] - meas[1][3] > SPIKE:
                    # מוצא שנמדד 20+ דק׳ אחרי התחנה השנייה — לא ייתכן פיזית, תוצר שידור
                    spikes += 1
                    continue
                keep.append(m)
            meas = keep
        # עלייה של יותר מ-20 דק׳ באיחור בין שתי תחנות עוקבות (מעבר לזמן הלו"ז ביניהן):
        # רכב לא עומד 20 דק׳ בין תחנות — אלה מדידות מהסיבוב הבא של אותו רכב, שדווח
        # תחת שעת היציאה הישנה (שלמה 08.09; ביומן: -1 ואז +28, +55, +111 בקפיצות של
        # סיבוב). הנסיעה נחתכת בקפיצה: החלק הראשון נמדד, ההמשך לא.
        was_cut = False
        for i in range(1, len(meas)):
            if meas[i][3] - meas[i - 1][3] > SPIKE + max(0, meas[i][2] - meas[i - 1][2]):
                cut += 1
                was_cut = True
                meas = meas[:i]
                break
        if len(meas) < MIN_STOPS_RIDE:
            far += 1
            continue
        if len(diag_raw) < 6 and meas[0][0] == 1 and -300 <= meas[0][3] < -240:
            diag_raw.append(f'מוצא -5 {rid}/{tid} יציאה {hms_(seq[0][3])} n={len(seq)} רשומות(שנ׳ מהיציאה,סדר,מרחק): '
                            + ' '.join(f'{r[0] - seq[0][3]:+d}/{r[1]}/{r[2]}' for r in recs[:10]) + ' · מעברים: ' + ' '.join(f'{k}:{d // 60:+d}' for k, s, sc, d in meas[:6]))
        if len(diag_raw2) < 4 and meas[0][0] == 1 and meas[0][3] >= 480 and len(meas) > 1 and meas[1][0] == 2 and meas[1][3] <= 120:
            diag_raw2.append(f'מוצא +8/תחנה 2 בזמן {rid}/{tid} יציאה {hms_(seq[0][3])} תחנה 2 בלו"ז {hms_(seq[1][2])} רשומות: '
                             + ' '.join(f'{r[0] - seq[0][3]:+d}/{r[1]}/{r[2]}' for r in recs[:14]) + ' · מעברים: ' + ' '.join(f'{k}:{d // 60:+d}' for k, s, sc, d in meas[:6]))
        n_rides += 1
        if n_rides % 30000 == 0:
            diag_raw3.append(f'טיפוסית {rid}/{tid} יציאה {hms_(seq[0][3])} n={len(seq)} מעברים: ' + ' '.join(f'{k}:{d // 60:+d}' for k, s, sc, d in meas))
        r = R[rid]
        r['obs'] += 1
        DEP[tid] = meas[0][3] if meas[0][0] == 1 else DEP_SEEN
        BT.append((ag, rid, (seq[0][3] // 3600) % 24, meas[0][3] if meas[0][0] == 1 else None, meas[0][3], meas[-1][3],
                   meas[-1][0] - meas[0][0], stops.get(seq[0][1], ('', '', 0, 0, ''))[4]))
        A[ag]['obs'] += 1
        tot['obs'] += 1
        # עד איפה נראה האוטובוס: התחנה האחרונה שנמדדה מול אורך המסלול (היעד עצמו לרוב לא
        # נמדד — הרכב מפסיק לשדר במסוף — לכן שתי התחנות האחרונות נחשבות "עד הסוף")
        n_st = len(seq)
        ks = sorted(k for k, s, sc, d in meas)
        k_last = ks[-1]
        if was_cut:
            cls = 1
        elif k_last >= n_st - 2 or k_last >= 0.85 * n_st:
            cls = 0
        elif k_last <= 3 and k_last <= 0.3 * n_st:
            cls = 2
        else:
            cls = 1
        reach_cls = cls
        for acc in (r, A[ag], tot):
            acc['reach'][cls] += 1
        if cls == 1 and not was_cut:
            COV[seq[k_last - 1][1]][3] += 1      # התחנה האחרונה שנראתה בנסיעה שנעלמה באמצע הדרך
            COV[seq[k_last - 1][1]][2].add(ag)
        # כיסוי GPS: בין התחנה הראשונה לאחרונה שנמדדו הרכב ודאי עבר — כמה מהתחנות באמצע נמדדו
        kset = set(ks)
        for k in range(ks[0], k_last + 1):
            cv = COV[seq[k - 1][1]]
            cv[0] += 1
            cv[2].add(ag)
            hit = k in kset
            if hit:
                cv[1] += 1
            for acc in (r, A[ag], tot):
                acc['cov'][0] += 1
                acc['cov'][1] += 1 if hit else 0
        # סוג הרכב שהגיע (לפי מספר הרכב בשידור) מול הסוג שנקבע לקו (לפי המק"ט)
        planned = plan_cls.get(routes.get(rid, {}).get('mkt', ''))
        actual = veh_cls.get(key[2])
        if key[2] in vehicle_types:
            actual_types[rid][vehicle_types[key[2]]] += 1
        if planned and actual:
            vt = VT[rid]
            vt[0] += 1
            vt[3][actual] += 1
            VA[ag][0] += 1
            vt_tot[0] += 1
            if VRANK[actual] < VRANK[planned]:
                vt[1] += 1
                VA[ag][1] += 1
                vt_tot[1] += 1
            elif VRANK[actual] > VRANK[planned]:
                vt[2] += 1
                VA[ag][2] += 1
                vt_tot[2] += 1
        ride_max = None
        ride_pass = []                       # [מק"ט, מתוכנן, בפועל] לכל תחנה — לרשימת המאחרות
        t_of = {k: sc + d for k, s, sc, d in meas}
        # תחנת המוצא ותחנת הסיום של המסלול — לבדיקת "חזר לאותו מקום" גם בקו אחר
        _o = stops.get(seq[0][1]) if seq else None
        _e = stops.get(seq[-1][1]) if seq else None
        _o0, _e0 = stops.get(seq[0][1]), stops.get(seq[-1][1])
        DQ.append((ag, rid, seq[0][3], seq[-1][3], meas[0][3] if meas[0][0] == 1 else None,
                   meas[-1][3] if reach_cls == 0 else None, key[2],
                   (_o0[2], _o0[3]) if _o0 else None, (_e0[2], _e0[3]) if _e0 else None))
        veh_rides.append((key[2], routes.get(rid, {}).get('mkt', ''), routes.get(rid, {}).get('dir', ''),
                          t_of.get(1, min(t_of.values())), max(t_of.values()), reach_cls == 0, rid,
                          (_o[2], _o[3]) if _o else None, (_e[2], _e[3]) if _e else None,
                          seq[0][3] if seq else None))
        for k, s, sched, delay in meas:
            c = cat(delay)
            r['meas'] += 1
            r['c'][c] += 1
            r['d'].append(delay)
            hr = (sched // 3600) % 24
            r['hours'][hr][0] += 1
            r['hours'][hr][1] += 1 if c == ONTIME else 0
            H[hr][0] += 1
            H[hr][1] += 1 if c == ONTIME else 0
            H[hr][2] += 1 if c == EARLY else 0
            # פרופיל לאורך הקו: לכל תחנה — הגעות, סכום איחור, בזמן, המקום ברצף
            stp = r['stops'][s[1]]
            stp[0] += 1
            stp[1] += delay
            stp[2] += 1 if c == ONTIME else 0
            stp[3] = min(stp[3], k)
            stp[4] += 1 if c == EARLY else 0      # מוקדמות (מ-24.11.2026, ללשונית "לפי תחנה")
            ride_pass.append([stops.get(s[1], ('',))[0], sched, t_of[k]])
            if s[1] in feed_near:
                FEED[s[1]].append([rid, 0 if k == 1 else 2 if k == len(seq) else 1, int(sched), int(t_of[k])])
            if k == 1:
                r['o'][c] += 1
                tot['o'][c] += 1
                A[ag]['o'][c] += 1
                diag_o[max(-15, min(15, int(delay // 60)))] += 1
            A[ag]['meas'] += 1
            A[ag]['c'][c] += 1
            A[ag]['d'].append(delay)
            city = stops.get(s[1], ('', '', 0, 0, ''))[4]
            if city:
                C[city]['meas'] += 1
                C[city]['c'][c] += 1
                C[city]['d'].append(delay)
            reg = region_of(s[1])
            if reg:
                RG[reg]['meas'] += 1
                RG[reg]['c'][c] += 1
                RG[reg]['d'].append(delay)
                if k == 1:
                    RG[reg]['o'][c] += 1
                rr_ = region_routes[reg][rid]
                rr_[0] += 1
                rr_[1] += 1 if c == ONTIME else 0
                rr_[2] += delay
            BP[(rid, s[1])].append((sched, t_of[k]))
            tot['meas'] += 1
            tot['c'][c] += 1
            tot['d'].append(delay)
            if ride_max is None or delay > ride_max[0]:
                ride_max = (delay, s[1], sched)
        # הקו המזין: תחנה ליד רכבת שהמעבר בה לא נמדד (לרוב תחנת הסוף — השידור נפסק כשהנסיעה מסתיימת)
        # מקבלת זמן משוער: הלו"ז שלה + האיחור בתחנה הקרובה שנמדדה באותה נסיעה, עד 3 תחנות ממנה.
        # שלמה 14.10 על 10א בקריית מלאכי: נמדדה התחנה ב-398 מ' ולא תחנת ההורדה ב-133 מ'.
        # מסומן במקום ברצף +10 (10/11/12), והדף מציג "משוער".
        if feed_near and t_of:
            for kf in range(1, len(seq) + 1):
                sf = seq[kf - 1]
                if kf in t_of or sf[1] not in feed_near:
                    continue
                near_k = min(t_of, key=lambda q: (abs(q - kf), q > kf))
                if abs(near_k - kf) > 3:
                    continue
                sq = seq[near_k - 1]
                sched_k = sf[3] if kf == 1 else sf[2]
                sched_n = sq[3] if near_k == 1 else sq[2]
                FEED[sf[1]].append([rid, 10 + (0 if kf == 1 else 2 if kf == len(seq) else 1), int(sched_k), int(sched_k + t_of[near_k] - sched_n)])
        if a.dump_rides:
            od = next((d for k, s, sc, d in meas if k == 1), None)
            info = routes.get(rid, {})
            rides_dump.append([info.get('mkt', ''), info.get('dir', ''), info.get('alt', ''), tid.split('_')[0], seq[0][3], od,
                               meas[-1][3], meas[-1][0], len(meas), key[2], t_of.get(1), max(t_of.values())])
        if ride_max and ride_max[0] >= 1200:
            worst.append((ride_max[0], rid, tid, ride_max[1], ride_max[2], ride_pass))
            diag_mx[int(ride_max[0] // 300) * 5] += 1
            if ride_max[0] >= 55 * 60:
                od = next((d for k, s, sc, d in meas if k == 1), None)
                diag_mx_o['אין' if od is None else int(od // 600) * 10] += 1
                if od is not None and od < 600 and len(diag_ex) < 8:
                    # דוגמאות: יצאה בזמן והגיעה ל-55+ דק׳ — איפה הקפיצה?
                    diag_ex.append(f'{rid}/{tid} רשומות={len(recs)} {hms_(recs[0][0])}–{hms_(recs[-1][0])} יציאה מתוכננת {hms_(seq[0][3])} n={len(seq)} מעברים: '
                                   + ' '.join(f'{k}:{d // 60:+d}' for k, s, sc, d in sorted(meas)))
    print(f'מדידות: {tot["meas"]:,} · נסיעות נצפו: {tot["obs"]:,} מתוך {tot["sched"]:,} · רחוקות מהלו"ז (הושמטו): {far:,} · מדידות בודדות מעבר לסף: {beyond:,} · קפיצות בודדות שהושמטו: {spikes:,} · נסיעה אחרת שסומנה בשעה ישנה (הושמטו): {relabeled:,} · נחתכו בקפיצת איחור (סיבוב הבא): {cut:,} · מעברים לפי מרחק/לפי Order: {dict(FRAC)} · {(datetime.datetime.now() - t0).seconds} שנ׳', flush=True)
    if a.dump_rides:
        os.makedirs(os.path.dirname(a.dump_rides) or '.', exist_ok=True)
        json.dump({'d': day, 'cols': ['mkt', 'dir', 'alt', 'trip', 'sched dep sec', 'origin delay sec', 'last delay sec', 'last stop k', 'n meas', 'vehicle', 'dep sec', 'last pass sec'],
                   'sched_trips': [[routes.get(rid, {}).get('mkt', ''), routes.get(rid, {}).get('dir', ''), routes.get(rid, {}).get('alt', ''), tid.split('_')[0], lst[0][3]] for tid, lst in st.items() if lst for rid in [g['trips'].get(tid)]],
                   'rides': rides_dump}, open(a.dump_rides, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print(f'נכתב {a.dump_rides}: {len(rides_dump):,} נסיעות שנמדדו', flush=True)
    for ex in diag_raw + diag_raw2 + diag_raw3:
        print('  גולמי:', ex, flush=True)
    print(f'אבחון מוצא (דקות → נסיעות): {dict(sorted(diag_o.items()))}', flush=True)
    print(f'אבחון איחור מרבי לנסיעה (5 דק׳ → נסיעות): {dict(sorted(diag_mx.items()))} · מרבי ≥55: איחור במוצא: {dict(sorted(diag_mx_o.items(), key=lambda kv: str(kv[0])))}', flush=True)
    for ex in diag_ex:
        print('  דוגמה:', ex, flush=True)

    # --- התקבצות: זוגות נסיעות עוקבות באותה תחנה ---
    B_tot = [0, 0, 0]
    B_ag = collections.defaultdict(lambda: [0, 0, 0])
    B_city = collections.defaultdict(lambda: [0, 0, 0])
    B_reg = collections.defaultdict(lambda: [0, 0, 0])
    B_route = collections.defaultdict(lambda: [0, 0, 0])
    B_stop = collections.defaultdict(lambda: [0, 0, 0])     # (route_id, stop_id)
    B_hours = collections.defaultdict(lambda: [0, 0])
    B_sh = collections.defaultdict(lambda: collections.defaultdict(lambda: [0, 0, 0]))   # תחנה → שעה (למפה של איפה האוטובוס נתקע)
    B_ex = []                                               # דוגמאות: [route_id, מק"ט, מתוכנן א, מתוכנן ב, בפועל א, בפועל ב]
    B_pairs = collections.defaultdict(list)                 # מק"ט → כל הזוגות הצמודים (שלמה 30.10: "לראות את כל ההתנגשויות")
    for (rid, sid), lst in BP.items():
        if len(lst) < 2:
            continue
        lst.sort()
        ag = routes.get(rid, {}).get('agency', '?')
        city = stops.get(sid, ('', '', 0, 0, ''))[4]
        reg = region_of(sid)
        for (s1, a1), (s2, a2) in zip(lst, lst[1:]):
            hs = s2 - s1
            if hs < BUNCH_MIN_SCHED or hs > BUNCH_MAX_SCHED:
                continue
            ha = a2 - a1
            kind = 1 if ha < hs * BUNCH_RATIO else 2 if ha >= hs * GAP_RATIO else 0
            for acc in (B_tot, B_ag[ag], B_route[rid], B_stop[(rid, sid)]) + ((B_city[city],) if city else ()) + ((B_reg[reg],) if reg else ()):
                acc[0] += 1
                if kind:
                    acc[kind] += 1
            sh = B_sh[sid][(s2 // 3600) % 24]
            sh[0] += 1
            if kind:
                sh[kind] += 1
            hb = B_hours[(s2 // 3600) % 24]
            hb[0] += 1
            if kind == 1:
                hb[1] += 1
                if len(B_ex) < 400:
                    B_ex.append([rid, stops.get(sid, ('',))[0], s1, s2, a1, a2])
                code = stops.get(sid, ('',))[0]
                if code:
                    B_pairs[code].append([rid, s1, s2, a1, a2])
    B_ex.sort(key=lambda e: (e[5] - e[4]) - (e[3] - e[2]))
    # סדירות בקווים תדירים (שלמה 30.12, רעיון מ-Moltbook): בקו שיוצא כל כמה דקות הנוסע לא מסתכל על הלו"ז, ומה שחשוב
    # הוא הרווחים בין האוטובוסים. זמן ההמתנה הממוצע לנוסע שמגיע בזמן אקראי = Σh²/(2Σh). מחשבים אותו לפי הלו"ז ולפי
    # ההגעות בפועל (ממוינות לפי מה שקרה), בכל רצף של נסיעות שמתוכננות כל 15 דקות או פחות.
    # EWT[route_id] = [רצפים, Σh מתוכנן, Σh² מתוכנן, Σh בפועל, Σh² בפועל] (שניות; h² ב-60 כדי שהמספרים יישארו קטנים)
    EWT = collections.defaultdict(lambda: [0, 0, 0, 0, 0])
    for (rid, sid), lst in BP.items():
        need = sched_per_route.get(rid, 0)
        if len(lst) < 3 or not need or len(lst) < EWT_MIN_COVER * need:
            continue
        run = [lst[0]]
        for prev, cur in zip(lst, lst[1:]):
            if cur[0] - prev[0] <= EWT_MAX_SCHED:
                run.append(cur)
                continue
            if len(run) >= 3:
                acc_ewt(EWT[rid], run)
            run = [cur]
        if len(run) >= 3:
            acc_ewt(EWT[rid], run)
    # התקבצות לכל תחנה ושעה — שכבה נפרדת במפה של "איפה האוטובוס נתקע" (שלמה 29.10). נכתב רק כש-BUNCH_DIR
    # מוגדר, ל-BUNCH_DIR/D.bunch.json.gz (מועלה ל-release של bus-speed — לא בגיט). BUNCH_ONLY=1: רק זה, ויציאה
    # (מילוי לאחור בלי לשנות את שאר קובצי היום). המבנה:
    # {מק"ט: [רוחב, אורך, [[שעה, זוגות, צמודים, רווח כפול]…], [[route_id, זוגות, צמודים]… עד 4 הקווים הצמודים ביותר]]}
    by_sid = collections.defaultdict(list)
    for (rid, sid), v in B_stop.items():
        by_sid[sid].append([rid, v[0], v[1]])
    bunch_stops = {}
    for sid, hrs in B_sh.items():
        so = stops.get(sid)   # לא st — st (רצף התחנות של כל נסיעה) נדרש אחר כך לדוח היציאות
        if not so or not so[2] or sum(v[0] for v in hrs.values()) < 2:
            continue
        top = sorted(by_sid[sid], key=lambda x: (-x[2], -x[1]))[:4]
        bunch_stops[so[0]] = [round(so[2], 5), round(so[3], 5), [[h, *v] for h, v in sorted(hrs.items())], top]
    if os.environ.get('BUNCH_DIR') and not a.partial:
        import gzip
        os.makedirs(os.environ['BUNCH_DIR'], exist_ok=True)
        with gzip.open(f"{os.environ['BUNCH_DIR']}/{day}.bunch.json.gz", 'wt') as f:
            json.dump(bunch_stops, f, separators=(',', ':'))
        print(f'התקבצות לכל תחנה: {len(bunch_stops):,} תחנות', flush=True)
        # כל הזוגות הצמודים בכל תחנה — לכרטיס התחנה במדד הדיוק: {מק"ט: [[route_id, מתוכנן א, מתוכנן ב, בפועל א, בפועל ב]…]}
        with gzip.open(f"{os.environ['BUNCH_DIR']}/{day}.bpairs.json.gz", 'wt') as f:
            json.dump(B_pairs, f, separators=(',', ':'))
        print(f'זוגות צמודים: {sum(len(v) for v in B_pairs.values()):,} ב-{len(B_pairs):,} תחנות', flush=True)
        if os.environ.get('BUNCH_ONLY') == '1':
            return
    print(f'התקבצות: {B_tot[1]:,} זוגות צמודים ו-{B_tot[2]:,} רווחים כפולים מתוך {B_tot[0]:,} זוגות נסיעות עוקבות (עד 20 דק׳ בלו"ז)', flush=True)

    def stats(d):
        if not d:
            return [None, None, None]
        d = sorted(d)
        return [round(statistics.mean(d) / 60, 1), round(d[len(d) // 2] / 60, 1), round(d[int(len(d) * 0.9)] / 60, 1)]

    # --- פלט ---
    os.makedirs(f'{a.out}/days', exist_ok=True)
    catalog_path = f'{a.out}/routes.json'
    try:
        # היום עד עכשיו: הקטלוג של האתר (לאשכולות) נקרא בלבד; מסלולים שאין בו — ל-days/D.cat.json
        catalog = json.load(open(f'{a.site}/bus/data/routes.json' if a.partial else catalog_path, encoding='utf-8'))
    except Exception:  # noqa: BLE001
        catalog = {}
    cat_known = set(catalog)
    out_routes = []
    profiles = {}       # route_id → [[מק"ט, הגעות, איחור ממוצע בעשיריות דקה, בזמן]] לאורך הקו
    city_routes = collections.defaultdict(lambda: collections.defaultdict(lambda: [0, 0, 0.0]))   # עיר → route_id → [הגעות, בזמן, סכום איחור שנ׳]
    stop_names = {}     # מק"ט → שם (קטלוג לתצוגה)
    for rid, r in R.items():
        info = routes.get(rid, {})
        # [מק"ט, מספר קו, שם, מפעיל, כיוון, חלופה, סוג, מזהה מפעיל (לקישור לדאטאבוס)]
        old = catalog.get(rid) or []
        catalog[rid] = [info.get('mkt', ''), info.get('short', ''), info.get('long', ''), info.get('agency', ''), info.get('dir', ''), info.get('alt', ''), info.get('type', ''), info.get('agency_id', '')] + (old[8:11] if len(old) >= 11 else ['', '', ''])
        # לפי עיר, לכל קו: הגעות, בזמן, סכום איחור (עשיריות דקה) — לפירוט "אילו קווים
        # בעיר ואיך הם מדייקים" (שלמה 07.09: "לפי עיר זה כללי מדי")
        for sid, v in r['stops'].items():
            city = stops.get(sid, ('', '', 0, 0, ''))[4]
            if city:
                cr = city_routes[city][rid]
                cr[0] += v[0]
                cr[1] += v[2]
                cr[2] += v[1]
        # שלוש התחנות עם האיחור הממוצע הגבוה (לפחות 3 הגעות, אחרת מדידה בודדת מטה)
        ws = sorted([kv for kv in r['stops'].items() if kv[1][0] >= 3], key=lambda kv: -(kv[1][1] / kv[1][0]))[:3]
        vt = VT.get(rid)
        vt = vt or [0, 0, 0, collections.Counter()]
        vt_row = [plan_cls.get(info.get('mkt', ''), ''), vt[0], vt[1], vt[2],
                  vt[3].most_common(1)[0][0] if vt[3] else '', dict(vt[3]),
                  {'plan': plan_details.get(info.get('mkt', '')),
                   'actual': dict(actual_types[rid]), 'fleetDate': vehicle_types_date,
                   'observed': r['obs']}]
        out_routes.append([rid, sched_per_route.get(rid, 0), r['obs'], r['meas'], r['c'], stats(r['d']), r['o'],
                           [[h, v[0], v[1]] for h, v in sorted(r['hours'].items())],
                           [[stops.get(sid, ('',))[0], stops.get(sid, ('', ''))[1], v[0], round(v[1] / v[0] / 60, 1)] for sid, v in ws],
                           vt_row, r['reach'], r['cov']])
        prof = []
        for sid, v in sorted(r['stops'].items(), key=lambda kv: kv[1][3]):
            code, name = stops.get(sid, ('', ''))[0], stops.get(sid, ('', ''))[1]
            stop_names[code] = name
            prof.append([code, v[0], round(v[1] / v[0] / 6), v[2], plan_stop[rid].get(sid, 0), v[4]])
        profiles[rid] = prof
    out_routes.sort(key=lambda x: -x[3])
    worst.sort(key=lambda w: -w[0])
    for w in worst[:40]:
        for code, _, _ in w[5]:
            stop_names.setdefault(code, '')
    # שמות התחנות של המאחרות — מהרישום (הפרופילים כבר כיסו את רובן)
    by_code = {v[0]: v[1] for v in stops.values()}
    for code in list(stop_names):
        if not stop_names[code]:
            stop_names[code] = by_code.get(code, '')
    # אי ביצוע לפי עיר (משוב אלעזר פינדר 07.09: "אין התייחסות לאי ביצוע, רק
    # לאיחורים"): לכל עיר — נסיעות בלו"ז ונסיעות שנצפו של הקווים שעוברים בה
    # (כל קו נספר פעם אחת). נסיעה שלא נצפתה = לא בוצעה או בוצעה בלי שידור.
    city_trips = {c: [sum(sched_per_route.get(rid, 0) for rid in rr), sum(R[rid]['obs'] for rid in rr)] for c, rr in city_routes.items()}
    blame = blame_day(BT, catalog)
    blame['lay'] = layover_day(DQ, catalog)
    blame['cause'] = cause_day(DQ, catalog)
    # יציאות היום (days/D.dep.json), ומהן כמה נסיעות בלו"ז לא נצפו בכל שעה (שלמה 28.12)
    dep_res = departures_day({k: v for k, v in st.items() if k in fin} if a.partial else st, g['trips'], DEP)
    HU = collections.defaultdict(lambda: [0, 0])
    for flat in dep_res.values():
        for i in range(0, len(flat), 2):
            hu = HU[(flat[i] // 60) % 24]
            hu[0] += 1
            hu[1] += 1 if flat[i + 1] is None else 0
    day_obj = {
        'blame': blame,
        'd': day, 'fmt': FMT, 'built': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
        **({'partial': {'now': f'{now_sec // 3600:02d}:{now_sec % 3600 // 60:02d}', 'until': f'{cutoff // 3600:02d}:{cutoff % 3600 // 60:02d}'}} if a.partial else {}),
        'minutes': len(files), 'records': n_rec,
        'tot': {'sched': tot['sched'], 'obs': tot['obs'], 'meas': tot['meas'], 'c': tot['c'], 's': stats(tot['d']), 'o': tot['o'],
                'far': far, 'extra': unmatched.get('no_trip', 0), 'vt': vt_tot, 'reach': tot['reach'], 'cov': tot['cov']},
        'hours': [[h, v[0], v[1], v[2]] for h, v in sorted(H.items())],
        'hu': [[h, v[0], v[1]] for h, v in sorted(HU.items())],
        'rtq': {g['agencies'].get(op, op): v for op, v in RTQ.items() if op and v[0]},
        'ewt': {rid: v for rid, v in EWT.items() if v[0] >= 3},
        'agencies': sorted([[ag, v['sched'], v['obs'], v['meas'], v['c'], stats(v['d']), v['o'], VA.get(ag, [0, 0, 0]), v['reach'], v['cov']] for ag, v in A.items()], key=lambda x: -x[3]),
        'cities': sorted([[c, v['meas'], v['c'], stats(v['d'])] + city_trips.get(c, [0, 0]) for c, v in C.items() if v['meas'] >= 50], key=lambda x: -x[1]),
        'regions': sorted([[reg, v['meas'], v['c'], stats(v['d']), dict(HUBS_D).get(reg, ''), v['o'],
                            sum(sched_per_route.get(rid, 0) for rid in region_routes[reg]), sum(R[rid]['obs'] for rid in region_routes[reg]),
                            len(region_routes[reg])] for reg, v in RG.items() if v['meas'] >= 50], key=lambda x: -x[1]),
        'bunch': {'tot': B_tot, 'agencies': {ag: v for ag, v in B_ag.items() if v[0] >= 20}, 'cities': {c: v for c, v in B_city.items() if v[0] >= 20},
                  'regions': dict(B_reg), 'routes': {rid: v for rid, v in B_route.items() if v[0] >= 5},
                  'hours': [[h, v[0], v[1]] for h, v in sorted(B_hours.items())],
                  'stops': [[rid, stops.get(sid, ('',))[0], stops.get(sid, ('', ''))[1], v[0], v[1]] for (rid, sid), v in sorted(B_stop.items(), key=lambda kv: -kv[1][1])[:60] if v[1] >= 3],
                  'examples': B_ex[:60]},
        'routes': out_routes,
        'worst': [[rid, tid.split('_')[0], round(dl / 60), stops.get(sid, ('', ''))[1], sched, ps] for dl, rid, tid, sid, sched, ps in worst[:40]],
        'cols': {'routes': ['route_id', 'sched', 'obs', 'meas', 'cats[early,ontime,5-10,10-20,20+]', 'stats[avg,med,p90 min]', 'origin cats', 'hours[[h,n,on]]', 'worst stops[[code,name,n,avg]]', 'vehicle[planned size, comparable rides, smaller, larger, daily mode, actual size counts, detail{plan,actual type counts,fleetDate,observed}]', 'reach[to end, part way, start only, transmitted but static]', 'cov[stops surely passed, of them measured]'],
                 'agencies': ['name', 'sched', 'obs', 'meas', 'cats', 'stats', 'origin cats', 'vehicle[known, smaller, larger]', 'reach', 'cov'], 'cities': ['city', 'meas', 'cats', 'stats', 'sched trips of lines through the city', 'observed trips'],
                 'worst': ['route_id', 'trip', 'max delay min', 'stop', 'sched sec', 'passages[[code,sched sec,actual sec]]'],
                 'tot': 'o = origin cats · far = rides beyond ±90 min (dropped) · extra = SIRI journeys with no GTFS trip · reach/cov as in routes',
                 'stops file': 'days/D.stops.json = {route_id: [[code, n, avg delay (tenths of min), on-time n, planned passes, early n (from 2026-11-24)]] along the route}; stops.json = {code: name}',
                 'dep file': 'days/D.dep.json = {route_id: [sched departure minute, origin delay sec | "s" (seen, origin not measured) | null (not seen), …]} sorted by departure (from 2026-11-24)',
                 'cover file': 'days/D.cover.json = {code: [passed, measured, agencies, vanished after, city]} — stops surely passed (between first and last measured stop of a ride) where fewer than 70% were measured (GPS holes, passed >= 10), or last seen stop of 5+ rides that vanished part way',
                 'regions': ['hub name', 'meas', 'cats', 'stats', 'district', 'origin cats', 'sched trips of lines with stops in the hub', 'observed trips', 'routes'],
                 'bunch': 'consecutive scheduled rides of a route at a stop, scheduled headway 1–20 min: [pairs, bunched (actual headway < 30% of scheduled), double gaps (>= 2x)]; hours[[h, pairs, bunched]]; stops[[route_id, code, name, pairs, bunched]]; examples[[route_id, code, sched A, sched B, actual A, actual B]]',
                 'regions file': 'days/D.regions.json = {hub: [[route_id, n, on-time n, sum delay (tenths of min)]]}',
                 'cities file': 'days/D.cities.json = {city: [[route_id, n, on-time n, sum delay (tenths of min)]]}; routes.json[rid][8:11] = cluster, line type, sub-area (ClusterToLine)'},
    }
    # --- נסיעות תפעוליות במסווה: הלוך ואז חזור של אותו רכב תוך 15 דק' ---
    DEADHEAD_GAP = 15 * 60
    by_veh = collections.defaultdict(list)
    for rec in veh_rides:
        if rec[0] and rec[0] != '0' and rec[1]:
            by_veh[rec[0]].append(rec)
    # זוג = הרכב סיים נסיעה, ותוך 15 דק' יצא לנסיעה שמסתיימת ליד המקום שבו
    # התחילה הראשונה — לא חייב אותו קו (89 הלוך, 80 חזור — שלמה 18.09).
    # "ליד" = עד 1.5 ק"מ. הזוג נרשם על הקו של נסיעת החזרה (זו הריקה בדרך כלל)
    # וגם על קו ההלוך, כדי ששני הקווים יראו אותו.
    def near_km(p1, p2):
        if not p1 or not p2:
            return None
        dy = (p1[0] - p2[0]) * 111.0
        dx = (p1[1] - p2[1]) * 111.0 * math.cos(math.radians(p1[0]))
        return (dx * dx + dy * dy) ** 0.5
    dh = collections.defaultdict(list)     # מק"ט → [[מק"ט א, כיוון א, יציאה א, סוף א, מק"ט ב, כיוון ב, יציאה ב, רכב, פער שניות, א הגיע לסוף, ק"מ חזרה]]
    n_dh = 0
    for veh, lst in by_veh.items():
        lst.sort(key=lambda x: x[3])
        for r1, r2 in zip(lst, lst[1:]):
            gap = r2[3] - r1[4]
            if gap < -120 or gap > DEADHEAD_GAP:
                continue
            same_line = r1[1] == r2[1] and r1[2] != r2[2]
            back_km = near_km(r2[8], r1[7])          # סוף ב ליד מוצא א
            if not same_line and (back_km is None or back_km > 1.5):
                continue
            # נרשם פעם אחת, על קו החזרה (הריק בדרך כלל) — אותה נסיעה לא מופיעה בשני מקומות
            row = [r1[1], r1[2], r1[3], r1[4], r2[1], r2[2], r2[3], veh, max(0, gap), 1 if r1[5] else 0,
                   round(back_km, 2) if back_km is not None else None, r1[9], r2[9]]
            dh[r2[1]].append(row)
            n_dh += 1
    json.dump({'d': day, 'cols': ['mkt A', 'dir A', 'dep A sec', 'end A sec', 'mkt B', 'dir B', 'dep B sec', 'vehicle', 'gap sec', 'A reached end', 'B end to A start km', 'sched dep A sec', 'sched dep B sec'],
               'n': n_dh, 'pairs': dict(dh)},
              open(f'{a.out}/days/{day}.deadhead.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'נסיעות תפעוליות במסווה (הלוך-חזור של אותו רכב עד 15 דק\'): {n_dh:,} זוגות ב-{len(dh):,} קווים', flush=True)

    json.dump(day_obj, open(f'{a.out}/days/{day}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump(profiles, open(f'{a.out}/days/{day}.stops.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump(dep_res,
              open(f'{a.out}/days/{day}.dep.json', 'w', encoding='utf-8'), separators=(',', ':'))
    if not a.partial:
        for old in sorted(f[:10] for f in os.listdir(f'{a.out}/days') if f.endswith('.dep.json'))[:-DEP_KEEP]:
            os.remove(f'{a.out}/days/{old}.dep.json')
    # (לא בהיום עד עכשיו — הקו המזין קורא ימים שלמים)
    if not a.partial:
        # הקו המזין: לכל תחנת רכבת — תחנות האוטובוס הסמוכות, והמעברים בפועל בכל אחת (שניות מחצות)
        fst, fr = collections.defaultdict(list), {}
        # ייחודיות הקו לפי משרד התחבורה (סדיר / תלמידים / לילה / קווים מזינים) — נשמרת ב"הקו בזמן"
        try:
            uniq = {k: v[1] for k, v in json.load(open(f'{a.site}/line-history/data/ltype-state.json', encoding='utf-8'))['m'].items()}
        except (OSError, ValueError, KeyError):
            uniq = {}
        for sid, near in feed_near.items():
            if sid not in FEED:
                continue
            for rc, dm in near:
                # כמה רציפים (stop_id) עם אותו מק"ט — פעם אחת, במרחק הקרוב
                same = next((x for x in fst[rc] if x[0] == stops[sid][0]), None)
                if same is None:
                    fst[rc].append([stops[sid][0], stops[sid][1], dm, round(stops[sid][2], 5), round(stops[sid][3], 5)])
                elif dm < same[2]:
                    same[2] = dm
            for row in FEED[sid]:
                rt = routes.get(row[0], {})
                fr.setdefault(row[0], [rt.get('short', ''), rt.get('agency', ''), rt.get('long', ''), rt.get('mkt', ''), rt.get('dir', ''),
                                       1 if uniq.get(rt.get('mkt', '')) == 'קווים מזינים' else 0])
        fp = collections.defaultdict(lambda: collections.defaultdict(list))   # מק"ט → route_id → [מקום, מתוכנן, בפועל, …]
        for sid, v in FEED.items():
            for rid_, pos, sc_, ac_ in sorted(v, key=lambda x: x[3]):
                fp[stops[sid][0]][rid_] += [pos, sc_, ac_]
        os.makedirs(f'{a.out}/feeder', exist_ok=True)
        # קווים מתואמי רכבת: הצבע הירוק (33CC33) ב-routes.txt של משרד התחבורה, לפי מק"ט-כיוון (הדף feeder/ מסמן אותם כמזינים,
        # גם בימים שחושבו לפני כן — 10א בקריית מלאכי מתואם לרכבת אבל לא רשום "קווים מזינים" בייחודיות הקו)
        green = sorted({f"{rt['mkt']}-{rt['dir']}" for rt in routes.values() if rt.get('color') == '33CC33' and rt.get('mkt')})
        if green:
            json.dump({'d': day, 'g': green}, open(f'{a.out}/feeder/green.json', 'w', encoding='utf-8'), separators=(',', ':'))
        json.dump({'d': day, 'fmt': 1,
                   'cols': {'st': 'קוד תחנת רכבת → [[מק"ט, שם, מרחק אווירי מ\', lat, lon] של תחנות האוטובוס הסמוכות]',
                            'r': 'route_id → [מספר קו, מפעיל, שם ארוך, מק"ט, כיוון, 1 = קו מזין לפי משרד התחבורה]',
                            'p': 'מק"ט → route_id → [מקום ברצף (0 מוצא/1 באמצע/2 סוף; +10 = משוער מתחנה סמוכה באותה נסיעה), מתוכנן, בפועל, …] — שניות מחצות של יום השירות'},
                   'st': dict(fst), 'r': fr, 'p': fp},
                  open(f'{a.out}/feeder/{day}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        # שלושה שבועות אחורה מספיקים לדף (כ-3MB ליום); הישנים נמחקים
        fdays = sorted(f[:10] for f in os.listdir(f'{a.out}/feeder') if re.match(r'\d{4}-\d{2}-\d{2}\.json$', f))
        for old in fdays[:-21]:
            os.remove(f'{a.out}/feeder/{old}.json')
        json.dump({'days': fdays[-21:]}, open(f'{a.out}/feeder/index.json', 'w', encoding='utf-8'), separators=(',', ':'))
        print(f'הקו המזין: {sum(len(v) for v in FEED.values()):,} מעברים ב-{len(FEED):,} תחנות ליד {len(fst)} תחנות רכבת', flush=True)
    # חורי GPS: תחנות שאוטובוסים ודאי עברו בהן (נמדדו לפניהן ואחריהן) ובכל זאת פחות מ-70% מהמעברים נמדדו.
    # אם זה קורה לכמה מפעילים באותה תחנה — זו קליטה, לא המפעיל (שלמה 17.09: "להפריד איפה יש בעיות של GPS")
    # וגם: התחנות שאחריהן נסיעות "נעלמות" (נמדדו עד כאן ולא הלאה, ולא בגלל סיבוב הבא) — 5 ומעלה ביום
    holes = {}
    for sid, (passed, measured, ags, vanished) in COV.items():
        if (passed >= 10 and measured < 0.7 * passed) or vanished >= 5:
            code = stops.get(sid, ('',))[0]
            holes[code] = [passed, measured, len(ags), vanished, stops.get(sid, ('', '', 0, 0, ''))[4]]
            stop_names.setdefault(code, stops.get(sid, ('', ''))[1])
    json.dump(holes, open(f'{a.out}/days/{day}.cover.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'עד איפה נראו הנסיעות [עד הסוף, חלק, רק בהתחלה, שודרו ולא זזו]: {tot["reach"]} · כיסוי GPS בתחנות שוודאי עברו: {tot["cov"][1]:,}/{tot["cov"][0]:,} · חורי GPS (תחנות): {len(holes):,}', flush=True)
    json.dump({c: sorted([[rid, v[0], v[1], round(v[2] / 6)] for rid, v in rr.items()], key=lambda x: -x[1]) for c, rr in city_routes.items()},
              open(f'{a.out}/days/{day}.cities.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump({reg: sorted([[rid, v[0], v[1], round(v[2] / 6)] for rid, v in rr.items()], key=lambda x: -x[1]) for reg, rr in region_routes.items()},
              open(f'{a.out}/days/{day}.regions.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    if a.partial:
        # מסלולים ותחנות שעוד אין בקטלוג ובשמות של האתר (קו חדש היום) — הדף משלים מכאן
        try:
            known_names = json.load(open(f'{a.site}/bus/data/stops.json', encoding='utf-8'))
        except (OSError, ValueError):
            known_names = {}
        json.dump({'r': {rid: catalog[rid] for rid in R if rid not in cat_known}, 's': {k: v for k, v in stop_names.items() if v and known_names.get(k) != v}},
                  open(f'{a.out}/days/{day}.cat.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        idx = today_index(day, now_sec, cutoff, datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), len(files),
                          day_obj['tot'], PARTIAL_FILES)
        summary = a.summary or f'{a.out}/today.json'
        json.dump(idx, open(summary, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        sz = sum(os.path.getsize(f'{a.out}/{f}') for f in idx['files'])
        print(f'נכתב {summary} + {len(idx["files"])} קובצי יום ({sz / 1e6:.1f}MB) · עד {idx["until"]} · בזמן: {tot["c"][ONTIME] / max(tot["meas"], 1):.1%} · '
              f'{tot["obs"]:,} נסיעות מתוך {tot["sched"]:,} · {(datetime.datetime.now() - t0).seconds} שנ׳', flush=True)
        return
    if a.clusters:
        n_cl = apply_clusters(catalog, load_clusters(a.clusters))
        print(f'אשכולות: {n_cl:,} מסלולים בקטלוג עם אשכול', flush=True)
    json.dump(catalog, open(catalog_path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    # אוטובוסים ביום לפי אשכול ועיר — לעמוד צי הרכבים (fleet/)
    fd = fleet_day(day, meta, routes, catalog, R, stops)
    os.makedirs(f'{a.out}/fleetday', exist_ok=True)
    json.dump(fd, open(f'{a.out}/fleetday/{day}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump({'days': sorted(f[:-5] for f in os.listdir(f'{a.out}/fleetday') if f[:4].isdigit())},
              open(f'{a.out}/fleetday/index.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'צי יומי: {fd["n"]:,} אוטובוסים · {len(fd["cl"])} אשכולות', flush=True)
    # קטלוג שמות תחנות — מצטבר (תחנות שנעלמו נשארות לימים ישנים)
    names_path = f'{a.out}/stops.json'
    try:
        old_names = json.load(open(names_path, encoding='utf-8'))
    except Exception:  # noqa: BLE001
        old_names = {}
    old_names.update({k: v for k, v in stop_names.items() if v})
    json.dump(old_names, open(names_path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    # האינדקס נושא את הסיכום הארצי של כל יום, כדי שהעמוד יצייר מגמה ולוח שנה
    # בלי להוריד את קובצי הימים (1–3MB כל אחד)
    days = []
    for f in sorted(os.listdir(f'{a.out}/days')):
        # רק קובצי יום (YYYY-MM-DD.json) — לא .stops.json ולא .cities.json: קובץ
        # הערים נכנס לאינדקס כ"יום" והפיל את העמוד (שלמה 08.09, "reading 'sched'")
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}\.json', f):
            continue
        try:
            dj = json.load(open(f'{a.out}/days/{f}', encoding='utf-8'))
            if not has_samples(dj):
                continue
            days.append({'d': f[:-5], **{k: dj['tot'][k] for k in ('sched', 'obs', 'meas', 'c', 's', 'o') if k in dj['tot']}})
        except Exception:  # noqa: BLE001
            days.append({'d': f[:-5]})
    # צבירה של 14 הימים האחרונים לקובץ אחד שקו פח קורא — לכל מק"ט: זוגות,
    # ימים, דוגמאות; ולכל זוג בלו"ז (כיוון+שעת יציאה מתוכננת) כמה פעמים נצפה
    agg = {}
    dh_all = sorted(f[:-14] for f in os.listdir(f'{a.out}/days') if f.endswith('.deadhead.json'))
    # קו פח משתמש רק ב-14 הימים האחרונים; קבצי יום ישנים יותר נמחקים (שלמה 05.11: "למה לא למחוק את הנתונים הישנים").
    # נשארים 21 יום, כמו בהקו המזין — מרווח ליום שחושב מחדש או חסר
    for old in dh_all[:-21]:
        os.remove(f'{a.out}/days/{old}.deadhead.json')
    dh_days = dh_all[-14:]
    for d0 in dh_days:
        try:
            dj = json.load(open(f'{a.out}/days/{d0}.deadhead.json', encoding='utf-8'))
        except Exception:  # noqa: BLE001
            continue
        for mkt, prs in dj.get('pairs', {}).items():
            e = agg.setdefault(mkt, {'n': 0, 'days': set(), 'ex': [], 'gaps': [], 'end': 0, 'vehicles': set()})
            for pr in prs:
                e['n'] += 1
                e['days'].add(d0)
                e['gaps'].append(pr[8])
                e['end'] += pr[9]
                e['vehicles'].add(pr[7])
                if pr[0] != pr[4]:
                    e['other'] = e.get('other', 0) + 1
                if len(e['ex']) < 16:   # מספיק כדי להצליב מול ספירות המשרד (24→16: הקובץ נטען בכל כניסה לקו פח)
                    e['ex'].append([d0, pr[7], pr[0], pr[1], pr[2], pr[3], pr[4], pr[5], pr[6], pr[8],
                                    pr[11] if len(pr) > 12 else None, pr[12] if len(pr) > 12 else None])
    dh_out = {'days': dh_days, 'updated': day_obj['built'],
              'cols': {'lines': 'mkt → {n pairs, days with pairs, distinct vehicles, other: pairs where the return was on a different line, avg gap min, share A reached end, ex:[[day, vehicle, mkt A, dir A, dep A sec, end A sec, mkt B, dir B, dep B sec, gap sec, sched dep A sec, sched dep B sec]]}'},
              'lines': {mkt: {'n': e['n'], 'days': len(e['days']), 'veh': len(e['vehicles']), 'other': e.get('other', 0),
                              'gap': round(sum(e['gaps']) / max(len(e['gaps']), 1) / 60, 1),
                              'end': round(e['end'] / max(e['n'], 1), 2), 'ex': e['ex']} for mkt, e in agg.items()}}
    json.dump(dh_out, open(f'{a.out}/deadhead.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    if GPS_FREQ:
      json.dump({'d': day, 'v': gps_v}, open(f'{a.out}/days/{day}.gps.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
      # שמות מ-agency.txt: מפעיל שמשדר ב-SIRI בלי קווים ב-GTFS של היום הופיע כמספר ("22", שלמה 30.09)
      gps_aggregate(a.out, {**g.get('agencies', {}), **{r.get('agency_id'): r.get('agency') for r in g['routes'].values() if r.get('agency_id')}}, day_obj['built'],
                  {str(r.get('agency_id')) for r in g['routes'].values() if r.get('type') in BUS_TYPES and r.get('agency_id')})
    idx = {'days': days, 'updated': day_obj['built'], 'fmt': FMT}
    json.dump(idx, open(f'{a.out}/index.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    os.makedirs(f'{a.out}/public', exist_ok=True)
    json.dump(public_origin(days, day_obj['built']), open(f'{a.out}/public/origin-departures.json', 'w', encoding='utf-8'), separators=(',', ':'))
    sz = os.path.getsize(f'{a.out}/days/{day}.json')
    print(f'נכתב {a.out}/days/{day}.json ({sz / 1e6:.1f}MB) · מסלולים: {len(out_routes):,} · בזמן ארצי: {tot["c"][ONTIME] / max(tot["meas"], 1):.1%} · {(datetime.datetime.now() - t0).seconds} שנ׳')


if __name__ == '__main__':
    main()
