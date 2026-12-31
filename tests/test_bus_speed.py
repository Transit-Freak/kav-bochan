import importlib.util
import math
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('bus_speed', Path(__file__).parents[1] / 'tools' / 'bus_speed.py')
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)

# קו r1: שלוש תחנות, האחרונה (רצף 3) ב-32.0, 35.0
RS = ({'r1': {1: 'A', 2: 'B', 3: 'C'}}, {'A': (31.98, 35.0), 'B': (31.99, 35.0), 'C': (32.0, 35.0)}, {'r1'}, {})
DEP = '2026-11-09T08:00:00+02:00'


class ArrivedTests(unittest.TestCase):
    def setUp(self):
        self.last = b.last_stops(RS)
        self.done = set()

    def arr(self, order, vel, la, lo=35.0, veh='3/1', dep=DEP):
        return b.arrived(self.done, self.last, veh, dep, 'r1', order, vel, la, lo)

    def test_last_stop(self):
        self.assertEqual((3, 32.0, 35.0), self.last['r1'])
        self.assertEqual({}, b.last_stops(None))

    def test_driving_to_last_stop_counts(self):
        self.assertFalse(self.arr(2, 0, 32.0))           # עומד ליד התחנה האחרונה, אבל התחנה הבאה עוד לא האחרונה
        self.assertFalse(self.arr(3, 25, 31.9995))        # בדרך לתחנה האחרונה, נוסע
        self.assertFalse(self.arr(3, 0, 31.997))          # עומד ברמזור כ-330 מ' לפני המסוף

    def test_idle_at_terminal_and_after(self):
        self.assertTrue(self.arr(3, 0, 31.9995))          # 55 מ' מהמסוף, עומד — הגיע
        self.assertTrue(self.arr(3, 30, 31.99))           # אחר כך באותה נסיעה (נוסע לחניון) — גם לא נספר
        self.assertFalse(self.arr(3, 30, 31.99, veh='3/2'))                      # רכב אחר
        self.assertFalse(self.arr(1, 0, 31.98, dep='2026-11-09T09:00:00+02:00'))  # הנסיעה הבאה של אותו רכב

    def test_no_departure_or_unknown_line(self):
        self.assertFalse(self.arr(3, 0, 32.0, dep=''))
        self.assertFalse(b.arrived(self.done, self.last, '3/1', DEP, 'r9', 3, 0, 32.0, 35.0))


class CountTests(unittest.TestCase):
    def test_encoding_close(self):
        for n in (5, 17, 100, 1234, 30000):
            q = b.CNT.index(b.cnt_enc(n))
            self.assertLess(abs(2 ** (q / 4) / n - 1), 0.1)
        self.assertEqual(b.CNT[-1], b.cnt_enc(10 ** 9))
        self.assertEqual(1, len(b.cnt_enc(1)))


if __name__ == '__main__':
    unittest.main()


class DayTilesTests(unittest.TestCase):
    """"לפי יום" (31.12): קובץ לכל יום ואריח, לפי מזהה קבוע של המקום, וכל הימים שיש להם קבצים"""

    def test_day_tiles_keyed_by_place(self):
        import gzip
        import json
        import os
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            cache, out = os.path.join(tmp, 'c'), os.path.join(tmp, 'o')
            os.makedirs(cache)
            geo = [[35556, 33143, 2], [35556, 33144, 2], [35557, 33143, 6]]
            rows = [[0, 8, 4, 80, 0], [1, 8, 1, 30, 0], [2, 9, 3, 90, 0], [2, 9, 1, 10, 0]]   # [מקום, שעה, דגימות, Σמהירות, איטי]
            with gzip.open(os.path.join(cache, '2026-12-29.json.gz'), 'wt') as f:
                json.dump({'geo': geo, 'rows': rows}, f)
            old = b.CACHE
            b.CACHE = cache
            try:
                self.assertTrue(b.day_tiles('2026-12-29', out))
                self.assertFalse(b.day_tiles('2026-12-26', out))          # שבת — בלי קבצים
            finally:
                b.CACHE = old
            t = b.tile_of(35556, 33143)
            arr = json.load(open(os.path.join(out, '2026-12-29', f'{t[0]}_{t[1]}.json')))
            got, k = {}, 0
            for i in range(0, len(arr), 2):
                k += arr[i]
                got[k] = arr[i + 1]
            self.assertEqual(',,,,,,,,20', got[b.gid(35556, 33143, 2)])
            self.assertNotIn(b.gid(35556, 33144, 2), got)                  # דגימה אחת בשעה — לא מספיק
            self.assertEqual(',,,,,,,,,25', got[b.gid(35557, 33143, 6)])

    def test_avail_days_lists_all_days_newest_first(self):
        import os
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, 'a.txt')
            open(p, 'w').write('2026-11-22\n2026-12-29\n2026-12-26\n')
            old_out, old_env = b.OUT, os.environ.get('SPEED_AVAIL')
            b.OUT, os.environ['SPEED_AVAIL'] = os.path.join(tmp, 'out'), p
            os.makedirs(os.path.join(b.OUT, 'd', '2026-12-01'))
            try:
                self.assertEqual([['2026-12-29', 'wd'], ['2026-11-22', 'wd']], b.avail_days())
                self.assertFalse(os.path.exists(os.path.join(b.OUT, 'd')))   # הקבצים שהיו בגיט נמחקים
            finally:
                b.OUT = old_out
                if old_env is None:
                    del os.environ['SPEED_AVAIL']
                else:
                    os.environ['SPEED_AVAIL'] = old_env
