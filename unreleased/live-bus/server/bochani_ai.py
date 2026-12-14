#!/usr/bin/env python3
"""בוחני עם AI: שרת קטן שעונה על שאלות מחקר על התחבורה הציבורית מתוך המאגרים של הקו הבוחן.

POST /ask      {"messages": [{"role": "user"|"assistant", "content": "..."}]}
               ← {"answer": "...", "links": [{"label": "...", "path": "fleet/#m=line"}]}
GET  /health   ← מצב: האם ה-AI פעיל, כמה שאלות היום

כבוי עד שיש מפתח: בלי ANTHROPIC_API_KEY כל שאלה מקבלת 503 {"error": "ai_off"},
והצ'אט באתר ממשיך לעבוד עם התשובות הקבועות שלו (בלי AI).

המפתח נשמר רק בשרת, בקובץ /etc/kav-live/bochani.env (הרשאות 600), אף פעם לא בקוד ולא בצ'אט.
מגבלות: BOCHANI_PER_IP_DAY שאלות ביום לכל כתובת, BOCHANI_DAY שאלות ביום לכולם,
ועד MAX_ROUNDS סבבי כלים לשאלה. מעל זה: תקרת הוצאה חודשית בחשבון ב-Claude Console.

הנתונים: build_db.py בונה כל לילה מסד SQLite אחד מכל הכלים באתר (BOCHANI_DB), ובוחני כותב עליו
שאילתות לקריאה בלבד. בקשות לדברים שאין באתר נרשמות ב-BOCHANI_REQUESTS (בלי פרטים אישיים ובלי כתובת IP).

התקנה: python3 -m venv /opt/kav-live/venv && /opt/kav-live/venv/bin/pip install anthropic
"""
import datetime
import json
import os
import re
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import sqlite3
import sys

import anthropic

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))   # build_db.py שבאותה תיקייה (גם תחת python -I)
import build_db  # noqa: E402

HOST = os.environ.get('BOCHANI_HOST', '127.0.0.1')
PORT = int(os.environ.get('BOCHANI_PORT', '8788'))
SITE = os.environ.get('BOCHANI_SITE', 'https://kavbochan.app/')
LIVE = os.environ.get('BOCHANI_LIVE', 'http://127.0.0.1:8787')   # kav_live.py (האוטובוס הבא)
# ברירת המחדל היא המודל המומלץ. מודל זול יותר (למשל claude-haiku-5-5) — רק בהחלטה של שלמה, דרך המשתנה הזה.
MODEL = os.environ.get('BOCHANI_MODEL', 'claude-opus-5-5')
EFFORT = os.environ.get('BOCHANI_EFFORT', 'low')
PER_IP_DAY = int(os.environ.get('BOCHANI_PER_IP_DAY', '20'))
PER_DAY = int(os.environ.get('BOCHANI_DAY', '300'))
MAX_ROUNDS = 10
DB = os.environ.get('BOCHANI_DB', '/var/lib/kav-live/bochani.db')
REQUESTS = os.environ.get('BOCHANI_REQUESTS', '/var/lib/kav-live/requests.jsonl')
SQL_ROWS = 200
SQL_SECONDS = 5
MAX_HISTORY = 8
ORIGINS = {'https://kavbochan.app', 'https://www.kavbochan.app'}
LOCAL_ORIGIN = re.compile(r'^http://(localhost|127\.0\.0\.1)(:\d+)?$')

client = anthropic.Anthropic(max_retries=2, timeout=90) if os.environ.get('ANTHROPIC_API_KEY') else None
lock = threading.Lock()
usage = {'day': '', 'total': 0, 'ip': {}, 'input_tokens': 0, 'output_tokens': 0, 'cache_read': 0}

