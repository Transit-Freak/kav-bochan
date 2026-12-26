#!/usr/bin/env python3
"""Hebrew failure alerts by email, through GitHub issues (שלמה 05.10).

"האם אפשר שברגע שיש תקלה כזו אני אקבל הודעה מובנת בעברית למייל ומה הייתה התקלה?"

GitHub sends an email for every issue and comment that mentions the repository
owner, so no mail server or password is needed:
- a watched workflow fails (or runs out of time) 3 times in a row (STREAK) -> one open issue per workflow,
  with what broke in plain Hebrew, the failing step and the last log lines;
  further failures add a comment to the same issue;
- the next successful run closes the issue with a short "חזר לעבוד" comment;
- --stale: the data the site shows is older than it should be even though nothing
  failed (as with the bus index on 05.10, when GitHub started the run 5–6 hours late).

  python tools/alert_failures.py --run <run id>     # from alert-failures.yml (workflow_run)
  python tools/alert_failures.py --stale            # from the scheduled freshness check
"""
import argparse, datetime, json, os, re, sys
from zoneinfo import ZoneInfo
from urllib.request import HTTPRedirectHandler, Request, build_opener, urlopen
from urllib.error import HTTPError

OWNER = 'Transit-Freak'
LABEL = 'תקלה-אוטומטית'

# workflow name (name: in the yml) -> what the reader knows it as
WATCHED = {
    'line-history': 'הקו בזמן — הסריקה היומית של שינויי הקווים',
    'bus-reliability': 'מדד דיוק האוטובוסים',
    'rail-reliability': 'מדד אמינות הרכבת',
    'rail-trace': 'איפה הרכבת צוברת איחור',
    'kavpach-build': 'קו פח — בנייה',
    # מרכז הקווים כבוי (שלמה 13.10); להחזיר כאן וב-alert-failures.yml כשיחזור
    'gis-layers': 'GIS — השכבות הליליות',
    'fleet-registry': 'צי הרכבים — רישוי',
    'ratzif': 'רציף כפול',
    # מסכם המכרזים לא פעיל כרגע ולא נבדק (שלמה 05.10); להחזיר כאן וב-alert-failures.yml כשיחזור
    'historical-passenger-websites': 'הקו בזמן — צילומי אתרי המידע (2003–2015)',
    'notify-push': 'התראות הדפדפן של הקו בזמן',
    'update-weekly': 'רענון יומי של התחנות',
    'update-monthly': 'רענון חודשי של התחנות',
    'pages-deploy': 'פרסום האתר',
    'alerts': 'הקו המודיע — שינויי השירות הזמניים',
    # לא היה ברשימה, ולכן הבנייה נפלה ב-28–29.11 בלי שאיש ידע (שלמה 29.11)
    'line-changes': 'מצגת לשינוי בקו — הבנייה הלילית',
    'gtfs-health': 'בדיקת קובץ ה-GTFS היומי',
}

# (pattern in the log, explanation). The first match wins, so specific causes come first.
CAUSES = [
    (r'בדיקת הרגרסיה של הקו המודיע נכשלה',
     'שינוי בקוד של קריאת הנוסח שינה הודעות שלא היו אמורות להשתנות (tests/test_alerts_regression.py). '
     'התראות חדשות נמשכו כרגיל, אבל ההתראות הקיימות לא חושבו מחדש עד שהבדיקה תעבור.'),
    (r'Failed to connect to [\w.-]*gov\.il|Could not resolve host: [\w.-]*gov\.il|gov\.il.*(Timeout|timed out)',
     'החיבור משרת GitHub לאתר ממשלתי (gov.il) לא הושלם.'),
    (r'\[rejected\].*\(fetch first\)|Updates were rejected|הדחיפה נכשלה|push rejected',
     'החישוב הצליח, אבל השמירה ל-GitHub נדחתה כי צינורות אחרים שמרו באותו זמן, והניסיונות נגמרו. '
     'הנתונים של הריצה הזו לא נשמרו; הריצה הבאה תחשב אותם שוב.'),
    (r'No space left on device',
     'נגמר המקום בדיסק של השרת של GitHub באמצע הריצה.'),
    (r'HTTP Error 429|429 Too Many Requests|status(?: code)? 429',
     'אתר המקור ביקש להאט (429 — יותר מדי בקשות).'),
    (r'HTTP Error 403|403 Forbidden|status(?: code)? 403|curl: \(22\).*error: 403',
     'אתר המקור סירב לבקשה (HTTP 403).'),
    (r'HTTP Error 404|404 Not Found|error: 404',
     'קובץ שהריצה צריכה לא נמצא במקור (404). ייתכן שהקובץ של היום עוד לא פורסם.'),
    (r'HTTP Error 5\d\d|50[234] (Bad Gateway|Service Unavailable|Gateway Time)',
     'אתר המקור החזיר שגיאת שרת (5xx) — תקלה אצלם, בדרך כלל זמנית.'),
    (r'Connection refused|Connection reset|Remote end closed connection',
     'החיבור לאתר המקור נותק או נדחה.'),
    (r'Traceback \(most recent call last\)',
     'שגיאה בקוד של הכלי (Python). השורה האחרונה ביומן אומרת מה בדיוק.'),
    (r'SyntaxError|ReferenceError|TypeError:|Error: Cannot find module',
     'שגיאה בקוד של הכלי (JavaScript).'),
]
TIMEOUT = ('הריצה ארכה יותר מהזמן המותר לה ובוטלה באמצע. אם זה קרה בשלב השמירה, '
           'הנתונים של הריצה לא נשמרו.')
