import importlib.util
import os
import unittest
from pathlib import Path
from unittest import mock

# המעקב ברכבת הקלה (RAIL_OPS=21,22): המודול נטען מחדש עם המשתנים, בלי לגעת בטעינה של רכבת ישראל
with mock.patch.dict(os.environ, {'RAIL_OPS': '21,22', 'OUTDIR': 'unreleased/light-rail/data'}):
    spec = importlib.util.spec_from_file_location('rail_trace_light', Path(__file__).parents[1] / 'tools' / 'rail_trace.py')
    t = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(t)
    # המדד הלילי של הרכבת הקלה — רק לסיכום לפי עיר (RAIL_SRC: בלי בדיקת הארכיון ברשת)
    with mock.patch.dict(os.environ, {'RAIL_SRC': 's3'}):
        spec = importlib.util.spec_from_file_location('rail_rel_light', Path(__file__).parents[1] / 'tools' / 'rail_reliability.py')
        rel = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(rel)

# שלוש תחנות על קו ישר, כ-550 מ׳ זו מזו
ST = {'1': ['A', 31.7600, 35.2000], '2': ['B', 31.7650, 35.2000], '3': ['C', 31.7700, 35.2000]}
RIDE = {'ln': 10746, 'nm': 'ירושלים · קו 1', 's': [[1, 600, None, None], [2, 602, None, None], [3, 604, None, None]]}


def rec(m, stop, vel, la, lo=35.2):
    return (m, str(stop), 0.0, float(vel), la, lo)


class LightRailTraceTests(unittest.TestCase):
    def test_settings(self):
        self.assertTrue(t.LIGHT)
        self.assertEqual(150, t.NEAR_M)
        self.assertFalse(t.STOP_CALL)

    def test_ride_key_is_line_and_planned_departure(self):
        # כפיר: DatedVehicleJourneyRef "0", VehicleRef = מספר הקרון
        doc = {'MonitoredStopVisit': [{'RecordedAtTime': '2026-12-27T10:00:30+02:00', 'MonitoredVehicleJourney': {
            'LineRef': '10746', 'OperatorRef': '21', 'OriginAimedDepartureTime': '2026-12-27T08:53:00+02:00',
            'FramedVehicleJourneyRef': {'DataFrameRef': '2026-12-27', 'DatedVehicleJourneyRef': '0'}, 'VehicleRef': '4',
            'VehicleLocation': {'Latitude': '31.83', 'Longitude': '35.23'}, 'Velocity': '0',
            'MonitoredCall': {'StopPointRef': '1762', 'DistanceFromStop': '18866'}}}]}
        self.assertEqual('10746@533@4', t.minute_rows(doc, '2026-12-27')[0][0])
        self.assertEqual([], t.minute_rows(doc, '2026-12-26'))     # יצאה ביום אחר

    def test_match_to_schedule_and_readable_name(self):
        T = {'10746@600@4': [rec(600, 1, 0, 31.76)], '10746@600@9': [rec(600, 1, 0, 31.76)] * 3}
        T2, plan = t.light_match(T, [RIDE, dict(RIDE, ln=10747)])
        self.assertEqual('9 (10:00)', plan[0]['tn'])      # הרצף הארוך
        self.assertEqual('10747@600', plan[1]['tn'])      # בלי שידור
        self.assertIn('9 (10:00)', T2)

    def test_next_stop_field_is_not_an_arrival(self):
        # "התחנה הנוכחית" כבר B בזמן שהרכבת עוד ב-A — ההגעה ל-B רק לפי GPS
        seq = [rec(600, 2, 0, 31.7600), rec(601, 2, 20, 31.7625), rec(602.5, 3, 0, 31.7650), rec(604, 3, 20, 31.7675), rec(605, 3, 0, 31.7700)]
        rows, last_i, _ = t.trace_ride(RIDE, seq, ST)
        self.assertEqual([0.5, 2.0, 'g', 1.5], rows[1][2:])   # הגיעה ב-602.5, יצאה ב-604
        self.assertEqual(1.0, rows[2][2])

    def test_jumps_to_another_vehicle_are_dropped(self):
        # רכב שני, שעומד ב-A, משדר תחת אותה נסיעה לסירוגין
        seq = [rec(600, 1, 0, 31.7600), rec(601, 2, 20, 31.7640), rec(602, 2, 0, 31.7600), rec(603, 2, 0, 31.7650),
               rec(604, 3, 0, 31.7600), rec(605, 3, 20, 31.7675), rec(606, 3, 0, 31.7700)]
        kept = t.plausible(seq, RIDE, ST)
        self.assertEqual([600, 601, 603, 605, 606], [x[0] for x in kept])

    def test_gps_faults_by_city(self):
        # רכבת בירושלים עם מיקום תקוע 25 דקות בזמן שהיא "נוסעת", ורכבת בגוש דן בלי שידור
        frozen = [rec(600 + m, 1 if m < 10 else 2 if m < 20 else 3, 20, 31.7625) for m in range(26)]
        T = {'4 (10:00)': frozen}
        plan = [dict(RIDE, tn='4 (10:00)'), dict(RIDE, ln=5, nm='גוש דן · קו 3', tn='5@600')]
        gf = t.gps_faults(T, plan, ST, 625, {'4 (10:00)': 'ירושלים'})
        self.assertEqual({'frozen': 1, 'none': 1}, gf['c'])
        self.assertEqual({'n': 1, 'c': {'frozen': 1}, 'now': 1}, {k: gf['cities']['ירושלים'][k] for k in ('n', 'c', 'now')})
        self.assertEqual(1, len(gf['cities']['ירושלים']['runs']))
        self.assertEqual({'n': 1, 'c': {'none': 1}, 'runs': [], 'now': 0}, gf['cities']['גוש דן'])

    def test_day_summary_by_city(self):
        # לכל עיר אותם שדות כמו סיכום היום; העיר נרשמת גם בתחנות
        st = {'1': ['A', 31.76, 35.2, 'ירושלים'], '2': ['B', 31.765, 35.2, 'ירושלים'], 7: ['C', 32.1, 34.8, 'בת ים']}
        rides = [{'nm': 'ירושלים · קו 1 · א ← ב', 'fx': 5, 'fi': 1, 's': [[1, 600, None, None], [2, 604, 2.0, 30]]},
                 {'nm': 'ירושלים · קו 1 · א ← ב', 'fx': 5, 'fi': 1, 's': [[1, 660, None, None], [2, 664, 12.0, 30]]},
                 {'nm': 'גוש דן · קו 3 · ג ← ד', 'fx': 0, 's': [[7, 700, None, None], [7, 710, None, None]]}]
        out = rel.summarize({'d': '2026-12-27', 'rides': rides}, st)
        j, g = out['cities']['ירושלים'], out['cities']['גוש דן']
        self.assertEqual((2, 2, 2, 2, [1, 0, 1, 0], 7.0, 12.0), (j['rides'], j['meas'], j['term'], j['n'], j['b'], j['avg'], j['med']))
        self.assertEqual({'10', '11'}, set(j['hours']))
        self.assertEqual((1, 0, 0), (g['rides'], g['fix'], g['meas']))
        self.assertNotIn('n', g)
        self.assertEqual(['ירושלים', 'גוש דן'], [st['1'][4], st[7][4]])
        self.assertEqual(out['rides'], j['rides'] + g['rides'])


if __name__ == '__main__':
    unittest.main()
