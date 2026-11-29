"""החגים והימים המסומנים בלוח השנה של "מצגת לשינוי בקו" (tools/hebcal.py) — מול Hebcal (נבדק 28.11.2026, תשפ"ז)."""
import datetime
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools'))
import hebcal  # noqa: E402

D = datetime.date
EXPECT = {
    D(2026, 9, 12): 'ראש השנה', D(2026, 9, 14): 'צום גדליה', D(2026, 9, 21): 'יום כיפור', D(2026, 10, 3): 'שמחת תורה',
    D(2026, 12, 5): 'חנוכה', D(2026, 12, 11): 'חנוכה', D(2026, 12, 20): 'צום י׳ בטבת', D(2027, 3, 22): 'תענית אסתר',
    D(2027, 3, 23): 'פורים', D(2027, 4, 22): 'פסח', D(2027, 5, 4): 'יום השואה', D(2027, 5, 11): 'ערב יום העצמאות',
    D(2027, 5, 12): 'יום העצמאות', D(2027, 5, 25): 'ל״ג בעומר', D(2027, 6, 4): 'יום ירושלים', D(2027, 6, 11): 'שבועות',
    D(2027, 7, 22): 'צום י״ז בתמוז', D(2027, 8, 12): 'תשעה באב',
}


def test_holiday_dates_match_hebcal():
    a, b = D(2026, 9, 1), D(2027, 8, 31)
    got = {}
    for dt, _k, name in hebcal.holidays(a, b) + hebcal.observances(a, b):
        got.setdefault(dt, []).append(name)
    for dt, name in EXPECT.items():
        assert any(n.startswith(name) for n in got.get(dt, [])), (dt, name, got.get(dt))
    # חנוכה תשפ"ז: 5–12.12. 12.12 (היום השמיני) הוא שבת, ובלוח האוטובוסים שבת = מוצאי שבת, שכבר אחרי החג — לא מסומן.
    # 5.12 (שבת) מסומן: מוצאי השבת הראשונה עוד בחנוכה
    han = [dt for dt, _k, n in hebcal.observances(a, b) if n == 'חנוכה']
    assert han == [D(2026, 12, 5) + datetime.timedelta(days=i) for i in range(7)], han
    print('OK')


if __name__ == '__main__':
    test_holiday_dates_match_hebcal()


def test_hanukkah_saturday_is_motzash():
    """שבת בחנוכה מסומנת רק כשגם יום ראשון שאחריה בחנוכה; ושבת שלפני חנוכה (שמתחיל במוצאי שבת) — מסומנת"""
    for y0 in range(2024, 2036):
        han = sorted(dt for dt, _k, n in hebcal.observances(D(y0, 11, 1), D(y0 + 1, 1, 15)) if n == 'חנוכה')
        for dt in han:
            if dt.weekday() == 5:
                assert dt + datetime.timedelta(days=1) in han, dt
        assert 7 <= len(han) <= 8
