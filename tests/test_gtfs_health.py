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
