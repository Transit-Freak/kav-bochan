"""בדיקות לשומר הסף של קובץ ה-GTFS (tools/gtfs_gate.py)."""
import os
import sys
from datetime import datetime

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
from gtfs_gate import decide, decide_refetch, lm_key, lm_from_listing  # noqa: E402

LM = "Sun, 22 Nov 2026 17:31:19 GMT"   # הקובץ שעלה אתמול ב-19:31 שעון ישראל


def at(h, m=0):
    return datetime(2026, 11, 23, h, m)


def test_before_eight_waits():
    # הקבצים עולים בערב (Gtfs_10_days רק ב-~22:40) — בלילה ובשעות הבוקר המוקדמות לא מפעילים
    assert decide(at(0, 30), LM, False, False)[0] is False
    assert decide(at(7, 59), LM, False, False)[0] is False


def test_eight_with_new_file_runs():
    assert decide(at(8, 0), LM, False, False)[0] is True


def test_same_file_waits():
    go, why = decide(at(12), LM, False, True)
    assert go is False and "אין קובץ חדש" in why


def test_once_a_day():
    assert decide(at(20), LM, True, False)[0] is False


def test_late_file_is_caught_in_the_evening():
    # כמו 22.11: אין קובץ חדש בבוקר, והקובץ עולה ב-19:31 — הבדיקה של 20:00 מפעילה
    assert decide(at(10), LM, False, True)[0] is False
    assert decide(at(20), "Mon, 23 Nov 2026 17:31:19 GMT", False, False)[0] is True


def test_missing_or_broken_header_waits():
    assert decide(at(10), "", False, False)[0] is False
    assert decide(at(10), "not a date", False, False)[0] is False


def test_lm_key_is_stable():
    assert lm_key(LM) == lm_key("  " + LM + "\r\n") == "1795368660"
    assert lm_key("") == ""


# שורה מדף הקבצים של משרד התחבורה (https://gtfs.mot.gov.il/gtfsfiles/), כמו שהיא מגיעה מהשרת
LISTING = ('<pre><A HREF="/">[To Parent Directory]</A><br><br>11/22/2026  7:27 PM        24363 '
           '<A HREF="/gtfsfiles/ClusterToLine.zip">ClusterToLine.zip</A><br>11/22/2026  7:31 PM    139351097 '
           '<A HREF="/gtfsfiles/israel-public-transportation.zip">israel-public-transportation.zip</A><br></pre>')


def test_listing_fallback_gives_same_key_as_head():
    lm = lm_from_listing(LISTING)
    assert lm == "Sun, 22 Nov 2026 17:31:00 GMT"   # 19:31 שעון ישראל
    assert lm_key(lm) == lm_key(LM)


def test_listing_without_the_file():
    assert lm_from_listing("<pre>nothing here</pre>") == ""
    assert lm_from_listing("") == ""


# העותק המשותף (gtfs-shared) הגיע מהארכיון של דאטאבוס כי המשרד היה חסום — מורידים שוב מהמשרד כשהוא עונה


def test_refetch_when_archive_and_mot_answers():
    assert decide_refetch(at(9), False, "archive", LM)[0] is True


def test_no_refetch_while_mot_still_blocked():
    go, why = decide_refetch(at(9), False, "archive", "")
    assert go is False and "ננסה שוב" in why


def test_no_refetch_when_shared_is_from_mot_or_unknown():
    assert decide_refetch(at(9), False, "mot", LM)[0] is False
    assert decide_refetch(at(9), False, "", LM)[0] is False


def test_no_refetch_when_line_history_runs_anyway():
    # קובץ חדש — line-history מוריד ממשרד התחבורה ומפרסם בעצמו
    assert decide_refetch(at(9), True, "archive", LM)[0] is False


def test_no_refetch_before_eight():
    assert decide_refetch(at(7, 30), False, "archive", LM)[0] is False
