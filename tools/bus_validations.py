#!/usr/bin/env python3
"""נסיעות שלא נצפו מול תיקופי רב-קו (שלמה 30.12, רעיון מ-Moltbook).

נסיעה שלא נצפתה בזמן אמת יכולה להיות נסיעה שלא יצאה, או נסיעה שיצאה והמכשיר באוטובוס לא שידר.
התיקופים (data.gov.il, "תיקופי מסלקה בתחבורה ציבורית": לכל קו, כיוון, שעה ויום) מבדילים בין השתיים:
נוסעים שתיקפו בקו ביום שבו כמעט לא נצפו נסיעות — סימן שהאוטובוסים נסעו.

לכל קו וכיוון (מק"ט + כיוון) בחודש:
  נוסעים לנסיעה = חציון התיקופים לנסיעה שנצפתה, בימים שבהם נצפו 80% מהנסיעות לפחות;
  לכל יום: נסיעות שהתיקופים מסבירים = תיקופים / נוסעים לנסיעה;
  מהנסיעות שלא נצפו — "נסעו לפי התיקופים" עד ההפרש בין זה לבין מה שנצפה, והשאר "אין סימן שנסעו".
זו הערכה: התיקופים לא מכסים את כל הנוסעים (נסיעה חינם, תקלות במכשירי התיקוף), והנוסעים משתנים מיום ליום.

הפלט: bus/data/validations/YYYY-MM.json ו-index.json. הנתונים: ימי המדד (bus/data/days/D.json)
והקטלוג (bus/data/routes.json). ריצה חוזרת מדלגת על חודש שכבר חושב מאותה גרסה של קובץ התיקופים.
"""
import argparse
import collections
import datetime
import gzip
import json
import os
import statistics
import time
import urllib.parse
import urllib.request

API = 'https://data.gov.il/api/3/action/'
PKG = 'tikufim-2021'                      # "תיקופי מסלקה בתחבורה ציבורית", משאב לכל שנה
RAIL_OPS = {2}                            # רכבת ישראל — לא במדד האוטובוסים
MIN_DAYS = 10                             # חודש עם פחות ימי מדד — לא מחושב
WELL_SEEN = 0.8                           # יום "נצפה היטב": לפחות 80% מהנסיעות נצפו
NET_SEEN = 0.8                            # יום שבו נצפו פחות מ-80% מכל הנסיעות בארץ — חור בנתונים שלנו (19.11.2026: 37%), לא נספר
MIN_TRIPS = 20                            # קו-כיוון עם פחות נסיעות בחודש — רק בסיכום, לא ברשימה


def api(action, params):
    url = API + action + '?' + urllib.parse.urlencode(params)
    for i in range(4):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'kav-bochan (open data)'})
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.loads(r.read().decode('utf-8'))['result']
        except Exception as e:  # noqa: BLE001
            if i == 3:
                raise
            print(f'ניסיון חוזר ({e})', flush=True)
            time.sleep(5 * (i + 1))


def resources():
    """{שנה: (resource_id, last_modified)} מתוך החבילה"""
    out = {}
    for r in api('package_show', {'id': PKG})['resources']:
        if not r.get('datastore_active'):
            continue
        y = ''.join(ch for ch in (r.get('name') or '') if ch.isdigit())[-4:]
        if len(y) == 4:
            out[int(y)] = (r['id'], r.get('last_modified') or r.get('metadata_modified') or '')
    return out


def fetch_month(rid, y, m):
    """{(מק"ט, כיוון): [תיקופים ליום 1..31]} — סכום על כל השעות"""
    V = collections.defaultdict(lambda: [0] * 32)
    off, n = 0, None
    while True:
        res = api('datastore_search', {'resource_id': rid, 'limit': 32000, 'offset': off,
                                       'filters': json.dumps({'year_key': y, 'month_key': m})})
        recs = res.get('records') or []
        n = res.get('total', n)
        for r in recs:
            try:
                op, mk, dr = int(r.get('OperatorId') or 0), int(r.get('OfficeLineId') or -1), int(r.get('Direction') or -1)
            except (TypeError, ValueError):
                continue
            if op in RAIL_OPS or mk <= 0 or dr <= 0:
                continue
            x = V[(str(mk), str(dr))]
            for d in range(1, 32):
                v = r.get(f'D{d}')
                if v:
                    x[d] += int(v)
        off += len(recs)
        if not recs or (n is not None and off >= n):
            break
    print(f'תיקופים {y}-{m:02d}: {off:,} שורות · {len(V):,} קווים-כיוונים', flush=True)
    return V


def jload(path):
    for p in (path, path + '.gz'):
        if os.path.exists(p):
            op = gzip.open if p.endswith('.gz') else open
            with op(p, 'rt', encoding='utf-8') as f:
                return json.load(f)
    return None


def month_days(data, y, m):
    days = []
    d = datetime.date(y, m, 1)
    while d.month == m:
        if os.path.exists(os.path.join(data, 'days', f'{d}.json')) or os.path.exists(os.path.join(data, 'days', f'{d}.json.gz')):
            days.append(d)
        d += datetime.timedelta(days=1)
    return days


