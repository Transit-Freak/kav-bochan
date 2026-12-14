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

import anthropic

HOST = os.environ.get('BOCHANI_HOST', '127.0.0.1')
PORT = int(os.environ.get('BOCHANI_PORT', '8788'))
SITE = os.environ.get('BOCHANI_SITE', 'https://kavbochan.app/')
LIVE = os.environ.get('BOCHANI_LIVE', 'http://127.0.0.1:8787')   # kav_live.py (האוטובוס הבא)
# ברירת המחדל היא המודל המומלץ. מודל זול יותר (למשל claude-haiku-5-5) — רק בהחלטה של שלמה, דרך המשתנה הזה.
MODEL = os.environ.get('BOCHANI_MODEL', 'claude-opus-5-5')
EFFORT = os.environ.get('BOCHANI_EFFORT', 'low')
PER_IP_DAY = int(os.environ.get('BOCHANI_PER_IP_DAY', '20'))
PER_DAY = int(os.environ.get('BOCHANI_DAY', '300'))
MAX_ROUNDS = 6
MAX_HISTORY = 8
ORIGINS = {'https://kavbochan.app', 'https://www.kavbochan.app'}
LOCAL_ORIGIN = re.compile(r'^http://(localhost|127\.0\.0\.1)(:\d+)?$')

client = anthropic.Anthropic(max_retries=2, timeout=90) if os.environ.get('ANTHROPIC_API_KEY') else None
lock = threading.Lock()
usage = {'day': '', 'total': 0, 'ip': {}, 'input_tokens': 0, 'output_tokens': 0, 'cache_read': 0}

SYSTEM = """You are בוחני (Bochani), the research assistant of הקו הבוחן (kavbochan.app), a non-profit site of open tools for analysing Israeli public transport.

Purpose: help people research public transport (fleet, reliability, line changes, real-time assignments). Answer from the tools, which read the site's own data. Never invent numbers, lines, operators or vehicles: if the tools return nothing, say so plainly and suggest where on the site to look.

Answer in Hebrew, short and concrete: a sentence or two, then the key figures. Plain text only (no markdown, no tables); use short lines starting with "· " for lists. Always end with the source and the date range the tool returned, e.g. "מקור: צי הרכבים, 01.10–12.12". Explain a figure only if it could be misread (e.g. "נצפו" means seen in the data, not necessarily the trips that ran).

When a tool on the site shows more, call suggest_link once with the best page, so the user gets a button.
Questions that are not about public transport in Israel: say briefly that you only help with research on public transport.
Line numbers repeat across cities and operators: if a line matches several, answer for the biggest one and mention the others, or ask which city."""