UNKNOWN = 'לא זוהתה סיבה מוכרת. השורות האחרונות ביומן מצורפות למטה.'


def api(path, method='GET', body=None, raw=False):
    url = path if path.startswith('http') else f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}/{path}"
    headers = {'Authorization': 'Bearer ' + os.environ['GH_TOKEN'], 'Accept': 'application/vnd.github+json',
               'User-Agent': 'kavbochan-alerts'}
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        headers['Content-Type'] = 'application/json'
    with urlopen(Request(url, data=data, method=method, headers=headers), timeout=60) as r:
        content = r.read()
    return content.decode('utf-8', 'replace') if raw else (json.loads(content) if content else None)


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def job_log(job_id):
    """A job's log. GitHub answers with a redirect to a storage server, which refuses a request
    that still carries the GitHub key (05.10: 401), so the redirect is followed without it."""
    url = f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}/actions/jobs/{job_id}/logs"
    headers = {'Authorization': 'Bearer ' + os.environ['GH_TOKEN'], 'Accept': 'application/vnd.github+json',
               'User-Agent': 'kavbochan-alerts'}
    try:
        with build_opener(_NoRedirect).open(Request(url, headers=headers), timeout=60) as r:
            return r.read().decode('utf-8', 'replace')
    except HTTPError as e:
        if e.code not in (301, 302, 303, 307, 308) or not e.headers.get('Location'):
            raise
        location = e.headers['Location']
    with urlopen(Request(location, headers={'User-Agent': 'kavbochan-alerts'}), timeout=60) as r:
        return r.read().decode('utf-8', 'replace')


def clean(log):
    """Log lines without the timestamps and colour codes GitHub adds."""
    out = []
    for line in log.replace('﻿', '').splitlines():
        line = re.sub(r'^\d{4}-\d\d-\d\dT[\d:.]+Z ?', '', line)
        line = re.sub(r'\x1b\[[0-9;]*m|\[\d+;?\d*m', '', line)
        if line.startswith('##[group]') or line.startswith('##[endgroup]'):
            continue
        out.append(line)
    return out


def explain(log_lines, timed_out=False):
    """The cause in Hebrew, from the end of the failing step's log."""
    if timed_out:
        return TIMEOUT
    text = '\n'.join(log_lines[-200:])
    # curl sometimes omits the hostname. Distinguish a connection timeout
    # from the HTTP status of a subsequent fallback in the same step.
    mot = 'gtfs.mot.gov.il' in text or 'GTFS mot http=' in text
    timeout = re.search(r'curl: \(28\) (?:Connection timed out|Failed to connect to gtfs\.mot\.gov\.il)', text)
    denied = re.search(r'(?:curl: \(22\).*error: 403|GTFS archive http=403|HTTP Error 403)', text)
    archive = ('openbus-stride-public.s3.' in text or 'GTFS archive http=' in text
               or 'אין קובץ מתאים' in text or 'GTFS מהארכיון היומי' in text)
    if mot and timeout and not re.search(r'משרד התחבורה, ניסיון .*הצליח|מהעותק המשותף: gtfs-', text):
        region = next((s for s in log_lines[:30] if re.fullmatch(r'Region: [a-z0-9-]{2,32}', s)), '')
        where = (' (אזור הריצה ' + region[8:] + ')') if region else ''
        why = 'החיבור ל־gtfs.mot.gov.il לא הושלם בזמן' + where + '.'
        if archive and denied and denied.start() > timeout.start():
            why += ' גם ארכיון הגיבוי של דאטאבוס סירב לבקשה (HTTP 403).'
        return why
    for pattern, why in CAUSES:
        if re.search(pattern, text):
            return why
    if any('The operation was canceled' in l for l in log_lines[-20:]):
        return TIMEOUT
    return UNKNOWN


