"""נגישות לכיסא גלגלים של חלופות שכבר לא פועלות, מהארכיון היומי של לוחות הזמנים.

לכל חלופה (rd מתוך line-history/data/lines.json) נקרא קובץ הנסיעות מהיום שלפני
התאריך שבו היא יצאה מהלוחות (ld), ונספר wheelchair_accessible של הנסיעות שלה.
אם היום הזה חסר בארכיון, נבדקים עד 5 ימים קודמים.
קלט: RDS (רשימה מופרדת ברווחים). פלט: JSON בלוג וב-wa-history.json.
"""
import collections
import concurrent.futures
import datetime
import time
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gtfs_zip as G  # noqa: E402

LINES = os.environ.get('LINES', 'line-history/data/lines.json')
rds = os.environ.get('RDS', '').split()
M = {x['rd']: x for x in json.load(open(LINES, encoding='utf-8'))['lines']}
by_day = collections.defaultdict(list)
res = {}
for r in rds:
    x = M.get(r)
    if not x or not x.get('ld'):
        res[r] = {'err': 'not in lines.json'}
        continue
    by_day[x['ld']].append(r)


def read_day(d, want):
    url = G.archive_url(d)
    mem = G.central_dir(url)
    h, rows = G.member_rows(url, mem, 'routes.txt')
    rid = {row[h['route_id']]: row[h['route_desc']] for row in rows if row[h['route_desc']] in want}
    rid_b = {k.encode(): v for k, v in rid.items()}
    cnt = collections.defaultdict(collections.Counter)
    st = {'buf': b'', 'ri': None, 'wi': None}

    def cb(b):
        lines = (st['buf'] + b).split(b'\n')
        st['buf'] = lines.pop()
        if st['ri'] is None:
            h = [k.strip() for k in lines.pop(0).decode('utf-8-sig').rstrip('\r').split(',')]
            st['ri'] = h.index('route_id')
            st['wi'] = h.index('wheelchair_accessible') if 'wheelchair_accessible' in h else None
        ri, wi = st['ri'], st['wi']
        for ln in lines:
            f = ln.split(b',')
            r = rid_b.get(f[ri])
            if r:
                cnt[r][f[wi].strip().decode() if wi is not None and wi < len(f) else '?'] += 1
    G.stream_member(url, mem, 'trips.txt', cb)
    return cnt


def one(item):
    ld, rs = item
    base = datetime.date.fromisoformat(ld)
    t0 = time.time()
    for back in range(1, 7):
        d = base - datetime.timedelta(days=back)
        try:
            cnt = read_day(d, set(rs))
        except Exception as e:  # noqa: BLE001
            print(f'{d} skip: {str(e)[:120]}', flush=True)
            continue
        out = {r: {'day': d.isoformat(), 'ld': ld, 'wa': dict(cnt.get(r, {}))} for r in rs}
        break
    else:
        out = {r: {'ld': ld, 'err': 'no archive day'} for r in rs}
    print(ld, f'{time.time() - t0:.0f}s', json.dumps(out, ensure_ascii=False), flush=True)
    return out


with concurrent.futures.ThreadPoolExecutor(8) as ex:
    for out in ex.map(one, sorted(by_day.items())):
        res.update(out)

json.dump(res, open('wa-history.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print('RESULT ' + json.dumps(res, ensure_ascii=False))
