# -*- coding: utf-8 -*-
"""קו פח והקו המוזהב — השוואה בין רבעונים (שלמה 28.12).

לכל רבעון ב-kavpach/q/index.json כותב kavpach/q/<רבעון>/cmp.json: לכל מק"ט (כל הכיוונים יחד) —
[נוסעים בשבוע, נסיעות בשבוע, ממוצע נוסעים לנסיעה, עומס ממוצע בתחנת השיא, עלות תפעולית לנוסע,
שורות בלוח הזמנים]; ולכל מחוז (d) ולכל עיר (c, קו בין שתי ערים נספר בשתיהן) — [נוסעים בשבוע,
נסיעות בשבוע, קווים, עלות לנוסע ממוצעת לפי נוסעים]. העלות כמו בכרטיס הקו: של שורת הכיוון האחרונה של המק"ט, וממוצע לפי שורות לוח הזמנים.
הנוסעים והנסיעות מלוח הזמנים (ממוצע תיקופים × נסיעות בשבוע), כמו totalRiders בקו פח, כדי שהרבעונים
יושוו באותה מידה. הרצה אחרי הוספת רבעון: python3 tools/kavpach_quarters.py
"""
import collections, json, os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
idx = json.load(open(os.path.join(ROOT, 'kavpach/q/index.json'), encoding='utf-8'))
for q in idx['list']:
    d = os.path.join(ROOT, q['dir'])
    main = json.load(open(os.path.join(d, 'data-main.json'), encoding='utf-8'))
    sched = json.load(open(os.path.join(d, 'data-schedule.json'), encoding='utf-8'))
    agg = collections.defaultdict(lambda: [0.0, 0, 0.0, 0])   # נוסעים, נסיעות, עומס×נסיעות, שורות
    for r in sched:
        tc = r[7] or 1
        a = agg[r[0]]
        a[0] += (r[5] or 0) * tc
        a[1] += tc
        a[2] += (r[6] or 0) * tc
        a[3] += 1
    cost, dist, cities = {}, {}, collections.defaultdict(set)
    for r in main:   # כמו parseJSON: הערך של השורה האחרונה של המק"ט
        if r[11]:
            cost[r[0]] = r[11]
        if r[5]:
            dist[r[0]] = r[5]
        for c in (r[3], r[4]):
            if c and c not in ('לא ידוע', 'כללי'):
                cities[r[0]].add(c)
    out = {}
    for mk, (rid, tr, pk, nr) in agg.items():
        if not tr:
            continue
        out[mk] = [round(rid), tr, round(rid / tr, 1), round(pk / tr, 1), cost.get(mk), nr]
    areas = {'d': collections.defaultdict(lambda: [0.0, 0, 0, 0.0, 0.0]), 'c': collections.defaultdict(lambda: [0.0, 0, 0, 0.0, 0.0])}
    for mk, e in out.items():
        keys = [('d', dist.get(mk))] + [('c', c) for c in cities.get(mk, ())]
        for kind, k in keys:
            if not k or k in ('לא ידוע', 'כללי'):
                continue
            a = areas[kind][k]
            a[0] += e[0]; a[1] += e[1]; a[2] += 1
            if e[4] is not None:
                a[3] += e[4] * e[0]; a[4] += e[0]
    ar = {kind: {k: [round(a[0]), a[1], a[2], round(a[3] / a[4], 2) if a[4] else None] for k, a in m.items()} for kind, m in areas.items()}
    os.makedirs(os.path.join(ROOT, 'kavpach/q', q['q']), exist_ok=True)
    with open(os.path.join(ROOT, 'kavpach/q', q['q'], 'cmp.json'), 'w', encoding='utf-8') as fh:
        json.dump({'q': q['q'], 'm': out, 'd': ar['d'], 'c': ar['c']}, fh, separators=(',', ':'))
    print(q['q'], len(out), 'קווים')
