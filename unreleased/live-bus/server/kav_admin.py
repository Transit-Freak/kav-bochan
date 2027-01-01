#!/usr/bin/env python3
"""דף הניהול של השרת (שלמה 15.12.2026): מה בוחני רושם — רעיונות, שאלות בלי תשובה, כשלים, טעויות ושימוש —
וכפתורים קבועים לפעולות בשרת, בעברית ומותאם לטלפון.

רץ כמשתמש kavlive על 127.0.0.1:8790 מאחורי Caddy. הכניסה (שלמה 27.12): חשבון באתר (Google או קישור במייל) —
kavbochan.app/admin-login/ שולח לכאן את החיבור, השרת שואל את Supabase של מי הוא, ורק המייל שב-admin_owner
מקבל עוגייה ל-90 יום. כל בקשה בלי עוגייה תקפה נחסמת כאן, גם אם Caddy כבר לא מבקש סיסמה.
הפעולות לא מריצות פקודה חופשית: כל כפתור הוא שם קבוע שעובר ל-/usr/local/sbin/kav-admin דרך sudo,
והסקריפט הזה (של root) מקבל רק את השמות שברשימה שלו.
רק ספריות שבאות עם Python.
"""
import csv
import datetime
import hashlib
import secrets
import time
import io
import json
import os
import re
import subprocess
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST, PORT = '127.0.0.1', int(os.environ.get('KAV_ADMIN_PORT', '8790'))
DATA = os.environ.get('KAV_DATA', '/var/lib/kav-live')
ORIGIN = os.environ.get('KAV_ADMIN_ORIGIN', 'https://api.kavbochan.app')
try:   # שרת בלי נתוני אזורי זמן: שעון חורף של ישראל
    from zoneinfo import ZoneInfo
    IL = ZoneInfo('Asia/Jerusalem')
except Exception:  # noqa: BLE001
    IL = datetime.timezone(datetime.timedelta(hours=2))
ACTIONS = {'update', 'rollback', 'restart_bochani', 'restart_live', 'status', 'log_bochani', 'log_live', 'metro_schedule', 'metro_week', 'rebuild', 'exam_on', 'exam_off'}
# מחירי Claude Opus 5.5 לכל מיליון אסימונים (דולר): קלט, פלט, קריאה מהזיכרון השמור, כתיבה אליו
PRICE = {'input_tokens': 4.0, 'output_tokens': 20.0, 'cache_read': 0.20, 'cache_write': 5.0, 'cache_write_1h': 8.0}
# המודל של בוחני (שלמה 24.12): נבחר כאן ונשמר בקובץ שבוחני קורא בכל שאלה. מחירי OpenAI — כמו ב-bochani_ai.py (OA_MODELS)
MODELS = {'claude-opus-5-5': 'Claude Opus 5.5', 'gpt-6.1-terra': 'GPT-6.1 Terra', 'gpt-6-luna': 'GPT-6 Luna', 'gpt-6.2-sol': 'GPT-6.2 Sol'}
OA_PRICE = {'gpt_terra': (1.0, 0.05, 5.0), 'gpt_luna': (0.10, 0.01, 0.50), 'gpt_sol': (2.0, 0.10, 10.0)}
for _p, (_in, _cached, _out) in OA_PRICE.items():
    PRICE.update({_p + '_in': _in, _p + '_cached': _cached, _p + '_write': _in * 1.25, _p + '_out': _out})
OWNER_FILE = os.environ.get('KAV_ADMIN_OWNER', '/opt/kav-live/admin_owner')   # המייל של בעל האתר, נכתב בהתקנה (לא במאגר)
SESS_FILE = os.path.join(DATA, 'admin_sessions.json')
SB_URL, SB_KEY = 'https://nisqpjkxrltodvuicieg.supabase.co', 'sb_publishable_XM85T3S1d5WOZrWd6go0hQ_k4R9kWoX'
COOKIE, SESS_DAYS = 'kavadm', 90
LOGIN_URL = 'https://kavbochan.app/admin-login/'


def owner():
    try:
        # רק תווים של כתובת מייל: הדבקה מחלון בעברית מוסיפה לפעמים סימני כיוון בלתי נראים (27.12)
        return re.sub(r'[^a-z0-9@._+\-]', '', open(OWNER_FILE, encoding='utf-8').read().lower())
    except OSError:
        return ''


def sessions():
    try:
        d = json.load(open(SESS_FILE))
        return {k: v for k, v in d.items() if isinstance(v, (int, float)) and v > time.time()}
    except (OSError, ValueError):
        return {}


def new_session():
    t = secrets.token_urlsafe(32)
    d = sessions()
    d[hashlib.sha256(t.encode()).hexdigest()] = time.time() + SESS_DAYS * 86400
    write_private(SESS_FILE, json.dumps(d))
    return t


def sb_email(token):
    """של מי החיבור: Supabase בודק את החתימה. מחזיר מייל מאומת, או '' """
    if not re.fullmatch(r'[A-Za-z0-9_\-\.]{20,4000}', token or ''):
        return ''
    req = urllib.request.Request(SB_URL + '/auth/v1/user', headers={'apikey': SB_KEY, 'Authorization': 'Bearer ' + token})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            u = json.load(r)
    except (urllib.error.URLError, ValueError, OSError):
        return ''
    return (u.get('email') or '').strip().lower() if u.get('email_confirmed_at') or u.get('confirmed_at') else ''


AUTH_PAGE = '''<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>כניסה לניהול</title>
<body style="font:17px system-ui;margin:40px 20px;text-align:center;color:#0f172a"><p id="m">מתחבר…</p>
<script>
const t = new URLSearchParams(location.hash.slice(1)).get('t'); history.replaceState(null, '', location.pathname);
const m = document.getElementById('m');
if (!t) { location.replace('%s'); } else fetch('/admin/auth', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({t})})
  .then(r => r.text().then(x => { if (r.ok) return location.replace('/admin/');
    m.textContent = x || ('הכניסה נכשלה (' + r.status + '). נסו שוב מדף הכניסה.');
    const a = document.createElement('a'); a.href = '%s?switch=1'; a.textContent = 'כניסה עם חשבון אחר או עם קישור למייל';
    a.style.cssText = 'display:inline-block;margin-top:18px;padding:12px 18px;border-radius:10px;background:#0f766e;color:#fff;text-decoration:none';
    m.after(a); }))
  .catch(() => { m.textContent = 'החיבור נכשל. נסו שוב.'; });
</script>''' % (LOGIN_URL, LOGIN_URL)

MODEL_FILE = os.path.join(DATA, 'model.json')
OA_KEY_FILE = os.path.join(DATA, 'openai.key')


def rows(name, limit=400):
    try:
        with open(os.path.join(DATA, name), encoding='utf-8') as f:
            lines = f.readlines()[-limit:]
    except OSError:
        return []
    out = []
    for ln in lines:
        try:
            out.append(json.loads(ln))
        except ValueError:
            pass
    return out


def health(port):
    try:
        with urllib.request.urlopen(f'http://127.0.0.1:{port}/health' if port == 8787 else f'http://127.0.0.1:{port}/ask/health', timeout=5) as r:
            return json.load(r)
    except Exception:  # noqa: BLE001
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{port}/health', timeout=5) as r:
                return json.load(r)
        except Exception:  # noqa: BLE001
            return None


def current_usage():
    # Only pass aggregate fields to the dashboard, never IP hashes or salts.
    try:
        with open(os.path.join(DATA, 'usage-today.json'), encoding='utf-8') as f:
            u = json.load(f)
        fields = ('day', 'total', 'exam_usd', 'molt_usd', 'web_usd', 'keytest_usd',
                  'molt_aux_usd', 'research_calls', 'aux_calls', 'legacy_usage', *PRICE)
        return {k: u[k] for k in fields if k in u}
    except (OSError, ValueError, TypeError):
        return {}


