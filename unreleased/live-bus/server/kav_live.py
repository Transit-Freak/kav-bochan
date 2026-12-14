#!/usr/bin/env python3
"""שרת קטן ל"האוטובוס הבא": איזה רכב משובץ לנסיעות שיוצאות מתחנה.

GET /arrivals/<קוד תחנה>?minutes=120  ← נסיעות שמגיעות לתחנה ב-N הדקות הקרובות, עם הרכבים המשובצים
GET /vehicle/<מספר רכב>                ← הנסיעות שהרכב משובץ אליהן, מכל התשובות שהשרת קיבל בשלוש השעות האחרונות
                                         (בלי פנייה לגינזבורג: רק מה שכבר נשאל עליו)
GET /swaps/                            ← רשימת הדוחות היומיים של החלפות רכב
GET /swaps/<YYYY-MM-DD>.csv            ← דוח של יום: נסיעות שבהן הרכב שנסע בפועל (דאטאבוס) הוא לא הרכב
                                         שהיה משובץ לפני היציאה
GET /health                            ← מצב השרת

יומן שיבוצים: כל שיבוץ שהשרת רואה לנסיעה שעוד לא יצאה נכתב ל-DATA_DIR/assign/<יום>.jsonl
(רק כשהוא חדש או השתנה). סריקה ברקע (KAV_LIVE_SCAN=1) שואלת כל שעתיים על תחנת המוצא של כל נסיעה
שיוצאת בשעתיים הקרובות, בקצב קבוע ועד SCAN_PER_MINUTE בקשות בדקה, כך שנשאר מקום לחיפושים באתר.
כל לילה ההשוואה לדאטאבוס כותבת את הדוח. הרצה ידנית: python3 kav_live.py --compare 2026-12-15

המידע מגיע מ-api.ginzburg.io (שמביא אותו ממשרד התחבורה). בנימין גינזבורג אישר שימוש עד 30 בקשות בדקה
(מייל 13.12.2026), ולכן כאן יש תקרה של 25, ותשובה לכל תחנה נשמרת 5 דקות.
רק ספריות שבאות עם Python — אין מה להתקין.
"""
import csv
import datetime
import gzip
import io
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlencode, urlparse
from zoneinfo import ZoneInfo

HOST = os.environ.get('KAV_LIVE_HOST', '127.0.0.1')
PORT = int(os.environ.get('KAV_LIVE_PORT', '8787'))
UPSTREAM = os.environ.get(
    'KAV_LIVE_UPSTREAM',
    'https://api.ginzburg.io/il_transport/siri/get_routes_for_stop/{code}?monitoring_interval={minutes}')
CACHE_SECONDS = int(os.environ.get('KAV_LIVE_CACHE_SECONDS', '300'))
PER_MINUTE = int(os.environ.get('KAV_LIVE_PER_MINUTE', '25'))
DATA_DIR = os.environ.get('KAV_LIVE_DATA', '/var/lib/kav-live')
SCAN = os.environ.get('KAV_LIVE_SCAN', '0') == '1'
SCAN_PER_MINUTE = int(os.environ.get('KAV_LIVE_SCAN_PER_MINUTE', '12'))
SCAN_CYCLE_MINUTES = int(os.environ.get('KAV_LIVE_SCAN_CYCLE', '120'))
ORIGINS_URL = os.environ.get(
    'KAV_LIVE_ORIGINS_URL',
    'https://raw.githubusercontent.com/Transit-Freak/kav-bochan/claude/stoic-allen-3g21ru/unreleased/live-bus/server/origins.json')
STRIDE = 'https://open-bus-stride-api.hasadna.org.il'
try:
    IL = ZoneInfo('Asia/Jerusalem')
except Exception:  # noqa: BLE001 — שרת בלי tzdata: שעון חורף קבוע עדיף על נפילה
    IL = datetime.timezone(datetime.timedelta(hours=2))
ORIGINS = {'https://kavbochan.app', 'https://www.kavbochan.app'}
LOCAL_ORIGIN = re.compile(r'^http://(localhost|127\.0\.0\.1)(:\d+)?$')

