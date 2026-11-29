# -*- coding: utf-8 -*-
"""הבדיקה היומית של קובץ ה-GTFS (tools/gtfs_health.py) והשורות שלה בסיכום היומי (alert_failures.gtfs_health_rows).
הרצה: python3 -m pytest -q tests/test_gtfs_health.py"""
import datetime
import io
import json
import os
import sys
import zipfile

TOOLS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools')
sys.path.insert(0, TOOLS)
import alert_failures  # noqa: E402
import gtfs_health  # noqa: E402

STOPS_OK = 'stop_id,stop_code,stop_name,stop_desc,stop_lat,stop_lon\n1,11,א,d,31.8,35.2\n2,22,ב,d,31.7,35.1\n'
STOPS_BROKEN = ('stop_id,stop_code,stop_name,stop_desc,stop_lat,stop_lon\n1,11,א,d,31.8,35.2\n'
                '35135,6158,גבעת התחמושת (צפון)\nגבעת התחמושת (צפון)\n,d,31.79,35.23\n')
ROUTES = 'route_id,agency_id,route_short_name,route_long_name,route_desc,route_type,route_color\n1,3,15,א-ב,1-#,3,\n'


def gtfs(tmp_path, stops, name='g.zip'):
    p = tmp_path / name
    with zipfile.ZipFile(p, 'w') as z:
        z.writestr('stops.txt', stops)
        z.writestr('routes.txt', ROUTES)
        z.writestr('stop_times.txt', 'trip_id,stop_id\nt,1\n')
    return str(p)


def run(tmp_path, day, stops, log):
    files, cases = gtfs_health.check(gtfs(tmp_path, stops, day + '.zip'))
    return gtfs_health.update(log, day, 'x', files, cases)


def test_clean_file_is_ok(tmp_path):
    log, e = run(tmp_path, '2026-11-25', STOPS_OK, {})
    assert e['status'] == 'ok' and e['files'] == {} and e['rows'] == {'routes.txt': 1, 'stops.txt': 2}
    assert 'stop_times.txt' not in e['rows']   # בלי טקסט חופשי — לא נבדק


def test_new_shape_then_known(tmp_path):
    log, e = run(tmp_path, '2026-11-28', STOPS_BROKEN, {})
    assert e['status'] == 'new' and e['new'] == ['stops.txt · mended · 3,1,4']
    assert e['files']['stops.txt'] == {'rows': 2, 'mended': 1, 'dropped': 0, 'long': 0}
    assert e['cases'][0]['raw'][0] == '35135,6158,גבעת התחמושת (צפון)'
    # למחרת אותה צורה — מוכרת, לא נכנסת לסיכום שוב
    log, e2 = run(tmp_path, '2026-11-29', STOPS_BROKEN, log)
    assert e2['status'] == 'known' and e2['new'] == []
    assert [d['d'] for d in log['days']] == ['2026-11-28', '2026-11-29']
    # הרצה חוזרת של אותו יום לא סופרת את עצמה כ"כבר נראה"
    log, e3 = run(tmp_path, '2026-11-28', STOPS_BROKEN, log)
    assert e3['status'] == 'new'


def test_dropped_row_in_new_shape_is_new(tmp_path):
    log, e = run(tmp_path, '2026-11-30', STOPS_OK + '3,33,קטועה\n', {})
    assert e['status'] == 'new' and e['files']['stops.txt']['dropped'] == 1


def test_log_keeps_180_days(tmp_path):
    old = {'days': [{'d': '2026-01-01', 'status': 'ok', 'sigs': []}]}
    log, _ = run(tmp_path, '2026-11-25', STOPS_OK, old)
    assert [d['d'] for d in log['days']] == ['2026-11-25']


def test_digest_rows(tmp_path):
    log, _ = run(tmp_path, '2026-11-28', STOPS_BROKEN, {})
    p = tmp_path / 'gh.json'
    p.write_text(json.dumps(log, ensure_ascii=False), encoding='utf-8')
    rows = alert_failures.gtfs_health_rows(datetime.date(2026, 11, 29), str(p))
    assert len(rows) == 1 and 'מ-28.11' in rows[0] and 'stops.txt: 1 תוקנו' in rows[0] and '6158' in rows[0]
    # שלושה ימים אחרי — כבר לא בסיכום; ואחרי ארבעה ימים בלי בדיקה — "הבדיקה לא רצה"
    assert alert_failures.gtfs_health_rows(datetime.date(2026, 12, 1), str(p)) == []
    stale = alert_failures.gtfs_health_rows(datetime.date(2026, 12, 2), str(p))
    assert len(stale) == 1 and 'הבדיקה האחרונה היא מ-28.11' in stale[0]
    assert 'אין עדיין יומן' in alert_failures.gtfs_health_rows(datetime.date(2026, 12, 2), str(tmp_path / 'none.json'))[0]


def test_workflows_watched_and_checked_out():
    root = os.path.join(TOOLS, '..', '.github', 'workflows')
    assert 'line-changes' in alert_failures.WATCHED and 'gtfs-health' in alert_failures.WATCHED
    yml = io.open(os.path.join(root, 'alert-failures.yml'), encoding='utf-8').read()
    assert 'line-history/data/gtfs-health.json' in yml


