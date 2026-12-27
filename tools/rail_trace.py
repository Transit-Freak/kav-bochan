#!/usr/bin/env python3
"""איפה הרכבת צוברת איחור — מעקב דקה-אחר-דקה מהשידורים הגולמיים (שלמה 06.10).

המדד הלילי (rail_reliability.py) מודד הגעה לתחנה רק כשיש שידור GPS עד 500 מ׳ ממנה, וכך נמדדות
כ-40% מההגעות. אבל רכבת ישראל משדרת בכל דקה גם את "התחנה הנוכחית" (MonitoredCall), גם כשאין
GPS — למשל בתחנה התת-קרקעית בנתב"ג. כאן משלבים את שניהם:

  - הגעה = השידור הראשון שבו הרכבת עומדת (מהירות 0) בתחנה; בלי עמידה — השידור הראשון עד 350 מ׳
    מהתחנה; בלי GPS — הרגע שבו "התחנה הנוכחית" התחלפה אליה (כדקה לפני העצירה).
    בדיקה מול המדד הקיים ב-05.10: חציון הפרש 0.0 דק׳, 80% בטווח ±1.3 דק׳; ההגעות שנמדדו
    בשעות 06–14 עלו מ-1,240 ל-2,775 מתוך 3,120.
  - יציאה = השידור הראשון שבו הרכבת זזה אחרי העמידה בתחנה.
  - איחור שנצבר בקטע A→B = איחור ההגעה ל-B פחות האיחור ב-A (כולל העמידה ב-A). ביציאה מתחנת
    המוצא — מול זמן היציאה המתוכנן.
  - "בוטלה באמצע המסלול" (הכלל של שלמה, 06.10): הרכבת לא הגיעה לתחנה הבאה 20 דקות אחרי שהייתה
    אמורה להגיע אליה. שני מקרים: המשיכה לשדר ונשארה במקום (stuck), או הפסיקה לשדר בזמן שרכבות
    אחרות המשיכו (silent). במקרה השני רק כשנותרו לה לפחות 3 תחנות: כמעט כל הרכבות מפסיקות לשדר
    תחנה-שתיים לפני היעד, וזו תכונה של השידור ולא ביטול.

מקור: הארכיון הגולמי של דאטאבוס ב-S3 (stride-siri-requester/YYYY/MM/DD/HH/MM.br, שעון UTC),
צילום של כל הרכבים בכל דקה. הלו"ז המתוכנן — מ-rail/data/days/<יום>.json של המדד הלילי.

פלט:
  rail/data/trace/<יום>.json  — לכל רכבת: [תחנה, מתוכנן, איחור הגעה, איחור יציאה, מקור, עמידה]
  rail/data/trace/sum/<יום>.json — סיכום קטן לתצוגת התקופה: קטעים, קווים, רכבות שנעצרו
  rail/data/trace/index.json  — רשימת הימים

הפעלה: FROM=2026-10-01 TO=2026-10-05 python3 tools/rail_trace.py   (ברירת מחדל: ימים שחסרים)

הרכבת הקלה (שלמה 27.12): RAIL_OPS=21,22 OUTDIR=light-rail/data — אותו חישוב על הלו"ז של
המדד הלילי שם. נסיעה מזוהה לפי קו + שעת יציאה מתוכננת (LineRef, OriginAimedDepartureTime) ולא לפי
מספר הרכב: כפיר משדר DatedVehicleJourneyRef "0" ו-VehicleRef = מספר הקרון. "התחנה הנוכחית" ברכבת
הקלה היא התחנה הבאה (מתחלפת מיד ביציאה מהקודמת), ולכן ההגעה נקבעת לפי GPS בלבד, עד 150 מ׳ מהתחנה.
"""
import concurrent.futures as cf
import datetime as dt
import json
import math
import os
import sys
import time
import urllib.request
from zoneinfo import ZoneInfo

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
DATA = os.path.join(ROOT, os.environ.get('OUTDIR') or os.path.join('rail', 'data'))
OUT = os.path.join(DATA, 'trace')
S3 = 'https://open-bus-data.hasadna.org.il/stride-siri-requester/'
TZ = ZoneInfo('Asia/Jerusalem')
# המפעילים: '2' — רכבת ישראל (ברירת המחדל); '21,22' — הרכבות הקלות (כפיר בירושלים, תבל בגוש דן)
OPS = set((os.environ.get('RAIL_OPS') or '2').split(','))
LIGHT = OPS != {'2'}
# ברכבת הקלה התחנות במרחק כ-500 מ׳ זו מזו (10% מתחת ל-360 מ׳), והרציפים של תחנה כמעט באותה נקודה —
# 350 מ׳ היו תופסים גם את התחנה השכנה
NEAR_M = 150 if LIGHT else 350          # "בתחנה" לפי GPS
DEP_M = 600 if LIGHT else 1500          # יציאה: השידור הראשון בתנועה, רק אם עוד קרוב לתחנה
STOP_CALL = not LIGHT                   # הגעה גם לפי "התחנה הנוכחית" (ברכבת הקלה זו התחנה הבאה)
HOLD_FAR_M = 200 if LIGHT else 600      # עצירה בדרך — רחוק מזה מכל תחנה
CANCEL_AFTER = 20     # דקות אחרי ההגעה הצפויה לתחנה הבאה — בלי הגעה, הרכבת נחשבת שבוטלה
# "הפסיקה לשדר" — רק כשנותרו לפחות כך תחנות. ברכבת הקלה התחנות צפופות, והשידור נפסק לעתים 3–4 תחנות
# לפני היעד (תבל, 26.12: 10 מתוך 19)
CUT_MIN_STOPS = 5 if LIGHT else 3
# גרסת הסיכום (trace/sum); סיכום בגרסה אחרת נבנה מחדש מהקובץ המפורט. ברכבת הקלה 6 (27.12): סיכום לכל עיר;
# 7 (27.12): יציאות מוקדמות מתחנות ביניים (edep) ונסיעות שנקטעו בגלל תקלה בשידור ('feed'); 8 (27.12): המתנות בצמתים (junc)
SUM_FMT = 8 if LIGHT else 5
# הרכבת הקלה: "יצאה מוקדם" — יציאה מתחנת ביניים יותר מ-3 דקות לפני הזמן בלו"ז (כמו "הקדימו" ב-rail_reliability).
# היציאה נמדדת בשידור הראשון שבו הרכבת כבר זזה, כלומר לכל המוקדם ברגע היציאה עצמו — לא מוקדם ממנו
EARLY_DEP = 3.0
# "חשד לתקלה בשידור" (שלמה 27.12, תבל 27.12 בבוקר): נסיעה שנקטעה (silent/stuck), אבל הרכבת עצמה המשיכה
# במסלול שלה — רק השידור החליף לה תווית. הכלל: אחרי הרגע שבו נקטעה, אותו קרון (באותה עיר) תחת תווית נסיעה
# אחרת — או אותה תווית (קו + שעת יציאה) על קרון אחר, או השידורים הגולמיים של הנסיעה עצמה — עובר לפי ה-GPS
# (עד NEAR_M) לפחות FEED_HITS מהתחנות שנותרו לה, לפי הסדר ובמהירות אפשרית, והראשונה שבהן לא יותר מ-FEED_SLACK
# דקות אחרי הזמן שהיה לוקח לפי הלו"ז. קרון שחזר על עקבותיו (קיצור מסלול אמיתי) עובר בתחנות בסדר הפוך — ולא נספר
FEED_HITS = 3
FEED_SLACK = 10
# גרסת הקובץ המפורט (trace/<יום>.json). ברכבת הקלה 2 (27.12): עם 'feed' — יום בגרסה ישנה בטווח הימים של
# הריצה מחושב מחדש מהשידורים (התקלה בשידור נקבעת מהשידורים הגולמיים, שלא נשמרים בקובץ)
DET_FMT = 2 if LIGHT else 1
LR_CITIES = ('ירושלים', 'גוש דן')     # כמו LR_CITY ב-rail_reliability.py — העיר בתחילת שם הקו


