"""The live TripIdToDate file must belong to the selected GTFS snapshot."""
import datetime
from email.utils import formatdate
import importlib.util
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile


ROOT = Path(__file__).resolve().parents[1]


def module(name, rel):
    spec = importlib.util.spec_from_file_location(name, ROOT / rel)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


tid = module('trip_dates', '.github/actions/get-gtfs/trip_dates.py')
health = module('gtfs_health', 'tools/gtfs_health.py')
alert = module('alert_failures', 'tools/alert_failures.py')


class NightComparison(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.primary = Path(folder.name) / 'gtfs.zip'
        self.primary.touch()
        self.target = self.primary.with_name('TripIdToDate.zip')
        self.stamp = datetime.datetime(2026, 12, 26, 19, 37, tzinfo=datetime.timezone.utc).timestamp()
        os.utime(self.primary, (self.stamp, self.stamp))

    def download(self, diff=20, body=None):
        raw = io.BytesIO()
        with zipfile.ZipFile(raw, 'w') as z:
            z.writestr('TripIdToDate.txt', body or
                       'LineDetailRecordId,FromDate,ToDate,TripId,DayInWeek,DepartureTime\n'
                       '700,27/12/2026,30/12/2026,1,1,24:20\n')
        raw.seek(0)
        raw.headers = {} if diff is None else {'Last-Modified': formatdate(self.stamp + diff, usegmt=True)}
        with patch.object(tid.urllib.request, 'urlopen', return_value=raw):
            tid.fetch(self.primary, self.target)

    def test_matched_pair(self):
        self.download()
        self.assertTrue(zipfile.is_zipfile(self.target))

    def test_unrelated_or_unverified_file(self):
        for dt in (-86400, -310, 86400, None):
            with self.subTest(dt=dt), self.assertRaises(ValueError):
                self.download(dt)
            self.assertFalse(self.target.exists())

    def test_wrong_schema(self):
        with self.assertRaises(ValueError):
            self.download(body='one,two\na,b\n')
        self.assertFalse(self.target.exists())

    def check_health(self, override, problem):
        log = str(self.primary.with_name('health.json'))
        env = dict(DAY='2026-12-27', COMPARE_NIGHTS='true', TID_URL=override)
        with patch.dict(os.environ, env), patch.object(health, 'OUT', log), \
                patch.object(sys, 'argv', ['check', str(self.primary)]), \
                patch.object(health, 'check', return_value=({}, [])), \
                patch.object(health, 'night_check', side_effect=problem,
                             return_value={'missing': 0, 'extra': 0, 'nights': {}}) as compare:
            health.main()
        entry = json.loads(Path(log).read_text())['days'][-1]
        self.assertEqual(entry['status'], 'ok')
        return compare.call_args[0][1], alert.gtfs_health_rows(datetime.date(2026, 12, 27), log)

    def test_local_pair(self):
        url, rows = self.check_health(str(self.target), None)
        self.assertEqual(url, str(self.target))
        self.assertEqual(rows, [])

    def test_dated_fallback_failure_is_visible(self):
        url, rows = self.check_health('', OSError('forbidden'))
        self.assertTrue(url.endswith('/2026/12/27/TripIdToDate.zip'))
        self.assertEqual(len(rows), 1)
        self.assertIn('לא הושלמה', rows[0])
