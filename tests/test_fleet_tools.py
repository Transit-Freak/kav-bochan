# -*- coding: utf-8 -*-
"""בדיקות לכלי צי הרכבים: רישום חודשי-קו בסריקה ובניית קובץ המעברים.
הרצה: python3 -m pytest tests/ -q
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'tools'))

import fleet_moves  # noqa: E402
import fleet_scan  # noqa: E402


def test_mark_lm_day_merges_ranges():
    root = {}
    for d in ['2026-09-03', '2026-09-01', '2026-09-02', '2026-09-10']:
        fleet_scan.mark_lm_day(root, d)
    assert root['lm_cov'] == [['2026-09-01', '2026-09-03'], ['2026-09-10', '2026-09-10']]
    # יום שכבר בטווח — בלי שינוי; יום שמגשר בין טווחים — מיזוג
    fleet_scan.mark_lm_day(root, '2026-09-02')
    for d in ['2026-09-04', '2026-09-05', '2026-09-06', '2026-09-07', '2026-09-08', '2026-09-09']:
        fleet_scan.mark_lm_day(root, d)
    assert root['lm_cov'] == [['2026-09-01', '2026-09-10']]


def test_city_months_and_shift():
    rc = {'100': {'אלעד', 'תל אביב יפו'}, '200': {'באר שבע'}, '300': {'תל אביב יפו'}}
    cm = fleet_moves.city_months({'100': [70, 80], '200': [60, 65], '300': [60, 80]}, rc)
    assert cm == {'אלעד': [70, 80], 'תל אביב יפו': [60, 80], 'באר שבע': [60, 65]}
    assert fleet_moves.city_shift(cm)                       # באר שבע נגמרה לפני אלעד
    assert not fleet_moves.city_shift({'א': [1, 5], 'ב': [3, 9]})   # חופפות


def test_build_keeps_only_movers():
    fleet = {'operators': [
        {'ref': 18, 'name': 'קווים', 'vehicles': [['8130484', '2023-01-02', '2023-10-02', 5.0, 2018, 'סולאריס', None, 'צבורי עיר מפרק'],
                                                  ['111', '2023-01-01', '2026-09-01', 4.0, 2020, 'x', None, 'צבורי עירוני']]},
        {'ref': 15, 'name': 'מטרופולין', 'vehicles': [['8130484', '2023-08-31', '2026-09-01', 6.0, 2018, 'סולאריס', None, 'צבורי עיר מפרק']]},
    ]}
    root = {'vehicles': {
        '18:8130484': ['2023-01-02', '2023-10-02', 900, 190, [1, 2], 0],
        '15:8130484': ['2023-08-31', '2026-09-01', 4000, 700, [3], 0, {'3': [44, 80]}],
        '18:111': ['2023-01-01', '2026-09-01', 100, 50, [1], 0],
    }, 'lm_cov': [['2026-09-01', '2026-09-15']]}
    rc = {'1': {'פתח תקווה', 'תל אביב יפו'}, '2': {'תל אביב יפו'}, '3': {'אלעד', 'תל אביב יפו'}}
    out = fleet_moves.build(fleet, root, rc)
    assert out['since'] == '2023-01-01'
    assert out['cov'] == [['2026-09-01', '2026-09-15']]
    assert set(out['m']) == {'8130484'}                     # 111 שידר אצל חברה אחת בלי שינוי עיר
    assert out['m']['8130484']['18'] == [['פתח תקווה', 'תל אביב יפו'], None]
    assert out['m']['8130484']['15'] == [['אלעד', 'תל אביב יפו'], {'אלעד': [44, 80], 'תל אביב יפו': [44, 80]}]


def _veh():
    return ['2026-01-01', '2026-01-01', 0, 0, [], 0, {}, 0]


def test_line_months_keep_holes():
    """קו בינואר ושוב ביוני — פברואר עד מאי לא נרשמים כפעילות בקו."""
    cur = _veh()
    for mi in (72, 77):
        fleet_scan.note_line(cur, 100, mi)
    ent = cur[6]['100']
    assert ent[:2] == [72, 77]
    assert fleet_scan.line_bits(ent) == (1 << 72) | (1 << 77)
    # חודשים רצופים — בלי מסיכה (לא מנפח את הקובץ)
    cur = _veh()
    for mi in (72, 73, 74, 73):
        fleet_scan.note_line(cur, 200, mi)
    assert cur[6]['200'] == [72, 74]
    # רשומה ישנה בלי מסיכה — כל הטווח, וחודש חדש אחרי פער נשמר עם החור
    cur = _veh()
    cur[6]['300'] = [70, 72]
    fleet_scan.note_line(cur, 300, 75)
    assert fleet_scan.line_bits(cur[6]['300']) == sum(1 << m for m in (70, 71, 72, 75))
    # מילוי לאחור: חודש מוקדם יותר
    fleet_scan.note_line(cur, 300, 68)
    assert cur[6]['300'][:2] == [68, 75]
    assert fleet_scan.line_bits(cur[6]['300']) >> 68 & 0b11 == 0b01


def test_full_line_lists_keep_new_lines():
    """רכב עם הרבה קווים: קו חדש נכנס במקום הקו שלא שירת הכי הרבה זמן, והרשומה מסומנת כחלקית."""
    cur = _veh()
    for i in range(fleet_scan.LINES_MAX):
        fleet_scan.note_line(cur, 1000 + i, 60 + i % 5)
    assert len(cur[4]) == fleet_scan.LINES_MAX and cur[7] == 0
    for i in range(fleet_scan.LINES_MAX, fleet_scan.LM_MAX):
        fleet_scan.note_line(cur, 1000 + i, 60 + i % 5)
    assert len(cur[6]) == fleet_scan.LM_MAX and len(cur[4]) == fleet_scan.LINES_MAX
    fleet_scan.note_line(cur, 5000, 80)
    assert '5000' in cur[6] and len(cur[6]) == fleet_scan.LM_MAX
    assert 5000 in cur[4] and len(cur[4]) <= fleet_scan.LINES_MAX
    assert cur[7] == 1
    # מילוי לאחור של קו ישן מאוד לא דוחק קווים חדשים
    fleet_scan.note_line(cur, 6000, 10)
    assert '6000' not in cur[6] and 6000 not in cur[4]


def test_old_state_flags_full_lists():
    """רכב מהמצב הישן שהרשימה שלו כבר מלאה מסומן כחלקי בסריקה הבאה."""
    st = {'5:123': ['2026-01-01', '2026-01-01', 0, 0, list(range(40)), 0, {}]}
    fleet_scan.day_rides = lambda day, routes: [(5, 7, '123', '')]
    fleet_scan.scan_day('2026-02-01', {}, st)
    assert len(st['5:123']) == 8 and st['5:123'][7] == 1


def test_city_masks_use_line_months():
    import fleet_cities
    vals = ['x', 'y', 0, 0, ['1', '2'], (1 << 72) | (1 << 74) | (1 << 77),
            {'1': [72, 77, 0b100001], '2': [74, 74]}]
    rc = {'1': {'אלעד'}, '2': {'בני ברק'}}
    cov = (1 << 80) - 1
    out = fleet_cities.city_masks(vals, rc, cov)
    assert out['אלעד'] == (1 << 72) | (1 << 77)
    assert out['בני ברק'] == 1 << 74


def test_city_months_accepts_masked_entries():
    rc = {'1': {'אלעד'}}
    assert fleet_moves.city_months({'1': [72, 77, 0b100001]}, rc) == {'אלעד': [72, 77]}