def city_of(nm):
    c = str(nm or '').split(' · ', 1)[0]
    return c if c in LR_CITIES else ''


def log(*a):
    print(*a, flush=True)


def hav(la1, lo1, la2, lo2):
    r = math.pi / 180
    a = math.sin((la2 - la1) * r / 2) ** 2 + math.cos(la1 * r) * math.cos(la2 * r) * math.sin((lo2 - lo1) * r / 2) ** 2
    return 12742000 * math.asin(math.sqrt(a))


def fetch(key):
    import brotli   # רק בהורדה — כך הבדיקות רצות גם בלי החבילה
    for i in range(4):
        try:
            with urllib.request.urlopen(S3 + key, timeout=60) as r:
                return brotli.decompress(r.read())
        except Exception as e:  # noqa: BLE001 — קובץ חסר/פגום בארכיון: מדלגים על הדקה
            if getattr(e, 'code', None) == 404:
                return None
            time.sleep(1 + i * 2)
    return None


def walk(o):
    if isinstance(o, dict):
        if 'MonitoredVehicleJourney' in o:
            yield o
            return
        for v in o.values():
            yield from walk(v)
    elif isinstance(o, list):
        for v in o:
            yield from walk(v)


def light_key(j, day):
    """הרכבת הקלה: מפתח הנסיעה "קו@דקת היציאה המתוכננת@רכב" (הדקה מחצות של היום, כמו בלו"ז). None —
    נסיעה שיצאה ביום אחר (הלו"ז של יום כולל רק נסיעות שיצאו בו)."""
    try:
        t = dt.datetime.fromisoformat((j.get('OriginAimedDepartureTime') or '').replace('Z', '+00:00'))
    except ValueError:
        return None
    if t.tzinfo is None:
        return None
    m = (t - dt.datetime.combine(dt.date.fromisoformat(day), dt.time(0, 0), TZ)).total_seconds() / 60
    if not 0 <= m < 1440 or not j.get('LineRef'):
        return None
    return f"{j.get('LineRef')}@{round(m)}@{str(j.get('VehicleRef') or '').strip()}"


def minute_rows(doc, day):
    """שידורי הרכבות בקובץ דקה אחד: [(מספר רכבת, RecordedAtTime, תחנה, מרחק, מהירות, lat, lon)].
    ברכבת הקלה במקום מספר הרכבת — light_key."""
    out = []
    for v in walk(doc):
        j = v.get('MonitoredVehicleJourney') or {}
        if str(j.get('OperatorRef')) not in OPS:
            continue
        fr = j.get('FramedVehicleJourneyRef') or {}
        if LIGHT:
            tn = light_key(j, day)
        elif fr.get('DataFrameRef') != day:
            continue
        else:
            tn = str(j.get('VehicleRef') or fr.get('DatedVehicleJourneyRef') or '')
        ts = v.get('RecordedAtTime') or ''
        if not tn or len(ts) < 19:
            continue
        mc, loc = j.get('MonitoredCall') or {}, j.get('VehicleLocation') or {}
        try:
            la, lo = float(loc.get('Latitude') or 0), float(loc.get('Longitude') or 0)
        except ValueError:
            la = lo = 0.0
        try:
            dist = float(mc.get('DistanceFromStop') or 0)
            vel = float(j.get('Velocity') or 0)
        except ValueError:
            dist, vel = 0.0, 0.0
        out.append((tn, ts, str(mc.get('StopPointRef') or ''), dist, vel, la, lo))
    return out


def cached_minute(cache, key, day, old):
    """"היום עד עכשיו": שורות הדקה מהמטמון המקומי (json.gz), ואם אין — הורדה ושמירה. דקה שחסרה ב-S3
    ושעברה עליה שעה מסומנת ‎.none ולא נבדקת שוב. None כשאין שורות."""
    import gzip
    p = os.path.join(cache, key[:-3] + '.json.gz')
    if os.path.exists(p + '.none'):
        return None
    try:
        with gzip.open(p, 'rt', encoding='utf-8') as f:
            return [tuple(x) for x in json.load(f)]
    except (OSError, ValueError):
        pass
    raw = fetch(key)
    if not raw:
        if key[:-3] < old:
            os.makedirs(os.path.dirname(p), exist_ok=True)
            open(p + '.none', 'w').close()
        return None
    try:
        rows = minute_rows(json.loads(raw), day)
    except ValueError:
        return None
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with gzip.open(p + '.tmp', 'wt', encoding='utf-8') as f:
        json.dump(rows, f, separators=(',', ':'))
    os.replace(p + '.tmp', p)
    return rows


def collect(day, upto=None, cache=None):
    """כל שידורי הרכבות של יום נסיעה אחד: {מספר רכבת: [(דקה, תחנה, מרחק מצטבר, מהירות, lat, lon)]}.
    upto (UTC) — רק עד הרגע הזה, ו-cache — תיקיית מטמון לקובצי הדקה ("היום עד עכשיו", כל 10 דקות)."""
    d0 = dt.datetime.combine(dt.date.fromisoformat(day), dt.time(0, 0), TZ)
    start = d0.astimezone(dt.timezone.utc)
    end = (d0 + dt.timedelta(hours=27)).astimezone(dt.timezone.utc)   # עד 03:00 למחרת
    if upto is not None:
        end = min(end, upto.astimezone(dt.timezone.utc) + dt.timedelta(minutes=1))
    keys = []
    t = start
    while t < end:
        keys.append(t.strftime('%Y/%m/%d/%H/%M') + '.br')
        t += dt.timedelta(minutes=1)
    if cache:
        old = (end - dt.timedelta(minutes=60)).strftime('%Y/%m/%d/%H/%M')
        get = lambda k: cached_minute(cache, k, day, old)  # noqa: E731
    else:
        def get(k):
            raw = fetch(k)
            if not raw:
                return None
            try:
                return minute_rows(json.loads(raw), day)
            except ValueError:
                return None
    T, seen, last_any, got = {}, set(), 0, 0
    with cf.ThreadPoolExecutor(24) as ex:
        for rows in ex.map(get, keys):
            if rows is None:
                continue
            got += 1
            for tn, ts, stp, dist, vel, la, lo in rows:
                if (tn, ts) in seen:
                    continue
                seen.add((tn, ts))
                lt = dt.datetime.fromisoformat(ts).astimezone(TZ)
                m = (lt - d0).total_seconds() / 60
                T.setdefault(tn, []).append((round(m, 2), stp, dist, vel, la, lo))
                last_any = max(last_any, m)
    for tn in T:
        T[tn].sort()
    log(f'  {day}: {got}/{len(keys)} דקות בארכיון · {len(T)} רכבות שידרו')
    return T, last_any, got / max(1, len(keys))


def frozen_tail(seq):
    """אינדקס שממנו השידור "קפא" עד הסוף (אותו מיקום ואותו מרחק בכל השידורים) — מה שאחריו לא אמין."""
    # משווים גם את "התחנה הנוכחית": שידורים בלי GPS (מיקום 0) זהים זה לזה גם כשהרכבת מתקדמת
    k = len(seq) - 1
    while k > 0 and seq[k - 1][1:] == seq[k][1:]:
        k -= 1
    return k + 1 if k < len(seq) - 1 else len(seq)


