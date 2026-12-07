import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('rail_trace', Path(__file__).parents[1] / 'tools' / 'rail_trace.py')
t = importlib.util.module_from_spec(spec)
spec.loader.exec_module(t)

# שתי תחנות במרחק ~11 ק"מ: A (מוצא) ו-B, ואחריהן C ו-D
ST = {'1': ['A', 32.00, 34.80], '2': ['B', 32.10, 34.80], '3': ['C', 32.20, 34.80], '4': ['D', 32.30, 34.80]}
RIDE = {'s': [[1, 600, None, None], [2, 610, None, None], [3, 620, None, None], [4, 630, None, None]]}


def rec(m, stop, dist, vel, la=0.0, lo=0.0):
    return (m, str(stop), float(dist), float(vel), la, lo)


class RailTraceTests(unittest.TestCase):
    def test_arrival_and_departure_from_gps_standing(self):
        seq = [rec(599, 1, 0, 0, 32.0, 34.8), rec(601, 1, 300, 40, 32.003, 34.8),
               rec(605, 1, 5000, 120, 32.05, 34.8), rec(612, 2, 11000, 0, 32.1, 34.8),
               rec(613.5, 2, 11000, 0, 32.1, 34.8), rec(614.5, 2, 11300, 30, 32.102, 34.8)]
        rows, last_i, _ = t.trace_ride(RIDE, seq, ST)
        self.assertEqual(1.0, rows[0][3])                 # יצאה מ-A דקה אחרי הזמן
        self.assertEqual([2.0, 4.5, 'g', 2.5], rows[1][2:])  # הגיעה ל-B ב-612, יצאה ב-614.5
        self.assertEqual(1, last_i)
        self.assertEqual([(1, 2, 1.0)], t.gains(rows))   # בקטע A→B נוספה דקה

    def test_station_field_measures_arrival_without_gps(self):
        # במנהרה: אין מיקום, מהירות 0 תמיד — ההגעה לפי החלפת "התחנה הנוכחית", בלי עמידה ובלי יציאה
        seq = [rec(600, 1, 0, 0), rec(608, 1, 0, 0), rec(613, 2, 0, 0), rec(616, 2, 0, 0), rec(625, 3, 0, 0)]
        rows, last_i, _ = t.trace_ride(RIDE, seq, ST)
        self.assertEqual([3.0, None, 's', None], rows[1][2:])
        self.assertEqual(5.0, rows[2][2])
        self.assertEqual(2, last_i)

    def test_frozen_gps_while_station_advances_is_ignored(self):
        # ה-GPS תקוע ב-A, והתחנה הנוכחית ממשיכה ל-B ול-C (רכבת 506, 05.10)
        seq = [rec(600, 1, 100, 0, 32.0, 34.8)] + [rec(m, s, 100, 0, 32.0, 34.8) for m, s in ((605, 1), (611, 2), (621, 3))]
        frozen = t.unfreeze(seq)
        self.assertEqual(0.0, frozen[2][4])
        rows, _, _ = t.trace_ride(RIDE, seq, ST)
        self.assertEqual(1.0, rows[1][2])
        self.assertIsNone(rows[0][3])   # היציאה מ-A לא נמדדת מ-GPS תקוע

    def test_departure_far_from_station_is_not_trusted(self):
        # תחנה תת-קרקעית: השידור הבא אחרי העמידה כבר 11 ק"מ משם — היציאה לא ידועה
        seq = [rec(598, 1, 0, 0, 32.0, 34.8), rec(599, 1, 0, 0, 32.0, 34.8), rec(611, 2, 11000, 50, 32.1, 34.8)]
        rows, _, _ = t.trace_ride(RIDE, seq, ST)
        self.assertIsNone(rows[0][3])

    def test_frozen_tail_is_cut(self):
        seq = [rec(600, 1, 0, 50, 32.0, 34.8), rec(601, 1, 500, 0, 32.005, 34.8)] + [rec(602 + i, 1, 500, 0, 32.005, 34.8) for i in range(5)]
        self.assertEqual(2, t.frozen_tail(seq))

    def test_meeting_on_single_track(self):
        # עפולה (17112): רכבת 86 מגיעה מכפר ברוך וממשיכה לבית שאן; רכבת 89 מגיעה מבית שאן
        # באיחור, ו-86 יוצאת דקה אחרי שהיא נכנסת — חיכתה לה
        rides = {
            '86': {'nm': 'עתלית ← בית שאן', 's': [[17113, 1050, 0.5, 1.0, 'g', 0.5], [17112, 1060, 0.0, 7.0, 'g', 7.0], [17111, 1073, 6.0, None, 'g', None]]},
            '89': {'nm': 'בית שאן ← עתלית', 's': [[17111, 1050, None, 6.0, 'g', None], [17112, 1063, 3.5, 5.0, 'g', 1.5], [17113, 1072, 7.0, None, 'g', None]]},
        }
        m = t.meetings(rides)
        self.assertEqual(1, len(m))
        self.assertEqual(('86', '89', 17112, 7.0), (m[0]['tn'], m[0]['with'], m[0]['at'], m[0]['stood']))

    def test_no_meeting_on_double_track(self):
        # אותו תרחיש בתל אביב (שתי מסילות ויותר) — לא נחשב מפגש
        rides = {
            'a': {'nm': 'x', 's': [[1, 1050, 0, 0, 'g', 0], [2, 1060, 0.0, 7.0, 'g', 7.0], [3, 1073, 6.0, None, 'g', None]]},
            'b': {'nm': 'y', 's': [[3, 1050, None, 6.0, 'g', None], [2, 1063, 6.0, 7.0, 'g', 1.0], [1, 1072, 7.0, None, 'g', None]]},
        }
        self.assertEqual([], t.meetings(rides))

