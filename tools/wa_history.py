"""נגישות לכיסא גלגלים של חלופות שכבר לא פועלות, מהארכיון היומי של לוחות הזמנים.

לכל חלופה (rd מתוך line-history/data/lines.json) נקרא קובץ הנסיעות מהיום שלפני
התאריך שבו היא יצאה מהלוחות (ld), ונספר wheelchair_accessible של הנסיעות שלה.
אם היום הזה חסר בארכיון, נבדקים עד 5 ימים קודמים.
קלט: RDS (רשימה מופרדת ברווחים). פלט: JSON בלוג וב-wa-history.json.
"""
import collections
import datetime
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
    cnt = collections.defaultdict(collections.Counter)
    st = {'buf': b'', 'hdr': None}

    def cb(b):
        lines = (st['buf'] + b).split(b'\n')
        st['buf'] = lines.pop()
        for ln in lines:
            f = ln.decode('utf-8-sig').rstrip('\r').split(',')
            if st['hdr'] is None:
                st['hdr'] = {k.strip(): i for i, k in enumerate(f)}
                continue
            ri = f[st['hdr']['route_id']]
            if ri in rid:
                i = st['hdr'].get('wheelchair_accessible')
                cnt[rid[ri]][f[i] if i is not None and i < len(f) else '?'] += 1
    G.stream_member(url, mem, 'trips.txt', cb)
    return cnt


for ld, rs in sorted(by_day.items()):
    base = datetime.date.fromisoformat(ld)
    for back in range(1, 7):
        d = base - datetime.timedelta(days=back)
        try:
            cnt = read_day(d, set(rs))
        except Exception as e:  # noqa: BLE001
            print(f'{d} skip: {str(e)[:120]}', flush=True)
            continue
        for r in rs:
            res[r] = {'day': d.isoformat(), 'ld': ld, 'wa': dict(cnt.get(r, {}))}
        break
    else:
        for r in rs:
            res[r] = {'ld': ld, 'err': 'no archive day'}
    print(ld, json.dumps({r: res[r] for r in rs}, ensure_ascii=False), flush=True)

json.dump(res, open('wa-history.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print('RESULT ' + json.dumps(res, ensure_ascii=False))
