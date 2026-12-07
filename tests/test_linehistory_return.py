# -*- coding: utf-8 -*-
"""חלופה שחוזרת לפיד אחרי ביטול או אחרי שנים בלי תיעוד (tools/linehistory.py).

המקרה שהוביל לבדיקה: 52004-2-3 (קו 4 באר שבע) תועדה רק מהארכיון עד 2017, וחזרה
לפיד ב-07.12.2026 — עם נסיעות בלי shape_id. הסורק היומי דילג עליה (רק נסיעות עם
שרטוט נכנסו למצב), והאתר המשיך להציג אותה "מבוטלת מאז 2017".
הרצה: python3 -m pytest tests/test_linehistory_return.py -q"""
import json
import os
import subprocess
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
TOOL = os.path.join(ROOT, 'tools', 'linehistory.py')
INDEX = os.path.join(ROOT, 'tools', 'rebuild_lines_index.py')
sys.path.insert(0, os.path.join(ROOT, 'tools'))
from endpoint_kind import endpoint_kind  # noqa: E402

STOPS = {  # stop_id: (code, name, lat, lon)
    '1': ('101', 'אלף', 31.25, 34.79), '2': ('102', 'בית', 31.251, 34.791),
    '3': ('103', 'גימל', 31.252, 34.792), '4': ('104', 'דלת', 31.253, 34.793),
    '5': ('105', 'הא', 31.254, 34.794),
    **{str(i): (str(100 + i), f'תחנה {i}', 31.2 + i / 1000, 34.7 + i / 1000) for i in range(6, 20)},
}
RET = '52004-2-3'
OTHER = '10001-1-0'


def write(path, header, rows):
    with open(path, 'w', encoding='utf-8') as f:
        f.write(','.join(header) + '\n')
        for r in rows:
            f.write(','.join(str(x) for x in r) + '\n')


def gtfs(d, ret_stops=None, ret_shape=False, pickup_last=False):
    """פיד מינימלי: קו פעיל אחד תמיד, ו-52004-2-3 כשמבקשים (עם או בלי שרטוט)."""
    os.makedirs(d, exist_ok=True)
    write(f'{d}/agency.txt', ['agency_id', 'agency_name'], [['32', 'דן באר שבע']])
    write(f'{d}/stops.txt', ['stop_id', 'stop_code', 'stop_name', 'stop_desc', 'stop_lat', 'stop_lon', 'location_type'],
          [[i, c, n, 'רחוב: x עיר: באר שבע רציף:  קומה: ', la, lo, '0'] for i, (c, n, la, lo) in STOPS.items()])
    routes = [['900', '32', '1', 'אלף-באר שבע<->גימל-באר שבע-10', OTHER, '3']]
    trips = [['900', 'S', 'T900', 'גימל', '0', 'SH900', '1']]
    st = [['T900', '06:00:00', '06:00:00', s, i + 1, '0', '0'] for i, s in enumerate(['1', '2', '3'])]
    shapes = [['SH900', la, lo, i + 1] for i, (la, lo) in enumerate([(31.25, 34.79), (31.251, 34.791), (31.252, 34.792)])]
    if ret_stops:
        routes.append(['153', '32', '4', 'הא-באר שבע<->אלף-באר שבע-23', RET, '3'])
        for t in ('82420', '82421'):
            trips.append(['153', 'S', t, 'אלף', '1', 'SH153' if ret_shape else '', '1'])
            st += [[t, '05:10:00', '05:10:00', s, i + 1, '1' if (pickup_last and i == len(ret_stops) - 1) else '0', '0']
                   for i, s in enumerate(ret_stops)]
        if ret_shape:
            shapes += [['SH153', STOPS[s][2], STOPS[s][3], i + 1] for i, s in enumerate(ret_stops)]
    write(f'{d}/routes.txt', ['route_id', 'agency_id', 'route_short_name', 'route_long_name', 'route_desc', 'route_type'], routes)
    write(f'{d}/trips.txt', ['route_id', 'service_id', 'trip_id', 'trip_headsign', 'direction_id', 'shape_id', 'wheelchair_accessible'], trips)
    write(f'{d}/stop_times.txt', ['trip_id', 'arrival_time', 'departure_time', 'stop_id', 'stop_sequence', 'pickup_type', 'drop_off_type'], st)
    write(f'{d}/shapes.txt', ['shape_id', 'shape_pt_lat', 'shape_pt_lon', 'shape_pt_sequence'], shapes)
    write(f'{d}/calendar.txt', ['service_id', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'start_date', 'end_date'],
          [['S', 1, 1, 1, 1, 1, 1, 0, '20260101', '20271231']])


