#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""בדיקה יומית של קובץ ה-GTFS של משרד התחבורה (שלמה 29.11.2026).

ב-28.11 הגיע קובץ עם ירידות שורה בתוך שמות של תחנות (stops.txt ו-translations.txt), והבנייה של "מצגת לשינוי
בקו" נפלה שני לילות בלי שאיש ידע. הקורא המשותף (gtfs_zip) מתקן רשומה שבורה או פוסל אותה, אבל מנגנון כזה
יכול לפגוש מבנה שלא נבדק — ולכן כל לילה:
  1. קוראים את כל הקבצים הקטנים של הקובץ היומי דרך הקורא המשותף (stop_times ו-shapes — בלי: אין בהם טקסט
     חופשי, וגם אין כלי שמתקן בהם).
  2. רושמים ביומן (OUT, ברירת מחדל line-history/data/gtfs-health.json) שורה ליום: לכל קובץ — כמה שורות,
     כמה רשומות תוקנו, כמה נפסלו וכמה ארוכות מדי, והשורות הגולמיות של כל מקרה.
  3. קובעים מצב: ok (אין כלום) · known (רשומות שבורות בצורה שכבר ראינו) · new (צורה שלא ראינו — רשומה שתוקנה,
     נפסלה או ארוכה מדי). new ו"היומן לא התעדכן" נכנסים לסיכום היומי במייל (alert_failures.py).
צורה = הקובץ, סוג המקרה ומספר השדות בכל אחת מהשורות הגולמיות (למשל stops.txt · mended · 3,1,1,7).

  python3 tools/gtfs_health.py [YYYY-MM-DD | path/to/gtfs.zip]   ברירת מחדל: הקובץ האחרון בארכיון (היום או אתמול)
"""
import datetime
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gtfs_zip  # noqa: E402

OUT = os.environ.get('OUT', 'line-history/data/gtfs-health.json')
KEEP_DAYS = 180
SKIP = {'stop_times.txt', 'shapes.txt'}


def sig(name, c):
    return f"{name} · {c['kind']} · {','.join(map(str, c['sig']))}"


def check(src):
    """src — כתובת או נתיב של zip. מחזיר {file: {rows, mended, dropped, long}} ורשימת מקרים."""
    m = gtfs_zip.central_dir(src)
    files, cases = {}, []
    for name in sorted(m):
        if name in SKIP or not name.endswith('.txt'):
            continue
        _, rd = gtfs_zip.member_rows(src, m, name)
        n = sum(1 for _ in rd)
        st = gtfs_zip.STATS.get(name, {})
        files[name] = {'rows': n, **{k: st.get(k, 0) for k in ('mended', 'dropped', 'long')}}
        cases += [dict(c, file=name) for c in st.get('cases', [])]
    return files, cases


def classify(cases, files, known):
    """מצב היום, והצורות החדשות. known — הצורות שכבר נראו בימים קודמים."""
    # רק צורה שלא ראינו היא "חדשה" — כך אותו מקרה לא נכנס לסיכום כל יום מחדש (הוא נשאר ביומן, עם המספרים).
    # רשומה שנפסלה או שורה ארוכה מדי בצורה חדשה — גם הן "new", כי הצורה שלהן חדשה
    new = sorted({sig(c['file'], c) for c in cases} - set(known))
    if new:
        return 'new', new
    return ('known' if any(f['mended'] or f['dropped'] or f['long'] for f in files.values()) else 'ok'), []


def update(log, day, src, files, cases):
    # "מוכרת" — רק מה שנראה בימים שלפני היום הזה (גם בהרצה חוזרת של יום ישן)
    known = sorted({s for e in log.get('days', []) if e['d'] < day for s in e.get('sigs', [])})
    status, new = classify(cases, files, known)
    entry = {'d': day, 'src': src, 'status': status, 'new': new, 'sigs': sorted({sig(c['file'], c) for c in cases}),
             'files': {k: v for k, v in files.items() if v['mended'] or v['dropped'] or v['long']},
             'rows': {k: v['rows'] for k, v in files.items()}, 'cases': cases}
    days = [e for e in log.get('days', []) if e['d'] != day] + [entry]
    days.sort(key=lambda e: e['d'])
    cut = (datetime.date.fromisoformat(day) - datetime.timedelta(days=KEEP_DAYS)).isoformat()
    return {'gen': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
            'days': [e for e in days if e['d'] >= cut]}, entry


def latest_day():
    today = datetime.date.today()
    for back in range(4):
        d = today - datetime.timedelta(days=back)
        try:
            gtfs_zip.http(gtfs_zip.archive_url(d), 'bytes=0-0', tries=1)
            return d
        except OSError:
            continue
    raise SystemExit('אין קובץ GTFS בארכיון בארבעת הימים האחרונים')


def main():
    arg = sys.argv[1] if len(sys.argv) > 1 else ''
    if arg.endswith('.zip'):
        src, day = arg, os.environ.get('DAY') or datetime.date.today().isoformat()
    else:
        d = datetime.date.fromisoformat(arg) if arg else latest_day()
        src, day = gtfs_zip.archive_url(d), d.isoformat()
    files, cases = check(src)
    try:
        log = json.load(open(OUT, encoding='utf-8'))
    except (OSError, ValueError):
        log = {}
    log, e = update(log, day, src if '://' in src else os.path.basename(src), files, cases)
    os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
    json.dump(log, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    word = {'ok': 'תקין', 'known': 'רשומות שבורות בצורה מוכרת', 'new': 'משהו חדש — ייכנס לסיכום היומי'}[e['status']]
    print(f"GTFS {day}: {word}")
    for name, f in e['files'].items():
        print(f"  {name}: {f['mended']} תוקנו · {f['dropped']} נפסלו · {f['long']} ארוכות מדי (מתוך {f['rows']:,})")
    for s in e['new']:
        print(f"  צורה חדשה: {s}")


if __name__ == '__main__':
    main()