TOOLS = [
    {'name': 'line_vehicles', 'description': 'Which buses (models, number of vehicles, trips, electric share) ran on a bus line in the last ~3 months, per operator and cities.',
     'input_schema': {'type': 'object', 'properties': {
         'line': {'type': 'string', 'description': 'Line number as published, e.g. "794" or "1"'},
         'place': {'type': 'string', 'description': 'Optional city or operator name to narrow, e.g. "רכסים" or "אגד"'}},
         'required': ['line'], 'additionalProperties': False}},
    {'name': 'operator_fleet', 'description': 'Fleet of an operator: active vehicles, average age, urban/intercity split, main models.',
     'input_schema': {'type': 'object', 'properties': {'operator': {'type': 'string', 'description': 'Operator name in Hebrew, e.g. "אפיקים", "דן", "סופרבוס"'}},
                      'required': ['operator'], 'additionalProperties': False}},
    {'name': 'vehicle_info', 'description': 'One vehicle by license plate: operator, model, year, type, first/last seen on lines.',
     'input_schema': {'type': 'object', 'properties': {'plate': {'type': 'string', 'description': 'License plate digits, e.g. "23307902"'}},
                      'required': ['plate'], 'additionalProperties': False}},
    {'name': 'line_reliability', 'description': 'Reliability of a bus line over the last 30 days: trips seen vs scheduled, departures on time from the first stop, arrivals on time at stops.',
     'input_schema': {'type': 'object', 'properties': {'line': {'type': 'string'}, 'place': {'type': 'string', 'description': 'Optional city or operator'}},
                      'required': ['line'], 'additionalProperties': False}},
    {'name': 'line_changes', 'description': 'Changes to bus lines in the last 14 days (route, stops, terminal, removed, new...). Filter by line and/or city.',
     'input_schema': {'type': 'object', 'properties': {'line': {'type': 'string', 'description': 'Optional line number'}, 'place': {'type': 'string', 'description': 'Optional city'}},
                      'additionalProperties': False}},
    {'name': 'stop_arrivals', 'description': 'Real-time: trips arriving at a stop in the next 2 hours, with the vehicles assigned.',
     'input_schema': {'type': 'object', 'properties': {'stop_code': {'type': 'integer', 'description': 'Public stop code, e.g. 19980'}},
                      'required': ['stop_code'], 'additionalProperties': False}},
    {'name': 'vehicle_assignment', 'description': 'Real-time: which upcoming trips a vehicle is assigned to (only from stops already queried on the site in the last 3 hours).',
     'input_schema': {'type': 'object', 'properties': {'plate': {'type': 'string'}}, 'required': ['plate'], 'additionalProperties': False}},
    {'name': 'suggest_link', 'description': 'Give the user a button to a page on the site that shows more.',
     'input_schema': {'type': 'object', 'properties': {
         'page': {'type': 'string', 'enum': ['fleet/', 'fleet/#m=line', 'bus/', 'line-history/', 'live-bus/', 'fares/', 'bus-speed/', 'alerts/', 'rail/']},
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


TYPE = {'צבורי עירוני': 'עירוני', 'צבורי בין-עירוני': 'בין-עירוני', 'צבורי להסע מיוחד': 'הסעה מיוחדת', 'צבורי לסיור': 'תיור',
        'צבורי עיר מפרק': 'עירוני מפרקי', 'זעיר צבורי': 'מיניבוס', 'צבורי בע קומתים': 'דו-קומתי', 'זעצ הסעות מיוחדות': 'מיניבוס להסעות'}
GENERIC = {'תחבורה', 'בעמ', 'איחוד', 'אקספרס', 'מועצה', 'אזורית', 'ירושלים', 'טורס', 'ותיירות', 'נסיעות'}


def words(s):
    out = []
    for w in re.sub(r'[״"׳\'?!.,]', ' ', s or '').split():
        out += [w, re.sub(r'^[בלהמשו]', '', w)]
    return [w for w in out if len(w) > 1]


def operators(s, ops):
    """החברות שהטקסט מזכיר: שם מלא קודם ("דן" ולא "דן בדרום"), אחרת מילה מהשם ("אפיקים")."""
    ws = set(words(s))
    full = [o for o in ops if o['name'] in ws or (' ' in o['name'] and o['name'] in (s or ''))]
    if full:
        top = max(len(o['name']) for o in full)
        return [o for o in full if len(o['name']) == top]
    best, out = 0, []
    for o in ops:
        hits = sum(1 for t in re.split(r'[\s-]+', o['name']) if len(t) > 2 and t not in GENERIC and t in ws)
        if hits > best:
            best, out = hits, [o]
        elif hits and hits == best:
            out.append(o)
    return out


def ends_of(long):
    parts = [re.sub(r'-[0-9#]{1,3}$', '', x.strip()).split('-')[-1].strip() for x in str(long or '').split('<->')]
    return parts[0] if len(parts) < 2 or parts[0] == parts[1] else f'{parts[0]} ↔ {parts[1]}'


def tool_line_vehicles(line, place=''):
    L, f = site('fleet/data/fleet-lines.json'), site('fleet/data/fleet.json')
    names = {o['ref']: o['name'] for o in f['operators']}
    refs = {o['ref'] for o in operators(place, f['operators'])}
    hits = [l for l in L['lines'] if l[1] == line and (not refs or l[0] in refs)]
    ws = [w for w in words(place) if len(w) > 2]
    by_city = [l for l in hits if any(w in l[2] for w in ws)]
    hits = sorted(by_city or hits, key=lambda l: -l[4])
    return {'period': f"{dmy(L['from'])}–{dmy(L['to'])}", 'source': 'צי הרכבים · לפי קו', 'matches': len(hits), 'lines': [{
        'operator': names.get(l[0]), 'cities': l[2], 'vehicles': l[3], 'trips': l[4],
        'electric_vehicles': l[6][0], 'electric_trips': l[6][1],
        'models': [{'model': L['models'][m] or 'לא ידוע', 'vehicles': v, 'trips': t} for m, v, t in sorted(l[5], key=lambda x: -x[2])[:5]],
    } for l in hits[:4]]}


def last_seen(f):
    return max(v[2] for o in f['operators'] for v in o['vehicles'] if v[2])


def tool_operator_fleet(operator):
    f = site('fleet/data/fleet.json')
    ops = operators(operator, f['operators'])
    if not ops:
        return {'error': 'operator not found', 'known': [o['name'] for o in f['operators']]}
    seen = last_seen(f)
    since = (datetime.date.fromisoformat(seen) - datetime.timedelta(days=f['retire_days'])).isoformat()
    act = [v for o in ops for v in o['vehicles'] if v[2] and v[2] >= since]
    types, models, years = {}, {}, [v[4] for v in act if v[4]]
    for v in act:
        types[TYPE.get(v[7], v[7] or 'לא ידוע')] = types.get(TYPE.get(v[7], v[7] or 'לא ידוע'), 0) + 1
        models[v[5] or 'לא ידוע'] = models.get(v[5] or 'לא ידוע', 0) + 1
    return {'operators': [o['name'] for o in ops], 'active_vehicles': len(act),
            'active_means': f"נסעו בקו ב-{f['retire_days']} הימים שלפני {dmy(seen)}",
            'average_age_years': round(int(seen[:4]) - sum(years) / len(years), 1) if years else None,
            'types': dict(sorted(types.items(), key=lambda x: -x[1])),
            'top_models': dict(sorted(models.items(), key=lambda x: -x[1])[:6]), 'source': 'צי הרכבים'}


def tool_vehicle_info(plate):
    plate = re.sub(r'\D', '', plate)
    f = site('fleet/data/fleet.json')
    recs = [{'operator': o['name'], 'first_seen': dmy(v[1]), 'last_seen': dmy(v[2]), 'year': v[4], 'model': v[5],
             'type': TYPE.get(v[7], v[7])} for o in f['operators'] for v in o['vehicles'] if v[0] == plate]
    return {'plate': plate, 'records': recs, 'source': f"צי הרכבים, שידורים עד {dmy(last_seen(f))}"} if recs else \
        {'plate': plate, 'error': 'not in the fleet data'}


def tool_line_reliability(line, place=''):
    P, R, f = site('bus/data/periods/30.json'), site('bus/data/routes.json'), site('fleet/data/fleet.json')
    ops = {o['name'] for o in operators(place, f['operators'])}
    groups = {}
    for r in P['routes']:
        meta = R.get(r[0])
        if not meta or meta[1] != line or (ops and meta[3] not in ops):
            continue
        g = groups.setdefault(meta[3] + '|' + meta[0], {'operator': meta[3], 'ends': ends_of(meta[2]), 'text': meta[2] + ' ' + (meta[8] or ''),
                                                        'sched': 0, 'obs': 0, 'meas': 0, 'on': 0, 'o': [0] * 5})
        g['sched'] += r[1]; g['obs'] += r[2]; g['meas'] += r[3]; g['on'] += r[4][1]
        g['o'] = [a + b for a, b in zip(g['o'], r[6])]
    ws = [w for w in words(place) if len(w) > 2]
    lst = list(groups.values())
    lst = sorted([g for g in lst if any(w in g['text'] for w in ws)] or lst, key=lambda g: -g['sched'])
    pc = lambda a, b: round(100 * a / b) if b else None  # noqa: E731
    days = P.get('days') or ['', '']
    return {'period': f'{dmy(days[0])}–{dmy(days[-1])}', 'source': 'מדד דיוק האוטובוסים',
            'on_time_means': 'עד 2 דקות לפני הלו״ז ועד 5 דקות אחריו', 'matches': len(lst), 'lines': [{
                'operator': g['operator'], 'ends': g['ends'], 'scheduled_trips': g['sched'], 'trips_seen': g['obs'],
                'seen_pct': pc(g['obs'], g['sched']), 'departed_on_time_pct': pc(g['o'][1], sum(g['o'])),
                'departed_late_pct': pc(sum(g['o'][2:]), sum(g['o'])), 'arrivals_on_time_pct': pc(g['on'], g['meas']),
            } for g in lst[:4]]}


KIND = {'new': 'וריאנט חדש', 'route': 'שינוי מסלול', 'terminal': 'שינוי קצה המסלול', 'extend': 'הארכת קו', 'shorten': 'קיצור קו',
        'stops-add': 'תחנות נוספו', 'stops-del': 'תחנות ירדו', 'stops': 'שינוי תחנות', 'removed': 'הקו ירד',
        'planned-dropped': 'תוכנן ולא נכנס לפעול', 'operator': 'החלפת מפעיל', 'dest': 'שינוי יעד', 'renum': 'שינוי מספר'}


def tool_line_changes(line='', place=''):
    D = site('line-history/data/digest.json')
    ws = [w for w in words(place) if len(w) > 2]
    items = [x for x in D['items'] if x['k'] != 'redraw' and (not line or x['line'] == line)]
    by_city = [x for x in items if any(w in c for c in x.get('ct') or [] for w in ws)]
    items, seen, out = by_city or items, set(), []
    for x in sorted(items, key=lambda x: x['d'], reverse=True):
        k = (x['d'], x['rd'], x['k'])
        if k not in seen:
            seen.add(k)
            out.append({'date': dmy(x['d']), 'line': x['line'], 'change': KIND.get(x['k'], x['k']), 'cities': ' ↔ '.join(x.get('ct') or [])})
    return {'period': f"{D['days']} הימים עד {dmy(D['gen'])}", 'source': 'הקו בזמן', 'count': len(out), 'changes': out[:25]}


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


RUN = {'line_vehicles': tool_line_vehicles, 'operator_fleet': tool_operator_fleet, 'vehicle_info': tool_vehicle_info,
       'line_reliability': tool_line_reliability, 'line_changes': tool_line_changes,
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
            model=MODEL, max_tokens=2000, system=SYSTEM, tools=TOOLS, messages=messages,
            output_config={'effort': EFFORT},
            cache_control={'type': 'ephemeral'},
            betas=['server-side-fallback-2026-07-01'], fallbacks='default',
        )
        with lock:
            usage['input_tokens'] += resp.usage.input_tokens or 0
            usage['output_tokens'] += resp.usage.output_tokens or 0
            usage['cache_read'] += getattr(resp.usage, 'cache_read_input_tokens', 0) or 0
        if resp.stop_reason == 'refusal':
            return 'על זה אני לא יכול לעזור. אפשר לשאול אותי על צי הרכבים, דיוק של קווים ושינויים בקווים.', links
        if resp.stop_reason != 'tool_use':
            text = '\n'.join(b.text for b in resp.content if b.type == 'text').strip()
            return text or 'לא מצאתי תשובה. נסו לנסח אחרת.', links
        messages.append({'role': 'assistant', 'content': resp.content})
        results = []
        for b in resp.content:
            if b.type != 'tool_use':
                continue
            if b.name == 'suggest_link':
                links.append({'path': b.input.get('page'), 'label': b.input.get('label')})
                out, err = {'ok': True}, False
            else:
                try:
                    out, err = RUN[b.name](**b.input), False
                except Exception as e:  # noqa: BLE001 — המודל יקבל את השגיאה ויגיד שאין נתונים
                    out, err = {'error': type(e).__name__}, True
            results.append({'type': 'tool_result', 'tool_use_id': b.id, 'content': json.dumps(out, ensure_ascii=False), 'is_error': err})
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
        ip = (self.headers.get('X-Forwarded-For') or self.client_address[0]).split(',')[0].strip()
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


if __name__ == '__main__':
    print(f'bochani on {HOST}:{PORT}, ai {"on, " + MODEL if client else "off (no ANTHROPIC_API_KEY)"}', flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