def run(tmp, day, **kw):
    g = os.path.join(tmp, 'g-' + day)
    gtfs(g, **kw)
    out = os.path.join(tmp, 'data')
    env = {**os.environ, 'OUTDIR': out, 'TODAY': day, 'UNKDIR': os.path.join(tmp, 'unk'), 'MAIN': os.path.join(tmp, 'none.json'),
           'BUS_STOPS': os.path.join(tmp, 'none.geojson')}
    for k in ('STOPS', 'STOP_TIMES', 'TRIPS', 'ROUTES', 'SHAPES', 'AGENCY', 'CALENDAR'):
        env[k] = f'{g}/{k.lower()}.txt'
    r = subprocess.run([sys.executable, TOOL], env=env, cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    return out, r.stdout


def line(out, rd=RET):
    return json.load(open(f'{out}/lines/{rd.replace("#", "H")}.json', encoding='utf-8'))


def archive_file(out):
    """קובץ שנוצר מהארכיון בלבד (כמו import_early_history.py): נראה לאחרונה ב-2017."""
    os.makedirs(f'{out}/lines', exist_ok=True)
    lf = {'rd': RET, 'line': '4', 'dest': 'ישן', 'op': 'מטרודן', 'ty': '', 'historicalOnly': True, 'versions': [
        {'d': '2015-09-11', 'k': 'snapshot', 'src': 'obusOld', 'stops': [['105', 'הא', 31.254, 34.794], ['101', 'אלף', 31.25, 34.79]], 'shp': ''},
        {'d': '2017-05-18', 'k': 'freq', 'src': 'obusOld', 'stops': [], 'shp': '', 'note': 'ירדו: 05:10'},
        {'d': '2017-06-01', 'k': 'snapshot', 'src': 'obusOld', 'stops': [], 'shp': '', 'hid': True},
    ]}
    json.dump(lf, open(f'{out}/lines/52004-2-3.json', 'w', encoding='utf-8'), ensure_ascii=False)


def test_archived_variant_that_returns_without_shape_is_active_again(tmp_path):
    tmp = str(tmp_path)
    out = os.path.join(tmp, 'data')
    run(tmp, '2026-12-05')                      # בסיס: רק הקו האחר
    archive_file(out)
    run(tmp, '2026-12-06')                      # עוד יום רגיל — החלופה לא בפיד
    assert [v['k'] for v in line(out)['versions']][-1] == 'snapshot'

    # 07.12: החלופה חוזרת, נסיעות בלי שרטוט
    out, log = run(tmp, '2026-12-07', ret_stops=['5', '4', '1'])
    lf = line(out)
    v = lf['versions'][-1]
    assert v['d'] == '2026-12-07' and v['k'] == 'new' and v.get('ret') == 1
    assert v['note'].startswith('החלופה חזרה') and '01.06.2017' in v['note']
    assert [s[0] for s in v['stops']] == ['105', '104', '101'] and v['shp'] == ''
    assert 'historicalOnly' not in lf and lf['op'] == 'דן באר שבע'
    state = json.load(open(f'{out}/state-routes.json', encoding='utf-8'))
    assert state[RET].get('nsh') == 1
    ch = json.load(open(f'{out}/changes/2026-12.json', encoding='utf-8'))['changes']
    assert [c for c in ch if c['rd'] == RET] == [{'d': '2026-12-07', 'rd': RET, 'line': '4', 'op': 'דן באר שבע', 'k': 'new', 'ret': 1, 'sd': '2017-06-01'}]
    idx = {e['rd']: e for e in json.load(open(f'{out}/lines.json', encoding='utf-8'))['lines']}
    assert idx[RET]['lk'] == 'new' and idx[RET]['ld'] == '2026-12-07'

    # 08.12: השרטוט מתפרסם, אותן תחנות — משלימים אותו בשקט, בלי אירוע
    out, _ = run(tmp, '2026-12-08', ret_stops=['5', '4', '1'], ret_shape=True)
    lf = line(out)
    assert [v['d'] for v in lf['versions']][-1] == '2026-12-07'
    assert lf['versions'][-1]['shp'] != ''

    # 20.12: מסלול אחר — נרשם כמו כל שינוי
    out, _ = run(tmp, '2026-12-20', ret_stops=['5', '3', '2', '1'], ret_shape=True)
    v = line(out)['versions'][-1]
    assert v['d'] == '2026-12-20' and v['k'] not in ('new', 'redraw') and 'ret' not in v
    assert [s[0] for s in v['stops']] == ['105', '103', '102', '101']


def test_shapeless_variant_without_change_records_no_spurious_event(tmp_path):
    tmp = str(tmp_path)
    run(tmp, '2026-12-05', ret_stops=['5', '4', '1'])      # בסיס, כבר בלי שרטוט
    out, _ = run(tmp, '2026-12-06', ret_stops=['5', '4', '1'])
    assert [v['k'] for v in line(out)['versions']] == ['baseline']
    # השרטוט מגיע בלי שינוי בתחנות — לא "שינוי מסלול" ולא "תיקון שרטוט"
    out, _ = run(tmp, '2026-12-07', ret_stops=['5', '4', '1'], ret_shape=True)
    assert [v['k'] for v in line(out)['versions']] == ['baseline']


def test_brand_new_variant_is_still_new(tmp_path):
    tmp = str(tmp_path)
    run(tmp, '2026-12-05')
    out, _ = run(tmp, '2026-12-06', ret_stops=['5', '4', '1'], ret_shape=True)
    v = line(out)['versions'][-1]
    assert v['k'] == 'new' and v['note'] == 'וריאנט חדש ברישום' and 'ret' not in v


def test_index_drops_stale_historical_flag_and_uses_hidden_sightings(tmp_path):
    out = str(tmp_path)
    os.makedirs(f'{out}/lines')
    lf = {'rd': 'X-1-0', 'line': '4', 'versions': [
        {'d': '2017-05-18', 'k': 'freq'}, {'d': '2017-06-01', 'k': 'snapshot', 'hid': True}]}
    json.dump(lf, open(f'{out}/lines/X-1-0.json', 'w'))
    json.dump({'gen': '2026-12-07', 'lines': [{'rd': 'X-1-0', 'historicalOnly': True}]}, open(f'{out}/lines.json', 'w'))
    r = subprocess.run([sys.executable, INDEX], env={**os.environ, 'OUTDIR': out}, cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    e = json.load(open(f'{out}/lines.json'))['lines'][0]
    assert 'historicalOnly' not in e
    assert e['ld'] == '2017-06-01' and e['v'] == 1


def test_endpoint_kind_extension_only_when_old_route_is_kept():
    old = list('abcdefgh')
    assert endpoint_kind(old, old + ['x', 'y', 'z']) == 'extend'
    assert endpoint_kind(old, ['x', 'y', 'z'] + old) == 'extend'
    assert endpoint_kind(old, old[:5]) == 'shorten'
    # כמו 52004-2-3 ב-20.12: רק תחנת המוצא משותפת, והמסלול ארוך יותר — מסלול אחר, לא הארכה
    assert endpoint_kind(old, ['a'] + [str(i) for i in range(12)]) == 'route'
    # רוב התחנות נשארו וקצה אחד הוחלף
    assert endpoint_kind(old, old[:-1] + ['x', 'y', 'z']) == 'terminal'
    # שם זהה עם מק"ט אחר נחשב אותה תחנה
    assert endpoint_kind(old, ['A'] + old[1:] + ['x', 'y', 'z'], lambda p, q: p.lower() == q.lower()) == 'extend'


def test_replaced_route_is_route_change_with_new_ends_and_no_bogus_boarding_note(tmp_path):
    tmp = str(tmp_path)
    old = ['5', '6', '7', '8', '9', '10', '1']
    new = ['5', '11', '12', '13', '14', '15', '16', '17', '18', '19']
    run(tmp, '2026-12-05', ret_stops=old, ret_shape=True)
    out, _ = run(tmp, '2026-12-20', ret_stops=new, ret_shape=True, pickup_last=True)
    v = line(out)['versions'][-1]
    assert v['k'] == 'route'
    assert 'מסלול חדש: הא – תחנה 19 (קודם: הא – אלף)' in v['note']
    assert 'איסוף' not in v['note']


def test_real_boarding_change_on_a_kept_stop_is_still_noted(tmp_path):
    tmp = str(tmp_path)
    run(tmp, '2026-12-05', ret_stops=['5', '4', '1'], ret_shape=True)
    out, _ = run(tmp, '2026-12-06', ret_stops=['5', '4', '1'], ret_shape=True, pickup_last=True)
    v = line(out)['versions'][-1]
    assert v['k'] == 'board' and 'אלף — השתנתה מאיסוף והורדה להורדה בלבד' in v['note']