cache = {}            # (code, minutes) -> (time, status, body)
key_locks = {}        # בקשה אחת לגינזבורג לכל תחנה, גם כשכמה אנשים שואלים בבת אחת
sent = deque()        # זמני הבקשות לגינזבורג בדקה האחרונה
lock = threading.Lock()
veh = {}             # מספר רכב -> {(חברה, נסיעה, יציאה): (מתי נראה, נסיעה)}
VEH_SECONDS = 3 * 3600
stats = {'upstream': 0, 'cache_hits': 0, 'limited': 0, 'errors': 0, 'started': time.time(),
         'scan_requests': 0, 'scan_stops_this_cycle': 0, 'journal_lines': 0}
written = {}          # (חברה, נסיעה, יציאה) -> רכבים שנכתבו ליומן לאחרונה


def take_slot(cap=None):
    """True אם מותר לשלוח עוד בקשה לגינזבורג בדקה הזו. הסריקה מעבירה תקרה נמוכה יותר."""
    now = time.time()
    with lock:
        while sent and now - sent[0] > 60:
            sent.popleft()
        if len(sent) >= (cap or PER_MINUTE):
            return False
        sent.append(now)
        return True


def slim(raw, code, minutes):
    """רק מה שהדף צריך, ורכבים של אותה נסיעה ברשימה אחת (לפעמים משובצים שניים-שלושה)."""
    trips = {}
    for r in raw.get('incoming_routes') or []:
        route = r.get('route') or {}
        agency = route.get('agency') or {}
        key = (agency.get('id'), r.get('dated_vehicle_journey_ref'), r.get('origin_aimed_departure_time'))
        t = trips.get(key)
        if t is None:
            t = trips[key] = {
                'journey': r.get('dated_vehicle_journey_ref'),
                'line': route.get('short_name'),
                'route_id': route.get('id'),
                'agency_id': agency.get('id'),
                'agency': agency.get('name'),
                'to': route.get('to_stop_name'),
                'to_city': route.get('to_city'),
                'departure': r.get('origin_aimed_departure_time'),
                'arrival': r.get('expected_arrival_time') or r.get('aimed_arrival_time'),
                'eta_min': r.get('eta'),
                'vehicles': [],
            }
        plate = r.get('plate_number')
        if plate and plate not in t['vehicles']:
            t['vehicles'].append(plate)
    out = sorted(trips.values(), key=lambda t: (t['eta_min'] is None, t['eta_min'] or 0))
    stop = raw.get('stop_info') or {}
    return {
        'stop': {'code': stop.get('code', code), 'name': stop.get('name'), 'city': stop.get('city')},
        'minutes': minutes,
        'fetched_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
        'trips': out,
    }