def failing_step(job):
    for step in job.get('steps') or []:
        if step.get('conclusion') in ('failure', 'cancelled'):
            return step.get('name') or ''
    return ''


def is_timeout(run, jobs):
    """Cancelled by the time limit, not by a newer run of the same workflow (concurrency)."""
    if run['conclusion'] == 'timed_out':
        return True
    if run['conclusion'] != 'cancelled':
        return False
    started = datetime.datetime.fromisoformat(run['run_started_at'].replace('Z', '+00:00'))
    ended = datetime.datetime.fromisoformat(run['updated_at'].replace('Z', '+00:00'))
    return (ended - started).total_seconds() >= 50 * 60 and any(j.get('conclusion') == 'cancelled' for j in jobs)


def il_time(iso):
    t = datetime.datetime.fromisoformat(iso.replace('Z', '+00:00'))
    try:
        from zoneinfo import ZoneInfo
        t = t.astimezone(ZoneInfo('Asia/Jerusalem'))
    except Exception:
        pass
    return t.strftime('%d.%m.%Y %H:%M')


def open_issue(title):
    # by title, not by label: an issue may have been opened without the label
    for issue in api('issues?state=open&per_page=100'):
        if issue['title'] == title and 'pull_request' not in issue:
            return issue
    return None


def report(title, body):
    issue = open_issue(title)
    if issue:
        api(f"issues/{issue['number']}/comments", 'POST', {'body': body})
        return issue['number']
    try:
        return api('issues', 'POST', {'title': title, 'body': body, 'labels': [LABEL]})['number']
    except HTTPError:
        # the label does not exist yet and the token cannot create labels
        return api('issues', 'POST', {'title': title, 'body': body})['number']


def resolve(title, body):
    issue = open_issue(title)
    if issue:
        api(f"issues/{issue['number']}/comments", 'POST', {'body': body})
        api(f"issues/{issue['number']}", 'PATCH', {'state': 'closed', 'state_reason': 'completed'})


def fail_streak(run):
    """How many completed runs of this workflow in a row (this one included) did not succeed."""
    try:
        runs = api(f"actions/workflows/{run['workflow_id']}/runs?status=completed&per_page=20").get('workflow_runs', [])
    except Exception:
        return STREAK
    older = sorted((r for r in runs if r['id'] != run['id'] and r['run_started_at'] <= run['run_started_at']
                    and r.get('conclusion') in ('success', 'failure', 'timed_out')),
                   key=lambda r: r['run_started_at'], reverse=True)
    n = 1
    for r in older:
        if r['conclusion'] == 'success':
            break
        n += 1
    return n


# מייל רק כשאותה תקלה חוזרת (שלמה 10.11: "מה כל התקלות האלה?") — נפילה בודדת שעוברת בריצה הבאה
# (פרסום שנתקע ב-GitHub, תקלה רגעית של GitHub) לא שולחת מייל. תקלה שכבר דווחה ממשיכה להתעדכן באותו נושא.
STREAK = 3