def night_files(tmp_path):
    """GTFS ו-TripIdToDate קטנים, כמו קו 408 בתשפ"ז: נסיעה ב-24:30 של שבת. ב-GTFS — 00:30 של ראשון, אבל לתקופה 4–5.12
    הטווח לא זז (ראשון בין 4.12 ל-5.12 — אף פעם); בתקופה הרגילה שמתחילה 13.12 (שבת ראשונה 19.12) הטווח ב-GTFS
    מתחיל כבר ב-13.12 — כך היא פעילה גם בלילה שאחרי 12.12, ביחד עם הנסיעה המיוחדת (×2)"""
    g = tmp_path / 'g.zip'
    with zipfile.ZipFile(g, 'w') as z:
        z.writestr('calendar.txt', 'service_id,sunday,monday,tuesday,wednesday,thursday,friday,saturday,start_date,end_date\n'
                   'A,1,0,0,0,0,0,0,20261129,20261203\nB,1,0,0,0,0,0,0,20261204,20261205\n'
                   'C,1,0,0,0,0,0,0,20261213,20261213\nD,1,0,0,0,0,0,0,20261213,20261227\n')
        z.writestr('routes.txt', 'route_id,agency_id,route_short_name,route_long_name,route_desc,route_type,route_color\n'
                   '36702,3,408,x,12408-3-א,3,\n')
        z.writestr('trips.txt', 'route_id,service_id,trip_id\n36702,A,9_291126\n36702,B,9_041226\n36702,C,9_121226\n36702,D,9_131226\n')
        z.writestr('stop_times.txt', 'trip_id,arrival_time,departure_time,stop_id,stop_sequence\n'
                   '9_291126,00:30:00,00:30:00,1,1\n9_041226,00:30:00,00:30:00,1,1\n9_121226,00:30:00,00:30:00,1,1\n'
                   '9_131226,00:30:00,00:30:00,1,1\n')
    t = tmp_path / 'TripIdToDate.zip'
    with zipfile.ZipFile(t, 'w') as z:
        z.writestr('TripIdToDate.txt', 'LineDetailRecordId,OfficeLineId,Direction,LineAlternative,FromDate,ToDate,TripId,DayInWeek,DepartureTime\n'
                   '36702,12408,3,א,30/10/2026 00:00:00,03/12/2026 00:00:00,9,7,24:30,\n'
                   '36702,12408,3,א,04/12/2026 00:00:00,05/12/2026 00:00:00,9,7,24:30,\n'
                   '36702,12408,3,א,12/12/2026 00:00:00,12/12/2026 00:00:00,9,7,24:30,\n'
                   '36702,12408,3,א,13/12/2026 00:00:00,01/01/2200 00:00:00,9,7,24:30,\n')
    return str(g), str(t)


def test_night_check_finds_lost_and_doubled(tmp_path):
    g, t = night_files(tmp_path)
    r = gtfs_health.night_check(g, t)
    assert r['nights']['2026-12-05']['missing'] == 1 and r['nights']['2026-12-05']['extra'] == 0
    assert r['nights']['2026-12-12']['extra'] == 1 and r['nights']['2026-12-12']['missing'] == 0
    assert set(r['nights']) == {'2026-12-05', '2026-12-12'}   # 28.11 (לפני הקובץ), 19.12 ו-26.12 — תקינים
    assert r['nights']['2026-12-05']['ex'][0] == {'kind': 'missing', 'line': '12408-3-א', 'time': '00:30', 'n': 1}


def test_night_check_reinforcements_are_not_missing(tmp_path):
    """ב-TripIdToDate כל תגבור הוא נסיעה נפרדת, וב-GTFS אחת — זה לא חוסר"""
    g, t = night_files(tmp_path)
    t2 = tmp_path / 't2.zip'
    with zipfile.ZipFile(t) as a, zipfile.ZipFile(t2, 'w') as b:
        txt = a.read('TripIdToDate.txt').decode()
        txt += '36702,12408,3,א,30/10/2026 00:00:00,03/12/2026 00:00:00,10,7,24:30,\n'
        b.writestr('TripIdToDate.txt', txt)
    r = gtfs_health.night_check(g, str(t2))
    assert '2026-11-28' not in r['nights'] and r['missing'] == 1


def test_digest_night_row(tmp_path):
    g, t = night_files(tmp_path)
    nights = gtfs_health.night_check(g, t)
    for x in nights['nights'].values():
        x['odd'] = True
    log, _ = gtfs_health.update({}, '2026-11-29', 'x', {}, [], nights)
    p = tmp_path / 'gh.json'
    p.write_text(json.dumps(log, ensure_ascii=False), encoding='utf-8')
    rows = alert_failures.gtfs_health_rows(datetime.date(2026, 11, 29), str(p))
    assert len(rows) == 1 and 'בלילה שאחרי 05.12: 1 חסרות' in rows[0] and '12408-3-א, 00:30' in rows[0]
    # אחרי שהלילות עברו — כבר לא בסיכום
    assert not [r for r in alert_failures.gtfs_health_rows(datetime.date(2026, 12, 13), str(p)) if 'אחרי חצות' in r]
