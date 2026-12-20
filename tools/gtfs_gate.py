"""שומר הסף של קובץ ה-GTFS היומי (שלמה 23.11.2026).

gtfs-gate.yml מריץ את זה כמה פעמים בבוקר. ההחלטה אם להפעיל עכשיו את העדכון (line-history, ואחריו כל מה
שמחכה לו) תלויה רק בארבעה דברים, ולכן היא פונקציה נפרדת שנבדקת ב-tests/test_gtfs_gate.py:
  - השעה בישראל: לא לפני 08:00 (משרד התחבורה מעלה את הקבצים בערב, Gtfs_10_days רק בסביבות 22:40; בבוקר כולם כבר שם).
  - האם כבר הפעלנו עדכון היום (פעם אחת ביום).
  - מתי משרד התחבורה עדכן את הקובץ (Last-Modified, מבקשת HEAD — בלי להוריד 140MB).
  - האם הקובץ הזה כבר טופל (אותו Last-Modified).

ועוד החלטה אחת (decide_refetch, שלמה 20.12.2026): אם העותק המשותף (שחרור gtfs-shared, info.json) הגיע מהארכיון
של דאטאבוס כי משרד התחבורה היה חסום, ועכשיו המשרד עונה — מורידים שוב ממנו ומחליפים (gtfs-shared.yml, בלי
הסריקה הארוכה של line-history). כל בדיקה של הבוקר היא ניסיון נוסף, עד שהעותק מגיע מהמשרד.

שימוש בצינור: python3 tools/gtfs_gate.py, עם המשתנים NOW_IL, LAST_MODIFIED, DAY_DONE, FILE_DONE, SHARED_SOURCE.
מדפיס סיבה בעברית, וכותב go=yes/no, refetch=yes/no ו-lm_key=<מפתח הקובץ> ל-$GITHUB_OUTPUT.
"""
import os
import sys
from datetime import datetime
from email.utils import parsedate_to_datetime

START = (8, 0)   # 08:00 שעון ישראל — מכאן בודקים כמה פעמים עד הצהריים, עד שנמצא קובץ חדש (שלמה 03.12)


def lm_key(last_modified):
    """מפתח יציב לקובץ לפי Last-Modified, מעוגל לדקה (כמו בדף הקבצים, כדי שהשאלה הישירה והגיבוי ייתנו
    אותו מפתח לאותו קובץ), או '' אם אין כותרת תקינה."""
    if not last_modified:
        return ""
    try:
        return str(int(parsedate_to_datetime(last_modified.strip()).timestamp()) // 60 * 60)
    except (TypeError, ValueError):
        return ""


def lm_from_listing(html, name="israel-public-transportation.zip"):
    """גיבוי, כשהשרת לא עונה על בקשת HEAD: התאריך שליד הקובץ בדף הקבצים של משרד התחבורה
    (https://gtfs.mot.gov.il/gtfsfiles/), למשל "11/22/2026  7:31 PM". זה שעון ישראל, עד הדקה —
    מוחזר כ-Last-Modified (GMT) כדי שאותו מפתח ישמש בשני המקרים."""
    import re
    from zoneinfo import ZoneInfo
    from datetime import timezone
    from email.utils import format_datetime
    for row in re.split(r"<br>", html or "", flags=re.I):
        if f">{name}<" not in row:
            continue
        m = re.search(r"(\d{1,2})/(\d{1,2})/(\d{4})\s+(\d{1,2}):(\d{2})\s*([AP]M)", row, re.I)
        if not m:
            return ""
        mo, d, y, h, mi, ap = m.groups()
        h = int(h) % 12 + (12 if ap.upper() == "PM" else 0)
        t = datetime(int(y), int(mo), int(d), h, int(mi), tzinfo=ZoneInfo("Asia/Jerusalem"))
        return format_datetime(t.astimezone(timezone.utc), usegmt=True)
    return ""


def decide(now_il, last_modified, day_done, file_done):
    """מחזיר (go, סיבה). now_il — datetime בשעון ישראל."""
    if (now_il.hour, now_il.minute) < START:
        return False, f"השעה {now_il:%H:%M} — הבדיקה מתחילה ב-08:00"
    if day_done:
        return False, "העדכון של היום כבר הופעל — הבדיקה הבאה מחר ב-08:00"
    if not lm_key(last_modified):
        return False, "לא הצלחנו לקרוא מתי הקובץ עודכן — ננסה שוב בבדיקה הבאה"
    if file_done:
        return False, f"אין קובץ חדש (האחרון: {last_modified.strip()}) — ננסה שוב בבדיקה הבאה"
    return True, f"קובץ חדש ממשרד התחבורה ({last_modified.strip()}) — מפעילים את העדכון"


def decide_refetch(now_il, go, shared_source, last_modified):
    """להוריד שוב ממשרד התחבורה את העותק המשותף? מחזיר (refetch, סיבה).
    shared_source — המקור ב-info.json של gtfs-shared (mot / archive / '' אם לא נקרא)."""
    if go:
        return False, "line-history מוריד ממילא את הקובץ ממשרד התחבורה"
    if (now_il.hour, now_il.minute) < START:
        return False, "לפני 08:00"
    if shared_source != "archive":
        return False, "העותק המשותף " + ("ממשרד התחבורה" if shared_source == "mot" else "לא נקרא") + " — אין מה להחליף"
    if not lm_key(last_modified):
        return False, "העותק המשותף מהארכיון, ומשרד התחבורה עדיין לא עונה — ננסה שוב בבדיקה הבאה"
    return True, "העותק המשותף מהארכיון, ומשרד התחבורה עונה שוב — מורידים ממנו ומחליפים"


def main():
    now = datetime.fromisoformat(os.environ["NOW_IL"])
    lm = os.environ.get("LAST_MODIFIED", "")
    go, why = decide(now, lm, os.environ.get("DAY_DONE") == "true", os.environ.get("FILE_DONE") == "true")
    print(why)
    re_go, re_why = decide_refetch(now, go, os.environ.get("SHARED_SOURCE", ""), lm)
    print("העותק המשותף:", re_why)
    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a", encoding="utf-8") as f:
            f.write(f"go={'yes' if go else 'no'}\nrefetch={'yes' if re_go else 'no'}\nlm_key={lm_key(lm)}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
