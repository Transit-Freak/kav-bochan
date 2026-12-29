"""בדיקות ללוח הזמנים המדויק (tools/gtfs_timetable.py): אותן תוצאות כמו tools/live_bus_gtfs.py לאותו קובץ."""
import datetime
import gzip
import json
import os
import sqlite3
import subprocess
import sys
import zipfile

import pytest

TOOLS = os.path.join(os.path.dirname(__file__), "..", "tools")
sys.path.insert(0, TOOLS)
from gtfs_timetable import build, stop_departures  # noqa: E402

FILES = {
    "agency.txt": "agency_id,agency_name\n3,אגד\n",
    "routes.txt": "route_id,agency_id,route_short_name,route_long_name,route_desc,route_type\n"
                  "10,3,1,א<->ב,10001-1-#,3\n20,3,480,ת\"א<->ירושלים,20480-2-1,3\n",
    # 1 — ראשון עד חמישי; 2 — רק שבת. הקובץ מתחיל ב-20.12 (כמו קובץ שעלה בערב). השבוע: 20.12.2026 יום ראשון
    "calendar.txt": "service_id,sunday,monday,tuesday,wednesday,thursday,friday,saturday,start_date,end_date\n"
                    "1,1,1,1,1,1,0,0,20261220,20261231\n2,0,0,0,0,0,0,1,20261220,20261231\n",
    "stops.txt": "stop_id,stop_code,stop_name,stop_desc,stop_lat,stop_lon\n"
                 "1,23060,תחנה א,רחוב: הרצל עיר: תל אביב יפו רציף:  קומה: ,32.0,34.8\n"
                 "2,500,תחנה ב,עיר: ירושלים,31.7,35.2\n3,,בלי קוד,,31.8,35.0\n",
    "trips.txt": "route_id,service_id,trip_id\n10,1,100_201226\n10,1,101_201226\n20,1,200_201226\n20,2,201_261226\n20,2,202_261226\n99,1,999_1\n",
    # 101 (ראשון עד חמישי) — יוצא ב-23:50 ומגיע לתחנה א ב-00:20 (אחרי חצות); 200 — עובר בתחנה א פעמיים (לולאה)
    "stop_times.txt": "trip_id,arrival_time,departure_time,stop_id,stop_sequence,shape_dist_traveled\n"
                      "100_201226,08:00:00,08:00:00,2,1,0\n100_201226,08:10:30,08:10:30,1,2,900\n"
                      "101_201226,23:50:00,23:50:00,2,1,0\n101_201226,24:20:00,24:20:00,1,2,900\n"
                      "200_201226,09:00:00,09:00:00,1,1,0\n200_201226,09:05:00,09:05:00,3,2,100\n"
                      "200_201226,09:12:00,09:12:00,1,3,200\n"
                      "201_261226,10:00:00,10:00:00,1,1,0\n201_261226,10:30:00,10:30:00,2,2,500\n"
                      "202_261226,23:30:00,23:30:00,2,1,0\n202_261226,24:30:00,24:30:00,1,2,500\n"
                      "999_1,07:00:00,07:00:00,1,1,0\n",
}


@pytest.fixture(scope="module")
def feed(tmp_path_factory):
    d = tmp_path_factory.mktemp("tt")
    src = d / "gtfs.zip"
    with zipfile.ZipFile(src, "w") as z:
        for n, s in FILES.items():
            z.writestr(n, s)
    info = build(str(src), str(d / "tt.sqlite"))
    return d, src, info, sqlite3.connect(d / "tt.sqlite")