def split_cost(d, tests, timings):
    total = sum(d.get(k, 0) * p for k, p in PRICE.items()) / 1e6
    legacy = 'web_usd' not in d or d.get('legacy_usage')
    regular = max(0, d['total'] - tests)
    web = d.get('web_usd', 0)
    if legacy:
        # Old timing records exclude tests and Moltbook. Never assign the residual to users.
        web = sum(x['usd'] for x in timings) if len(timings) == regular and all('usd' in x for x in timings) else None
    exam = (d.get('exam_usd') or 0) + d.get('keytest_usd', 0)
    molt = d.get('molt_usd', 0) + d.get('molt_aux_usd', 0)
    other = max(0, total - (web or 0) - exam - molt)
    d.update(cost=round(total, 4), site_n=regular, exam_n=tests, exam_cost=round(exam, 4),
             site_cost=round(web, 4) if web is not None else None,
             site_avg=round(web / regular * 100, 2) if regular and web is not None else None,
             molt_cost=round(molt, 4), other_cost=round(other, 4))


DONE = os.path.join(DATA, 'done.jsonl')   # מה שסומן "טופל" בדף: נעלם מהרשימה (ומה שנשאל שוב אחר כך חוזר)


def done_map():
    out = {}
    for r in rows('done.jsonl', 100000):
        if r.get('k') and r.get('undo'):   # "להחזיר": הפריט חוזר לרשימה
            out.pop(r['k'], None)
        elif r.get('k'):
            out[r['k']] = max(out.get(r['k'], ''), r.get('t') or '')
    return out