def fetch(code, minutes):
    req = urllib.request.Request(UPSTREAM.format(code=code, minutes=minutes),
                                 headers={'User-Agent': 'kav-live/1.0', 'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            raw = json.load(r)
        return 200, json.dumps(slim(raw, code, minutes), ensure_ascii=False).encode()
    except urllib.error.HTTPError as e:
        # 400 אצל גינזבורג = תחנה בלי נתונים / קוד לא קיים
        status = 404 if e.code in (400, 404, 422) else 502
        return status, json.dumps({'error': 'upstream', 'status': e.code}).encode()
    except Exception as e:  # רשת, timeout, JSON שבור
        return 502, json.dumps({'error': 'upstream', 'detail': type(e).__name__}).encode()


def arrivals(code, minutes, cap=None):
    key = (code, minutes)
    with lock:
        kl = key_locks.setdefault(key, threading.Lock())
    with kl:
        hit = cache.get(key)
        if hit and time.time() - hit[0] < CACHE_SECONDS:
            stats['cache_hits'] += 1
            return hit[1], hit[2], 'HIT', int(CACHE_SECONDS - (time.time() - hit[0]))
        if not take_slot(cap):
            stats['limited'] += 1
            if hit:  # עדיף תשובה קצת ישנה מאשר כלום
                return hit[1], hit[2], 'STALE', 30
            return 429, json.dumps({'error': 'busy', 'retry_after': 30}).encode(), 'LIMIT', 30
        stats['upstream'] += 1
        status, body = fetch(code, minutes)
        if status == 200 or status == 404:
            cache[key] = (time.time(), status, body)
            if status == 200:
                remember(body)
        else:
            stats['errors'] += 1
            if hit:
                return hit[1], hit[2], 'STALE', 60
        return status, body, 'MISS', CACHE_SECONDS if status in (200, 404) else 0


def remember(body):
    """כל רכב שהופיע בתשובה — לאיזו נסיעה הוא משובץ (לחיפוש לפי מספר רכב)."""
    try:
        trips = json.loads(body).get('trips') or []
    except Exception:  # noqa: BLE001
        return
    now = time.time()
    lines = []
    with lock:
        for t in trips:
            k = (t.get('agency_id'), t.get('journey'), t.get('departure'))
            plates = sorted(re.sub(r'\D', '', str(p)) for p in t.get('vehicles') or [])
            for p in plates:
                veh.setdefault(p, {})[k] = (now, t)
            dep = ts_of(t.get('departure'))
            if plates and dep > now and written.get(k) != plates:
                written[k] = plates
                lines.append({'seen': round(now), 'dep': t.get('departure'), 'route_id': t.get('route_id'),
                              'line': t.get('line'), 'agency_id': t.get('agency_id'), 'agency': t.get('agency'),
                              'journey': t.get('journey'), 'plates': plates})
    if lines:
        journal(lines)


def ts_of(x):   # "2026-12-14T14:50:00+02:00"
    try:
        return datetime.datetime.fromisoformat(str(x)).timestamp()
    except ValueError:
        return 0


def journal(lines):
    """שורה לכל שיבוץ חדש או שהשתנה, בקובץ של יום השירות (לפי שעון ישראל של היציאה)."""
    try:
        os.makedirs(os.path.join(DATA_DIR, 'assign'), exist_ok=True)
        by_day = {}
        for ln in lines:
            day = datetime.datetime.fromisoformat(ln['dep']).astimezone(IL).strftime('%Y-%m-%d')
            by_day.setdefault(day, []).append(json.dumps(ln, ensure_ascii=False))
        with lock:
            for day, ls in by_day.items():
                with open(os.path.join(DATA_DIR, 'assign', day + '.jsonl'), 'a', encoding='utf-8') as f:
                    f.write('\n'.join(ls) + '\n')
            stats['journal_lines'] += len(lines)
    except Exception as e:  # noqa: BLE001 — היומן לא יפיל את השרת
        print('journal error', e, flush=True)


def vehicle(plate):
    now = time.time()
    with lock:
        m = veh.get(plate) or {}
        out = [dict(t, seen_at=time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(ts)))
               for ts, t in m.values() if now - ts < VEH_SECONDS and ts_of(t.get('departure')) >= now - 15 * 60]
    out.sort(key=lambda t: str(t.get('departure') or ''))
    return {'plate': plate, 'trips': out}


def prune():
    while True:
        time.sleep(600)
        now = time.time()
        with lock:
            for k in [k for k, v in cache.items() if now - v[0] > 3600]:
                cache.pop(k, None)
                key_locks.pop(k, None)
            for p in list(veh):
                for k in [k for k, v in veh[p].items() if now - v[0] > VEH_SECONDS]:
                    veh[p].pop(k, None)
                if not veh[p]:
                    veh.pop(p, None)
            for k in [k for k in written if ts_of(k[2]) < now - 3600]:
                written.pop(k, None)


# ---------- סריקה של תחנות המוצא ----------

origins = {'stops': {}}


def load_origins():
    """origins.json (נבנה מ-GTFS ב-build_origins.py): מורידים פעם ביום, ושומרים עותק בדיסק."""
    path = os.path.join(DATA_DIR, 'origins.json')
    try:
        fresh = os.path.exists(path) and time.time() - os.path.getmtime(path) < 86400
        if not fresh:
            req = urllib.request.Request(ORIGINS_URL, headers={'User-Agent': 'kav-live/1.0'})
            with urllib.request.urlopen(req, timeout=60) as r:
                data = r.read()
            json.loads(data)
            os.makedirs(DATA_DIR, exist_ok=True)
            with open(path + '.tmp', 'wb') as f:
                f.write(data)
            os.replace(path + '.tmp', path)
    except Exception as e:  # noqa: BLE001 — אם אין רשת, ממשיכים עם העותק שבדיסק
        print('origins download failed', e, flush=True)
    try:
        with open(path, encoding='utf-8') as f:
            origins.update(json.load(f))
    except Exception as e:  # noqa: BLE001
        print('origins load failed', e, flush=True)


def due_stops(now, window_min):
    """תחנות מוצא עם יציאה בחלון, היציאה הקרובה ראשונה. יציאה אחרי חצות (25:10) שייכת ליום של אתמול."""
    t = now.hour * 3600 + now.minute * 60 + now.second
    end = t + window_min * 60
    today = 1 << ((now.weekday() + 1) % 7)   # ביט 0 = ראשון
    yesterday = 1 << (now.weekday() % 7)
    out = []
    for code, deps in origins['stops'].items():
        first = None
        for secs, days in deps:
            if t <= secs <= end and days & today:
                first = secs if first is None else min(first, secs)
            elif t <= secs - 86400 <= end and days & yesterday:
                first = secs - 86400 if first is None else min(first, secs - 86400)
        if first is not None:
            out.append((first, int(code)))
    return [c for _, c in sorted(out)]


def scan():
    """כל SCAN_CYCLE_MINUTES: שאלה אחת לכל תחנת מוצא שיש ממנה יציאה בחלון, בפיזור שווה."""
    window = SCAN_CYCLE_MINUTES
    min_gap = 60 / SCAN_PER_MINUTE
    last_origins = 0
    while True:
        if time.time() - last_origins > 6 * 3600:
            load_origins()
            last_origins = time.time()
        start = time.time()
        stops = due_stops(datetime.datetime.now(IL), window)
        stats['scan_stops_this_cycle'] = len(stops)
        if not stops:
            time.sleep(300)
            continue
        gap = max(min_gap, window * 60 / len(stops))
        for code in stops:
            t0 = time.time()
            for _ in range(12):
                status, _, how, _ = arrivals(code, window, cap=SCAN_PER_MINUTE)
                if how not in ('LIMIT', 'STALE'):
                    break
                time.sleep(10)   # האתר משתמש בבקשות עכשיו, או שגינזבורג לא עונה — מחכים
            if how == 'MISS':
                stats['scan_requests'] += 1
            time.sleep(max(0, gap - (time.time() - t0)))
        time.sleep(max(0, window * 60 - (time.time() - start)))


# ---------- השוואה לדאטאבוס ----------

def stride(path, **q):
    req = urllib.request.Request(f'{STRIDE}{path}?{urlencode(q)}', headers={'User-Agent': 'kav-live/1.0'})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)
        except Exception:  # noqa: BLE001
            if attempt == 2:
                raise
            time.sleep(30)