def unfreeze(seq):
    """GPS שנתקע: אותו מיקום ואותו מרחק בשידורים רצופים, בזמן ש"התחנה הנוכחית" ממשיכה להתחלף
    (רכבת 506 ב-05.10: ה-GPS נשאר בבית שמש עד 08:18, והתחנה התחלפה לרמלה וללוד בזמן). מערכת
    המעקב של הרכבת עצמה ממשיכה לעבוד — מתייחסים לשידורים האלה כשידורים בלי GPS."""
    out, i = list(seq), 0
    while i < len(out):
        j = i
        while j + 1 < len(out) and out[j + 1][4] and out[j + 1][2] == out[i][2] and out[j + 1][4:] == out[i][4:]:
            j += 1
        if out[i][4] and j > i and len({x[1] for x in out[i:j + 1]}) > 1:
            for k in range(i + 1, j + 1):
                m, stp, dist, vel, _, _ = out[k]
                out[k] = (m, stp, dist, 0.0, 0.0, 0.0)
        i = j + 1
    return out


def trace_ride(r, seq, ST):
    """לכל תחנה מתוכננת: [קוד, מתוכנן, איחור הגעה, איחור יציאה, מקור, עמידה בדקות]."""
    ft = frozen_tail(seq)
    seq = unfreeze(seq[:ft])
    rows, ptr = [], 0
    n = len(r['s'])
    for i, st in enumerate(r['s']):
        code, pl = st[0], st[1]
        s = ST.get(str(code))
        lo_m, hi_m = pl - 20, pl + 120

        def near(x):
            return bool(s and x[4] and s[1] is not None and hav(x[4], x[5], s[1], s[2]) <= NEAR_M)

        def here(x):
            # "התחנה הנוכחית" מתחלפת בדרך כלל כדקה לפני ההגעה, אבל לפעמים כבר קילומטרים לפני —
            # כשיש GPS שמראה שהרכבת עוד רחוקה מ-3 ק"מ, ההחלפה לא נחשבת הגעה
            if near(x):
                return True
            if not STOP_CALL or x[1] != str(code):
                return False
            return not (x[4] and s and s[1] is not None and hav(x[4], x[5], s[1], s[2]) > 3000)

        cand = [k for k in range(ptr, len(seq)) if lo_m <= seq[k][0] <= hi_m and here(seq[k])]
        # שידור בלי GPS מגיע תמיד עם מהירות 0 — אז "עומדת" נקבע רק משידור עם GPS
        stand = lambda x: bool(x[4]) and x[3] == 0
        arr_k = src = None
        if i > 0:
            for k in cand:
                if stand(seq[k]):
                    arr_k, src = k, 'g'
                    break
            if arr_k is None:
                for k in cand:
                    if near(seq[k]):
                        arr_k, src = k, 'g'
                        break
            if arr_k is None and cand:
                arr_k, src = cand[0], ('g' if seq[cand[0]][4] else 's')
        else:
            arr_k = cand[0] if cand else None
            src = ('g' if seq[arr_k][4] else 's') if arr_k is not None else None
        arr = seq[arr_k][0] if (arr_k is not None and i > 0) else None
        dep = dwell = None
        if arr_k is not None and i < n - 1:
            k = arr_k
            if i == 0:                # במוצא: השידור הראשון שבו עומדת
                while k + 1 < len(seq) and here(seq[k + 1]) and not stand(seq[k]):
                    k += 1
            if stand(seq[k]):
                while k + 1 < len(seq) and here(seq[k + 1]) and stand(seq[k + 1]):
                    k += 1
                nx = seq[k + 1] if k + 1 < len(seq) else None
                # השידור הראשון שבו כבר זזה — רק אם הוא עדיין ליד התחנה. בתחנה תת-קרקעית (נבון) ה-GPS
                # נשאר על המיקום האחרון עד היציאה מהמנהרה, והשידור הבא כבר במרחק 25 ק"מ
                if nx and nx[4] and s and s[1] is not None and hav(nx[4], nx[5], s[1], s[2]) <= DEP_M:
                    dep = nx[0]
            elif seq[k][4] and i > 0:
                dep = seq[k][0]                   # עברה בתחנה בתנועה: יציאה = הגעה
            if i == 0 and dep is not None and dep < pl - 5:
                dep = None            # יציאה מוקדמת מדי מהמוצא = שידור משובש
            if dep is not None and arr is not None:
                dwell = round(dep - arr, 1)
            ptr = k
        elif arr_k is not None:
            ptr = arr_k
        rows.append([code, pl,
                     round(arr - pl, 1) if arr is not None else None,
                     round(dep - pl, 1) if dep is not None else None,
                     src, dwell])
    reached = [i for i, x in enumerate(rows) if x[2] is not None or (i == 0 and x[3] is not None)]
    return rows, (max(reached) if reached else -1), (seq[-1][0] if seq else None)


_RAILPTS = None


def _decode(pl):
    pts, i, la, lo = [], 0, 0, 0
    while i < len(pl):
        for k in (0, 1):
            sh = res = 0
            while True:
                c = ord(pl[i]) - 63; i += 1
                res |= (c & 0x1f) << sh; sh += 5
                if c < 0x20:
                    break
            d = ~(res >> 1) if res & 1 else res >> 1
            if k == 0:
                la += d
            else:
                lo += d
        pts.append((la / 1e5, lo / 1e5))
    return pts


def off_segment(lat, lon, A=None, B=None, max_km=1.5):
    """שידור GPS שגוי: נקודה מחוץ לגבולות הארץ, או רחוקה יותר מ-1.5 ק"מ מכל קטע מסילה במפה
    (rail/data/segments.json מ-OSM). שלמה 09.10: "עצירה בדרך" בירדן."""
    global _RAILPTS
    if not (29.4 <= lat <= 33.4 and 34.2 <= lon <= 35.75):
        return True
    if _RAILPTS is None:
        _RAILPTS = []
        try:
            seg = json.load(open(os.path.join(DATA, 'segments.json'), encoding='utf-8'))
            for v in (seg.get('segments') or {}).values():
                try:
                    _RAILPTS.extend(_decode(v))
                except Exception:  # noqa: BLE001
                    pass
        except Exception:  # noqa: BLE001
            pass
    if not _RAILPTS:
        return False
    kx = math.cos(math.radians(lat))
    return all(((la - lat) * 111.32) ** 2 + ((lo - lon) * 111.32 * kx) ** 2 >= max_km ** 2 for la, lo in _RAILPTS)


def holds(seq, ST, rows, min_dur=1.5, far_m=HOLD_FAR_M):
    """עצירות בדרך, בין תחנות (שלמה 07.10: "מפגש רכבות — למה רק בתחנה ולא איפה זה קרה"):
    רצף שידורי GPS חיים במהירות 0, יותר מ-600 מ׳ מכל תחנה, לפחות דקה וחצי — רכבת שעמדה ברמזור
    או חיכתה שהמסילה תתפנה. [lat, lon, דקה, משך, תחנה לפני, תחנה אחרי]."""
    seq = unfreeze(seq[:frozen_tail(seq)])
    meas = [(x[1] + x[3] if x[3] is not None else x[1] + x[2], x[0]) for x in rows if x[2] is not None or x[3] is not None]
    if not meas:
        return []
    t0, t1 = min(m for m, _ in meas), max(m for m, _ in meas)
    pts = [(v[1], v[2]) for v in ST.values() if v and len(v) > 2 and v[1] is not None]
    def far(x):
        return all(hav(x[4], x[5], la, lo) > far_m for la, lo in pts)
    out, run = [], []
    for x in seq + [(1e9, '', 0, 1, 0, 0)]:
        stand = x[4] and x[3] == 0 and t0 <= x[0] <= t1 and far(x)
        if stand and (not run or hav(x[4], x[5], run[0][4], run[0][5]) < 300):
            run.append(x)
            continue
        if run and run[-1][0] - run[0][0] + 1 >= min_dur:
            m = run[0][0]
            before = [c for t, c in meas if t <= m]
            after = [c for t, c in meas if t > m]
            a_, b_ = before[-1] if before else None, after[0] if after else None
            # שידור GPS שגוי (שלמה 09.10: "עצירה בדרך" בירדן) — עצירה רחוקה מהקטע שבין שתי התחנות לא נרשמת
            if off_segment(run[0][4], run[0][5], ST.get(a_), ST.get(b_)):
                run = [x] if stand else []
                continue
            out.append([round(run[0][4], 5), round(run[0][5], 5), round(m, 1), round(run[-1][0] - m + 1, 1), a_, b_])
        run = [x] if stand else []
    return out