class GpsFaultTests(unittest.TestCase):
    """תקלות GPS: מיקום תקוע בזמן נסיעה, רכבת אמיתית שעברה לידו, קפיצה לתחנת היעד, ללא שידור."""
    SCHED = [{'tn': '22', 'nm': 'A ← D', 's': [[1, 600], [2, 610], [3, 620], [4, 630]]},
             {'tn': '24', 'nm': 'D ← A', 's': [[4, 600], [3, 610], [2, 620], [1, 630]]},
             {'tn': '30', 'nm': 'A ← D', 's': [[1, 700], [2, 710], [3, 720], [4, 730]]},
             {'tn': '40', 'nm': 'A ← D', 's': [[1, 800], [2, 810], [3, 820], [4, 830]]}]

    def test_categories(self):
        # 22: תקוע ב-32.05 עם מהירות 120 בזמן שהתחנה מתקדמת, ו-24 עוברת לידו
        frozen = [rec(m, s, 0, 120, 32.05, 34.8) for m, s in ((600, 1), (605, 2), (615, 3), (625, 4))]
        moving = [rec(600 + i, 4, 0, 100, 32.30 - i * 0.01, 34.8) for i in range(31)]
        # 30: שידור תקין, זז כל הזמן
        ok = [rec(700 + i, 1, 0, 100, 32.0 + i * 0.01, 34.8) for i in range(31)]
        T = {'22': frozen, '24': moving, '30': ok}
        g = t.gps_faults(T, self.SCHED, ST, 626)
        self.assertEqual({'ghost': 1, 'ok': 2, 'none': 1}, g['c'])
        self.assertEqual(4, g['n'])
        self.assertEqual(['22', 600, 625, 25], [g['runs'][0][0]] + g['runs'][0][2:5])
        self.assertEqual('24', g['runs'][0][9])
        self.assertEqual(1, g['now'])      # 22 עדיין תקוע בשידור האחרון

    def test_standing_in_station_is_not_a_fault(self):
        T = {'30': [rec(700 + i, 1, 0, 0, 32.0, 34.8) for i in range(40)]}
        g = t.gps_faults(T, self.SCHED[2:3], ST, 740)
        self.assertEqual({'ok': 1}, g['c'])
        self.assertEqual([], g['runs'])

    def test_position_jumps_to_destination(self):
        # 30 (A ← D, כ-33 ק"מ): בתחילת הדרך המיקום קופץ ל-D, ובין לבין מופיע ב-A
        seq = [rec(700, 1, 0, 0, 32.0, 34.8)] + [rec(701 + i, 1, 0, 0, 32.3, 34.8) for i in range(4)] + [rec(706, 2, 0, 90, 32.08, 34.8)]
        g = t.gps_faults({'30': seq}, self.SCHED[2:3], ST, 706)
        self.assertEqual({'hop': 1}, g['c'])


if __name__ == '__main__':
    unittest.main()