def on_run(run_id):
    run = api(f'actions/runs/{run_id}')
    name = run['name']
    if name not in WATCHED:
        print(f'{name}: not watched'); return
    title = f'⚠️ תקלה: {WATCHED[name]}'
    jobs = api(f'actions/runs/{run_id}/jobs?per_page=50').get('jobs', [])
    timed_out = is_timeout(run, jobs)
    # בדיקה שעתית (need) שהחליטה שאין מה למשוך — לא ריצה אמיתית, לא סוגרת תקלה פתוחה (הקו המודיע, מדד הדיוק)
    if run['conclusion'] == 'success' and any(j.get('name') == 'need' for j in jobs) and \
            all(j.get('conclusion') == 'skipped' for j in jobs if j.get('name') != 'need'):
        print(f'{name}: nothing ran'); return
    if run['conclusion'] == 'success':
        resolve(title, f"✅ חזר לעבוד — הריצה של {il_time(run['run_started_at'])} הצליחה.\n\n[הריצה]({run['html_url']})")
        print(f'{name}: success'); return
    if run['conclusion'] not in ('failure', 'timed_out') and not timed_out:
        print(f"{name}: {run['conclusion']} — not a failure"); return
    job = next((j for j in jobs if j.get('conclusion') in ('failure', 'cancelled', 'timed_out')), jobs[0] if jobs else None)
    lines, step = [], ''
    if job:
        step = failing_step(job)
        try:
            lines = clean(job_log(job['id']))
        except Exception as e:
            lines = [f'(היומן לא נקרא: {e})']
    # פרסום האתר שנתקע ב-GitHub (Timeout בזמן הסנכרון) עובר לבד בפרסום הבא, שמגיע עם השמירה הבאה.
    # שלמה קיבל על זה מייל כמעט כל יום (07.11) — מתריעים רק אם גם הפרסום הקודם נכשל
    streak = fail_streak(run)
    if streak < STREAK and not open_issue(title):
        print(f'{name}: failed {streak} time(s) in a row — not reported yet'); return
    why = explain(lines, timed_out)
    tail = '\n'.join(l for l in lines if l.strip())[-3000:].split('\n')[-25:]
    body = (f"@{OWNER}\n\n"
            f"**{WATCHED[name]}**: {'הריצה בוטלה כי נגמר לה הזמן' if timed_out else 'הריצה נכשלה'} — {il_time(run['run_started_at'])} (שעון ישראל).\n\n"
            + (f"**נכשל {streak} פעמים ברצף.**\n\n" if streak >= STREAK else '')
            + f"**מה קרה:** {why}\n\n"
            + (f"**השלב שנכשל:** {step}\n\n" if step else '')
            + f"[לריצה ב-GitHub]({run['html_url']})\n\n"
            "<details><summary>השורות האחרונות ביומן</summary>\n\n```\n" + '\n'.join(tail) + "\n```\n</details>\n\n"
            "_הודעה אוטומטית. כשהריצה הבאה תצליח, הנושא ייסגר לבד._")
    n = report(title, body)
    print(f'{name}: reported in #{n}')


def stale_checks(today, now=None):
    """(title, problem or None) for the data the site shows."""
    out = []
    yesterday = (today - datetime.timedelta(days=1)).isoformat()
    try:
        days = json.load(open('bus/data/index.json', encoding='utf-8'))['days']
        last = days[-1]['d'] if days else ''
        # the day before yesterday at the latest: yesterday's files are complete only from 06:00 Israel time
        due = (today - datetime.timedelta(days=2)).isoformat()
        out.append(('⚠️ לא מתעדכן: מדד דיוק האוטובוסים',
                    f'היום האחרון במדד הוא {last}, אבל כבר אמור להיות לפחות {due}.' if last < due else None))
    except Exception as e:
        out.append(('⚠️ לא מתעדכן: מדד דיוק האוטובוסים', f'לא הצלחתי לקרוא את bus/data/index.json ({e}).'))
    try:
        gen = json.load(open('line-history/data/lines.json', encoding='utf-8'))['gen']
        # the last successful run is the truth; gen could lag behind it before 05.10
        try:
            runs = api('actions/workflows/line-history.yml/runs?status=success&branch=main&per_page=1')['workflow_runs']
            if runs:
                gen = max(gen, runs[0]['updated_at'][:10])
        except Exception:
            pass
        out.append(('⚠️ לא מתעדכן: הקו בזמן',
                    f'הסריקה האחרונה שנשמרה היא מ-{gen}. שינויים שבוצעו אחריה לא מופיעים באתר.' if gen < yesterday else None))
    except Exception as e:
        out.append(('⚠️ לא מתעדכן: הקו בזמן', f'לא הצלחתי לקרוא את line-history/data/lines.json ({e}).'))
    # הקו המודיע: שתי משיכות ביום (00:00 ו-17:00 בישראל) — עד 17 שעות בין משיכות, ועוד איחור של GitHub
    title = '⚠️ לא מתעדכן: הקו המודיע'
    try:
        gen = datetime.datetime.fromisoformat(json.load(open('alerts/data/report.json', encoding='utf-8'))['gen'])
        now = now or datetime.datetime.now(datetime.timezone.utc)
        out.append((title, f'המשיכה האחרונה שנשמרה היא מ-{il_time(gen.isoformat())}. שינויי שירות חדשים לא מופיעים באתר.'
                    if now - gen > datetime.timedelta(hours=20) else None))
    except Exception as e:
        out.append((title, f'לא הצלחתי לקרוא את alerts/data/report.json ({e}).'))
    return out