def actual_rides(day):
    """מה נסע בפועל ביום השירות, לפי דאטאבוס: (קו GTFS, יציאה מתוכננת) -> רכב."""
    start = datetime.datetime.fromisoformat(day).replace(tzinfo=IL)
    out = {}
    for h in range(0, 30):   # עד 06:00 של היום שאחרי — נסיעות לילה
        a = (start + datetime.timedelta(hours=h)).astimezone(datetime.timezone.utc)
        b = a + datetime.timedelta(hours=1)
        offset = 0
        while True:
            page = stride('/siri_rides/list', limit=5000, offset=offset,
                          scheduled_start_time_from=a.strftime('%Y-%m-%dT%H:%M:%SZ'),
                          scheduled_start_time_to=b.strftime('%Y-%m-%dT%H:%M:%SZ'))
            for r in page:
                if r.get('vehicle_ref') and r.get('scheduled_start_time') and r.get('siri_route__line_ref'):
                    dep = datetime.datetime.fromisoformat(r['scheduled_start_time']).timestamp()
                    out[(int(r['siri_route__line_ref']), round(dep))] = re.sub(r'\D', '', str(r['vehicle_ref']))
            if len(page) < 5000:
                break
            offset += 5000
    return out


def compare(day):
    """דוח של יום, שני סוגי החלפה:
    - after_last_check: הרכב שנסע בפועל לא היה משובץ בבדיקה האחרונה לפני היציאה;
    - plan_changed: השיבוץ השתנה בין הבדיקות לפני היציאה (והרכב שנסע הוא החדש)."""
    path = os.path.join(DATA_DIR, 'assign', day + '.jsonl')
    if not os.path.exists(path):
        return None
    trips = {}
    with open(path, encoding='utf-8') as f:
        for line in f:
            try:
                x = json.loads(line)
            except ValueError:
                continue
            dep = ts_of(x['dep'])
            if not x.get('route_id') or x['seen'] >= dep:
                continue
            trips.setdefault((int(x['route_id']), round(dep)), []).append(x)
    actual = actual_rides(day)
    rows, counts = [], {'trips_planned': len(trips), 'matched': 0, 'same': 0, 'after_last_check': 0, 'plan_changed': 0}
    for key, obs in trips.items():
        ran = actual.get(key)
        if not ran:
            continue
        counts['matched'] += 1
        obs.sort(key=lambda x: x['seen'])
        first, last = obs[0], obs[-1]
        if ran not in last['plates']:
            kind = 'after_last_check'
        elif ran not in first['plates']:
            kind = 'plan_changed'
        else:
            counts['same'] += 1
            continue
        counts[kind] += 1
        hm = lambda ts: datetime.datetime.fromtimestamp(ts, IL).strftime('%H:%M')  # noqa: E731
        rows.append({
            'date': day, 'kind': 'אחרי הבדיקה האחרונה' if kind == 'after_last_check' else 'השיבוץ השתנה לפני היציאה',
            'agency': last.get('agency'), 'line': last.get('line'), 'route_id': key[0],
            'departure': hm(key[1]),
            'planned': ' '.join(last['plates']),
            'planned_since': hm(first['seen']) if first['plates'] == last['plates'] else hm(last['seen']),
            'last_check': hm(last['seen']),
            'minutes_before_departure': round((key[1] - last['seen']) / 60),
            'earlier_plan': ' '.join(first['plates']) if first['plates'] != last['plates'] else '',
            'ran': ran,
        })
    rows.sort(key=lambda r: (r['agency'] or '', r['line'] or '', r['departure']))
    os.makedirs(os.path.join(DATA_DIR, 'swaps'), exist_ok=True)
    heads = {'date': 'תאריך', 'kind': 'סוג', 'agency': 'חברה', 'line': 'קו', 'route_id': 'מזהה קו', 'departure': 'יציאה מתוכננת',
             'planned': 'רכב משובץ לפני היציאה', 'planned_since': 'משובץ מאז', 'last_check': 'בדיקה אחרונה',
             'minutes_before_departure': 'דקות לפני היציאה', 'earlier_plan': 'שיבוץ קודם', 'ran': 'רכב שנסע בפועל'}
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=list(heads))
    w.writerow(heads)
    w.writerows(rows)
    with open(os.path.join(DATA_DIR, 'swaps', day + '.csv'), 'w', encoding='utf-8-sig') as f:
        f.write(buf.getvalue())
    with open(os.path.join(DATA_DIR, 'swaps', day + '.json'), 'w', encoding='utf-8') as f:
        json.dump(counts, f)
    # יומן של יותר מ-3 ימים נדחס
    for name in os.listdir(os.path.join(DATA_DIR, 'assign')):
        p = os.path.join(DATA_DIR, 'assign', name)
        if name.endswith('.jsonl') and time.time() - os.path.getmtime(p) > 3 * 86400:
            with open(p, 'rb') as src, gzip.open(p + '.gz', 'wb') as dst:
                dst.write(src.read())
            os.remove(p)
    return counts