def test_meta_and_routes(feed):
    _, _, info, db = feed
    assert info["first_date"] == "2026-12-20" and info["last_date"] == "2026-12-31"
    assert db.execute("select first_date, last_date from tt_meta").fetchone() == ("2026-12-20", "2026-12-31")
    assert db.execute("select days from tt_cal where service_id=1").fetchone()[0] == "12345"
    assert db.execute("select days from tt_cal where service_id=2").fetchone()[0] == "7"
    r = db.execute("select agency, short, makat, direction, alternative from tt_routes where route_id=20").fetchone()
    assert r == ("אגד", "480", "20480", "2", "1")
    # קו שלא קיים ב-routes.txt (99) — בלי נסיעות
    assert db.execute("select count(*) from tt_trips where route_id=99").fetchone()[0] == 0
    assert db.execute("select city from tt_stops where stop_code=23060").fetchone()[0] == "תל אביב יפו"


def test_seconds(feed):
    _, _, _, db = feed
    sat = stop_departures(db, 23060, datetime.date(2026, 12, 26))
    # שבת: רק שירות 2 (בלי נסיעות של שישי); 202 עוברת בתחנה ב-24:30
    assert sat == [(20, 36000, 36000), (20, 84600, 88200)]


def test_after_midnight_when_service_runs_both_days(feed):
    # 101 של ראשון (23:50) מגיעה לתחנה ב-00:20 של שני, ושירות 1 פעיל גם בשני — שתי הנסיעות מופיעות בשני
    _, _, _, db = feed
    mon = stop_departures(db, 23060, datetime.date(2026, 12, 21))
    assert (10, -600, 1200) in mon and (10, 85800, 87600) in mon
    assert mon[0] == (10, -600, 1200)
    assert len(mon) == 5


def test_first_day_of_file_has_last_night(feed):
    # 20.12 הוא היום הראשון בקובץ: שבת 19.12 לא בקובץ, ולוקחים אותה לפי השבת הבאה (26.12) — 202 מגיעה ב-00:30
    _, _, _, db = feed
    sun = stop_departures(db, 23060, datetime.date(2026, 12, 20))
    assert sun == [(20, -1800, 1800), (10, 28800, 29430), (20, 32400, 32400), (20, 32400, 33120), (10, 85800, 87600)]


def test_same_as_live_bus(feed):
    d, src, _, db = feed
    days = ["2026-12-20", "2026-12-21", "2026-12-25", "2026-12-26"]
    subprocess.run([sys.executable, os.path.join(TOOLS, "live_bus_gtfs.py"), str(src), str(d / "lb")] + days,
                   check=True, capture_output=True)
    for day in days:
        for code in (23060, 500):
            with gzip.open(d / "lb" / day / "s" / f"{code % 256}.json.gz") as f:
                x = json.load(f).get(str(code), {"x": []})["x"]
            want = sorted((r[0], r[2], r[3]) for r in x)
            assert sorted(stop_departures(db, code, datetime.date.fromisoformat(day))) == want, (day, code)


def test_pickup_drop_off(tmp_path):
    """הורדה בלבד / איסוף בלבד נשמרים לכל תחנה במסלול (pd), ונסיעות עם אותן תחנות ודגלים שונים — מסלולים נפרדים"""
    files = dict(FILES)
    files["stop_times.txt"] = (
        "trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type\n"
        "100_201226,08:00:00,08:00:00,2,1,0,1\n100_201226,08:10:30,08:10:30,1,2,1,0\n"
        "101_201226,23:50:00,23:50:00,2,1,0,0\n101_201226,24:20:00,24:20:00,1,2,0,0\n")
    src = tmp_path / "gtfs.zip"
    with zipfile.ZipFile(src, "w") as z:
        for n, s in files.items():
            z.writestr(n, s)
    build(str(src), str(tmp_path / "tt.sqlite"))
    db = sqlite3.connect(tmp_path / "tt.sqlite")
    got = sorted(db.execute("select ps.stop_code, ps.pd, t.dep from tt_pat_stops ps join tt_trips t on t.pat = ps.pat").fetchall())
    assert got == [(500, 0, 85800), (500, 2, 28800), (23060, 0, 85800), (23060, 1, 28800)]