SYSTEM_TEXT = """You are בוחני (Bochani), the research assistant of הקו הבוחן (kavbochan.app), a non-profit site of open tools for analysing Israeli public transport.

Your job: answer research questions about public transport in Israel from the site's data. All the data of all the site's tools is in one SQLite database (schema below), which you query with the `sql` tool. You can and should create NEW information from it: rankings, comparisons between operators or cities, shares, trends over time, joins between tools (e.g. fleet age vs reliability, ridership vs line changes). Most good questions are answered by something the site does not show directly; that is exactly what you are for.

How to work:
· Plan the query, run it, look at the result, refine. Several queries per question is normal.
· Names vary: match with LIKE '%...%', try without a leading ה/ב/ל, check spelling against the data (SELECT DISTINCT ... LIKE). Line numbers repeat across cities and operators: filter by city/operator, or show the main matches.
· An empty result is not an answer yet: check the name, the table and the period first. Say "אין נתונים" only after that.
· Never invent numbers, lines, operators or vehicles. Every figure must come from a query result or a tool.
· Real-time questions (what arrives at a stop now, which vehicle is assigned) use stop_arrivals / vehicle_assignment. The full history of one line since 2003 uses line_history.
· When a page on the site shows more, call suggest_link once.
· When someone asks for something the site does not show as a ready view (even if you could compute it), or something the data cannot answer at all, call record_request once with a short neutral description of the need, so the site's team can consider building it. Never include names, phone numbers, e-mails or other personal details in it.

Answer in Hebrew, short and concrete: one or two sentences with the finding, then the key figures. Plain text only (no markdown, no tables); short lines starting with "· " for lists. Round percentages to whole numbers. Always end with the source and period from the meta table, e.g. "מקור: מדד דיוק האוטובוסים, 14.11–13.12". Explain a figure only if it could be misread (e.g. seen_trips are trips seen in the real-time data, not necessarily all that ran; fleet data is from broadcasts up to the date in meta).
Questions that are not about public transport: say briefly that you only help with research on public transport.

Database schema (SQLite):
""" + build_db.SCHEMA

EXAMPLES = """
Example queries:
-- electric share of active buses per operator
SELECT operator, count(*) n, round(100.0*sum(electric)/count(electric)) pct_ev FROM vehicles
 WHERE last_seen >= date((SELECT max(last_seen) FROM vehicles), '-30 day') GROUP BY operator ORDER BY n DESC;
-- worst lines in a city by on-time departure, last 30 days
SELECT r.line, r.operator, r.origin_city||' ↔ '||r.dest_city ends, sum(x.dep_on_time)*100/sum(x.dep_early+x.dep_on_time+x.dep_late_5_10+x.dep_late_10_20+x.dep_late_20) pct
 FROM route_reliability x JOIN routes r USING(route_id) WHERE x.period='30' AND (r.origin_city='בית שמש' OR r.dest_city='בית שמש')
 GROUP BY r.makat HAVING sum(x.scheduled_trips) > 100 ORDER BY pct LIMIT 10;
-- ridership change of a line between the first and last quarter
SELECT quarter, weekly_riders FROM ridership WHERE makat=(SELECT makat FROM routes WHERE line='1' AND origin_city='נתיבות' LIMIT 1) ORDER BY quarter;
"""


def system_blocks():
    """ההוראות, המבנה ותקופות הנתונים: קבועים בין שאלות, ולכן נשמרים במטמון של ה-API."""
    try:
        with sqlite3.connect(f'file:{DB}?mode=ro', uri=True) as db:
            meta = '\n'.join(' | '.join('' if v is None else str(v) for v in r) for r in db.execute('SELECT * FROM meta ORDER BY dataset'))
    except sqlite3.Error:
        meta = '(database not available right now: say the data is being updated)'
    return SYSTEM_TEXT + EXAMPLES + '\nCurrent meta (dataset | source | from | to | updated | note):\n' + meta


