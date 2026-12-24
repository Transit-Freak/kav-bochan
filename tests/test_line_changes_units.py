# -*- coding: utf-8 -*-
"""בדיקות יחידה לבונה של "מצגת לשינוי בקו" (tools/line_changes.py): קבוצות ימים, קיצור ימים, סיכום לו"ז ושינוי משמעותי.
(find_renamed — tools/test_line_changes_renamed.py; התאמה לכבישים — tools/test_road_match.py)"""
import os
import sys

import importlib.util  # noqa: E402

# נטען בשם ייחודי: גם בכלי המכרזים יש מודול בשם line_changes, וכשכל הבדיקות רצות יחד
# השם הכפול גרם לבדיקות של המכרזים לקבל את המודול הזה
_TOOLS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools')
if _TOOLS not in sys.path:
    sys.path.append(_TOOLS)
_spec = importlib.util.spec_from_file_location('lc_builder', os.path.join(_TOOLS, 'line_changes.py'))
L = importlib.util.module_from_spec(_spec)
sys.modules['lc_builder'] = L
_spec.loader.exec_module(L)

WD = ['d0', 'd1', 'd2', 'd3', 'd4']


def test_days_short():
    assert L.days_short(['d0', 'd1', 'd2', 'd3']) == 'א׳–ד׳'
    assert L.days_short(['d4']) == 'ה׳'
    assert L.days_short(['d5']) == 'שישי'
    assert L.days_short(['d6']) == 'שבת'
    assert L.days_short(['d0', 'd2']) == 'א׳ ו-ג׳'
    assert L.days_short(['d0', 'd1', 'd3', 'd4']) == 'א׳–ב׳ ו-ד׳–ה׳'


def test_day_in():
    assert L.day_in(WD) == 'בימי חול'
    assert L.day_in(['d5']) == 'בשישי'
    assert L.day_in(['d1', 'd2']) == 'בימים ב׳–ג׳'


def test_day_groups_same_schedule_one_group():
    """ימים עם אותו לוח ישן ואותו לוח חדש — קבוצה אחת; יום עם לוח אחר — קבוצה משלו"""
    old = {w: [420, 480] for w in WD}
    new = {w: [420, 480] for w in WD}
    new['d4'] = [420, 480, 540]
    old['d5'] = new['d5'] = [600]
    g = {tuple(ws): (o, n) for ws, o, n in L.day_groups(old, new)}
    assert g[('d0', 'd1', 'd2', 'd3')] == ([420, 480], [420, 480])
    assert g[('d4',)] == ([420, 480], [420, 480, 540])
    assert g[('d5',)] == ([600], [600])
    assert len(g) == 3


def test_day_groups_new_line():
    """קו חדש (old=None) — רק ימים עם נסיעות בלוח החדש"""
    g = L.day_groups(None, {'d0': [420], 'd1': [420], 'd6': [1200]})
    assert sorted((tuple(ws), o, n) for ws, o, n in g) == [(('d0', 'd1'), None, [420]), (('d6',), None, [1200])]


def test_same_time_twice_is_two_departures():
    """×2: שתי נסיעות באותה שעה נספרות כשתיים בסיכום (הדף מציג "07:00×2")"""
    s = L.tt_sum([420, 420, 480, 540, 600])
    assert s['n'] == 5 and s['f'] == 420 and s['l'] == 600


def test_tt_entries_skips_empty_and_keeps_old():
    e = L.tt_entries([(['d0'], [420], [420, 480]), (['d6'], [], [])])
    assert len(e) == 1 and e[0]['t'] == ['d0'] and e[0]['o'] == [420] and e[0]['n'] == [420, 480]
    assert e[0]['sn']['n'] == 2 and e[0]['so']['n'] == 1


def test_tt_sig():
    a = L.tt_sum(list(range(360, 1320, 30)))
    assert not L.tt_sig(a, L.tt_sum(list(range(360, 1320, 30))))
    assert L.tt_sig(a, L.tt_sum(list(range(360, 1320, 60))))   # חצי מהנסיעות


def _walk_dir(n_new=10):
    """תחנה שמבוטלת ב-(32.08, 34.83), ותחנות חדשות כל ~100 מ' מזרחה"""
    old = [['r', 'מבוטלת', 32.08, 34.83]]
    new = [['n%d' % i, 'חדשה %d' % i, 32.08, 34.83 + (i + 1) * 0.00106] for i in range(n_new)]
    return {'old': {'stops': old}, 'new': {'stops': new}, 'removed': ['r']}