def nightly():
    """כל לילה ב-05:00 (שעון ישראל): הדוח של אתמול. אז דאטאבוס כבר עיבד את כל נסיעות הלילה."""
    while True:
        now = datetime.datetime.now(IL)
        nxt = now.replace(hour=5, minute=0, second=0, microsecond=0)
        if nxt <= now:
            nxt += datetime.timedelta(days=1)
        time.sleep((nxt - now).total_seconds())
        day = (datetime.datetime.now(IL) - datetime.timedelta(days=1)).strftime('%Y-%m-%d')
        try:
            print('compare', day, compare(day), flush=True)
        except Exception as e:  # noqa: BLE001
            print('compare failed', day, e, flush=True)


class Handler(BaseHTTPRequestHandler):
    server_version = 'kav-live/1.0'

    def cors(self):
        o = self.headers.get('Origin', '')
        if o in ORIGINS or LOCAL_ORIGIN.match(o):
            self.send_header('Access-Control-Allow-Origin', o)
            self.send_header('Vary', 'Origin')

    def reply(self, status, body, extra=None, ctype='application/json; charset=utf-8'):
        self.send_response(status)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.cors()
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.send_header('Access-Control-Allow-Methods', 'GET, OPTIONS')
        self.send_header('Access-Control-Max-Age', '86400')
        self.end_headers()

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == '/health':
            with lock:
                last_min = len(sent)
            body = dict(stats, ok=True, upstream_last_minute=last_min, cached=len(cache), vehicles=len(veh), scan=SCAN,
                        origin_stops=len(origins['stops']),
                        limit_per_minute=PER_MINUTE, cache_seconds=CACHE_SECONDS)
            return self.reply(200, json.dumps(body).encode(), {'Cache-Control': 'no-store'})
        if u.path in ('/swaps', '/swaps/'):
            d = os.path.join(DATA_DIR, 'swaps')
            days = sorted((n[:-5] for n in os.listdir(d) if n.endswith('.json')), reverse=True) if os.path.isdir(d) else []
            out = []
            for day in days:
                with open(os.path.join(d, day + '.json'), encoding='utf-8') as f:
                    out.append(dict(json.load(f), date=day, csv=f'/swaps/{day}.csv'))
            return self.reply(200, json.dumps(out).encode(), {'Cache-Control': 'no-store'})
        sw = re.fullmatch(r'/swaps/(\d{4}-\d\d-\d\d)\.csv', u.path)
        if sw:
            p = os.path.join(DATA_DIR, 'swaps', sw.group(1) + '.csv')
            if not os.path.exists(p):
                return self.reply(404, b'{"error":"not found"}')
            with open(p, 'rb') as f:
                return self.reply(200, f.read(), {'Cache-Control': 'no-store',
                                                  'Content-Disposition': f'inline; filename="swaps-{sw.group(1)}.csv"'},
                                  ctype='text/csv; charset=utf-8')
        v = re.fullmatch(r'/vehicle/(\d{4,9})', u.path)
        if v:
            return self.reply(200, json.dumps(vehicle(v.group(1)), ensure_ascii=False).encode(), {'Cache-Control': 'public, max-age=60'})
        m = re.fullmatch(r'/arrivals/(\d{1,6})', u.path)
        if not m:
            return self.reply(404, b'{"error":"not found"}')
        q = parse_qs(u.query)
        try:
            minutes = int((q.get('minutes') or ['120'])[0])
        except ValueError:
            minutes = 120
        minutes = max(30, min(180, minutes // 30 * 30 or 30))  # 30/60/.../180 — פחות מפתחות שונים במטמון
        status, body, how, age = arrivals(int(m.group(1)), minutes)
        extra = {'X-Cache': how, 'Cache-Control': f'public, max-age={max(0, age)}'}
        if status == 429:
            extra['Retry-After'] = '30'
        self.reply(status, body, extra)

    do_HEAD = do_GET

    def log_message(self, fmt, *args):
        pass  # בלי יומן לכל בקשה


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--compare':
        print(compare(sys.argv[2]))
        sys.exit(0)
    threading.Thread(target=prune, daemon=True).start()
    threading.Thread(target=nightly, daemon=True).start()
    if SCAN:
        threading.Thread(target=scan, daemon=True).start()
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f'kav-live on {HOST}:{PORT}, {PER_MINUTE}/min, cache {CACHE_SECONDS}s, scan {SCAN}', flush=True)
    srv.serve_forever()