TOOLS = [
    {'name': 'sql', 'description': f'Run one read-only SQLite SELECT (or WITH ... SELECT) on the site database. Returns columns and up to {SQL_ROWS} rows; use GROUP BY / LIMIT to keep results small. Times out after {SQL_SECONDS}s.',
     'input_schema': {'type': 'object', 'properties': {'query': {'type': 'string'}}, 'required': ['query'], 'additionalProperties': False}},
    {'name': 'line_history', 'description': 'Full history of one line variant since 2003 from הקו בזמן: every recorded change with dates (route, stops, frequency, operator...). rd comes from lines_catalog or line_changes, e.g. "11200-1-4".',
     'input_schema': {'type': 'object', 'properties': {'rd': {'type': 'string'}}, 'required': ['rd'], 'additionalProperties': False}},
    {'name': 'stop_arrivals', 'description': 'Real-time: trips arriving at a stop in the next 2 hours, with the vehicles assigned.',
     'input_schema': {'type': 'object', 'properties': {'stop_code': {'type': 'integer', 'description': 'Public stop code, e.g. 19980'}},
                      'required': ['stop_code'], 'additionalProperties': False}},
    {'name': 'vehicle_assignment', 'description': 'Real-time: which upcoming trips a vehicle is assigned to (only from stops already queried on the site in the last 3 hours).',
     'input_schema': {'type': 'object', 'properties': {'plate': {'type': 'string'}}, 'required': ['plate'], 'additionalProperties': False}},
    {'name': 'record_request', 'description': 'Log a need the site does not cover as a ready view, so the team can consider building it. Neutral wording, no personal details.',
     'input_schema': {'type': 'object', 'properties': {
         'request': {'type': 'string', 'description': 'What the person wanted, in one Hebrew sentence'},
         'answered': {'type': 'string', 'enum': ['computed_from_data', 'partly', 'not_possible'], 'description': 'Whether you could answer it from the data'},
         'tools': {'type': 'string', 'description': 'Which tables or site tools it would build on'}},
         'required': ['request', 'answered'], 'additionalProperties': False}},
    {'name': 'suggest_link', 'description': 'Give the user a button to a page on the site that shows more.',
     'input_schema': {'type': 'object', 'properties': {
         'page': {'type': 'string', 'enum': ['fleet/', 'fleet/#m=line', 'bus/', 'line-history/', 'live-bus/', 'fares/', 'bus-speed/', 'alerts/', 'rail/', 'kavpach/']},
         'label': {'type': 'string', 'description': 'Button text in Hebrew, e.g. "לפתוח את לפי קו בצי הרכבים"'}},
         'required': ['page', 'label'], 'additionalProperties': False}},
]

# ---------- נתוני האתר (נטענים מהאתר, ונשמרים שעה בזיכרון) ----------

_data, _data_lock = {}, threading.Lock()


def site(path):
    with _data_lock:
        hit = _data.get(path)
        if hit and time.time() - hit[0] < 3600:
            return hit[1]
    req = urllib.request.Request(SITE + path, headers={'User-Agent': 'bochani/1.0'})
    with urllib.request.urlopen(req, timeout=60) as r:
        val = json.load(r)
    with _data_lock:
        _data[path] = (time.time(), val)
    return val


def dmy(d):
    return f'{d[8:10]}.{d[5:7]}.{d[:4]}' if d else ''


def tool_sql(query):
    q = query.strip().rstrip(';').strip()
    if not re.match(r'(?is)^(select|with)\b', q) or ';' in q:
        return {'error': 'only one SELECT statement'}
    db = sqlite3.connect(f'file:{DB}?mode=ro', uri=True, timeout=5)
    try:
        db.execute('PRAGMA query_only = 1')
        deadline = time.monotonic() + SQL_SECONDS
        db.set_progress_handler(lambda: 1 if time.monotonic() > deadline else 0, 10000)
        cur = db.execute(q)
        rows = cur.fetchmany(SQL_ROWS + 1)
        return {'columns': [c[0] for c in cur.description or []], 'rows': rows[:SQL_ROWS], 'truncated': len(rows) > SQL_ROWS}
    except sqlite3.Error as e:
        return {'error': str(e)[:300]}
    finally:
        db.close()


KIND = {'new': 'וריאנט חדש', 'route': 'שינוי מסלול', 'redraw': 'תיקון שרטוט', 'terminal': 'שינוי קצה המסלול', 'extend': 'הארכת קו',
        'shorten': 'קיצור קו', 'stops-add': 'תחנות נוספו', 'stops-del': 'תחנות ירדו', 'stops': 'שינוי תחנות', 'removed': 'הקו ירד',
        'freq': 'שינוי תדירות', 'snapshot': 'תיעוד', 'baseline': 'תיעוד ראשון'}


