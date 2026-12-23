"""get-gtfs/legacy.py: קובץ בפורמט החדש של משרד התחבורה → הפורמט הישן."""
import csv
import gzip
import io
import json
import os
import subprocess
import sys
import zipfile

LEG = os.path.join(os.path.dirname(__file__), '..', '.github', 'actions', 'get-gtfs', 'legacy.py')


def _zip(path, files):
    with zipfile.ZipFile(path, 'w') as z:
        for n, rows in files.items():
            b = io.StringIO()
            csv.writer(b).writerows(rows)
            z.writestr(n, b.getvalue())


def _rows(path, name):
    with zipfile.ZipFile(path) as z:
        return list(csv.DictReader(io.TextIOWrapper(z.open(name), 'utf-8-sig')))


def test_convert_new_format(tmp_path):
    m = tmp_path / 'map.json.gz'
    m.write_bytes(gzip.compress(json.dumps({'7641': ['49010-1-#', 'הבושם/האומן-קרית מלאכי<->רובע טו-קרית מלאכי-1#']}).encode()))
    z = tmp_path / 'g.zip'
    _zip(z, {
        'routes.txt': [['route_id', 'agency_id', 'route_short_name', 'route_long_name', 'route_desc', 'route_type'],
                       ['7641', '25', '10', 'הבושם/האומן - רובע ט""ו', '', '3'], ['9', '25', '99', 'חדש', '', '3']],
        'calendar_dates.txt': [['service_id', 'date', 'exception_type'], ['20261224', '20261224', '1']],
        'stops.txt': [['stop_id', 'stop_code', 'stop_name', 'stop_desc'], ['23161', '38053', 'פנקס/שלמה המלך', 'Street: פנקס 4 City: לוד Platform:  Floor:']],
        'trips.txt': [['route_id', 'service_id', 'trip_id'], ['7641', '20261224', '1']],
        'translations.txt': [['table_name', 'field_name', 'language', 'translation', 'record_id', 'record_sub_id', 'field_value'],
                             ['stops', 'stop_name', 'EN', 'Pinkas', '23161', '', '']],
    })
    subprocess.run([sys.executable, '-I', LEG, 'convert', str(z), str(m)], check=True)
    r = _rows(z, 'routes.txt')
    assert r[0]['route_desc'] == '49010-1-#' and '<->' in r[0]['route_long_name']
    assert r[1]['route_desc'] == ''
    c = _rows(z, 'calendar.txt')[0]
    assert c['service_id'] == '20261224' and c['thursday'] == '1' and c['sunday'] == '0' and c['start_date'] == c['end_date'] == '20261224'
    assert _rows(z, 'stops.txt')[0]['stop_desc'].startswith('רחוב: פנקס 4 עיר: לוד')
    t = _rows(z, 'translations.txt')[0]
    assert (t['trans_id'], t['lang'], t['translation']) == ('פנקס/שלמה המלך', 'EN', 'Pinkas')


def test_old_format_untouched(tmp_path):
    z = tmp_path / 'g.zip'
    _zip(z, {'routes.txt': [['route_id', 'route_desc'], ['1', '67001-1-#']], 'calendar.txt': [['service_id'], ['1']]})
    before = z.read_bytes()
    subprocess.run([sys.executable, '-I', LEG, 'convert', str(z), '/nonexistent'], check=True)
    assert z.read_bytes() == before


def test_map(tmp_path):
    z = tmp_path / 'g.zip'
    _zip(z, {'routes.txt': [['route_id', 'route_long_name', 'route_desc'], ['1', 'א-ב<->ג-ד-1#', '67001-1-#']], 'calendar.txt': [['service_id'], ['1']]})
    out = tmp_path / 'm.json.gz'
    subprocess.run([sys.executable, '-I', LEG, 'map', str(z), str(out)], check=True)
    assert json.loads(gzip.decompress(out.read_bytes())) == {'1': ['67001-1-#', 'א-ב<->ג-ד-1#']}
