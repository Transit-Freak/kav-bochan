# -*- coding: utf-8 -*-
"""קו פח והקו המוזהב — השוואה בין רבעונים (שלמה 28.12).

לכל רבעון ב-kavpach/q/index.json כותב kavpach/q/<רבעון>/cmp.json: לכל מק"ט (כל הכיוונים יחד) —
[נוסעים בשבוע, נסיעות בשבוע, ממוצע נוסעים לנסיעה, עומס ממוצע בתחנת השיא, עלות תפעולית לנוסע,
שורות בלוח הזמנים]. העלות כמו בכרטיס הקו: של שורת הכיוון האחרונה של המק"ט, וממוצע לפי שורות לוח הזמנים.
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
    cost = {}
    for r in main:   # כמו parseJSON: הערך של השורה האחרונה של המק"ט
        if r[11]:
            cost[r[0]] = r[11]
    out = {}
    for mk, (rid, tr, pk, nr) in agg.items():
        if not tr:
            continue
        out[mk] = [round(rid), tr, round(rid / tr, 1), round(pk / tr, 1), cost.get(mk), nr]
    os.makedirs(os.path.join(ROOT, 'kavpach/q', q['q']), exist_ok=True)
    with open(os.path.join(ROOT, 'kavpach/q', q['q'], 'cmp.json'), 'w', encoding='utf-8') as fh:
        json.dump({'q': q['q'], 'm': out}, fh, separators=(',', ':'))
    print(q['q'], len(out), 'קווים')
