#!/usr/bin/env python3
"""שרת קטן ל"האוטובוס הבא": איזה רכב משובץ לנסיעות שיוצאות מתחנה.

GET /arrivals/<קוד תחנה>?minutes=120  ← נסיעות שמגיעות לתחנה ב-N הדקות הקרובות, עם הרכבים המשובצים
GET /vehicle/<מספר רכב>                ← הנסיעות שהרכב משובץ אליהן, מכל התשובות שהשרת קיבל בשלוש השעות האחרונות
                                         (בלי פנייה לגינזבורג: רק מה שכבר נשאל עליו)
GET /health                            ← מצב השרת

המידע מגיע מ-api.ginzburg.io (שמביא אותו ממשרד התחבורה). בנימין גינזבורג אישר שימוש עד 30 בקשות בדקה
(מייל 13.12.2026), ולכן כאן יש תקרה של 25, ותשובה לכל תחנה נשמרת 5 דקות.
רק ספריות שבאות עם Python — אין מה להתקין.
"""
import datetime
import json
import os
import re
import threading
import time
import urllib.error
import urllib.request
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HOST = os.environ.get('KAV_LIVE_HOST', '127.0.0.1')
PORT = int(os.environ.get('KAV_LIVE_PORT', '8787'))
UPSTREAM = os.environ.get(
    'KAV_LIVE_UPSTREAM',
    'https://api.ginzburg.io/il_transport/siri/get_routes_for_stop/{code}?monitoring_interval={minutes}')
CACHE_SECONDS = int(os.environ.get('KAV_LIVE_CACHE_SECONDS', '300'))
PER_MINUTE = int(os.environ.get('KAV_LIVE_PER_MINUTE', '25'))
ORIGINS = {'https://kavbochan.app', 'https://www.kavbochan.app'}
LOCAL_ORIGIN = re.compile(r'^http://(localhost|127\.0\.0\.1)(:\d+)?$')

cache = {}            # (code, minutes) -> (time, status, body)
key_locks = {}        # בקשה אחת לגינזבורג לכל תחנה, גם כשכמה אנשים שואלים בבת אחת
sent = deque()        # זמני הבקשות לגינזבורג בדקה האחרונה
lock = threading.Lock()
veh = {}             # מספר רכב -> {(חברה, נסיעה, יציאה): (מתי נראה, נסיעה)}
VEH_SECONDS = 3 * 3600
stats = {'upstream': 0, 'cache_hits': 0, 'limited': 0, 'errors': 0, 'started': time.time()}


def take_slot():
    """True אם מותר לשלוח עוד בקשה לגינזבורג בדקה הזו."""
    now = time.time()
    with lock:
        while sent and now - sent[0] > 60:
            sent.popleft()
        if len(sent) >= PER_MINUTE:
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


def arrivals(code, minutes):
    key = (code, minutes)
    with lock:
        kl = key_locks.setdefault(key, threading.Lock())
    with kl:
        hit = cache.get(key)
        if hit and time.time() - hit[0] < CACHE_SECONDS:
            stats['cache_hits'] += 1
            return hit[1], hit[2], 'HIT', int(CACHE_SECONDS - (time.time() - hit[0]))
        if not take_slot():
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
    with lock:
        for t in trips:
            k = (t.get('agency_id'), t.get('journey'), t.get('departure'))
            for p in t.get('vehicles') or []:
                veh.setdefault(re.sub(r'\D', '', str(p)), {})[k] = (now, t)


def vehicle(plate):
    now = time.time()
    def ts_of(x):   # "2026-12-14T14:50:00+02:00"
        try:
            return datetime.datetime.fromisoformat(str(x)).timestamp()
        except ValueError:
            return 0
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


class Handler(BaseHTTPRequestHandler):
    server_version = 'kav-live/1.0'

    def cors(self):
        o = self.headers.get('Origin', '')
        if o in ORIGINS or LOCAL_ORIGIN.match(o):
            self.send_header('Access-Control-Allow-Origin', o)
            self.send_header('Vary', 'Origin')

    def reply(self, status, body, extra=None):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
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
            body = dict(stats, ok=True, upstream_last_minute=last_min, cached=len(cache), vehicles=len(veh),
                        limit_per_minute=PER_MINUTE, cache_seconds=CACHE_SECONDS)
            return self.reply(200, json.dumps(body).encode(), {'Cache-Control': 'no-store'})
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
    threading.Thread(target=prune, daemon=True).start()
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f'kav-live on {HOST}:{PORT}, {PER_MINUTE}/min, cache {CACHE_SECONDS}s', flush=True)
    srv.serve_forever()
