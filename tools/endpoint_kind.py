# -*- coding: utf-8 -*-
"""סוג השינוי כשקצה המסלול השתנה — משותף לסריקה היומית (linehistory.py) ולמילוי
מהארכיון (backfill_tf.py), כדי שאירוע מהארכיון ייראה בדיוק כמו אירוע של היום.

"הארכת קו" / "קיצור קו" רק כשהמסלול הקודם נשמר כמו שהוא, ונוספו (או ירדו) תחנות
בקצה. הספירה לבדה טעתה: קו 4 באר שבע (52004-2-3, 20.12.2026) עבר ממסלול של 41
תחנות למסלול אחר של 49, עם תחנת מוצא אחת משותפת, ונרשם "הארכת קו".
כשרוב התחנות הוחלפו זה "שינוי מסלול"; אחרת — "שינוי קצה המסלול"."""

MIN_END = 3        # כמה תחנות לפחות בקצה כדי שייקרא הארכה/קיצור (כמו קודם)
KEEP_SHARE = 0.5   # פחות מחצי מהתחנות הקודמות נשארו — מסלול אחר


def _contains(big, small, same):
    """small מופיע ברצף אחד, באותו סדר, בתוך big."""
    n, m = len(big), len(small)
    return any(all(same(big[i + j], small[j]) for j in range(m)) for i in range(n - m + 1))


def endpoint_kind(old, new, same=None):
    same = same or (lambda a, b: a == b)
    d = len(new) - len(old)
    if d >= MIN_END and _contains(new, old, same):
        return 'extend'
    if d <= -MIN_END and _contains(old, new, same):
        return 'shorten'
    kept = sum(1 for a in old if any(same(a, b) for b in new))
    if kept < KEEP_SHARE * len(old):
        return 'route'
    return 'terminal'
