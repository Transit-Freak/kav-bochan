"""Network-free regressions for the archive and Stride paths."""
from datetime import date
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import time
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import backfill_change_dates as dates
import backfill_geo as geo
import stride_change_dates as stride
from compact_lines import materialize

OLD = [['11', 'A', 32., 35.], ['12', 'B', 32., 35.]]
NEW = OLD + [['13', 'C', 32., 35.]]
CASE = dict(rd='100-1-#', a_d='2024-05-01', b_d='2024-05-08',
            a=('11', '12'), b=('11', '12', '13'))


def api(path, **kw):
    if path == 'gtfs_routes':
        return [dict(id=int(kw['date_from'][-2:]), date=kw['date_from'], route_mkt='00100',
                     route_direction='1', route_alternative='#')]
    if path == 'gtfs_rides':
        rid = kw['gtfs_route_id']
        return [dict(id=rid*10+i, gtfs_route_id=rid) for i in range(3)]
    assert path == 'gtfs_ride_stops'
    rows = []
    for r in map(int, kw['gtfs_ride_ids'].split(',')):
        # One minority trip must not move the date.
        stops = NEW if r // 10 >= 5 and r % 10 != 0 else OLD
        for i, (code, name, lat, lon) in enumerate(stops, 1):
            rows.append(dict(gtfs_ride_id=r, stop_sequence=i, gtfs_stop__code=code,
                             gtfs_stop__name=name, gtfs_stop__lat=lat, gtfs_stop__lon=lon))
    return rows[::-1]


class Changes(unittest.TestCase):
    def test_transition(self):
        self.assertEqual(stride.transition(CASE, dates.OB0, dates.OB1, api), ('2024-05-05', NEW))

    def test_denial_is_not_empty_data(self):
        error = HTTPError(geo.S3, 403, 'Forbidden', {}, None)
        with patch('urllib.request.urlopen', side_effect=error) as fetch:
            with self.assertRaises(geo.ArchiveListingDenied):
                geo.list_available_days()
            self.assertEqual(fetch.call_count, 1)

    def test_bad_filter(self):
        def other(path, **kw):
            return [dict(api(path, **kw)[0], date='2000-01-01')]
        with self.assertRaises(ValueError):
            stride.day_stops(CASE['rd'], date(2024, 5, 1), other)

    def test_no_guess_across_hole(self):
        def missing(path, **kw):
            if kw.get('date_from') == '2024-05-04':
                return []
            return api(path, **kw)
        self.assertIsNone(stride.transition(CASE, dates.OB0, dates.OB1, missing))

    def test_missing_stop(self):
        def partial(path, **kw):
            rows = api(path, **kw)
            return [r for r in rows if r.get('stop_sequence') != 2]
        self.assertIsNone(stride.day_stops(CASE['rd'], date(2024, 5, 7), partial))

    def test_resume_and_timeout(self):
        state = {'stride_after': 'a'}
        calls = {'a': CASE, 'b': CASE}
        with patch.object(stride, 'request', side_effect=lambda p, *args, **kw: api(p, **kw)):
            rows = list(stride.scan(calls, state, dates.OB0, dates.OB1, time.time()+60, 0))
        self.assertEqual([r[0] for r in rows], ['b', 'a'])
        self.assertEqual(list(stride.scan(calls, state, dates.OB0, dates.OB1, 0, 0)), [])
        self.assertEqual(state['stride_after'], 'a')

    def test_missing_midpoint_is_not_sampled_forever(self):
        pos = {'lo': 1, 'hi': 5, 'skip': [2, 3] * 45}
        self.assertEqual(dates.next_sample(pos), 4)
        self.assertEqual(pos['skip'], [2, 3])
        pos['skip'].append(4)
        self.assertIsNone(dates.next_sample(pos))

    def test_fallback_is_idempotent_and_preserves_other_checkpoints(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            (root/'lines').mkdir()
            (root/'changes').mkdir()
            state = root/'cd-state.json'
            state.write_text(json.dumps({'pos': {'other': {'lo': 4, 'hi': 6}}}))
            line = root/'lines'/'100-1-H.json'
            line.write_text(json.dumps({'rd': CASE['rd'], 'versions': [
                {'d': CASE['a_d'], 'stops': OLD}, {'d': CASE['b_d'], 'stops': NEW}]}))
            with patch.multiple(dates, OUTDIR=folder, STATE=str(state), DRY=False,
                                T0=time.time(), MAX_MIN=1), \
                 patch.object(dates, 'list_available_days', side_effect=geo.ArchiveListingDenied), \
                 patch.object(stride, 'request', side_effect=lambda p, *args, **kw: api(p, **kw)):
                dates.main()
                dates.main()
            data = materialize(json.loads(line.read_text()))
            self.assertEqual(len(data['versions']), 3)
            self.assertEqual(data['versions'][1]['ac'], ['13'])
            self.assertEqual(data['versions'][1]['d'], '2024-05-05')
            self.assertEqual(len(json.loads((root/'changes/2024-05.json').read_text())['changes']), 1)
            self.assertEqual(json.loads(state.read_text())['pos']['other']['lo'], 4)


if __name__ == '__main__':
    unittest.main()