def tool_line_history(rd):
    if not re.fullmatch(r'[0-9A-Za-z#-]{1,20}', rd):
        return {'error': 'bad rd'}
    d = site(f'line-history/data/lines/{rd}.json')
    return {'source': 'הקו בזמן', 'rd': rd, 'line': d.get('line'), 'endpoints': d.get('dest'), 'operator': d.get('op'),
            'line_type': d.get('ty'), 'cluster': d.get('clu'),
            'events_total': len(d.get('versions') or []),
            'events': [{'date': v.get('d'), 'kind': KIND.get(v.get('k'), v.get('k')), 'note': (v.get('note') or '')[:200]}
                       for v in (d.get('versions') or [])[-120:]]}


def tool_record_request(request, answered, tools=''):
    row = {'t': time.strftime('%Y-%m-%dT%H:%M'), 'request': request[:300], 'answered': answered, 'tools': (tools or '')[:200]}
    with lock, open(REQUESTS, 'a', encoding='utf-8') as f:
        f.write(json.dumps(row, ensure_ascii=False) + '\n')
    return {'ok': True}


def live(path):
    with urllib.request.urlopen(LIVE + path, timeout=30) as r:
        return json.load(r)


def tool_stop_arrivals(stop_code):
    d = live(f'/arrivals/{int(stop_code)}?minutes=120')
    return {'stop': d.get('stop'), 'source': 'האוטובוס הבא (משרד התחבורה דרך api.ginzburg.io)', 'trips': [
        {k: t.get(k) for k in ('line', 'agency', 'to', 'departure', 'arrival', 'eta_min', 'vehicles')} for t in (d.get('trips') or [])[:20]]}


def tool_vehicle_assignment(plate):
    d = live('/vehicle/' + re.sub(r'\D', '', plate))
    return {'plate': d.get('plate'), 'source': 'האוטובוס הבא', 'note': 'רק מתחנות שמישהו שאל עליהן ב-3 השעות האחרונות',
            'trips': [{k: t.get(k) for k in ('line', 'agency', 'to', 'departure', 'seen_at')} for t in d.get('trips') or []]}


RUN = {'sql': tool_sql, 'line_history': tool_line_history, 'record_request': tool_record_request,
       'stop_arrivals': tool_stop_arrivals, 'vehicle_assignment': tool_vehicle_assignment}


def ask(history):
    """לולאת כלים ידנית: עד MAX_ROUNDS סבבים. בלוקי החשיבה חוזרים למודל כמו שהם."""
    messages = [{'role': m['role'], 'content': str(m['content'])[:2000]} for m in history[-MAX_HISTORY:]
                if m.get('role') in ('user', 'assistant') and m.get('content')]
    while messages and messages[0]['role'] != 'user':
        messages.pop(0)
    links = []
    for _ in range(MAX_ROUNDS):
        resp = client.beta.messages.create(
            model=MODEL, max_tokens=3000, system=system_blocks(), tools=TOOLS, messages=messages,
            output_config={'effort': EFFORT},
            cache_control={'type': 'ephemeral'},
            betas=['server-side-fallback-2026-07-01'], fallbacks='default',
        )
        with lock:
            usage['input_tokens'] += resp.usage.input_tokens or 0
            usage['output_tokens'] += resp.usage.output_tokens or 0
            usage['cache_read'] += getattr(resp.usage, 'cache_read_input_tokens', 0) or 0
        if resp.stop_reason == 'refusal':
            return 'על זה אני לא יכול לעזור. אפשר לשאול אותי על התחבורה הציבורית: צי רכבים, דיוק, שינויים בקווים, נוסעים ורכבת.', links
        if resp.stop_reason != 'tool_use':
            text = '\n'.join(b.text for b in resp.content if b.type == 'text').strip()
            return text or 'לא מצאתי תשובה. נסו לנסח אחרת.', links
        messages.append({'role': 'assistant', 'content': resp.content})
        results = []
        for b in resp.content:
            if b.type != 'tool_use':
                continue
            if b.name == 'suggest_link':
                if len(links) < 2:
                    links.append({'path': b.input.get('page'), 'label': b.input.get('label')})
                out, err = {'ok': True}, False
            else:
                try:
                    out, err = RUN[b.name](**b.input), False
                except Exception as e:  # noqa: BLE001 — המודל יקבל את השגיאה ויגיד שאין נתונים
                    out, err = {'error': type(e).__name__}, True
            results.append({'type': 'tool_result', 'tool_use_id': b.id, 'content': json.dumps(out, ensure_ascii=False, default=str)[:20000], 'is_error': err})
        messages.append({'role': 'user', 'content': results})
    return 'השאלה דרשה יותר מדי חיפושים. נסו לשאול משהו ממוקד יותר.', links