def gains(rows):
    """איחור שנצבר בין כל שתי תחנות עוקבות שנמדדו שתיהן: [A, B, דקות]."""
    out = []
    for i in range(len(rows) - 1):
        a, b = rows[i], rows[i + 1]
        if b[2] is None:
            continue
        base = a[3] if i == 0 else a[2]
        if base is None:
            continue
        out.append((a[0], b[0], round(b[2] - base, 1)))
    return out


# תקלות GPS (שלמה 07.12): רכבת שמשדרת את אותו מיקום 20 דקות ומעלה, בזמן שהיא "נוסעת" (מהירות משודרת,
# או "התחנה הנוכחית" מתחלפת). באפליקציות היא נראית עומדת, ולפעמים ליד רכבת אחרת שבאמת זזה (רכבת 22,
# 29.10: קפואה ליד קריית מלאכי, רכבת 24 עברה 32 מ' ממנה). עמידה בתחנה (מהירות 0) לא נספרת.
FREEZE_MIN = 20
GHOST_M = 500         # רכבת אחרת שזזה עד המרחק הזה מהנקודה הקפואה — "רכבת רפאים"
HOP_M = 1000          # מיקום עד המרחק הזה מתחנת היעד, כשהרכבת עוד בחצי הראשון של המסלול


def frozen_runs(seq):
    """קטעי שידור קפואים ברצף אחד של רכבת: [(התחלה, סוף, lat, lon, מהירות, תחנות שהתחלפו, אינדקס אחרון)]."""
    out, i = [], 0
    while i < len(seq):
        j = i
        if seq[i][4]:
            while j + 1 < len(seq) and seq[j + 1][4:] == seq[i][4:]:
                j += 1
        if j > i and seq[j][0] - seq[i][0] >= FREEZE_MIN:
            stops = {x[1] for x in seq[i:j + 1]}
            out.append((seq[i][0], seq[j][0], seq[i][4], seq[i][5], seq[i][3], stops, j))
        i = j + 1
    return out


def nearest_station(la, lo, ST):
    best = None
    for c, v in ST.items():
        if len(v) > 2 and v[1] is not None:
            d = hav(la, lo, v[1], v[2])
            if best is None or d < best[1]:
                best = (c, d)
    return best or (None, None)