def build(data, y, m, V, cat):
    """השוואה לחודש: קווים-כיוונים, ולפי מפעיל"""
    S = collections.defaultdict(dict)       # (מק"ט, כיוון) → {יום: [בלו"ז, נצפו]}
    info = {}
    days, skipped = [], []
    for d in month_days(data, y, m):
        j = jload(os.path.join(data, 'days', f'{d}.json'))
        if not j:
            continue
        t = j.get('tot') or {}
        if not t.get('sched') or (t.get('obs') or 0) < NET_SEEN * t['sched']:
            skipped.append(str(d))
            continue
        days.append(d)
        for r in j.get('routes') or []:
            c = cat.get(r[0])
            if not c or not c[0] or not c[4]:
                continue
            k = (str(c[0]), str(c[4]))
            x = S[k].setdefault(d.day, [0, 0])
            x[0] += r[1] or 0
            x[1] += r[2] or 0
            if k not in info:
                info[k] = (c[1] or '', c[3] or '')
    lines, ops = [], collections.defaultdict(lambda: [0, 0, 0, 0, 0])   # בלו"ז, נצפו, לא נצפו, נסעו לפי התיקופים, בלי תיקופים
    for k, byday in S.items():
        v = V.get(k)
        sched = sum(x[0] for x in byday.values())
        obs = sum(x[1] for x in byday.values())
        short, ag = info[k]
        if not v or sched <= 0:
            continue
        rates = [v[dd] / x[1] for dd, x in byday.items() if x[0] and x[1] >= WELL_SEEN * x[0] and v[dd]]
        if len(rates) < 3:
            continue
        rpt = statistics.median(rates)          # נוסעים לנסיעה שנצפתה
        if rpt <= 0:
            continue
        ran = none = 0
        for dd, (sc, ob) in byday.items():
            un = max(0, sc - ob)
            if not un:
                continue
            est = v[dd] / rpt                    # כמה נסיעות התיקופים מסבירים
            r_ = min(un, max(0.0, est - ob))
            ran += r_
            none += un - r_
        o = ops[ag]
        o[0] += sched
        o[1] += obs
        o[2] += max(0, sched - obs)
        o[3] += ran
        o[4] += none
        if sched >= MIN_TRIPS and ran + none >= 5:
            lines.append([k[0], k[1], short, ag, sched, obs, round(ran), round(none), round(rpt, 1)])
    lines.sort(key=lambda x: -(x[6] + x[7]))
    return {'month': f'{y}-{m:02d}', 'days': len(days), 'skipped': skipped,
            'ops': {ag: [v[0], v[1], v[2], round(v[3]), round(v[4])] for ag, v in ops.items() if v[0]},
            'lines': lines[:300],
            'cols': {'ops': ['sched', 'obs', 'unseen', 'unseen_ran_by_validations', 'unseen_no_validations'],
                     'lines': ['makat', 'dir', 'short', 'agency', 'sched', 'obs', 'unseen_ran', 'unseen_none', 'validations_per_trip']}}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default='bus/data')
    ap.add_argument('--month', default='', help='YYYY-MM; ריק = כל החודשים שיש להם ימי מדד')
    ap.add_argument('--force', action='store_true')
    a = ap.parse_args()
    out_dir = os.path.join(a.data, 'validations')
    os.makedirs(out_dir, exist_ok=True)
    cat = jload(os.path.join(a.data, 'routes.json')) or {}
    try:
        res = resources()
    except Exception as e:  # noqa: BLE001
        print(f'התיקופים לא נטענו ({e}) — מדלגים', flush=True)
        return
    idx = jload(os.path.join(out_dir, 'index.json')) or {'months': []}
    months = []
    if a.month:
        months = [tuple(int(x) for x in a.month.split('-'))]
    else:
        idx_days = sorted(f[:10] for f in os.listdir(os.path.join(a.data, 'days')) if f[:4].isdigit() and f.endswith(('.json', '.json.gz')) and f[10:11] == '.')
        ym = sorted({(int(d[:4]), int(d[5:7])) for d in idx_days})
        months = [x for x in ym if x[0] in res]
    done = {r['month']: r for r in idx['months']}
    for y, m in months:
        key = f'{y}-{m:02d}'
        rid, mod = res[y]
        if not a.force and key in done and done[key].get('src') == mod:
            continue
        if len(month_days(a.data, y, m)) < MIN_DAYS:
            continue
        V = fetch_month(rid, y, m)
        if not V:
            print(f'{key}: אין עדיין תיקופים', flush=True)
            continue
        o = build(a.data, y, m, V, cat)
        o['src'] = mod
        o['built'] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')
        with open(os.path.join(out_dir, key + '.json'), 'w', encoding='utf-8') as f:
            json.dump(o, f, ensure_ascii=False, separators=(',', ':'))
        t = [sum(v[i] for v in o['ops'].values()) for i in range(5)]
        print(f'{key}: {o["days"]} ימים · לא נצפו {t[2]:,} מתוך {t[0]:,} · לפי התיקופים נסעו {t[3]:,} · בלי תיקופים {t[4]:,}', flush=True)
        done[key] = {'month': key, 'src': mod, 'days': o['days']}
    idx['months'] = sorted(done.values(), key=lambda r: r['month'])
    with open(os.path.join(out_dir, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump(idx, f, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
