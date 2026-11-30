"""הקובץ הציבורי היציב (bus/data/public/origin-departures.json) — חוזה עם משתמשים חיצוניים. אם הבדיקה נכשלת, לא משנים אותה: יוצרים קובץ חדש עם v אחר."""
import importlib.util
import json
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('bus_reliability', Path(__file__).parents[1] / 'tools' / 'bus_reliability.py')
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)


class PublicOriginTests(unittest.TestCase):
    def test_contract(self):
        days = [
            {'d': '2026-11-29', 'sched': 9, 'obs': 8, 'meas': 7, 'c': [1, 2, 3, 4, 5], 's': [1, 2, 3], 'o': [279, 62966, 3623, 2201, 954], 'new': 1},
            {'d': '2026-11-27', 'o': [1, 2, 3, 4, 5]},
            {'d': '2026-11-28'},                     # יום בלי מדידה — לא נכנס
            {'d': '2026-11-26', 'o': [1, 2, 3]},      # מבנה אחר — לא נכנס
        ]
        out = b.public_origin(days, '2026-11-30T03:00')
        self.assertEqual({'v', 'source', 'updated', 'def', 'cats', 'days'}, set(out))
        self.assertEqual(1, out['v'])
        self.assertEqual(['early', 'ontime', 'late_5_10', 'late_10_20', 'late_20_plus'], out['cats'])
        self.assertEqual([{'d': '2026-11-27', 'o': [1, 2, 3, 4, 5]},
                          {'d': '2026-11-29', 'o': [279, 62966, 3623, 2201, 954]}], out['days'])
        json.dumps(out)

    def test_categories_match_cat(self):
        # early = יותר מ-2 דק׳ לפני הזמן, ontime עד 5 דק׳ איחור — כמו בתיאור שבקובץ
        self.assertEqual(0, b.cat(-121))
        self.assertEqual(1, b.cat(-120))
        self.assertEqual(1, b.cat(300))
        self.assertEqual(2, b.cat(301))
        self.assertEqual(4, b.cat(1201))


if __name__ == '__main__':
    unittest.main()