def test_walk_candidates_and_air_limit(tmp_path, monkeypatch):
    """עד WALK_CANDS מועמדות, רק עד WALK_AIR_MAX מ' בקו אווירי; הקרובה ברגל נבחרת"""
    asked = []

    def fake(src, dests):
        asked.extend(d[0] for d in dests)
        return [1500 if d[0] == 'n0' else 200 * (i + 1) for i, d in enumerate(dests)]
    monkeypatch.setattr(L, 'walk_table', fake)
    monkeypatch.setattr(L.time if hasattr(L, 'time') else __import__('time'), 'sleep', lambda s: None)
    f = _walk_dir()
    L.add_walks([f], str(tmp_path))
    assert L.WALK_CANDS == 8 and L.WALK_AIR_MAX == 1300
    assert len(asked) == 8 and 'n8' not in asked   # n8 — כ-900 מ', אבל רק 8 הקרובות
    assert f['walk']['r'] == {'to': 'n1', 'm': 400}   # n0 קרובה באוויר, אבל רחוקה ברגל


def test_walk_partial_cache_keeps_known(tmp_path, monkeypatch):
    """בלי זמן לבקשות חדשות: מה שכבר ידוע מהלילות הקודמים נשאר, ו"אין תחנה קרובה" רק כשהכול נבדק"""
    import json as _j
    f = _walk_dir()
    s = f['old']['stops'][0]
    cache = {L.walk_key(s, n): 300 for n in f['new']['stops'][:4]}
    (tmp_path / 'walk.json').write_text(_j.dumps(cache))
    monkeypatch.setattr(L, 'WALK_BUDGET', -1)
    monkeypatch.setattr(L, 'walk_table', lambda a, b: (_ for _ in ()).throw(AssertionError('no calls')))
    L.add_walks([f], str(tmp_path))
    assert f['walk']['r']['m'] == 300


def test_stop_city_counts_parallel_to_cities():
    st = [{'city': c} for c in ['רמלה', 'רמלה', '', 'לוד', 'לוד', 'לוד', 'רמלה']]
    assert L.stop_cities(st) == ['רמלה', 'לוד', 'רמלה']
    assert L.stop_city_counts(st) == [2, 3, 1]
    assert L.stop_city_counts([]) == []


def test_load_line_types(tmp_path):
    p = tmp_path / 'data-main.json'
    p.write_text('[["36011","11","1","רמלה","לוד","מרכז","עירוני"],["36011","11","2","לוד","רמלה","מרכז","עירוני"],'
                 '["32012","12","3","רמלה","רמלה","מרכז","אזורי"],["11464","464","1","לוד","תל אביב יפו","מרכז","בינעירוני"],["9","9","1","","","",""]]',
                 encoding='utf-8')
    assert L.load_line_types(str(p)) == {'36011': 'u', '32012': 'r', '11464': 'i'}
    assert L.load_line_types(str(tmp_path / 'none.json')) == {}


def test_swap_needs_disjoint_days():
    """שתי תחנות באותו שם ובאותו מקום שמשרתות נסיעות באותו יום — שתי תחנות (צדי הכביש), לא החלפת מק"ט."""
    import datetime
    d = datetime.date(2027, 1, 3)
    o = {'code': '63293', 'name': 'הרב פנחס לוין/נתיבות שלום', 'll': (32.159813, 35.143144), 'city': ''}
    n = {'code': '63294', 'name': 'הרב פנחס לוין/נתיבות שלום', 'll': (32.159777, 35.143046), 'city': ''}
    L.SERVED.clear()
    res, _ = L.compare([o], [n], {o['code']: o}, {n['code']: n}, [], [])
    assert res['swaps'] and not res['removed']
    L.SERVED['63293'].add(d)
    L.SERVED['63294'].add(d)
    res, _ = L.compare([o], [n], {o['code']: o}, {n['code']: n}, [], [])
    assert not res['swaps'] and len(res['removed']) == 1 and len(res['added']) == 1
    L.SERVED.clear()


def test_swap_needs_same_heading():
    """אותו שם ואותו מקום, אבל האוטובוס עובר בתחנה בכיוון ההפוך — צד אחר של הכביש, לא החלפת מק"ט."""
    o = {'code': '1', 'name': 'הרצל/בגין', 'll': (32.0, 35.0), 'city': ''}
    n = {'code': '2', 'name': 'הרצל/בגין', 'll': (32.00002, 35.0), 'city': ''}
    north = [(31.999 + k * 0.0001, 35.0) for k in range(21)]
    south = list(reversed(north))
    L.SERVED.clear()
    res, _ = L.compare([o], [n], {'1': o}, {'2': n}, north, north)
    assert res['swaps']
    res, _ = L.compare([o], [n], {'1': o}, {'2': n}, north, south)
    assert not res['swaps'] and res['removed'] and res['added']
    # בלי שרטוט — לא יודעים, נשארת החלפת מק"ט
    res, _ = L.compare([o], [n], {'1': o}, {'2': n}, [], [])
    assert res['swaps']