def gps_faults(T, sched, ST, last_any, key_city=None):
    """סיכום תקלות ה-GPS של יום: לכל רכבת בלו"ז קטגוריה אחת (החמורה), ורשימת ההקפאות.
    key_city — הרכבת הקלה: מפתח ברצף השידורים → עיר; אז נוסף גם סיכום לכל עיר (cities)."""
    by_min = {}
    for tn, seq in T.items():
        prev = None
        for x in seq:
            if x[4]:
                moving = prev is not None and (x[4], x[5]) != prev
                if moving:
                    by_min.setdefault(int(x[0]), []).append((tn, x[4], x[5]))
                prev = (x[4], x[5])
    cat, runs, now, tcity, nowc = {}, [], 0, {}, {}
    for r in sched:
        tn = str(r.get('tn') or '')
        if not tn or not r.get('s') or tn in cat:
            continue
        tcity[tn] = city_of(r.get('nm'))
        seq = T.get(tn)
        if not seq:
            cat[tn] = 'none'
            continue
        k = 'ok'
        codes = [str(x[0]) for x in r['s']]
        o, d = ST.get(codes[0]), ST.get(codes[-1])
        if o and d and len(o) > 2 and len(d) > 2 and o[1] is not None and d[1] is not None and hav(o[1], o[2], d[1], d[2]) > 20000:
            early = set(codes[:max(1, len(codes) // 2)])
            at_dest = [x for x in seq if x[4] and x[1] in early and hav(x[4], x[5], d[1], d[2]) < HOP_M]
            away = [x for x in seq if x[4] and hav(x[4], x[5], d[1], d[2]) > 20000]
            if len(at_dest) >= 3 and away:
                k = 'hop'
        for a, b, la, lo, vel, stops, j in frozen_runs(seq):
            c, dist = nearest_station(la, lo, ST)
            if vel <= 0 and len(stops) < 3:
                continue          # עומדת: תחנה, חניה או המתנה
            near = None
            for m in range(int(a), int(b) + 1):
                for tn2, la2, lo2 in by_min.get(m, ()):
                    if tn2 != tn and hav(la, lo, la2, lo2) <= GHOST_M:
                        near = tn2
                        break
                if near:
                    break
            if k != 'hop':
                k = 'ghost' if near or k == 'ghost' else 'frozen'
            runs.append([tn, r.get('nm') or '', round(a), round(b), round(b - a), c, round(dist) if dist is not None else None,
                         round(vel), seq[j][1], near])
        cat[tn] = k
    for tk, seq in T.items():       # עכשיו: כל הרכבות שמשדרות, גם אלה שהנסיעה שלהן עוד לא הסתיימה
        fr = frozen_runs(seq)
        if fr and fr[-1][6] == len(seq) - 1 and last_any - fr[-1][1] <= 3 and (fr[-1][4] > 0 or len(fr[-1][5]) >= 3):
            now += 1
            if key_city is not None:
                c = key_city.get(tk) or tcity.get(tk)
                nowc[c] = nowc.get(c, 0) + 1
    cnt = {}
    for v in cat.values():
        cnt[v] = cnt.get(v, 0) + 1
    runs.sort(key=lambda x: -x[4])
    out = {'n': len(cat), 'c': cnt, 'runs': runs[:40], 'now': now, 'at': round(last_any)}
    if key_city is not None:
        cities = {}
        for tn, k in cat.items():
            c = tcity.get(tn)
            if c:
                x = cities.setdefault(c, {'n': 0, 'c': {}, 'runs': [], 'now': 0})
                x['n'] += 1
                x['c'][k] = x['c'].get(k, 0) + 1
        for c, x in cities.items():
            x['runs'] = [r for r in runs if city_of(r[1]) == c][:40]
            x['now'] = nowc.get(c, 0)
        out['cities'] = cities
    return out


def plausible(seq, r, ST, vmax=1600, slack=250, look=15):
    """הרכבת הקלה: לפעמים שני רכבים משדרים תחת אותה נסיעה, והמיקום קופץ ביניהם בכל דקה (תבל, 26.12 בערב:
    רכב אחד בדרך לבת ים, ושני עומד בתחנה המרכזית בפתח תקווה). משאירים את השרשרת הארוכה של שידורים
    שמתקדמים לאורך המסלול — התחנה הקרובה לא חוזרת אחורה — ושאפשר לנסוע ביניהם (עד vmax מ׳ לדקה ועוד slack)."""
    pts = [x for x in seq if x[4]]
    stops = [ST.get(str(x[0])) for x in r['s']]
    stops = [(k, v[1], v[2]) for k, v in enumerate(stops) if v and len(v) > 2 and v[1] is not None]
    if len(pts) < 3 or len(stops) < 2:
        return seq
    idx = [min(stops, key=lambda st: hav(x[4], x[5], st[1], st[2]))[0] for x in pts]
    n = len(pts)
    best, prev = [1] * n, [-1] * n
    for i in range(n):
        for j in range(max(0, i - look), i):
            if best[j] + 1 > best[i] and idx[j] <= idx[i] and \
                    hav(pts[j][4], pts[j][5], pts[i][4], pts[i][5]) <= vmax * min(5.0, max(0.0, pts[i][0] - pts[j][0])) + slack:
                best[i], prev[i] = best[j] + 1, j
    i = max(range(n), key=lambda k: (best[k], -k))
    keep = set()
    while i >= 0:
        keep.add(i)
        i = prev[i]
    return [x for k, x in enumerate(pts) if k in keep]


def light_match(T, rides, key_line=None, key_meta=None):
    """הרכבת הקלה: לכל נסיעה בלו"ז (קו + דקת היציאה מהמוצא) — רצף השידורים שלה, והמפתחות מוחלפים בשם
    קריא, "רכב (שעת יציאה)". כמה רכבים באותה נסיעה — הרצף הארוך. נסיעה בלי שידור — "קו@דקה".
    key_line — מילון שמתמלא: השם הקריא → הקו (LineRef), לשיוך לעיר גם של רכב שלא הוצמד לנסיעה.
    key_meta — מילון שמתמלא: השם הקריא → (קו, דקת יציאה, רכב), לזיהוי תקלה בשידור (feed_continues)."""
    best = {}
    for k, seq in T.items():
        ln, m, _ = k.split('@', 2)
        if (ln, m) not in best or len(seq) > len(T[best[(ln, m)]]):
            best[(ln, m)] = k
    names, T2, out = {}, {}, []
    for k in T:
        ln, m, veh = k.split('@', 2)
        nm = f'{veh or "?"} ({int(m) // 60 % 24:02d}:{int(m) % 60:02d})'
        if nm in T2:
            nm += f' · {ln}'      # אותו מספר רכב בשני המפעילים
        if nm not in T2:
            names[k], T2[nm] = nm, T[k]
            if key_line is not None:
                key_line[nm] = ln
            if key_meta is not None:
                key_meta[nm] = (ln, m, veh)
    for r in rides:
        if r.get('s') and r['s'][0][1] is not None:
            k = best.get((str(r.get('ln')), str(r['s'][0][1])))
            r = dict(r, tn=names.get(k) or f"{r.get('ln')}@{r['s'][0][1]}")
        out.append(r)
    return T2, out


def _forward_hits(seq, rest, t0, t1, slack_of):
    """כמה מהתחנות שנותרו (rest: [(אינדקס, מתוכנן, lat, lon)]) הרצף עובר לפי הסדר בין t0 ל-t1: שרשרת שידורים
    עד NEAR_M מתחנה, שהאינדקס שלהן עולה והמרחק ביניהן אפשרי בזמן שעבר. slack_of(אינדקס) — עד מתי מותר
    להגיע לתחנה הראשונה בשרשרת. מחזיר את מספר התחנות השונות בשרשרת הארוכה."""
    hits = []
    for x in seq:
        if not (t0 < x[0] <= t1) or not x[4]:
            continue
        best = None
        for k, pl, la, lo in rest:
            d = hav(x[4], x[5], la, lo)
            if d <= NEAR_M and (best is None or d < best[1]):
                best = (k, d)
        if best:
            hits.append((x[0], best[0], x[4], x[5]))
    n = len(hits)
    cnt = [0] * n
    for i, (m, k, la, lo) in enumerate(hits):
        cnt[i] = 1 if m <= slack_of(k) else 0
        for j in range(i):
            if cnt[j] and hits[j][1] < k and m > hits[j][0] and \
                    hav(hits[j][2], hits[j][3], la, lo) <= 1600 * (m - hits[j][0]) + 250:
                cnt[i] = max(cnt[i], cnt[j] + 1)
    return max(cnt, default=0)


def feed_continues(tn, rows, last_i, T, meta, kcity, ST):
    """הכלל של FEED_HITS (ראו למעלה): השם הקריא של הרצף שבו הנסיעה "המשיכה", או None."""
    if tn not in meta:
        return None
    ln, m, veh = meta[tn]
    lr = rows[last_i]
    t0 = lr[1] + (lr[2] if lr[2] is not None else (lr[3] or 0))       # ההגעה (או היציאה) בתחנה האחרונה
    rest = []
    for k in range(last_i + 1, len(rows)):
        s = ST.get(str(rows[k][0]))
        if s and len(s) > 2 and s[1] is not None:
            rest.append((k, rows[k][1], s[1], s[2]))
    if len(rest) < FEED_HITS:
        return None
    t1 = t0 + (rows[-1][1] - lr[1]) + 30
    slack = lambda k: t0 + (rows[k][1] - lr[1]) + FEED_SLACK  # noqa: E731
    for nm, seq in T.items():
        if nm not in meta:
            continue
        ln2, m2, veh2 = meta[nm]
        same_car = nm != tn and veh2 == veh and veh and kcity.get(nm) == kcity.get(tn)
        same_label = (ln2, m2) == (ln, m)       # כולל הנסיעה עצמה, בשידורים הגולמיים
        if (same_car or same_label) and _forward_hits(seq, rest, t0, t1, slack) >= FEED_HITS:
            return nm
    return None


def build_day(day, ST, sched=None, upto=None, mcache=None, sum_path=None):
    """sched/upto/mcache/sum_path — "היום עד עכשיו": הלו"ז של הנסיעות שהסתיימו (day.json של המדד החלקי),
    שידורים עד upto ממטמון הדקות, והסיכום בלבד נכתב ל-sum_path (בלי הקובץ המפורט ובלי index.json)."""
    p = sched or os.path.join(DATA, 'days', f'{day}.json')
    if not os.path.exists(p):
        log(f'  {day}: אין לו"ז (days/{day}.json) — מדלג')
        return None
    D = json.load(open(p, encoding='utf-8'))
    cache = os.environ.get('TRACE_CACHE')     # לפיתוח: שמירת השידורים שנאספו, בלי להוריד שוב
    if mcache:
        T, last_any, cover = collect(day, upto, mcache)
    elif cache and os.path.exists(f'{cache}/{day}.json'):
        T, last_any, cover = json.load(open(f'{cache}/{day}.json'))
        T = {k: [tuple(x) for x in v] for k, v in T.items()}
    else:
        T, last_any, cover = collect(day)
        if cache:
            os.makedirs(cache, exist_ok=True)
            json.dump([T, last_any, cover], open(f'{cache}/{day}.json', 'w'))
    if cover < 0.5:
        log(f'  {day}: פחות ממחצית הדקות בארכיון — לא נכתב')
        return None
    plan = D.get('rides', [])
    key_city, key_meta = None, {}
    if LIGHT:
        key_line = {}
        T, plan = light_match(T, plan, key_line, key_meta)
        line_city = {str(r.get('ln')): city_of(r.get('nm')) for r in plan}
        key_city = {k: line_city.get(str(ln), '') for k, ln in key_line.items()}
    rides = {}
    for r in plan:
        tn = str(r.get('tn') or '')
        if not tn or not r.get('s'):
            continue
        seq = T.get(tn)
        if not seq:
            rides[tn] = {'nm': r['nm'], 'none': 1}
            continue
        raw = seq
        if LIGHT:
            seq = plausible(seq, r, ST)
        rows, last_i, last_m = trace_ride(r, seq, ST)
        rec = {'nm': r['nm'], 's': rows}
        hl = holds(seq, ST, rows)
        for h in hl:     # מי עברה ליד באותו זמן (עד 1.5 ק"מ) — הרכבת שבגללה כנראה חיכתה
            h.append(sorted({tn2 for tn2, sq2 in T.items() if tn2 != tn and any(
                y[4] and h[2] - 1 <= y[0] <= h[2] + h[3] + 1 and hav(y[4], y[5], h[0], h[1]) <= 1500 for y in sq2)})[:3])
        if hl:
            rec['hold'] = hl
        left = len(rows) - 1 - last_i
        kind = None
        if 0 <= last_i < len(rows) - 1 and last_m is not None:
            # הכלל של שלמה (06.10): רכבת שלא הגיעה לתחנה הבאה 20 דקות אחרי הזמן שהייתה אמורה
            # להגיע אליה — בוטלה. "אמורה" = ההגעה בפועל לתחנה האחרונה + זמן הנסיעה המתוכנן לבאה
            lr = rows[last_i]
            base = lr[1] + (lr[2] if lr[2] is not None else (lr[3] or 0))
            deadline = base + (rows[last_i + 1][1] - lr[1]) + CANCEL_AFTER
            if last_m >= deadline:
                kind = 'stuck'        # המשיכה לשדר (שידור חי, לא קפוא) ולא התקדמה
            elif left >= CUT_MIN_STOPS and last_any >= deadline:
                kind = 'silent'       # הפסיקה לשדר, ורכבות אחרות המשיכו
                # ברכבת הקלה: המיקום התקלקל (קפץ לרכב אחר), אבל הנסיעה המשיכה לשדר תחנות הלאה — לא בוטלה
                if LIGHT and len({x[1] for x in raw if x[0] > last_m + 1}) >= 3:
                    kind = None
        via = None
        if kind and LIGHT:
            via = feed_continues(tn, rows, last_i, T, key_meta, key_city, ST)
            if via:
                kind = 'feed'     # הרכבת המשיכה במסלול; רק התווית בשידור התחלפה או נקטעה
        if kind:
            rec['cut'] = [rows[last_i][0], round(last_m, 1), kind] + ([via] if via else [])
        rides[tn] = rec
    built = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ')
    det = {'d': day, 'fmt': DET_FMT, 'built': built, 'cover': round(cover, 3), 'rides': rides}
    det['gf'] = gps_faults(T, plan, ST, last_any, key_city)
    if sum_path:
        summ = summarize(det, sum_path)
        log(f'  {day} עד עכשיו: נמדדו {summ["meas"]}/{summ["plan"]} הגעות · {len(summ["seg"])} קטעים · {len(summ["cut"])} בוטלו באמצע')
        return summ
    json.dump(det, open(os.path.join(OUT, f'{day}.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    summ = summarize(det)
    log(f'  {day}: נמדדו {summ["meas"]}/{summ["plan"]} הגעות לתחנות ({summ["gps"]} לפי GPS, '
        f'{summ["meas"] - summ["gps"]} לפי שידור התחנה) · {len(summ["seg"])} קטעים · {len(summ["cut"])} רכבות שבוטלו באמצע')
    return summ


# קטעי מסילה יחידה (צמדי תחנות עוקבות): שתי רכבות מכיוונים מנוגדים לא יכולות להיות בהם יחד,
# ולכן הן נפגשות בתחנה — אחת מחכה לשנייה. עמק יזרעאל, באר שבע–דימונה, אשקלון–שדרות–נתיבות–
# אופקים–באר שבע, והמסילה המזרחית (חדרה מזרח–ראש העין). ב-05.10 בקטעי העמק לא נמדדה אף חפיפה
# בין רכבות מכיוונים מנוגדים — אישור שאין שם מסילה שנייה.
SINGLE_TRACK = {frozenset(p) for p in (
    (17111, 17112), (17112, 17113), (17113, 17110), (17110, 17123), (17110, 17016),   # עמק יזרעאל
    (17086, 17082),                                                                    # דימונה
    (17072, 17106), (17106, 17108), (17108, 17109), (17109, 17082),                     # אשקלון–באר שבע
    (17094, 2643), (2643, 2652), (2652, 2653),                                         # המסילה המזרחית
)}


def meetings(rides):
    """מפגשי רכבות במסילה יחידה (שלמה 06.10: "איזו רכבת היא נפגשה במפגש שבגללה התעכבה"):
    רכבת A עומדת בתחנה X, רכבת B מגיעה ל-X מהקטע שאליו A ממשיכה (קטע של מסילה יחידה), ו-A יוצאת
    עד 2.5 דקות אחרי ש-B הגיעה — כלומר חיכתה לה. בתחנת המוצא: A יצאה באיחור של דקה וחצי לפחות
    ורק אחרי ש-B הגיעה."""
    at = {}
    for tn, rec in rides.items():
        rows = rec.get('s') or []
        for i, x in enumerate(rows):
            arr = x[1] + x[2] if x[2] is not None else None
            dep = x[1] + x[3] if x[3] is not None else None
            at.setdefault(x[0], []).append((tn, i, arr, dep, rows[i - 1][0] if i else None,
                                             rows[i + 1][0] if i + 1 < len(rows) else None, x))
    out = []
    for code, L in at.items():
        for tn, i, arr, dep, prv, nxt, x in L:
            if dep is None or nxt is None or frozenset((code, nxt)) not in SINGLE_TRACK:
                continue
            if i == 0:
                if x[3] < 1.5:
                    continue
                lo = x[1] - 10
            else:
                if arr is None or dep - arr < 2:
                    continue
                lo = arr + 0.5
            best = None
            for tb, ib, arrb, depb, prvb, nxtb, xb in L:
                if tb == tn or arrb is None or prvb != nxt:
                    continue
                if lo < arrb <= dep + 0.5 and -0.5 <= dep - arrb <= 2.5 and (best is None or arrb > best[2]):
                    best = (tb, xb, arrb)
            if best:
                tb, xb, arrb = best
                out.append({'tn': tn, 'nm': rides[tn]['nm'], 'at': code, 'arr': round(arr, 1) if arr is not None else None,
                            'dep': round(dep, 1), 'stood': round(dep - arr, 1) if arr is not None else None,
                            'dd': x[3], 'with': tb, 'wnm': rides[tb]['nm'], 'warr': round(arrb, 1), 'wdl': xb[2]})
    return sorted(out, key=lambda m: m['dep'])


# צמתים ברכבת הקלה (שלמה 27.12: "בקטע הזה הם מתחברים לאותה מסילה"): ענף מצטרף למסילה של קו אחר.
# s — התחנה בצד המשותף, הקרובה לצומת; shared — התחנה הבאה בצד המשותף; main — התחנה של הקו הראשי מעבר
# לצומת (כל תחנה אחרת שם היא הענף). נוסעים בצד ימין, ובשני הצמתים הענף נמצא מימין לרכבת שנוסעת אל s
# בקו הראשי. לכן יש שתי התנגשויות: מיזוג — רכבת מהענף ורכבת מהקו הראשי נכנסות לאותה מסילה לכיוון s;
# חצייה — רכבת שיוצאת מ-s לענף חוצה את המסילה של הרכבת שמגיעה מהקו הראשי.
JUNCTIONS = {
    'turim': {'c': 'ירושלים', 's': 6174, 'shared': {6172}, 'main': {6176}},
    'aharonovitch': {'c': 'גוש דן', 's': 20719, 'shared': {20717}, 'main': {36309}},
}
JUNC_LOST = 1.0       # דקות שהרכבת איבדה בקטע של הצומת — מתחת לזה לא נחשב עיכוב
JUNC_CONFLICT = {frozenset(('inM', 'inB')): 'merge', frozenset(('outB', 'inM')): 'cross'}


def junctions(rides):
    """לכל צומת: כמה רכבות עברו בו בכל תנועה ([עברו, איבדו דקה ומעלה, סך הדקות שאיבדו]), ועיכובים
    שבהם רכבת של התנועה המתנגשת עברה בצומת בזמן שהרכבת איבדה את הזמן — כנראה חיכתה לה.
    "נכנסת" (in) — הגעה ל-s מהקו הראשי (M) או מהענף (B): מה שאבד מהיציאה מהתחנה הקודמת עד ההגעה ל-s.
    "יוצאת" (out) — מ-s לקו הראשי או לענף: מההגעה ל-s עד ההגעה לתחנה הבאה (כולל עמידה ב-s עד שהצומת התפנה)."""
    out = {}
    for jid, J in JUNCTIONS.items():
        mv, passes = {}, []
        for tn, rec in rides.items():
            rows = rec.get('s') or []
            for i, x in enumerate(rows):
                if x[0] != J['s']:
                    continue
                for side, nb in (('in', rows[i - 1] if i else None), ('out', rows[i + 1] if i + 1 < len(rows) else None)):
                    if nb is None or nb[0] in J['shared']:
                        continue
                    key = side + ('M' if nb[0] in J['main'] else 'B')
                    if side == 'in':
                        base = nb[3] if nb[3] is not None else nb[2]
                        if base is None or x[2] is None:
                            continue
                        lost, t = x[2] - base, x[1] + x[2] - 0.5
                    else:
                        base = x[2] if x[2] is not None else x[3]
                        if base is None or nb[2] is None:
                            continue
                        lost, t = nb[2] - base, x[1] + (x[3] if x[3] is not None else x[2]) + 0.5
                    m = mv.setdefault(key, [0, 0, 0.0])
                    m[0] += 1
                    if lost >= JUNC_LOST:
                        m[1] += 1
                        m[2] += lost
                    passes.append((tn, key, t, lost))
        waits = []
        for tn, key, t, lost in passes:
            if lost < JUNC_LOST:
                continue
            best = None
            for tb, kb, tt, _ in passes:
                k = JUNC_CONFLICT.get(frozenset((key, kb)))
                if tb == tn or not k or kb == key:
                    continue
                if t - lost - 0.5 <= tt <= t + 0.5 and (best is None or abs(tt - t) < abs(best[2] - t)):
                    best = (tb, k, tt)
            if best:
                waits.append({'tn': tn, 'nm': rides[tn]['nm'], 'mv': key, 't': round(t, 1), 'lost': round(lost, 1),
                              'with': best[0], 'wnm': rides[best[0]]['nm'], 'k': best[1]})
        if mv:
            out[jid] = {'mv': {k: [v[0], v[1], round(v[2], 1)] for k, v in mv.items()}, 'w': sorted(waits, key=lambda w: w['t'])}
    return out


def continuation(rides, c):
    """רכבת שבוטלה באמצע (שלמה 07.10: "איפה הרכבת הפסיקה, ומאיפה הרכבת האחרת המשיכה"): הרכבת
    הראשונה שיצאה מהתחנה שבה נעצרה, אחרי שנעצרה, לכיוון התחנה הבאה שלה — כלומר הרכבת שבה נוסעיה
    יכלו להמשיך. אם אין יציאה מדודה, לפי ההגעה לתחנה. None כשלא נמצאה רכבת כזו באותו יום."""
    rows = rides[c['tn']]['s']
    i = next(k for k, x in enumerate(rows) if x[0] == c['at'])
    if i + 1 >= len(rows):
        return None
    nxt = rows[i + 1][0]
    best = None
    for tn, rec in rides.items():
        if tn == c['tn'] or not rec.get('s'):
            continue
        rs = rec['s']
        for k, x in enumerate(rs[:-1]):
            if x[0] != c['at'] or nxt not in [y[0] for y in rs[k + 1:]]:
                continue
            t = x[1] + x[3] if x[3] is not None else (x[1] + x[2] if x[2] is not None else None)
            if t is None or t < c['m']:
                continue
            if best is None or t < best[1]:
                best = (tn, t, rec['nm'], rs[-1][0])
    if not best:
        return None
    return {'tn': best[0], 'dep': round(best[1], 1), 'nm': best[2], 'wait': round(best[1] - c['m'], 1)}


def summarize(det, path=None):
    """הסיכום הקטן של יום לתצוגת התקופה — מחושב מקובץ המעקב המפורט, כך שאפשר לבנות אותו מחדש
    בלי להוריד שוב את השידורים (SUMMARIZE=1)."""
    day, rides = det['d'], det['rides']
    seg, lines, cut, origin, lst, lorig, lord, edep = {}, {}, [], {}, {}, {}, {}, {}
    for tn, rec in rides.items():
        rows, nm = rec.get('s'), rec['nm']
        if not rows:
            continue
        if len(rows) > len(lord.get(nm, [])):
            lord[nm] = [x[0] for x in rows]          # סדר התחנות של הקו (הנסיעה הארוכה)
        if rec.get('cut'):
            at, m, kind = (rec['cut'] + ['silent'])[:3]
            last_i = next(i for i, x in enumerate(rows) if x[0] == at)
            cut.append({'tn': tn, 'nm': nm, 'at': at, 'm': m, 'k': kind,
                        'left': len(rows) - 1 - last_i, 'pl_end': rows[-1][1], 'dep': rows[0][1]})
            if len(rec['cut']) > 3:      # תקלה בשידור: הרצף שבו הנסיעה המשיכה, ושם הקו שלו
                cut[-1]['via'] = [rec['cut'][3], (rides.get(rec['cut'][3]) or {}).get('nm', '')]
        if LIGHT:
            # יציאה מתחנת ביניים (לא המוצא ולא היעד): [יציאות שנמדדו, יצאו יותר מ-EARLY_DEP דק׳ לפני הלו"ז]
            for x in rows[1:-1]:
                if x[3] is not None:
                    e = edep.setdefault(nm, {}).setdefault(str(x[0]), [0, 0])
                    e[0] += 1
                    e[1] += x[3] < -EARLY_DEP
        if rows[0][3] is not None:
            for tgt, key in ((origin, str(rows[0][0])), (lorig, nm)):
                o = tgt.setdefault(key, [0, 0.0, 0])
                o[0] += 1
                o[1] += rows[0][3]
                o[2] += rows[0][3] >= 3
        L = lst.setdefault(nm, {})
        for x in rows[1:]:
            if x[2] is None:
                continue
            st = L.setdefault(str(x[0]), [0, 0.0, 0, 0.0, 0])
            st[0] += 1
            st[1] += x[2]
            st[2] += x[2] <= 5
            if x[5] is not None:
                st[3] += x[5]
                st[4] += 1
        src = {x[0]: x[4] for x in rows}
        for i, (a, b, g) in enumerate(gains(rows)):
            gps = src.get(b) == 'g' and (a == rows[0][0] or src.get(a) == 'g')
            k = f'{a}>{b}'
            for tgt in (seg, lines.setdefault(nm, {})):
                x = tgt.setdefault(k, [0, 0.0, 0.0, 0, -99.0, 0])
                x[0] += 1
                x[1] += g
                x[2] += max(0.0, g)
                x[3] += g >= 2
                x[4] = max(x[4], g)
                x[5] += gps            # כמה מהמדידות בקטע היו לפי GPS בשני הקצוות
    rnd = lambda d: {k: [v[0], round(v[1], 1), round(v[2], 1), v[3], v[4], v[5]] for k, v in d.items()}
    meas = sum(1 for x in rides.values() for i, s in enumerate(x.get('s', [])) if i > 0 and s[2] is not None)
    plan = sum(len(x.get('s', [])) - 1 for x in rides.values() if 's' in x)
    gsrc = sum(1 for x in rides.values() for i, s in enumerate(x.get('s', [])) if i > 0 and s[2] is not None and s[4] == 'g')
    summ = {'d': day, 'fmt': SUM_FMT, 'rides': len(rides), 'sent': sum(1 for x in rides.values() if 's' in x),
            'meas': meas, 'plan': plan, 'gps': gsrc, 'cover': det.get('cover'),
            'seg': rnd(seg), 'lines': {k: rnd(v) for k, v in lines.items()},
            'origin': {k: [v[0], round(v[1], 1), v[2]] for k, v in origin.items()},
            'lorig': {k: [v[0], round(v[1], 1), v[2]] for k, v in lorig.items()},
            'lst': {nm: {c: [v[0], round(v[1], 1), v[2], round(v[3], 1), v[4]] for c, v in L.items()} for nm, L in lst.items()},
            'lord': lord,
            'cut': sorted([dict(c, nx=None if c['k'] == 'feed' else continuation(rides, c)) for c in cut], key=lambda c: c['m']),
            'meet': meetings(rides),
            'gf': det.get('gf'),
            'holds': sorted([{'tn': tn, 'nm': rec['nm'], 'lat': h[0], 'lon': h[1], 'm': h[2], 'dur': h[3], 'a': h[4], 'b': h[5],
                              'with': [[w, rides.get(w, {}).get('nm', '')] for w in (h[6] if len(h) > 6 else [])]}
                             for tn, rec in rides.items() for h in rec.get('hold', [])], key=lambda x: x['m'])}
    if LIGHT:
        # לכל עיר (בורר העיר בדף): מה שלא אפשר לסנן בדף לפי שם הקו או התחנה — כמה הגעות נמדדו, ותקלות GPS
        cities = {}
        for x in rides.values():
            c = city_of(x.get('nm'))
            if not c:
                continue
            o = cities.setdefault(c, {'rides': 0, 'sent': 0, 'meas': 0, 'plan': 0, 'gps': 0})
            o['rides'] += 1
            if 's' in x:
                o['sent'] += 1
                o['plan'] += len(x['s']) - 1
                for i, st in enumerate(x['s']):
                    if i > 0 and st[2] is not None:
                        o['meas'] += 1
                        o['gps'] += st[4] == 'g'
        for c, g in ((det.get('gf') or {}).get('cities') or {}).items():
            cities.setdefault(c, {'rides': 0, 'sent': 0, 'meas': 0, 'plan': 0, 'gps': 0})['gf'] = g
        for nm, L in edep.items():
            o = cities.get(city_of(nm))
            if o is not None:
                d = o.setdefault('dep', [0, 0])
                for v in L.values():
                    d[0] += v[0]
                    d[1] += v[1]
        for c in summ['cut']:
            o = cities.get(city_of(c['nm']))
            if o is not None:
                o.setdefault('cutk', {})[c['k']] = o.setdefault('cutk', {}).get(c['k'], 0) + 1
        summ['cities'] = cities
        summ['edep'] = edep
        summ['junc'] = junctions(rides)
        summ['dep'] = [sum(v[0] for L in edep.values() for v in L.values()), sum(v[1] for L in edep.values() for v in L.values())]
    path = path or os.path.join(OUT, 'sum', f'{day}.json')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    json.dump(summ, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    return summ


def main():
    ST = json.load(open(os.path.join(DATA, 'stations.json'), encoding='utf-8'))
    have = sorted(f[:-5] for f in os.listdir(os.path.join(DATA, 'days')) if f.endswith('.json'))
    os.makedirs(OUT, exist_ok=True)
    done = alld = {f[:-5] for f in os.listdir(OUT) if f.endswith('.json') and f[:4].isdigit()}
    if DET_FMT != 1:
        def cur(d):
            with open(os.path.join(OUT, f'{d}.json'), encoding='utf-8') as f:
                return f'"fmt":{DET_FMT},' in f.read(200)
        done = {d for d in done if cur(d)}
    fr, to = os.environ.get('FROM') or '', os.environ.get('TO') or ''
    redo = os.environ.get('REDO') == '1'
    days = [d for d in have if (not fr or d >= fr) and (not to or d <= to)]
    if not (fr or to):
        days = days[-int(os.environ.get('LAST_DAYS') or 14):]
    todo = [d for d in days if redo or d not in done]
    budget = float(os.environ.get('MAX_MIN') or 0) * 60
    t0 = time.time()
    log(f'ימים לעיבוד: {len(todo)}')
    for d in todo:
        if budget and time.time() - t0 > budget:
            log('תקציב הזמן נגמר — היתר בריצה הבאה')
            break
        try:
            build_day(d, ST)
        except Exception as e:  # noqa: BLE001 — יום אחד שנכשל לא עוצר את השאר
            log(f'  {d}: נכשל — {e}')
    for d in sorted(x for x in alld | set(todo) if os.path.exists(os.path.join(OUT, f'{x}.json'))):
        sp = os.path.join(OUT, 'sum', f'{d}.json')
        try:
            old = json.load(open(sp, encoding='utf-8')) if os.path.exists(sp) else {}
        except ValueError:
            old = {}
        if old.get('fmt') != SUM_FMT:
            det = json.load(open(os.path.join(OUT, f'{d}.json'), encoding='utf-8'))
            det.setdefault('cover', old.get('cover'))
            summarize(det)
            log(f'  {d}: הסיכום נבנה מחדש מהקובץ המפורט')
    sums = sorted(f[:-5] for f in os.listdir(os.path.join(OUT, 'sum')) if f.endswith('.json')) if os.path.isdir(os.path.join(OUT, 'sum')) else []
    json.dump({'days': sums, 'updated': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ')},
              open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    return 0


def partial_main(argv):
    """"היום עד עכשיו" (tools/rail_today_loop.sh, כל 10 דקות): הלו"ז — day.json שהמדד החלקי כתב
    (רק נסיעות שהסתיימו), השידורים — עד now, ממטמון דקות מקומי שמוריד רק את החסרות."""
    import argparse
    ap = argparse.ArgumentParser(description='איפה נצבר איחור — היום עד עכשיו')
    ap.add_argument('--partial', action='store_true')
    ap.add_argument('--day', required=True)
    ap.add_argument('--now', required=True, help='ISO עם אזור זמן')
    ap.add_argument('--sched', required=True, help='day.json של המדד החלקי')
    ap.add_argument('--cache', required=True, help='מטמון קובצי הדקה')
    ap.add_argument('--summary', default='', help='summary.json של המדד החלקי (התחנות של היום)')
    ap.add_argument('--out', required=True, help='קובץ הסיכום (trace-sum.json)')
    a = ap.parse_args(argv)
    now = dt.datetime.fromisoformat(a.now.replace('Z', '+00:00'))
    sp = os.path.join(DATA, 'stations.json')
    ST = json.load(open(sp, encoding='utf-8')) if os.path.exists(sp) else {}
    if a.summary and os.path.exists(a.summary):     # התחנות של היום, מהלו"ז (גם תחנה חדשה שעוד אין במאגר)
        for k, v in (json.load(open(a.summary, encoding='utf-8')).get('st') or {}).items():
            ST.setdefault(str(k), v)
    build_day(a.day, ST, sched=a.sched, upto=now, mcache=a.cache, sum_path=a.out)
    return 0


if __name__ == '__main__':
    sys.exit(partial_main(sys.argv[1:]) if '--partial' in sys.argv[1:] else main())