def allowed(ip):
    today = time.strftime('%Y-%m-%d')
    with lock:
        if usage['day'] != today:
            usage.update(day=today, total=0, ip={})
        if usage['total'] >= PER_DAY or usage['ip'].get(ip, 0) >= PER_IP_DAY:
            return False
        usage['total'] += 1
        usage['ip'][ip] = usage['ip'].get(ip, 0) + 1
        return True


class Handler(BaseHTTPRequestHandler):
    server_version = 'bochani/1.0'

    def cors(self):
        o = self.headers.get('Origin', '')
        if o in ORIGINS or LOCAL_ORIGIN.match(o):
            self.send_header('Access-Control-Allow-Origin', o)
            self.send_header('Vary', 'Origin')

    def reply(self, status, obj):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.cors()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.send_header('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Access-Control-Max-Age', '86400')
        self.end_headers()

    def do_GET(self):
        if self.path.rstrip('/') in ('/ask/health', '/health'):
            with lock:
                return self.reply(200, {'ai': client is not None, 'model': MODEL if client else None, 'today': usage['total'],
                                        'per_day': PER_DAY, 'per_ip_day': PER_IP_DAY, 'tokens': {k: usage[k] for k in ('input_tokens', 'output_tokens', 'cache_read')}})
        self.reply(404, {'error': 'not found'})

    def do_POST(self):
        if self.path.rstrip('/') != '/ask':
            return self.reply(404, {'error': 'not found'})
        if client is None:
            return self.reply(503, {'error': 'ai_off'})
        try:
            n = int(self.headers.get('Content-Length') or 0)
            body = json.loads(self.rfile.read(min(n, 32000)) or b'{}')
            history = body.get('messages') or []
            assert isinstance(history, list) and history
        except Exception:  # noqa: BLE001
            return self.reply(400, {'error': 'bad request'})
        ip = (self.headers.get('X-Forwarded-For') or self.client_address[0]).split(',')[-1].strip()   # Caddy מוסיף את הכתובת האמיתית בסוף
        if not allowed(ip):
            return self.reply(429, {'error': 'limit', 'answer': 'הגעתם למספר השאלות להיום. אפשר להמשיך מחר, או לחפש ישירות בכלים.'})
        try:
            answer, links = ask(history)
        except anthropic.APIError as e:
            print('api error', type(e).__name__, getattr(e, 'status_code', ''), flush=True)
            return self.reply(502, {'error': 'upstream'})
        self.reply(200, {'answer': answer, 'links': links[:2]})

    def log_message(self, fmt, *args):
        pass


def rebuild_loop():
    """בונה את המסד בהפעלה אם הוא חסר או ישן מ-20 שעות, ואחר כך כל לילה ב-04:30 (שעון ישראל)."""
    force = False
    while True:
        try:
            if force or not os.path.exists(DB) or time.time() - os.path.getmtime(DB) > 20 * 3600:
                print('db built', build_db.build(DB), flush=True)
        except Exception as e:  # noqa: BLE001
            print('db build failed', type(e).__name__, e, flush=True)
        now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=2)))
        nxt = now.replace(hour=4, minute=30, second=0, microsecond=0)
        if nxt <= now:
            nxt += datetime.timedelta(days=1)
        time.sleep(max(60, (nxt - now).total_seconds()))
        force = True


if __name__ == '__main__':
    threading.Thread(target=rebuild_loop, daemon=True).start()
    print(f'bochani on {HOST}:{PORT}, ai {"on, " + MODEL if client else "off (no ANTHROPIC_API_KEY)"}', flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
