#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""חלופות שנעלמו מהרישום בלי סימון "ירד" (שלמה 27.12: "למה היא לא סומנה כקו שירד?").

הסימון "removed" נרשם בסריקה היומית רק לחלופה שעדיין במצב היומי. חלופות שנשמטו מהמצב
בלי ביטול (רובן "#" עם baseline מ-25.7, שהוחלפו בחלופה "0") נשארו "פעילות" בקטלוג,
ובוחני הציג אותן כקווים שנוסעים. ב-27.12: 588 חלופות כאלה.

הכלי: לכל חלופה בקטלוג שאינה מסומנת "ירד" ואינה רשומה בקובץ האחרון בארכיון — היום
הראשון שבו נעלמה מהרישום (routes + trips בקובץ היומי בארכיון), בחיפוש בינארי על ימי
הארכיון מהאירוע האחרון שלה. שם נרשם הביטול: גרסת removed בקובץ הקו ושורה בקובץ השינויים
של אותו חודש. אחרי זה rebuild_lines_index.py בונה את lines.json מחדש.

רץ בצינור היומי (line-history.yml) לפני linehistory.py: ROUTES/TRIPS — הקובץ של היום (מה רשום עכשיו).
בלעדיהם — יום-הארכיון האחרון. בלי מועמדים זה רק קריאה של הקובץ המקומי. הגרסה מסומנת src='vanished',
ו-fix_false_removed.py לא מוחק אותה (הוא מוחק "בוטל" של קו שאינו במצב היומי — בדיוק המקרה כאן).
DRY=1 — רק מדפיס. LIMIT=N — רק N חלופות, RDS=a,b — רק החלופות האלה (לבדיקה).
"""
import datetime
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from backfill_geo import S3, central_dir, fsafe, member_rows  # noqa: E402
from compact_lines import compact, materialize  # noqa: E402
from last_sched import list_archive_days  # noqa: E402

OUTDIR = os.environ.get('OUTDIR', 'line-history/data')
DRY = os.environ.get('DRY') == '1'
LIMIT = int(os.environ.get('LIMIT') or 0)
RDS = {x for x in (os.environ.get('RDS') or '').split(',') if x}   # לבדיקה: רק החלופות האלה
NOTE = 'הווריאנט נעלם מהרישום'
NORMAL_RD = re.compile(r'^\d+-[^-]+-[^-]+$')     # לא website…/archive…


def jload(p, d):
    try:
        return json.load(open(p, encoding='utf-8'))
    except Exception:
        return d


_reg = {}


def registered_on(ds):
    """החלופות שיש להן נסיעות בקובץ של יום-הארכיון ds (כמו registered ב-linehistory.py)."""
    if ds in _reg:
        return _reg[ds]
    url = f'{S3}/gtfs_archive/{ds[:4]}/{ds[5:7]}/{ds[8:10]}/israel-public-transportation.zip'
    members = central_dir(url)
    c, rows = member_rows(url, members, 'routes.txt')
    rid2rd = {}
    for row in rows:
        try:
            p = row[c['route_desc']].strip().split('-')
        except IndexError:
            continue
        if len(p) >= 3 and p[0].lstrip('0'):
            rid2rd[row[c['route_id']]] = f"{p[0].lstrip('0')}-{p[1]}-{p[2]}"
    c, rows = member_rows(url, members, 'trips.txt')
    out = set()
    for row in rows:
        try:
            rd = rid2rd.get(row[c['route_id']])
        except IndexError:
            continue
        if rd:
            out.add(rd)
    if len(out) < 1000:     # קובץ פגום או ריק לא מעיד שכל הקווים נעלמו
        raise RuntimeError(f'{ds}: רק {len(out)} חלופות בקובץ')
    _reg[ds] = out
    print(f'  {ds}: {len(out)} חלופות רשומות', flush=True)
    return out


def registered_local(routes, trips):
    import csv
    rid2rd = {}
    with open(routes, encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            p = (r.get('route_desc') or '').strip().split('-')
            if len(p) >= 3 and p[0].lstrip('0'):
                rid2rd[r['route_id']] = f"{p[0].lstrip('0')}-{p[1]}-{p[2]}"
    out = set()
    with open(trips, encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            rd = rid2rd.get(r.get('route_id'))
            if rd:
                out.add(rd)
    return out


def main():
    idx = jload(f'{OUTDIR}/lines.json', {}).get('lines') or []
    today = datetime.date.today().isoformat()
    days = list_archive_days('2026-07-01', today)
    if not days:
        raise SystemExit('אין ימי ארכיון')
    last = days[-1]
    if os.environ.get('ROUTES') and os.environ.get('TRIPS'):
        now, last = registered_local(os.environ['ROUTES'], os.environ['TRIPS']), 'הקובץ של היום'
        if len(now) < 1000:
            raise SystemExit(f'רק {len(now)} חלופות בקובץ של היום — לא מסמנים')
    else:
        now = registered_on(last)
    cand = [e for e in idx if e.get('lk') != 'removed' and not e.get('tt') and not e.get('historicalOnly')
            and NORMAL_RD.match(e['rd']) and e['rd'] not in now]
    print(f'חלופות "פעילות" שאינן ברישום של {last}: {len(cand)}', flush=True)
    if RDS:
        cand = [e for e in cand if e['rd'] in RDS]
    if LIMIT:
        cand = cand[:LIMIT]
    t0, n_done, months = time.time(), 0, {}
    for e in cand:
        rd = e['rd']
        p = f'{OUTDIR}/lines/{fsafe(rd)}.json'
        lf = materialize(jload(p, None))
        if not lf or not lf.get('versions') or lf['versions'][-1].get('k') == 'removed':
            continue
        since = max((v.get('d') or '') for v in lf['versions']) or '2026-07-01'
        lo = next((i for i, d in enumerate(days) if d >= since), len(days) - 1)
        hi = len(days) - 1
        if rd in registered_on(days[hi]):     # עוד רשומה ביום-הארכיון האחרון: נעלמה רק בקובץ של היום
            gone = today
        elif lo >= hi or rd not in registered_on(days[lo]):
            gone = days[lo]                   # נעלמה כבר עד יום-הארכיון הראשון אחרי האירוע האחרון שלה
        else:
            while hi - lo > 1:                # רשומה ב-lo, לא רשומה ב-hi
                mid = (lo + hi) // 2
                if rd in registered_on(days[mid]):
                    lo = mid
                else:
                    hi = mid
            gone = days[hi]
        print(f'{rd} (קו {e.get("line", "")}): נעלמה ב-{gone}', flush=True)
        n_done += 1
        if DRY:
            continue
        lf['versions'].append({'d': gone, 'k': 'removed', 'shp': '', 'stops': [], 'note': NOTE, 'src': 'vanished'})
        json.dump(compact(lf), open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        months.setdefault(gone[:7], []).append({'d': gone, 'rd': rd, 'line': lf.get('line', ''), 'k': 'removed'})
    for m, add in months.items():
        cp = f'{OUTDIR}/changes/{m}.json'
        chm = jload(cp, {'month': m, 'changes': []})
        have = {(c.get('rd'), c.get('k')) for c in chm['changes']}
        chm['changes'] += [c for c in add if (c['rd'], 'removed') not in have]
        chm['changes'].sort(key=lambda c: c.get('d', ''))
        json.dump(chm, open(cp, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'סומנו {n_done} חלופות כ"ירד" · {len(_reg)} ימי ארכיון נקראו · {time.time() - t0:.0f} שניות')


if __name__ == '__main__':
    main()
