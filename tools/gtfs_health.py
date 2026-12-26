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
  4. הנסיעות שאחרי חצות: TripIdToDate (הקובץ השני של המשרד) מול ה-GTFS — night_check. בדיקה בלבד; מ-01.12 "מצגת לשינוי
     בקו" מתקנת אותן זמנית לפי אותו קובץ (שלמה 01.12 — night_fix ב-line_changes.py, עם הערה בלוח).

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


TID_NAME = 'TripIdToDate.zip'
ODD_MIN = 30   # לילה עם לפחות כך הפרשים (ושלוש פעמים לילה רגיל) — נכנס לסיכום
WD_TID = {1: 6, 2: 0, 3: 1, 4: 2, 5: 3, 6: 4, 7: 5}   # DayInWeek של המשרד (1 ראשון … 7 שבת) → weekday() של פייתון


def tid_url(gtfs_url):
    """הקובץ השני של המשרד, TripIdToDate (מתי כל נסיעה פעילה, בשעה של יום השירות — 24:30 = 00:30 בלילה שאחריו),
    באותה תיקייה בארכיון"""
    return gtfs_url.rsplit('/', 1)[0] + '/' + TID_NAME


def night_check(src, tid):
    """הנסיעות שאחרי חצות (00:00–02:59): מה ש-TripIdToDate אומר מול מה שקובץ ה-GTFS אומר (שלמה 29.11 — בדיקה בלבד,
    בלי לשנות את האתר). במעבר ל-GTFS המשרד הופך 24:30 של שבת ל-00:30 של ראשון, אבל לא מזיז את טווח התאריכים; כך
    נסיעות של הלילה האחרון בתקופה נעלמות (408 במוצ"ש 5.12) ונסיעות של התקופה הבאה מתחילות לילה מוקדם מדי (×2 במוצ"ש
    12.12). מספרי הנסיעות לא תמיד זהים בשני הקבצים, ולכן משווים ספירה: לכל חלופה (route_id = LineDetailRecordId),
    תאריך ושעת יציאה — כמה נסיעות יש בכל קובץ.
    מחזיר {'missing': n, 'extra': n, 'nights': {הערב שלפני: {missing, extra, lines}}, 'examples': [...]}"""
    from collections import Counter
    one = datetime.timedelta(days=1)
    m = gtfs_zip.central_dir(src)
    h, rd = gtfs_zip.member_rows(src, m, 'calendar.txt')
    wd = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
    cal = {}
    p = lambda x: datetime.datetime.strptime(x, '%Y%m%d').date()  # noqa: E731
    for r in rd:
        cal[r[h['service_id']]] = (p(r[h['start_date']]), p(r[h['end_date']]), {i for i, k in enumerate(wd) if r[h[k]] == '1'})
    start, end = min(v[0] for v in cal.values()), max(v[1] for v in cal.values())

    def dates(s, e, wds):
        d, out = max(s, start), set()
        while d <= min(e, end):
            if d.weekday() in wds:
                out.add(d)
            d += one
        return out
    h, rd = gtfs_zip.member_rows(src, m, 'routes.txt')
    desc = {r[h['route_id']]: r[h['route_desc']] for r in rd}
    h, rd = gtfs_zip.member_rows(src, m, 'trips.txt')
    trip = {r[h['trip_id']]: (r[h['route_id']], r[h['service_id']]) for r in rd}
    first = {}

    def cb(chunk, st={'rest': b''}):
        data = st['rest'] + chunk
        ls = data.split(b'\n')
        st['rest'] = ls.pop()
        for ln in ls:
            f = ln.split(b',', 5)
            if len(f) > 4 and f[4].strip() == b'1' and f[2][:2] in (b'00', b'01', b'02'):
                first[f[0].decode()] = f[2][:5].decode()
    gtfs_zip.stream_member(src, m, 'stop_times.txt', cb)
    g = Counter()
    for t, hm in first.items():
        if t in trip and trip[t][1] in cal:
            for d in dates(*cal[trip[t][1]]):
                g[(trip[t][0], d, hm)] += 1
    mt = gtfs_zip.central_dir(tid)
    buf = []
    gtfs_zip.stream_member(tid, mt, list(mt)[0], buf.append)
    lines = b''.join(buf).decode('utf-8-sig', 'replace').splitlines()
    hd = {k: i for i, k in enumerate(lines[0].split(','))}
    pd = lambda x: datetime.datetime.strptime(x[:10], '%d/%m/%Y').date()  # noqa: E731
    per_trip, rids = {}, set()
    for ln in lines[1:]:
        f = ln.split(',')
        if len(f) < len(hd) - 1:
            continue
        rids.add(f[hd['LineDetailRecordId']])
        tm = f[hd['DepartureTime']]
        if not tm[:2].isdigit() or 3 <= int(tm[:2]) % 24:   # רק 00:00–02:59 (או 24:00–26:59)
            continue
        hh, late = int(tm[:2]), int(tm[:2]) >= 24
        hm = f'{hh - 24 if late else hh:02d}{tm[2:5]}'
        ev = dates(pd(f[hd['FromDate']]) + (one if late else datetime.timedelta()),
                   pd(f[hd['ToDate']]) + (one if late else datetime.timedelta()),
                   {(WD_TID.get(int(f[hd['DayInWeek']]), -9) + (1 if late else 0)) % 7})
        k = (f[hd['TripId']], f[hd['LineDetailRecordId']], hm)
        per_trip.setdefault(k, set()).update(ev)
    w = Counter()
    for (_t, rid, hm), ds in per_trip.items():
        for d in ds:
            w[(rid, d, hm)] += 1
    nights = {}
    tot = {'missing': 0, 'extra': 0}
    # רק חלופות שמופיעות ב-TripIdToDate (בלי הרכבת, שאין לה שם רשומות)
    for key in sorted((set(w) | set(g)), key=lambda k: (k[1], k[0], k[2])):
        rid, d, hm = key
        if rid not in rids:
            continue
        # חסרה: דקה שיש ב-TripIdToDate ואין בכלל ב-GTFS. עודפת: יותר נסיעות באותה דקה ב-GTFS (×2). ב-TripIdToDate כל
        # תגבור הוא נסיעה נפרדת וב-GTFS לרוב אחת (מספר האוטובוסים בא מהרישוי) — לכן יותר ב-TripIdToDate זה לא חוסר
        for kind, n in (('missing', w[key] if not g[key] else 0), ('extra', g[key] - w[key])):
            if n <= 0:
                continue
            if d == start:   # הלילה שלפני תחילת הקובץ — חלקו לא בקובץ
                continue
            ev = (d - one).isoformat()
            x = nights.setdefault(ev, {'missing': 0, 'extra': 0, 'lines': set(), 'ex': []})
            x[kind] += n
            x['lines'].add(desc.get(rid, rid))
            tot[kind] += n
            if len(x['ex']) < 6:
                x['ex'].append({'kind': kind, 'line': desc.get(rid, rid), 'time': hm, 'n': n})
    # לילה חריג: הרבה יותר הפרשים מבלילה רגיל באותו קובץ (בלילה רגיל יש כמה הפרשים קטנים — תגבורים ונסיעות כפולות)
    # כל הערבים בקובץ, גם אלה בלי הפרשים (0)
    n_ev = max(1, (end - start).days)
    tots = sorted([x['missing'] + x['extra'] for x in nights.values()] + [0] * max(0, n_ev - len(nights)))
    base = tots[len(tots) // 2] if tots else 0
    for x in nights.values():
        x['lines'] = len(x['lines'])
        x['odd'] = x['missing'] + x['extra'] >= max(ODD_MIN, 3 * base)
    return dict(tot, base=base, nights=dict(sorted(nights.items())))


def classify(cases, files, known):
    """מצב היום, והצורות החדשות. known — הצורות שכבר נראו בימים קודמים."""
    # רק צורה שלא ראינו היא "חדשה" — כך אותו מקרה לא נכנס לסיכום כל יום מחדש (הוא נשאר ביומן, עם המספרים).
    # רשומה שנפסלה או שורה ארוכה מדי בצורה חדשה — גם הן "new", כי הצורה שלהן חדשה
    new = sorted({sig(c['file'], c) for c in cases} - set(known))
    if new:
        return 'new', new
    return ('known' if any(f['mended'] or f['dropped'] or f['long'] for f in files.values()) else 'ok'), []


def update(log, day, src, files, cases, nights=None):
    # "מוכרת" — רק מה שנראה בימים שלפני היום הזה (גם בהרצה חוזרת של יום ישן)
    known = sorted({s for e in log.get('days', []) if e['d'] < day for s in e.get('sigs', [])})
    status, new = classify(cases, files, known)
    entry = {'d': day, 'src': src, 'status': status, 'new': new, 'sigs': sorted({sig(c['file'], c) for c in cases}),
             'files': {k: v for k, v in files.items() if v['mended'] or v['dropped'] or v['long']},
             'rows': {k: v['rows'] for k, v in files.items()}, 'cases': cases}
    if nights is not None:
        entry['nights'] = nights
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
    nights = None
    local_tid = os.environ.get('TID_URL')
    if '://' in src or local_tid or os.environ.get('COMPARE_NIGHTS') == 'true':
        try:
            # A live companion is supplied only for a matched official download.
            # Otherwise use the archive of this specific date, never today's by default.
            base = src if '://' in src else gtfs_zip.archive_url(datetime.date.fromisoformat(day))
            nights = night_check(src, local_tid or tid_url(base))
        except Exception as e:  # noqa: BLE001 — בלי TripIdToDate (או קובץ פגום) הבדיקה הראשית ממשיכה
            nights = {'unavailable': type(e).__name__}
            print(f'  בדיקת הנסיעות שאחרי חצות לא רצה: {type(e).__name__}: {e}')
    try:
        log = json.load(open(OUT, encoding='utf-8'))
    except (OSError, ValueError):
        log = {}
    log, e = update(log, day, src if '://' in src else os.path.basename(src), files, cases, nights)
    os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
    json.dump(log, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    word = {'ok': 'תקין', 'known': 'רשומות שבורות בצורה מוכרת', 'new': 'משהו חדש — ייכנס לסיכום היומי'}[e['status']]
    print(f"GTFS {day}: {word}")
    for name, f in e['files'].items():
        print(f"  {name}: {f['mended']} תוקנו · {f['dropped']} נפסלו · {f['long']} ארוכות מדי (מתוך {f['rows']:,})")
    for s in e['new']:
        print(f"  צורה חדשה: {s}")
    if nights and not nights.get('unavailable'):
        print(f"  נסיעות אחרי חצות, TripIdToDate מול GTFS: {nights['missing']} חסרות · {nights['extra']} עודפות")
        for ev, n in nights['nights'].items():
            if n['odd']:
                print(f"    הלילה שאחרי {ev}: {n['missing']} חסרות · {n['extra']} עודפות · {n['lines']} חלופות")


if __name__ == '__main__':
    main()