def on_stale():
    today = datetime.date.today()
    for title, problem in stale_checks(today):
        if problem:
            body = (f"@{OWNER}\n\n**{title.replace('⚠️ לא מתעדכן: ', '')} לא מתעדכן.** {problem}\n\n"
                    "אף ריצה לא נכשלה בהכרח — ייתכן שהריצה לא הופעלה, או שהיא רצה ולא שמרה. "
                    f"[הריצות האחרונות](https://github.com/{os.environ['GITHUB_REPOSITORY']}/actions)\n\n"
                    "_הודעה אוטומטית. כשהנתונים יתעדכנו, הנושא ייסגר לבד._")
            if not open_issue(title):
                print(f'{title}: reported in #{report(title, body)}')
            else:
                print(f'{title}: still open')
        else:
            resolve(title, '✅ הנתונים מעודכנים שוב.')


def gtfs_health_rows(today, path='line-history/data/gtfs-health.json'):
    """שורות לסיכום מהבדיקה היומית של קובץ ה-GTFS (tools/gtfs_health.py): צורה חדשה של שורות שבורות ביומיים
    האחרונים (עם דוגמה), או בדיקה שלא רצה כמה ימים."""
    try:
        days = json.load(open(path, encoding='utf-8')).get('days', [])
    except (OSError, ValueError):
        days = []
    rows = []
    last = days[-1]['d'] if days else ''
    if last < (today - datetime.timedelta(days=3)).isoformat():
        rows.append('- **בדיקת קובץ ה-GTFS היומי** — ' + (f"הבדיקה האחרונה היא מ-{datetime.date.fromisoformat(last).strftime('%d.%m')}." if last else 'אין עדיין יומן בדיקות.'))
    since = (today - datetime.timedelta(days=2)).isoformat()
    for e in days:
        if e['d'] < since or e.get('status') != 'new':
            continue
        d = datetime.date.fromisoformat(e['d']).strftime('%d.%m')
        what = ' · '.join(f"{n}: {f['mended']} תוקנו, {f['dropped']} נפסלו, {f['long']} ארוכות מדי"
                          for n, f in e.get('files', {}).items())
        ex = next((c for c in e.get('cases', []) if f"{c['file']} · {c['kind']}" in ' | '.join(e.get('new', []))), None)
        sample = (' דוגמה (' + ex['file'] + '): `' + ' ⏎ '.join(ex['raw'])[:200] + '`') if ex else ''
        rows.append(f"- **קובץ ה-GTFS של משרד התחבורה מ-{d}** — יש בו שורות שבורות בצורה שלא ראינו. {what}.{sample} "
                    "האתר ממשיך לעבוד (הרשומות תוקנו או נפסלו), אבל כדאי לבדוק שהתיקון נכון.")
    # הנסיעות שאחרי חצות: שני הקבצים של המשרד לא מסכימים (gtfs_health.night_check) — רק לילות שעוד לא עברו
    comparison = (days[-1].get('nights') or {}) if days else {}
    if comparison.get('unavailable') and last >= since:
        rows.append('- **נסיעות אחרי חצות** — ההשוואה מול TripIdToDate לעדכון מ־'
                    + datetime.date.fromisoformat(last).strftime('%d.%m')
                    + ' לא הושלמה. אי אפשר לקבוע אם יש נסיעות חסרות או כפולות.')
    ni = comparison.get('nights', {})
    odd = [(ev, x) for ev, x in ni.items() if x.get('odd') and ev >= today.isoformat()]
    if odd:
        parts = []
        for ev, x in odd[:6]:
            dd = datetime.date.fromisoformat(ev).strftime('%d.%m')
            parts.append(f"בלילה שאחרי {dd}: {x['missing']} חסרות, {x['extra']} כפולות ({x['lines']} חלופות)")
        ex = next((e for _ev, x in odd for e in x.get('ex', []) if e['kind'] == 'missing'), None)
        sample = f" לדוגמה: מק\"ט-כיוון-חלופה {ex['line']}, {ex['time']}." if ex else ''
        rows.append('- **נסיעות אחרי חצות בקובץ של משרד התחבורה** — לא תואמות לקובץ השני של המשרד (TripIdToDate). '
                    + ' · '.join(parts) + '.' + sample + ' במצגת לשינוי בקו הן מתוקנות זמנית לפי TripIdToDate (עם הערה בלוח); כדאי לדווח למשרד.')
    return rows


