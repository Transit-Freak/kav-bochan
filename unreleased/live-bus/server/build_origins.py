#!/usr/bin/env python3
"""תחנות המוצא של כל הנסיעות מ-GTFS של משרד התחבורה, לסריקה של kav_live.py.

שימוש: python3 build_origins.py israel-public-transportation.zip origins.json
הפלט: {"built": "...", "valid_to": "YYYYMMDD", "stops": {"<קוד תחנה>": [[שניות מחצות, ימים], ...]}}
"ימים" הוא מסיכה: ביט 0 = ראשון ... ביט 6 = שבת. שניות יכולות לעבור 24 שעות (נסיעה אחרי חצות).
"""
import csv
import io
import json
import sys
import time
import zipfile
from collections import defaultdict


def rows(z, name):
    with z.open(name) as f:
        r = csv.reader(io.TextIOWrapper(f, encoding='utf-8-sig'))
        head = next(r)
        idx = {h.strip(): i for i, h in enumerate(head)}
        for row in r:
            yield idx, row


def main(src, dst):
    z = zipfile.ZipFile(src)
    days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
    service, valid_to = {}, ''
    for i, r in rows(z, 'calendar.txt'):
        service[r[i['service_id']]] = sum(1 << d for d, n in enumerate(days) if r[i[n]] == '1')
        valid_to = max(valid_to, r[i['end_date']])
    trip_days = {r[i['trip_id']]: service.get(r[i['service_id']], 0) for i, r in rows(z, 'trips.txt')}
    code = {r[i['stop_id']]: r[i['stop_code']] for i, r in rows(z, 'stops.txt') if r[i['stop_code']]}
    dep = defaultdict(int)
    for i, r in rows(z, 'stop_times.txt'):
        if r[i['stop_sequence']] != '1':
            continue
        c, d = code.get(r[i['stop_id']]), trip_days.get(r[i['trip_id']], 0)
        if not c or not d:
            continue
        h, m, s = (int(x) for x in r[i['departure_time']].split(':'))
        dep[(c, h * 3600 + m * 60 + s)] |= d
    stops = defaultdict(list)
    for (c, secs), d in sorted(dep.items(), key=lambda kv: kv[0][1]):
        stops[c].append([secs, d])
    out = {'built': time.strftime('%Y-%m-%d'), 'valid_to': valid_to, 'stops': stops}
    with open(dst, 'w', encoding='utf-8') as f:
        json.dump(out, f, separators=(',', ':'))
    print(f'{len(stops)} origin stops, {len(dep)} departures, valid to {valid_to}')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