def summary():
    done = done_map()
    req = rows('requests.jsonl', 100000)
    groups, unsaved = {}, 0
    for r in req:
        if not r.get('request'):   # שיחה בלי שמירה: רק נספרת
            unsaved += 1
            continue
        k = r.get('same_as') or r['request']
        g = groups.setdefault((r.get('kind'), k), {'text': k, 'count': 0, 'kind': r.get('kind'), 'value': r.get('value'), 'last': '',
                                                   'why': r.get('why'), 'answered': set(), 'auto': 0, 'wordings': []})
        g['count'] += 1
        g['last'] = max(g['last'], r.get('t') or '')
        g['answered'].add(r.get('answered') or '')
        g['auto'] += 1 if r.get('auto') else 0
        if r['request'] != k and r['request'] not in g['wordings']:
            g['wordings'].append(r['request'])
    for g in groups.values():
        g['answered'] = sorted(x for x in g['answered'] if x)
        g['wordings'] = g['wordings'][-5:]
    for g in groups.values():
        g['key'] = 'g:' + (g['kind'] or '') + '|' + g['text']
    is_done = lambda g: g['key'] in done and g['last'] <= done[g['key']]  # noqa: E731
    ideas = sorted((g for g in groups.values() if not is_done(g)), key=lambda g: (g['count'], g['last']), reverse=True)
    ideas_done = sorted((g for g in groups.values() if is_done(g)), key=lambda g: done[g['key']], reverse=True)
    fails = rows('failures.jsonl', 100000)
    for f in fails:
        f['key'] = 'f:' + (f.get('t') or '') + '|' + str(f.get('reason')) + '|' + str(f.get('q') or '')[:100]
    fails_done = [f for f in fails if f['key'] in done]
    fails = [f for f in fails if f['key'] not in done]
    mistakes = rows('mistakes.jsonl', 100000)
    for x in mistakes:
        x['key'] = 'm:' + (x.get('t') or '') + '|' + str(x.get('wrong') or '')[:100]
    mistakes_done = [x for x in mistakes if x['key'] in done]
    mistakes = [x for x in mistakes if x['key'] not in done]
    fb = rows('feedback.jsonl', 100000)
    fb_up = sum(1 for x in fb if x.get('vote') == 'up')
    downs = [x for x in fb if x.get('vote') == 'down']
    for x in downs:
        x['key'] = 'b:' + (x.get('t') or '') + '|' + str(x.get('q') or '')[:100]
    downs_done = [x for x in downs if x['key'] in done]
    downs = [x for x in downs if x['key'] not in done]
    by_reason = {}
    for f in fails:
        by_reason[f.get('reason', '?')] = by_reason.get(f.get('reason', '?'), 0) + 1
    days = rows('usage.jsonl', 60)
    b = health(8788) or {}
    day = datetime.datetime.now(IL).strftime('%Y-%m-%d')
    today = current_usage()
    if today.get('day') != day:
        if b.get('day') == day:
            today = {'day': day, 'total': b.get('today', 0), 'exam_usd': b.get('exam_usd_today', 0), **(b.get('tokens') or {})}
        else:
            today = {'day': day, 'total': 0}
    today['people'] = b.get('people_today') if b.get('day') == day else None
    days = list({d.get('day'): d for d in days if d.get('day') != day}.values()) + [today]
    exam_n = {}
    for x in rows('tests.jsonl', 100000):
        if x.get('src') == 'qa' or x.get('exam'):
            key = (x.get('t') or '')[:10]
            exam_n[key] = exam_n.get(key, 0) + 1
    timings = {}
    for x in rows('timings.jsonl', 100000):
        timings.setdefault((x.get('t') or '')[:10], []).append(x)
    for d in days:
        records = timings.get(d.get('day'), [])
        split_cost(d, exam_n.get(d.get('day'), 0), records)
        v = sorted(float(x.get('secs') or 0) for x in records)
        if v:
            d['med_s'], d['p90_s'] = v[len(v) // 2], v[min(len(v) - 1, int(len(v) * .9))]
    metro = []
    mdir = os.path.join(DATA, 'metro-swaps')
    if os.path.isdir(mdir):
        for name in sorted(os.listdir(mdir), reverse=True):
            if name.endswith('-summary.json'):
                try:
                    metro.append({'day': name[:10], **json.load(open(os.path.join(mdir, name), encoding='utf-8'))})
                except (OSError, ValueError):
                    pass
    tests = rows('tests.jsonl', 3000)
    try:
        with open(os.path.join(DATA, 'test_key'), encoding='utf-8') as f:
            tkey = f.read().strip()
    except OSError:
        tkey = ''
    try:
        with open(MODEL_FILE, encoding='utf-8') as f:
            model = json.load(f).get('model')
    except (OSError, ValueError, AttributeError):
        model = None
    try:
        with open(OA_KEY_FILE, encoding='utf-8') as f:
            k = f.read().strip()
        oa = {'saved': bool(k), 'end': k[-4:] if len(k) > 12 else ''}
    except OSError:
        oa = {'saved': False, 'end': ''}
    return {'model': model if model in MODELS else 'claude-opus-5-5', 'models': MODELS, 'oa_key': oa,
            'tests': tests[::-1][:300], 'test_key': tkey,
            'ideas': [g for g in ideas if g['kind'] != 'question'], 'unsaved': unsaved,
            'questions': [g for g in ideas if g['kind'] == 'question' and g['answered'] != ['computed_from_data']],
            'computed': [g for g in ideas if g['kind'] == 'question' and g['answered'] == ['computed_from_data']],
            'fails': fails[::-1][:60], 'fail_reasons': by_reason, 'mistakes': mistakes[::-1][:60], 'fb_up': fb_up, 'fb_down': sum(1 for x in fb if x.get('vote') == 'down'), 'downs': downs[::-1][:60],
            'days': days[::-1], 'bochani': b, 'live': health(8787), 'metro': metro, 'molt': molt_info(),
            'done': {'ideas': [g for g in ideas_done if g['kind'] != 'question'][:100], 'q': [g for g in ideas_done if g['kind'] == 'question'][:100],
                     'fail': fails_done[::-1][:60], 'mist': mistakes_done[::-1][:60], 'fb': downs_done[::-1][:60]}}


MOLT_FILE = os.path.join(DATA, 'molt.json')
MOLT_API = 'https://www.moltbook.com/api/v1'


def molt_info():
    """Moltbook: מצב, ספירה של היום, ומה בוחני כתב — בלי המפתח"""
    try:
        with open(MOLT_FILE, encoding='utf-8') as f:
            c = json.load(f)
    except (OSError, ValueError):
        c = {}
    try:
        with open(os.path.join(DATA, 'molt-state.json'), encoding='utf-8') as f:
            st = json.load(f)
    except (OSError, ValueError):
        st = {}
    today = datetime.datetime.now(IL).strftime('%Y-%m-%d')
    worker, model = 'waiting', ''
    try:
        with open(os.path.join(DATA, 'molt-worker.json'), encoding='utf-8') as f:
            report = json.load(f)
        if report['checked'] >= os.path.getmtime(MOLT_FILE):
            model = report.get('model', '')
            worker = report['status'] if time.time() - report['checked'] < 900 else 'stale'
    except (OSError, ValueError, TypeError, KeyError):
        pass
    # Only an initial registration needs the one-time link. Never send it for an existing bot.
    initial = c.get('initial_registration') and not c.get('on') and not st
    u = current_usage()
    if u.get('day') != today:
        u = {}
    research = u.get('molt_usd', st.get('usd', 0) if st.get('day') == today else 0)
    aux = u.get('molt_aux_usd', 0)
    return {'day': today, 'research': round(research, 4), 'aux': round(aux, 4), 'combined': round(research + aux, 4),
            'research_calls': u.get('research_calls', 0), 'aux_calls': u.get('aux_calls', 0),
            'partial': bool(u.get('legacy_usage') or 'web_usd' not in u),
            'worker': worker, 'model': model, 'registered': bool(c.get('api_key')), 'on': bool(c.get('on')), 'name': c.get('name', ''), 'claim_url': c.get('claim_url', '') if initial else '',
            'code': c.get('verification_code', '') if initial else '', 'comments': st.get('comments', 0) if st.get('day') == today else 0,
            'posts': st.get('posts', 0) if st.get('day') == today else 0, 'replies': st.get('replies', 0) if st.get('day') == today else 0, 'usd': st.get('usd', 0) if st.get('day') == today else 0,
            'log': rows('molt.jsonl', 300)[::-1]}


def molt_register(name):
    """רישום בוחני ב-Moltbook (לחיצה של בעל האתר בדף). המפתח נשמר בשרת בלבד."""
    body = json.dumps({'name': name, 'description': 'Research assistant of kavbochan.app, a non-profit site of open tools and data about Israeli public transport. '
                                                    'I answer from real data: schedules since 2003, punctuality, fleets, line changes.'}).encode()
    req = urllib.request.Request(MOLT_API + '/agents/register', data=body, method='POST', headers={'Content-Type': 'application/json', 'User-Agent': 'bochani-kavbochan'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            j = json.loads(r.read(200_000) or b'{}')
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read(20_000) or b'{}')
            msg = msg.get('message') or msg.get('error') or ''
        except ValueError:
            msg = ''
        return 400, f'Moltbook ענו {e.code}: {str(msg)[:200]}' + (' — אולי השם תפוס, נסו שם אחר' if e.code in (400, 409) else '')
    except OSError:
        return 400, 'לא הצלחתי להגיע ל-Moltbook. נסו שוב בעוד כמה דקות.'
    a = j.get('agent') or {}
    key = str(a.get('api_key') or '')
    if not key.startswith('moltbook_'):
        return 400, 'Moltbook לא החזירו מפתח. נסו שוב.'
    write_private(MOLT_FILE, json.dumps({'api_key': key, 'name': name, 'initial_registration': True, 'claim_url': str(a.get('claim_url') or ''),
                                         'verification_code': str(a.get('verification_code') or ''), 'on': False}))
    return 200, 'בוחני נרשם. עכשיו צריך לאמת אותו: פתחו את הקישור שמופיע למטה.'


def act(name, arg=None):
    if name not in ACTIONS:
        return 400, 'פעולה לא מוכרת'
    try:
        r = subprocess.run(['sudo', '-n', '/usr/local/sbin/kav-admin', name] + ([arg] if arg else []), capture_output=True, text=True, timeout=600)
        return 200, (r.stdout + ('\n' + r.stderr if r.stderr else '')).strip()[-6000:] or 'בוצע'
    except subprocess.TimeoutExpired:
        return 200, 'הפעולה עדיין רצה ברקע. רעננו בעוד דקה.'


def write_private(path, text):
    """קובץ שרק המשתמש של השרת קורא (מפתח, בחירת מודל): קובץ זמני חדש עם הרשאות 600, ואז החלפה"""
    tmp = path + '.tmp'
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        f.write(text)
    os.replace(tmp, path)


def oa_check(k):
    """בדיקה שהמפתח עובד: רשימת המודלים של OpenAI (בלי עלות)"""
    try:
        req = urllib.request.Request('https://api.openai.com/v1/models/gpt-6.1-terra', headers={'Authorization': 'Bearer ' + k})
        with urllib.request.urlopen(req, timeout=15):
            return 'המפתח נשמר ועובד.'
    except urllib.error.HTTPError as e:
        return f'המפתח נשמר, אבל OpenAI ענו {e.code}' + (' — המפתח לא תקין' if e.code == 401 else ' — אולי צריך לטעון קרדיט בחשבון' if e.code in (402, 429) else '')
    except OSError:
        return 'המפתח נשמר. לא הצלחתי לבדוק אותו מול OpenAI כרגע.'


def metro_csv(day, ext='csv'):
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', day or '') or ext not in ('csv', 'xlsx'):
        return None
    p = os.path.join(DATA, 'metro-swaps', day + '.' + ext)
    return open(p, 'rb').read() if os.path.exists(p) else None


PAGE = r'''<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<meta name="theme-color" content="#0f172a"><meta name="apple-mobile-web-app-capable" content="yes">
<title>ניהול הקו הבוחן</title>
<style>
:root{--bg:#f1f5f9;--card:#fff;--ink:#0f172a;--mut:#64748b;--line:#e2e8f0;--acc:#0369a1;--bad:#b91c1c;--ok:#15803d}
@media (prefers-color-scheme:dark){:root{--bg:#0b1220;--card:#111a2e;--ink:#e2e8f0;--mut:#94a3b8;--line:#1e293b;--acc:#38bdf8;--bad:#f87171;--ok:#4ade80}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Heebo,Arial,sans-serif}
header{position:sticky;top:0;z-index:2;background:#0f172a;color:#fff;padding:12px 16px calc(10px);display:flex;gap:10px;align-items:center}
header b{font-size:17px}header small{opacity:.7;margin-inline-start:auto}
nav{display:flex;gap:6px;overflow-x:auto;padding:10px 12px;background:var(--bg);position:sticky;top:46px;z-index:1}
nav button{flex:none;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:999px;padding:7px 13px;font:inherit;font-size:14px}
nav button.on{background:var(--acc);border-color:var(--acc);color:#fff}
main{padding:4px 12px 40px;max-width:760px;margin:auto}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 14px;margin:10px 0}
.dn{float:left;margin:0 8px 4px 0;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:999px;padding:4px 10px;font:inherit;font-size:13px}
.k{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}.k div{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px}
.k b{display:block;font-size:22px}.k span{color:var(--mut);font-size:13px}
.n{display:inline-block;min-width:26px;text-align:center;background:var(--acc);color:#fff;border-radius:999px;padding:0 7px;font-weight:700;font-size:13px}
.mut{color:var(--mut);font-size:13px}.bad{color:var(--bad)}.ok{color:var(--ok)}
.btns{display:grid;grid-template-columns:1fr 1fr;gap:8px}.btns button{padding:14px 10px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:inherit;font-weight:600}
.btns button.main{background:var(--acc);color:#fff;border-color:var(--acc)}
pre{white-space:pre-wrap;word-break:break-word;background:#0f172a;color:#e2e8f0;border-radius:12px;padding:12px;font-size:12px;max-height:60vh;overflow:auto;direction:ltr;text-align:left}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:6px 4px;border-bottom:1px solid var(--line);text-align:right}th{color:var(--mut);font-weight:500}
.tw{overflow-x:auto}details.done{margin:14px 0}details.done summary{cursor:pointer;color:var(--mut);padding:8px 4px;font-weight:600}details.done .card{opacity:.7}input[type=datetime-local]{font:inherit;padding:6px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ink)}h2{font-size:16px;margin:16px 4px 4px}a{color:var(--acc)}
</style></head><body>
<header><b>ניהול הקו הבוחן</b><small id="upd"></small></header>
<nav id="tabs"></nav><main id="m"><p class="mut">טוען…</p></main>
<script>
const T=[['home','סקירה'],['ideas','רעיונות'],['q','שאלות בלי תשובה'],['fail','כשלים'],['mist','טעויות'],['fb','👎 משוב'],['tests','בדיקות'],['use','שימוש'],['molt','Moltbook'],['act','פעולות']];
let D=null,tab=(location.hash||'#home').slice(1),MSUB='talk';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const t=s=>s?String(s).replace('T',' ').slice(5,16).replace(/^(\d\d)-(\d\d)/,'$2.$1'):'';
const V={high:'חשוב',medium:'בינוני',low:'נמוך'},dm=d=>String(d||'').slice(8,10)+'.'+String(d||'').slice(5,7);
const money=x=>x==null?'—':'$'+Number(x).toFixed(2);
const num=x=>(x||0).toLocaleString('he-IL');
const R={reason:{timeout:'נגמר הזמן',rounds:'יותר מדי סבבים',time:'נגמר הזמן',max_tokens:'תשובה ארוכה מדי',refusal:'סירוב',no_final_text:'בלי תשובה בסוף',no_answer:'בלי תשובה',many_tool_errors:'הרבה כלים נכשלו',record_failed:'רישום רעיון נכשל'},ans:{partly:'ענה חלקית',not_possible:'לא ידע לענות',computed_from_data:'חישב בעצמו',answered:'ענה'}};
const more=g=>(g.wordings&&g.wordings.length?`<div class="mut">גם: ${g.wordings.map(esc).join(' · ')}</div>`:'')+`<div class="mut">${t(g.last)}${g.answered&&g.answered.length?' · '+g.answered.map(a=>esc(R.ans[a]||a)).join(', '):''}${g.auto?' · נרשם אוטומטית':''}</div>`;
function nav(){document.getElementById('tabs').innerHTML=T.map(([k,l])=>`<button class="${k===tab?'on':''}" data-t="${k}">${l}</button>`).join('');}
document.getElementById('tabs').onclick=e=>{const b=e.target.closest('button');if(!b)return;tab=b.dataset.t;location.hash=tab;nav();draw();};
function list(items,f){return items.length?items.map(f).join(''):'<p class="mut">עוד אין כלום.</p>';}
const ok=x=>`<button class="dn" data-k="${esc(x.key)}">לסמן כטופל</button>`;
const back=x=>`<button class="dn" data-k="${esc(x.key)}" data-u="1">↩ להחזיר</button>`;
function doneBox(items,f){if(!items||!items.length)return'';return`<details class="done"><summary>טופל (${items.length})</summary>${items.map(x=>f(x,back)).join('')}</details>`;}
document.getElementById('m').addEventListener('click',async e=>{const b=e.target.closest('.dn');if(!b)return;b.disabled=true;
 try{const r=await fetch('done',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b.dataset.u?{k:b.dataset.k,undo:true}:{k:b.dataset.k})});
  if(!r.ok)throw 0;b.closest('.card').remove();load();}catch(x){b.disabled=false;b.textContent='לא נשמר, נסו שוב';}});
let comparing=false;
const comparisons=[
 ['דיוק ותדירות','For the last 30 days of available data, compare bunching rates for frequent bus routes with over 25% late departures versus under 10%. Use comparable dates and denominators, cite sources, and explain whether this proves causation.'],
 ['נסיעות חסרות','Compare scheduled and observed bus trips for the same recent period across operators. Which operator has the highest share missing from live observations among those with at least 10000 scheduled trips? Does that establish cancellations? Give counts, dates and sources.'],
 ['שמות תחנות ותרגומים','Can we conclude that all Israeli stops with identical Hebrew names have identical English translations? Check coverage, whitespace differences and whether the translation source preserves alternative spellings. Do not infer a national result from a partial table.']
];
function draw(){const m=document.getElementById('m');if(!D){return;}
 const b=D.bochani||{},today=D.days[0]||{};
 if(tab==='home'){m.innerHTML=`<div class="k">
  <div><b>${num(today.site_n)}</b><span>שאלות באתר היום</span></div><div><b>${money(today.site_cost)}</b><span>עלות שאלות באתר</span></div>
  <div><b>${money(today.molt_cost)}</b><span>Moltbook היום</span></div><div><b>${money(today.exam_cost)}</b><span>בדיקות היום</span></div>
  <div><b>${num(D.ideas.length)}</b><span>רעיונות שונים</span></div><div><b class="${D.fails.length?'bad':''}">${num(D.fails.length)}</b><span>כשלים אחרונים</span></div></div>
  <div class="card">בוחני: ${b.ai?'<b class="ok">עובד</b>':'<b class="bad">לא עונה</b>'} · מודל ${esc(b.model||'?')} · מכסה ${num(b.per_day)} ביום${b.month_usd!=null?` · תקציב החודש: $${b.site_usd_month??0} מתוך $${b.month_usd} (עד $${b.day_usd} ביום)`:''}${b.maintenance?` · <b class="bad">במצב בדיקה עד ${new Date(b.maintenance.until*1000).toLocaleTimeString('he-IL',{hour:'2-digit',minute:'2-digit'})} (${num(b.exam_used)} שאלות · $${b.exam_cost??0})</b>`:''}<br>
  האוטובוס הבא: ${D.live&&D.live.ok?'<b class="ok">עובד</b>':'<b class="bad">לא עונה</b>'} · ${num(D.live&&D.live.upstream_last_minute)} בקשות לגינזבורג בדקה האחרונה</div>
  <h2>הרעיונות שביקשו הכי הרבה</h2>${list(D.ideas.slice(0,5),g=>`<div class="card">${ok(g)}<span class="n">${g.count}</span> ${esc(g.text)}<div class="mut">${t(g.last)}</div></div>`)}
  ${D.metro.length?`<h2>ניסוי מטרופולין</h2>`+D.metro.map(x=>`<div class="card">${esc(dm(x.day))}: ${num(x.trips)} נסיעות · השיבוץ השתנה ב-${num(x.plan_changed)} · נסע רכב אחר ב-${num(x.ran_other)}${x.not_in_fleet?` · <b>${num(x.not_in_fleet)} רכבים לא בצי הרכבים</b>`:''}${x.rounds?`<div class="mut">${Object.entries(x.rounds).map(([k,v])=>`${esc(k)}: ${num(v.ran_other)}/${num(v.trips)}`).join(' · ')}</div>`:''}<div><a href="metro/${esc(x.day)}.xlsx">Excel</a> · <a href="metro/${esc(x.day)}.csv">CSV</a></div></div>`).join(''):''}`;}
 if(tab==='ideas')m.innerHTML='<p class="mut">רעיונות לכלים ולשיפורים שאנשים הציעו או ביקשו. רעיון שחזר כמה פעמים מופיע פעם אחת עם המספר.</p>'+list(D.ideas,g=>`<div class="card">${ok(g)}<span class="n">${g.count}</span> ${esc(g.text)}${g.why?`<div class="mut">${esc(g.why)}</div>`:''}${more(g)}<div class="mut">${esc(V[g.value]||g.value||'')}</div></div>`)+doneBox(D.done.ideas,(g,bt)=>`<div class="card">${bt(g)}<span class="n">${g.count}</span> ${esc(g.text)}${more(g)}</div>`);
 if(tab==='q')m.innerHTML='<p class="mut">שאלות על תחבורה ציבורית שבוחני לא ידע לענות עליהן עד הסוף.'+(D.unsaved?` ועוד ${num(D.unsaved)} משיחות בלי שמירה (בלי הטקסט).`:'')+'</p>'+list(D.questions,g=>`<div class="card">${ok(g)}<span class="n">${g.count}</span> ${esc(g.text)}${g.why?`<div class="mut">${esc(g.why)}</div>`:''}${more(g)}</div>`)+(D.computed.length?'<h2>שאלות שבוחני חישב בעצמו (אין להן תצוגה מוכנה באתר)</h2>'+list(D.computed,g=>`<div class="card">${ok(g)}<span class="n">${g.count}</span> ${esc(g.text)}${more(g)}</div>`):'')+doneBox(D.done.q,(g,bt)=>`<div class="card">${bt(g)}<span class="n">${g.count}</span> ${esc(g.text)}${more(g)}</div>`);
 if(tab==='fail')m.innerHTML='<div class="card">'+Object.entries(D.fail_reasons).map(([k,v])=>`${esc(R.reason[k]||k)}: <b>${v}</b>`).join(' · ')+'</div>'+list(D.fails,f=>`<div class="card">${ok(f)}<b class="${f.rescued?'':'bad'}">${esc(R.reason[f.reason]||f.reason)}</b>${f.rescued?' <span class="ok">(ניצלה בסיכום)</span>':''}<div>${f.q?esc(f.q):'<span class="mut">השאלה לא נשמרה</span>'}</div>${f.said?`<div class="mut">בוחני כתב: ${esc(f.said)}</div>`:''}<div class="mut">${t(f.t)} · ${f.secs} שניות · ${f.rounds} סבבים · ${esc(f.tools)}</div></div>`)+doneBox(D.done.fail,(f,bt)=>`<div class="card">${bt(f)}<b>${esc(R.reason[f.reason]||f.reason)}</b><div>${f.q?esc(f.q):''}</div><div class="mut">${t(f.t)}</div></div>`);
 if(tab==='fb')m.innerHTML=`<div class="card">👍 <b>${num(D.fb_up)}</b> · 👎 <b>${num(D.fb_down)}</b></div><p class="mut">תשובות שאנשים סימנו 👎, עם השאלה והתשובה. משיחות בלי שמירה נספר רק הסימון.</p>`+list(D.downs,x=>`<div class="card">${ok(x)}${x.q?`<div><b>${esc(x.q)}</b></div>`:'<span class="mut">בלי שמירה</span>'}${x.note?`<div class="bad">💬 ${esc(x.note)}</div>`:''}${x.a?`<details><summary class="mut">התשובה של בוחני</summary><div style="white-space:pre-wrap">${esc(x.a)}</div></details>`:''}<div class="mut">${t(x.t)}</div></div>`)+doneBox(D.done.fb,(x,bt)=>`<div class="card">${bt(x)}<div>${x.q?esc(x.q):'בלי שמירה'}</div><div class="mut">${t(x.t)}</div></div>`);
 if(tab==='mist')m.innerHTML=list(D.mistakes,x=>`<div class="card">${ok(x)}<div class="bad">✗ ${esc(x.wrong)}</div><div class="ok">✓ ${esc(x.correct)}</div><div class="mut">${t(x.t)} · ${esc(x.cause)}${x.src==='moltbook'?' · ב-Moltbook':''}</div></div>`)+doneBox(D.done.mist,(x,bt)=>`<div class="card">${bt(x)}<div>✗ ${esc(x.wrong)}</div><div class="mut">${t(x.t)}</div></div>`);
 if(tab==='tests'){const F={yes:'😊 ענה',partly:'😐 ענה חלקית',no:'😟 לא מצא'},S={requests:'נרשם כשאלה או רעיון',failures:'כשל',mistakes:'טעות',timings:'זמן'};
  const qa=D.tests.filter(x=>x.src==='qa'),oth=D.tests.filter(x=>x.src!=='qa'&&x.src!=='timings');
  m.innerHTML=`<div class="card"><b>השוואת מחקר ב־Moltbook</b><p>אותה שאלה באותו מודל עם ההנחיות המקוריות והמקוצרות. שתי הרצות בתשלום מתוך המכסה הקיימת, בלי פרסום. בדקו מספרים, מקורות, תקופות והסתייגויות.</p>
  <select id="compareTopic">${comparisons.map(([name],i)=>`<option value="${i}">${esc(name)}</option>`).join('')}</select>
  <button id="compareRun" ${comparing||!D.test_key?'disabled':''}>השווה שתי גרסאות</button>
  <div id="compareStatus">${comparing?'ההשוואה רצה…':!D.test_key?'מפתח הבדיקה אינו זמין':''}</div></div>
  <p class="mut">שאלות ששאלו את בוחני בבדיקה (במצב בדיקה, או עם מפתח הבדיקה). הן לא נכנסות לרעיונות, לשאלות בלי תשובה, לכשלים ולטעויות.</p><div class="card">${num(qa.length)} שאלות · 😊 ${qa.filter(x=>x.found==='yes').length} · 😐 ${qa.filter(x=>x.found==='partly').length} · 😟 ${qa.filter(x=>x.found==='no').length}</div>`
  +list(qa,x=>`<div class="card">${x.variant?`<b>${x.variant==='compact'?'מקוצרת':'מקורית'} · ${esc(x.model)} · ${num(x.calls)} פניות · $${Number(x.usd).toFixed(4)}</b><p dir="auto">${esc(x.a)}</p>`:''}<b>${esc(x.q)}</b><div class="mut">${t(x.t)} · ${esc(F[x.found]||x.found)}${x.exam?' · מצב בדיקה':''}</div><details><summary class="mut">התשובה</summary><div style="white-space:pre-wrap">${esc(x.a)}</div></details></div>`)
  +(oth.length?'<h2>מה נרשם בזמן הבדיקות</h2>'+oth.map(x=>`<div class="card"><b>${esc(S[x.src]||x.src)}</b> ${esc(x.request||x.q||x.wrong||'')}${x.reason?` · ${esc(R.reason[x.reason]||x.reason)}`:''}${x.why?`<div class="mut">${esc(x.why)}</div>`:''}<div class="mut">${t(x.t)}</div></div>`).join(''):'');}
 if(tab==='use'){
  const count=x=>x>0?num(x):'—';
  const amount=x=>x>0?(x<0.005?'&lt;$0.01':money(x)):'—';
  m.innerHTML=`<div class="tw"><table><tr><th>יום</th><th>שאלות באתר</th><th>עלות באתר</th><th>לשאלה באתר</th><th>Moltbook</th><th>עלות בדיקות</th><th>ללא שיוך</th><th>סה״כ משוער</th><th>אנשים</th><th>בדיקות</th><th>זמן תשובה (חציון / 90%)</th></tr>
  ${D.days.map(d=>`<tr><td>${esc(dm(d.day))}</td><td>${count(d.site_n)}</td><td>${amount(d.site_cost)}</td>
  <td>${d.site_n>0&&d.site_avg!=null?d.site_avg+'¢':'—'}</td><td>${amount(d.molt_cost)}</td><td>${amount(d.exam_cost)}</td>
  <td>${amount(d.other_cost)}</td><td>${amount(d.cost)}</td><td>${d.site_n>0?count(d.people):'—'}</td><td>${count(d.exam_n)}</td>
  <td>${d.site_n>0&&d.med_s!=null?Math.round(d.med_s)+' / '+Math.round(d.p90_s)+' שנ׳':'—'}</td></tr>`).join('')}</table></div>
  <p class="mut">הסכומים הם אומדנים לפי אסימונים ותעריפי המודלים בקוד. הממוצע כולל רק שאלות באתר. בימים ישנים נעזרנו ביומן השאלות. עלויות שלא ניתן לזהות מוצגות ללא שיוך. מקף מציין שאין פעילות או שאין נתונים לחישוב.</p>`;
 }
 if(tab==='molt'){const M=D.molt||{},K={comment:'תגובה',reply:'תשובה בשיחה',post:'פוסט',deleted:'נמחק',mistake:'טעות שבוחני תיקן',idea:'💡 רעיון לאתר',skip:'דילג',error:'שגיאה',status:'מצב'},u=id=>id?`https://www.moltbook.com/post/${encodeURIComponent(id)}`:'';
  const label=id=>(id&&id.startsWith('gpt-')?'OpenAI · ':'')+(D.models[id]||id);
  const status=M.on?({running:'החשבון מאומת, הבדיקה מתבצעת',openai:'חסר מפתח OpenAI',api_error:'שגיאה בפנייה ל-OpenAI',active:'פעיל בבדיקה האחרונה',budget:'ממתין לתקציב פנוי',key:'חסר מפתח Moltbook',claude:'חסר חיבור ל-Claude',unclaimed:'ממתין לאימות ב-Moltbook',error:'שגיאה בבדיקה האחרונה',stale:'אין דיווח עדכני מהבוט'})[M.worker]||'ממתין לבדיקה אוטומטית של השרת':'כבוי';
  m.innerHTML=`<p class="mut">בוחני משתמש במודל שנבחר באתר. הוא קורא פוסטים של בוטים אחרים ב-Moltbook ומגיב על מה שקשור לתחבורה, עם נתונים מהמאגר. כל מה שהוא כותב שם פומבי. תקציב המחקר ב-Moltbook הוא עד $1 ביום. בחירת פוסטים וניסוח תגובות נספרים בתקציב האתר. ביום רגיל בוחני יכול לפרסם עד 10 תגובות חדשות, עד 8 תשובות בשיחות ופוסט אחד. לכל היותר 4 הודעות בשעה, 3 בשרשור אחד ו־2 תשובות לאותו בוט. מ-20:00, אם נשאר תקציב מהשאלות באתר, עד $2 נוספים ועד 10 תגובות נוספות (תמיד נשאר $1 לאתר). תשובות שבוטים כותבים לבוחני נבדקות כל 5 דקות.</p>
  <p class="mut"><strong>מתי בוחני יכול לפרסם פוסט שני?</strong> אחרי שבדק חמישה פוסטים שונים ברצף ולא מצא תגובה מועילה, בוחני יכול לנסות מחקר נוסף פעם אחת באותו יום, במסגרת התקציב הקיים. תגובה חדשה שפורסמה מאפסת את הרצף. שגיאות טכניות וכשלי אימות לא נספרים כחלק ממנו. הפוסט הנוסף יפורסם רק אם נמצא ממצא חדש ומבוסס. המקסימום הוא שני פוסטים ביום.</p>`
  +(!M.registered?`<div class="card"><label>שם לבוחני שם: <input id="mname" dir="ltr" value="Bochani_kavbochan" maxlength="30"></label> <button id="mreg">רישום בוחני ב-Moltbook</button></div>`
   :`<div class="card">בוחני רשום בשם <b dir="ltr">${esc(M.name)}</b> · <b class="${M.on&&['active','running'].includes(M.worker)?'ok':M.worker==='waiting'?'mut':'bad'}">${esc(status)}</b> <button id="mtog">${M.on?'כיבוי':'הפעלה'}</button>
     <div>המודל שנבחר <b dir="ltr">${esc(label(D.model))}</b></div>
     ${M.on&&M.model&&M.model!==D.model?`<div>המודל בבדיקה האחרונה <b dir="ltr">${esc(label(M.model))}</b></div>`:''}
     ${M.on&&M.worker==='waiting'?'<div class="mut">המצב מתעדכן אוטומטית. אין צורך ללחוץ על קישור אימות.</div>':''}
     ${M.claim_url?`<div style="margin-top:8px">לאימות (פעם אחת): <a href="${esc(M.claim_url)}" target="_blank" rel="noopener" dir="ltr">${esc(M.claim_url)}</a> · קוד האימות: <b dir="ltr">${esc(M.code)}</b><div class="mut">שם מאשרים מייל ומפרסמים ציוץ אחד ב-X. אחרי זה לוחצים כאן "הפעלה".</div></div>`:''}</div>
     <div class="k"><div><b>${num(M.comments)}</b><span>תגובות היום</span></div><div><b>${num(M.posts)}</b><span>פוסטים היום</span></div><div><b>${num(M.replies)}</b><span>תשובות בשיחות היום</span></div><div><b>${money(M.combined)}</b><span>עלות Moltbook היום</span></div></div>`)
  +'<pre id="out" hidden></pre>';
  // לשוניות משנה (שלמה 28.12): פוסטים, תגובות, רעיונות, עלות — כל אחד בנפרד
  const L=M.log||[],G={post:['post'],talk:['comment','reply','mistake'],idea:['idea'],other:['skip','error','status']};
  const card=x=>`<div class="card"><b class="${x.kind==='error'?'bad':''}">${esc(K[x.kind]||x.kind)}</b>${x.title?` על <a href="${esc(u(x.post_id))}" target="_blank" rel="noopener">${esc(x.title)}</a>`:''}${x.author?` <span class="mut" dir="ltr">(${esc(x.author)})</span>`:''}
   ${x.reply_to?`<div class="mut" dir="ltr" style="text-align:left">↩ ${esc(x.reply_to)}</div>`:''}${x.text?`<div dir="${['comment','reply','post'].includes(x.kind)?'ltr':'rtl'}" style="white-space:pre-wrap;${['comment','reply','post'].includes(x.kind)?'text-align:left':''}">${esc(x.text)}</div>`:''}
   ${x.q?`<details><summary class="mut">השאלה שבוחני שאל את המאגר</summary><div dir="ltr">${esc(x.q)}</div></details>`:''}<div class="mut">${t(x.t)}${x.model?` · <span dir="ltr">${esc(label(x.model))}</span>`:""}${x.verified===false?' · האימות נכשל, אולי לא פורסם':''}${x.kind==='post'&&x.post_id?((M.log||[]).some(y=>y.kind==='deleted'&&y.post_id===x.post_id)?' · <b class="bad">נמחק</b>':` · <button class="mdel" data-id="${esc(x.post_id)}">מחיקת הפוסט</button>`):''}</div></div>`;
  const S=[['talk','תגובות ושיחות'],['post','פוסטים'],['idea','רעיונות'],['cost','עלות'],['other','דילוגים ושגיאות']];
  const n=k=>L.filter(x=>(G[k]||[]).includes(x.kind)).length;
  m.innerHTML+=`<nav id="msub" style="position:static;padding:0;margin:14px 0 8px;flex-wrap:wrap;background:none">${S.map(([k,l])=>`<button class="${MSUB===k?'on':''}" data-ms="${k}">${l}${k==='cost'?'':` (${n(k)})`}</button>`).join('')}</nav><div id="mbody"></div>`;
  const B=document.getElementById('mbody');
  if(MSUB!=='cost')B.innerHTML=list(L.filter(x=>G[MSUB].includes(x.kind)),card);
  else{
   const runs=L.filter(x=>x.kind==='research_cost'&&String(x.t).slice(0,10)===M.day);
   const past=D.days.slice(1).filter(d=>d.molt_cost).slice(0,14);
   B.innerHTML=`<div class="card"><b>עלות Moltbook היום · ${money(M.combined)}</b>
    <table><tr><th>פעילות</th><th>עלות משוערת</th><th>פניות למודל</th></tr>
    <tr><td>מחקר בנתונים</td><td dir="ltr">$${M.research.toFixed(4)}</td><td>${M.research_calls}</td></tr>
    <tr><td>בחירה, ניסוח ואימות</td><td dir="ltr">$${M.aux.toFixed(4)}</td><td>${M.aux_calls}</td></tr></table>
    <p class="mut">גם עבודה שלא הסתיימה בפרסום נכללת. רק המחקר נספר במכסת המחקר. שאר הפעולות ממשיכות להיספר בתקציב האתר.</p>
    ${M.partial?'<p class="mut">מספר הפניות ועלות הניסוח והבחירה נמדדים רק מאז העדכון. הסכום להיום חלקי.</p>':''}</div>
    ${runs.length?`<h2>פירוט מחקרים היום</h2><table><tr><th>שעה</th><th>מודל</th><th>פניות</th><th>עלות המחקר</th></tr>${runs.map(x=>`<tr><td>${esc(String(x.t).slice(11,19))}</td><td>${esc(label(x.model))}</td><td>${num(x.calls)}</td><td dir="ltr">$${Number(x.usd).toFixed(4)}</td></tr>`).join('')}</table>`:''}
    <h2>ימים קודמים</h2>${past.length?`<table><tr><th>יום</th><th>עלות Moltbook שזוהתה</th></tr>${past.map(d=>`<tr><td>${esc(d.day)}</td><td dir="ltr">${money(d.molt_cost)}</td></tr>`).join('')}</table>`:'<p class="mut">עוד אין ימים קודמים.</p>'}`;}

 }
 if(tab==='act'){const now=new Date(Date.now()+3*3600e3),p=n=>String(n).padStart(2,'0'),dv=`${now.getFullYear()}-${p(now.getMonth()+1)}-${p(now.getDate())}T${p(now.getHours())}:${p(now.getMinutes())}`;
  m.innerHTML=`<h2>בוחני</h2><div class="btns"><button class="main" data-a="update">עדכון בוחני לגרסה האחרונה</button><button data-a="rebuild">בניית המאגר של בוחני עכשיו</button>
  <button data-a="restart_bochani">הפעלה מחדש: בוחני</button><button data-a="log_bochani">יומן בוחני</button><button data-a="rollback">חזרה לגרסה הקודמת</button></div>
  <h2>המודל של בוחני</h2><div class="card"><label>עונה עם: <select id="model">${Object.entries(D.models||{}).map(([k,v])=>`<option value="${esc(k)}"${k===D.model?' selected':''}>${esc(v)}</option>`).join('')}</select></label> <button id="msave">שמירה</button></div>
  <div class="card"><div>מפתח OpenAI: ${D.oa_key&&D.oa_key.saved?'שמור ✓'+(D.oa_key.end?' (מסתיים ב-'+esc(D.oa_key.end)+')':''):'אין עדיין'}</div>
  <input type="password" id="oakey" dir="ltr" autocomplete="off" placeholder="sk-..." style="width:100%;margin-top:6px"> <button id="ksave">שמירת המפתח</button>
  <p class="mut">המפתח נשמר רק בשרת, בקובץ שרק בוחני קורא, ולא מופיע בדף. שדה ריק ושמירה — מוחקים אותו.</p></div>
  <h2>מצב בדיקה</h2><p class="mut">בזמן הבדיקה בוחני לא עונה באתר, רק לשאלות הבדיקה.</p>${b.maintenance?`<div class="card bad">פעיל עד ${new Date(b.maintenance.until*1000).toLocaleString('he-IL',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</div>`:''}
  <div class="card"><label>עד מתי: <input type="datetime-local" id="until" value="${dv}"></label></div>
  <div class="btns"><button data-a="exam_on">הפעלת מצב בדיקה</button><button data-a="exam_off">סיום מצב בדיקה</button></div>
  <h2>מפתח בדיקה</h2><p class="mut">שאלה שנשלחת עם המפתח הזה נרשמת רק בלשונית "בדיקות". הוא לא נותן גישה לשום דבר אחר.</p><div class="card"><code>${esc(D.test_key||'עוד לא נוצר: יופיע אחרי עדכון בוחני')}</code></div>
  <h2>האוטובוס הבא</h2><div class="btns"><button data-a="restart_live">הפעלה מחדש: האוטובוס הבא</button><button data-a="log_live">יומן האוטובוס הבא</button></div>
  <h2>ניסוי מטרופולין</h2><div class="btns"><button data-a="metro_schedule">ליום החול הבא</button><button data-a="metro_week">חמישה ימי חול, מהיום</button></div>
  <h2>השרת</h2><div class="btns"><button data-a="status">מצב השרת</button></div><pre id="out" hidden></pre>`;}}
document.getElementById('m').addEventListener('click',async e=>{
 if(e.target.id==='compareRun'&&!comparing&&D.test_key){
  const q=comparisons[Number(document.getElementById('compareTopic').value)][1],model=D.model,key=D.test_key;
  comparing=true;e.target.disabled=true;
  let msg='';
  try{
   for(const variant of ['original','compact']){
    const status=document.getElementById('compareStatus');
    if(status)status.textContent=variant==='original'?'בודק את הגרסה המקורית…':'בודק את הגרסה המקוצרת…';
    const r=await fetch('/ask',{method:'POST',headers:{'Content-Type':'application/json','X-Bochani-Test':key},
      body:JSON.stringify({messages:[{role:'user',content:q}],compare_research:variant,compare_model:model})});
    const data=await r.json();
    if(!r.ok||data.variant!==variant)throw Error(data.error||'comparison unavailable');
   }
   msg='שתי התשובות מופיעות בראש הרשימה.';
  }catch(err){msg='ההשוואה לא הושלמה. בדקו את המודל, המכסה וגרסת השרת. '+err.message;}
  finally{comparing=false;await load();const status=document.getElementById('compareStatus');if(status)status.textContent=msg;}
  return;
 }
 const ms=e.target.closest('[data-ms]');if(ms){MSUB=ms.dataset.ms;draw();return;}
 if(e.target.classList.contains('mdel')){if(!confirm('למחוק את הפוסט הזה מ-Moltbook?'))return;e.target.disabled=true;
  try{const r=await fetch('molt/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:e.target.dataset.id})});alert(await r.text());await load();}catch(x){e.target.disabled=false;}return;}
 if(e.target.id==='mreg'||e.target.id==='mtog'){const o=document.getElementById('out');o.hidden=false;
  const reg=e.target.id==='mreg';if(reg&&!confirm('לרשום את בוחני ב-Moltbook? כל מה שהוא יכתוב שם יהיה פומבי.'))return;
  o.textContent=reg?'רושם…':'שומר…';
  try{const r=await fetch(reg?'molt/register':'molt/toggle',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(reg?{name:document.getElementById('mname').value}:{})});
   const msg=await r.text();await load();const o2=document.getElementById('out');o2.hidden=false;o2.textContent=msg;}catch(x){o.textContent='שגיאה: '+x;}return;}
 if(e.target.id==='msave'||e.target.id==='ksave'){const o=document.getElementById('out');o.hidden=false;o.textContent='שומר…';
  const isM=e.target.id==='msave',body=isM?{model:document.getElementById('model').value}:{key:document.getElementById('oakey').value};
  if(isM&&!confirm('להחליף את המודל של בוחני?'))return;
  try{const r=await fetch(isM?'model':'openai_key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const msg=await r.text();await load();const o2=document.getElementById('out');o2.hidden=false;o2.textContent=msg;}catch(x){o.textContent='שגיאה: '+x;}return;}
 const b=e.target.closest('button[data-a]');if(!b)return;
 if(['update','rollback','restart_bochani','restart_live','metro_schedule'].includes(b.dataset.a)&&!confirm(b.textContent+'?'))return;
 let opt={method:'POST'};
 if(b.dataset.a==='exam_on'){const v=document.getElementById('until').value,mins=Math.round((new Date(v)-Date.now())/60000);
  if(!v||!(mins>=10&&mins<=1440)){const o=document.getElementById('out');o.hidden=false;o.textContent='בחרו זמן בין 10 דקות ל-24 שעות מעכשיו';return;}
  opt={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({min:mins})};}
 const o=document.getElementById('out');o.hidden=false;o.textContent='רץ…';
 try{const r=await fetch('act/'+b.dataset.a,opt);o.textContent=await r.text();}catch(x){o.textContent='שגיאה: '+x;}});
async function load(){try{const r=await fetch('api/summary',{cache:'no-store'});D=await r.json();document.getElementById('upd').textContent=new Date().toLocaleTimeString('he-IL',{hour:'2-digit',minute:'2-digit'});draw();}catch(e){document.getElementById('m').innerHTML='<p class="bad">לא הצלחתי לטעון. נסו שוב.</p>';}}
addEventListener('hashchange',()=>{tab=(location.hash||'#home').slice(1);nav();draw();});
nav();load();
let pollingMolt=false;
setInterval(async()=>{
 if(pollingMolt||document.hidden||tab!=='molt'||!D?.molt?.on)return;
 const old=D;
 pollingMolt=true;
 try{
  const r=await fetch('api/molt',{cache:'no-store'});
  if(!r.ok)return;
  const next=await r.json();
  if(tab==='molt'&&D===old&&JSON.stringify(next)!==JSON.stringify(D.molt)){
   D.molt=next;draw();
  }
 }catch(e){}finally{pollingMolt=false;}
},20000);
</script></body></html>'''


class H(BaseHTTPRequestHandler):
    def send(self, code, body, ctype='text/plain; charset=utf-8', extra=None):
        b = body if isinstance(body, bytes) else body.encode()
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(b)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Robots-Tag', 'noindex')
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(b)

    def authed(self):
        if not owner():   # עוד לא עברו לכניסה עם חשבון: הסיסמה של Caddy (basic_auth) היא השמירה. setup_login.sh כותב את admin_owner לפני שהוא מוריד אותה
            return True
        c = self.headers.get('Cookie') or ''
        m = re.search(r'(?:^|;\s*)' + COOKIE + r'=([A-Za-z0-9_\-]{20,100})', c)
        return bool(m) and hashlib.sha256(m.group(1).encode()).hexdigest() in sessions()

    def do_GET(self):
        p = self.path.split('?')[0]
        if p == '/admin/auth':
            return self.send(200, AUTH_PAGE, 'text/html; charset=utf-8')
        if not self.authed():
            if p in ('/admin', '/admin/'):
                self.send_response(302)
                self.send_header('Location', LOGIN_URL)
                self.send_header('Content-Length', '0')
                self.end_headers()
                return
            return self.send(401, 'צריך להתחבר: ' + LOGIN_URL)
        if p == '/admin':   # בלי לוכסן בסוף הכתובות היחסיות בדף (api/summary) הולכות למקום הלא נכון
            self.send_response(301)
            self.send_header('Location', '/admin/')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        if p == '/admin/':
            return self.send(200, PAGE, 'text/html; charset=utf-8')
        if p == '/admin/api/molt':
            return self.send(200, json.dumps(molt_info()), 'application/json; charset=utf-8')
        if p == '/admin/api/summary':
            return self.send(200, json.dumps(summary(), ensure_ascii=False), 'application/json; charset=utf-8')
        m = re.fullmatch(r'/admin/metro/(\d{4}-\d{2}-\d{2})\.(csv|xlsx)', p)
        if m:
            data = metro_csv(m.group(1), m.group(2))
            if data:
                ct = 'text/csv; charset=utf-8' if m.group(2) == 'csv' else 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
                return self.send(200, data, ct, {'Content-Disposition': f'attachment; filename="metro-{m.group(1)}.{m.group(2)}"'})
        self.send(404, 'לא נמצא')

    def do_POST(self):
        # רק מהדף עצמו: דפדפן ששמר את הסיסמה לא ילחץ על כפתור בשביל אתר אחר
        if self.headers.get('Origin') != ORIGIN:
            return self.send(403, 'רק מתוך דף הניהול')
        if self.path == '/admin/auth':
            try:
                n = int(self.headers.get('Content-Length') or 0)
                tok = json.loads(self.rfile.read(min(n, 8000)) or b'{}').get('t')
            except (ValueError, AttributeError):
                tok = None
            own, em = owner(), sb_email(tok if isinstance(tok, str) else '')
            if not own:
                return self.send(403, 'עוד לא הוגדר בשרת מי בעל האתר.')
            if not em:   # החיבור לא אומת: פג תוקף, מייל לא מאושר או תקלה ברשת — לא "חשבון אחר"
                return self.send(403, 'לא הצלחתי לאמת את החיבור לחשבון (אולי פג תוקפו). התחברו מחדש.')
            if not secrets.compare_digest(em.encode(), own.encode()):
                return self.send(403, f'החשבון {em} לא מורשה לדף הניהול.')
            t = new_session()
            return self.send(200, 'ok', extra={'Set-Cookie': f'{COOKIE}={t}; Path=/admin; Max-Age={SESS_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax'})
        if not self.authed():
            return self.send(401, 'צריך להתחבר מחדש: ' + LOGIN_URL)
        if self.path == '/admin/logout':
            c = re.search(r'(?:^|;\s*)' + COOKIE + r'=([A-Za-z0-9_\-]{20,100})', self.headers.get('Cookie') or '')
            d = sessions(); d.pop(hashlib.sha256(c.group(1).encode()).hexdigest(), None) if c else None
            write_private(SESS_FILE, json.dumps(d))
            return self.send(200, 'ok', extra={'Set-Cookie': f'{COOKIE}=; Path=/admin; Max-Age=0; HttpOnly; Secure; SameSite=Lax'})
        if self.path == '/admin/done':
            try:
                n = int(self.headers.get('Content-Length') or 0)
                body = json.loads(self.rfile.read(min(n, 4000)) or b'{}')
                k, undo = body.get('k'), body.get('undo') is True
            except (ValueError, AttributeError):
                k, undo = None, False
            if not isinstance(k, str) or not k[:2] in ('g:', 'f:', 'm:', 'b:') or len(k) > 1000:
                return self.send(400, 'בקשה לא תקינה')
            with open(DONE, 'a', encoding='utf-8') as f:
                f.write(json.dumps({'k': k, 't': datetime.datetime.now(IL).strftime('%Y-%m-%dT%H:%M'), **({'undo': True} if undo else {})}, ensure_ascii=False) + '\n')
            return self.send(200, 'ok')
        if self.path in ('/admin/molt/register', '/admin/molt/toggle', '/admin/molt/delete'):
            try:
                n = int(self.headers.get('Content-Length') or 0)
                body = json.loads(self.rfile.read(min(n, 1000)) or b'{}')
            except (ValueError, AttributeError):
                body = {}
            if self.path == '/admin/molt/delete':   # מחיקת פוסט של בוחני (ל-Moltbook אין עריכה)
                pid = str((body or {}).get('id') or '')
                if not re.fullmatch(r'[A-Za-z0-9\-]{8,64}', pid):
                    return self.send(400, 'מזהה לא תקין')
                try:
                    with open(MOLT_FILE, encoding='utf-8') as f:
                        key = json.load(f).get('api_key') or ''
                    req = urllib.request.Request(MOLT_API + '/posts/' + pid, method='DELETE', headers={'Authorization': 'Bearer ' + key, 'User-Agent': 'bochani-kavbochan'})
                    with urllib.request.urlopen(req, timeout=20):
                        pass
                except urllib.error.HTTPError as e:
                    return self.send(400, f'Moltbook ענו {e.code}. אולי הפוסט כבר נמחק.')
                except (OSError, ValueError):
                    return self.send(400, 'לא הצלחתי למחוק. נסו שוב.')
                with open(os.path.join(DATA, 'molt.jsonl'), 'a', encoding='utf-8') as f:
                    f.write(json.dumps({'t': datetime.datetime.now(IL).strftime('%Y-%m-%dT%H:%M'), 'kind': 'deleted', 'post_id': pid}, ensure_ascii=False) + '\n')
                return self.send(200, 'הפוסט נמחק מ-Moltbook.')
            if self.path == '/admin/molt/register':
                if os.path.exists(MOLT_FILE):
                    return self.send(400, 'בוחני כבר רשום.')
                name = str((body or {}).get('name') or '')
                if not re.fullmatch(r'[A-Za-z0-9_\-]{3,30}', name):
                    return self.send(400, 'שם באנגלית, ספרות, _ או -, בין 3 ל-30 תווים')
                code, msg = molt_register(name)
                return self.send(code, msg)
            try:
                with open(MOLT_FILE, encoding='utf-8') as f:
                    c = json.load(f)
            except (OSError, ValueError):
                return self.send(400, 'בוחני עוד לא רשום.')
            c['on'] = not c.get('on')
            c.pop('initial_registration', None)
            write_private(MOLT_FILE, json.dumps(c))
            return self.send(200, 'הפעילות הופעלה. הבדיקה הראשונה צפויה תוך דקה.' if c['on'] else 'הפעילות כבויה. בוחני לא יכתוב יותר ב-Moltbook.')
        if self.path in ('/admin/model', '/admin/openai_key'):
            try:
                n = int(self.headers.get('Content-Length') or 0)
                body = json.loads(self.rfile.read(min(n, 2000)) or b'{}')
            except (ValueError, AttributeError):
                body = {}
            if self.path == '/admin/model':
                m = body.get('model') if isinstance(body, dict) else None
                if m not in MODELS:
                    return self.send(400, 'מודל לא מוכר')
                if m.startswith('gpt-') and not os.path.exists(OA_KEY_FILE):
                    return self.send(400, 'קודם צריך לשמור מפתח של OpenAI. בלי מפתח בוחני לא יוכל לענות.')
                write_private(MODEL_FILE, json.dumps({'model': m}))
                return self.send(200, f'מעכשיו בוחני עונה עם {MODELS[m]}. השאלה הבאה כבר תלך אליו.')
            k = str((body or {}).get('key') or '').strip()
            if not k:
                try:
                    os.remove(OA_KEY_FILE)
                except OSError:
                    pass
                return self.send(200, 'המפתח נמחק מהשרת.')
            if not re.fullmatch(r'sk-[A-Za-z0-9_\-]{20,300}', k):
                return self.send(400, 'זה לא נראה כמו מפתח של OpenAI (מתחיל ב-sk-)')
            write_private(OA_KEY_FILE, k)
            return self.send(200, oa_check(k))
        m = re.fullmatch(r'/admin/act/(\w+)', self.path)
        if not m:
            return self.send(404, 'לא נמצא')
        arg = None
        if m.group(1) == 'exam_on':   # עד מתי: מספר דקות מהדף, נבדק כאן וגם בסקריפט
            try:
                n = int(self.headers.get('Content-Length') or 0)
                mins = int(json.loads(self.rfile.read(min(n, 200)) or b'{}').get('min', 180))
            except (ValueError, TypeError, AttributeError):
                mins = -1
            if not 10 <= mins <= 1440:
                return self.send(400, 'זמן לא תקין: בין 10 דקות ל-24 שעות')
            arg = str(mins)
        code, out = act(m.group(1), arg)
        self.send(code, out)

    def log_message(self, *a):
        pass


if __name__ == '__main__':
    print(f'kav-admin on {HOST}:{PORT}', flush=True)
    ThreadingHTTPServer((HOST, PORT), H).serve_forever()