DIGEST = '📋 סיכום תקלות היום'


def on_digest():
    """מייל אחד בסוף היום (שלמה 10.11: "שהוא יגיע בסוף היום אם משהו לא הצליח"):
    רק צינורות שהריצה האחרונה שלהם עדיין נכשלה, ונתונים שלא מתעדכנים. אם הכל תקין — אין מייל."""
    flows = {w['name']: w for w in api('actions/workflows?per_page=100').get('workflows', [])}
    rows = []
    for name, label in WATCHED.items():
        w = flows.get(name)
        if not w:
            continue
        runs = [r for r in api(f"actions/workflows/{w['id']}/runs?status=completed&per_page=20").get('workflow_runs', [])
                if r.get('conclusion') in ('success', 'failure', 'timed_out')]
        if not runs or runs[0]['conclusion'] == 'success':
            continue
        last = runs[0]
        n = next((i for i, r in enumerate(runs) if r['conclusion'] == 'success'), len(runs))
        why = ''
        try:
            jobs = api(f"actions/runs/{last['id']}/jobs?per_page=50").get('jobs', [])
            job = next((j for j in jobs if j.get('conclusion') in ('failure', 'cancelled', 'timed_out')), None)
            if job:
                why = explain(clean(job_log(job['id'])), is_timeout(last, jobs))
        except Exception:
            pass
        rows.append(f"- **{label}** — נכשל {n} {'פעם' if n == 1 else 'פעמים'} ברצף, האחרונה {il_time(last['run_started_at'])}. "
                    f"{why} [לריצה]({last['html_url']})")
    stale = [(t.replace('⚠️ לא מתעדכן: ', ''), p) for t, p in stale_checks(datetime.date.today()) if p]
    rows += [f"- **{t}** — {p}" for t, p in stale]
    rows += gtfs_health_rows(datetime.date.today())
    for issue in api('issues?state=open&per_page=100'):
        if 'pull_request' in issue:
            continue
        # הסיכום הקודם, ונושאי התקלה הישנים (אחד לכל צינור) — נסגרים; מעכשיו יש רק סיכום אחד ביום
        if issue['title'].startswith(DIGEST) or issue['title'].startswith('⚠️ '):
            api(f"issues/{issue['number']}", 'PATCH', {'state': 'closed', 'state_reason': 'completed'})
    if not rows:
        print('digest: all good — no mail'); return
    today = datetime.datetime.now(ZoneInfo('Asia/Jerusalem')).strftime('%d.%m.%Y')
    body = (f"@{OWNER}\n\nבסוף היום, אלה עדיין לא תקינים:\n\n" + '\n'.join(rows) +
            "\n\n_סיכום אוטומטי, פעם ביום. מה שנכשל ועבר לבד בריצה הבאה לא מופיע כאן._")
    try:
        n = api('issues', 'POST', {'title': f'{DIGEST} — {today}', 'body': body, 'labels': [LABEL]})['number']
    except HTTPError:
        n = api('issues', 'POST', {'title': f'{DIGEST} — {today}', 'body': body})['number']
    print(f'digest: #{n}, {len(rows)} item(s)')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--run', type=int)
    ap.add_argument('--stale', action='store_true')
    ap.add_argument('--digest', action='store_true')
    a = ap.parse_args()
    # מ-10.11 אין מייל על כל תקלה — רק הסיכום היומי (--digest). --run ו---stale נשארים לבדיקה ידנית
    if a.digest:
        on_digest()
    elif a.run or a.stale:
        print('per-event alerts are off — see --digest')


if __name__ == '__main__':
    sys.exit(main())
