#!/usr/bin/env python3
"""לוח הזמנים המדויק מקובץ ה-GTFS, כמסד SQLite קטן (timetable.sqlite.gz בשחרור gtfs-shared).

נבנה מאותו קובץ ה-GTFS המשותף (tools/gtfs_publish.sh), כדי שמי שעונה על שאלות ("מתי יוצא הקו מהתחנה")
יקרא את הלוח המדויק בלי להוריד 140MB. אותם כללים כמו tools/live_bus_gtfs.py:
  - יום פעיל לשירות: start_date <= יום <= end_date והיום בשבוע מסומן ב-calendar.txt (אין calendar_dates).
  - הזמנים — arrival_time, בשניות מחצות של יום השירות (יכולים לעבור את 86400 — נסיעה אחרי חצות).
  - נסיעה של אתמול שזמן ההגעה האחרון שלה >= 86400 נכללת גם ביום שאחרי, עם הזזה של ‎-86400 (גם כשהשירות
    פעיל בשני הימים — אז פעמיים). היום שלפני התאריך הראשון בקובץ — לפי אותו יום בשבוע הבא.
  - תחנה — לפי stop_code (רק קודים מספריים), נסיעות רק של קווים שקיימים ב-routes.txt.

הטבלאות:
  tt_meta(first_date, last_date, built_at)           תאריכים YYYY-MM-DD
  tt_cal(service_id, d0, d1, days)                   days — ספרות 1=ראשון ... 7=שבת (‎strftime('%w')+1‎)
  tt_trips(route_id, service_id, dep, pat, off)      dep — יציאה מהתחנה הראשונה, בשניות
  tt_pat_stops(stop_code, pat, idx, pd)              idx — המקום של התחנה במסלול (גם ב-tt_off.secs);
                                                     pd — 0 עולים ויורדים, 1 הורדה בלבד (pickup_type), 2 איסוף בלבד
                                                     (drop_off_type), 3 בלי עצירה לנוסעים
  tt_off(off, secs, dur)                             secs — JSON, שניות מהיציאה לכל תחנה; dur — המקסימום
  tt_routes(route_id, agency_id, agency, short, long_name, makat, direction, alternative, route_type)
  tt_stops(stop_code, name, city, lat, lon)

הזמן של נסיעה בתחנה = dep + json_extract(secs, '$[' || idx || ']').
stop_departures() למטה — השאילתה המלאה ליום מסוים (גם לבדיקות).

שימוש: gtfs_timetable.py <gtfs.zip> <out.sqlite>
       gtfs_timetable.py --dates <gtfs.zip>      מדפיס "התאריך הראשון התאריך האחרון" מ-calendar.txt
"""
import csv
import datetime
import io
import json
import os
import sqlite3
import sys
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from live_bus_gtfs import city_of, desc_parts, rows, secs  # noqa: E402

# גרסת מבנה הלוח: כשהיא עולה, gtfs_publish.sh בונה מחדש את הלוח גם לקובץ GTFS שכבר פורסם (2 = עמודת pd)
TT_VERSION = 2
WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

SCHEMA = '''
CREATE TABLE tt_meta(first_date TEXT, last_date TEXT, built_at TEXT);
CREATE TABLE tt_cal(service_id INTEGER PRIMARY KEY, d0 TEXT, d1 TEXT, days TEXT);
CREATE TABLE tt_trips(route_id INTEGER, service_id INTEGER, dep INTEGER, pat INTEGER, off INTEGER);
CREATE TABLE tt_pat_stops(stop_code INTEGER, pat INTEGER, idx INTEGER, pd INTEGER, PRIMARY KEY(stop_code, pat, idx)) WITHOUT ROWID;
CREATE TABLE tt_off(off INTEGER PRIMARY KEY, secs TEXT, dur INTEGER);
CREATE TABLE tt_routes(route_id INTEGER PRIMARY KEY, agency_id INTEGER, agency TEXT, short TEXT, long_name TEXT,
                       makat TEXT, direction TEXT, alternative TEXT, route_type INTEGER);
CREATE TABLE tt_stops(stop_code INTEGER PRIMARY KEY, name TEXT, city TEXT, lat REAL, lon REAL);
'''


def num(v):
    return int(v) if v.isdigit() else v


def iso(d):
    return f'{d[:4]}-{d[4:6]}-{d[6:]}'


def read_trips(z, trips):
    """זמני העצירה של כל נסיעה, נסיעה אחרי נסיעה, בקריאה אחת על stop_times.txt — בלי להחזיק את כל הקובץ
    בזיכרון. הקובץ של משרד התחבורה ממוין לפי נסיעה; אם לא — שגיאה (ולא לוח חסר)."""
    f = io.TextIOWrapper(z.open('stop_times.txt'), 'utf-8-sig')
    rd = csv.reader(f)
    h = next(rd)
    ia, ii, isq, it = h.index('arrival_time'), h.index('stop_id'), h.index('stop_sequence'), h.index('trip_id')
    # הורדה בלבד / איסוף בלבד (שלמה 29.12: בוחני הציע לעלות לקו בתחנה שבה הוא רק מוריד). בלי העמודות — עולים ויורדים
    ip = h.index('pickup_type') if 'pickup_type' in h else None
    idr = h.index('drop_off_type') if 'drop_off_type' in h else None
    flag = lambda p, i: 1 if i is not None and p[i] not in ('', '0') else 0  # noqa: E731
    cur, seq, seen = None, [], set()
    for p in rd:
        tid = p[it]
        if tid != cur:
            if seq:
                yield cur, seq
                seen.add(cur)
            cur, seq = tid, []
            if tid in seen:
                raise ValueError(f'stop_times.txt לא ממוין לפי נסיעה ({tid})')
        if tid in trips:
            seq.append((int(p[isq]), p[ii], secs(p[ia]), flag(p, ip) + 2 * flag(p, idr)))
    if seq:
        yield cur, seq


def build(src, out):
    z = zipfile.ZipFile(src)
    ag = {a['agency_id']: a['agency_name'] for a in rows(z, 'agency.txt')}
    routes = {r['route_id']: r for r in rows(z, 'routes.txt')}
    stops = {s['stop_id']: s for s in rows(z, 'stops.txt')}
    cal = list(rows(z, 'calendar.txt'))
    trips = {t['trip_id']: (t['route_id'], t['service_id']) for t in rows(z, 'trips.txt') if t['route_id'] in routes}
    pats, offs, T = {}, {}, []
    for tid, seq in read_trips(z, trips):
        seq.sort()
        dep = seq[0][2]
        pk = tuple((x[1], x[3]) for x in seq)
        ok = tuple(x[2] - dep for x in seq)
        rid, sid = trips[tid]
        T.append((num(rid), num(sid), dep, pats.setdefault(pk, len(pats)), offs.setdefault(ok, len(offs))))
    if os.path.exists(out):
        os.remove(out)
    db = sqlite3.connect(out)
    db.executescript(SCHEMA)
    d0, d1 = dates(src)
    built = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    db.execute('INSERT INTO tt_meta VALUES(?,?,?)', (d0, d1, built))
    db.executemany('INSERT INTO tt_cal VALUES(?,?,?,?)', [
        (num(c['service_id']), iso(c['start_date']), iso(c['end_date']),
         ''.join(str(i + 1) for i, k in enumerate(WEEK) if c[k] == '1')) for c in cal])
    db.executemany('INSERT INTO tt_trips VALUES(?,?,?,?,?)', T)
    ps = set()
    for pk, pi in pats.items():
        for i, (sid, pd) in enumerate(pk):
            c = stops[sid]['stop_code'] if sid in stops else ''
            if c.isdigit():
                ps.add((int(c), pi, i, pd))
    db.executemany('INSERT INTO tt_pat_stops VALUES(?,?,?,?)', sorted(ps))
    db.executemany('INSERT INTO tt_off VALUES(?,?,?)',
                   [(oi, json.dumps(list(ok), separators=(',', ':')), max(ok)) for ok, oi in offs.items()])
    used = {t[0] for t in T}
    rl = []
    for rid, r in routes.items():
        if num(rid) not in used:
            continue
        mkt, dr, alt = desc_parts(r['route_desc'])
        rl.append((num(rid), num(r['agency_id']), ag.get(r['agency_id'], ''), r['route_short_name'],
                   r['route_long_name'], mkt, dr, alt, num(r['route_type'])))
    db.executemany('INSERT INTO tt_routes VALUES(?,?,?,?,?,?,?,?,?)', rl)
    sl = {}
    for s in stops.values():
        c = s['stop_code']
        if c.isdigit() and int(c) not in sl:
            sl[int(c)] = (int(c), s['stop_name'], city_of(s.get('stop_desc', '')),
                          float(s['stop_lat']) if s.get('stop_lat') else None,
                          float(s['stop_lon']) if s.get('stop_lon') else None)
    db.executemany('INSERT INTO tt_stops VALUES(?,?,?,?,?)', sl.values())
    db.execute('CREATE INDEX tt_trips_pat ON tt_trips(pat)')
    db.commit()
    db.execute('VACUUM')
    db.close()
    return {'trips': len(T), 'patterns': len(pats), 'offsets': len(offs), 'first_date': d0, 'last_date': d1}


def active(db, day):
    """השירותים שפעילים ביום (datetime.date). היום שלפני התאריך הראשון בקובץ — לפי אותו יום בשבוע הבא
    (כמו live_bus_gtfs.active), כדי שביום הראשון של הקובץ יופיעו הנסיעות של אתמול שאחרי חצות."""
    first = datetime.date.fromisoformat(db.execute('SELECT first_date FROM tt_meta').fetchone()[0])
    if day == first - datetime.timedelta(days=1):
        day += datetime.timedelta(days=7)
    return {r[0] for r in db.execute(
        "SELECT service_id FROM tt_cal WHERE d0 <= ?1 AND d1 >= ?1 AND instr(days, ?2) > 0",
        (day.isoformat(), str(day.isoweekday() % 7 + 1)))}


def stop_departures(db, code, day):
    """כל המעברים בתחנה (stop_code) ביום: [(route_id, יציאה מהמוצא, זמן בתחנה)], בשניות מחצות של היום,
    כולל נסיעות של אתמול אחרי חצות (זמן שלילי ליציאה) — כמו s/<n>.json של live_bus_gtfs.py."""
    today, prev = active(db, day), active(db, day - datetime.timedelta(days=1))
    out = []
    for rid, sid, dep, offs, dur, idx in db.execute(
            '''SELECT t.route_id, t.service_id, t.dep, o.secs, o.dur, ps.idx FROM tt_pat_stops ps
               JOIN tt_trips t ON t.pat = ps.pat JOIN tt_off o ON o.off = t.off WHERE ps.stop_code = ?''', (code,)):
        # שירות שפעיל אתמול והיום — הנסיעה פעמיים: של היום, ושל אתמול אחרי חצות
        for shift in ([0] if sid in today else []) + ([-86400] if sid in prev and dep + dur >= 86400 else []):
            out.append((rid, dep + shift, dep + shift + json.loads(offs)[idx]))
    out.sort(key=lambda x: x[2])
    return out


def dates(src):
    cal = list(rows(zipfile.ZipFile(src), 'calendar.txt'))
    return iso(min(c['start_date'] for c in cal)), iso(max(c['end_date'] for c in cal))


def main():
    if sys.argv[1:] == ['--version']:
        print(TT_VERSION)
        return
    if len(sys.argv) == 3 and sys.argv[1] == '--dates':
        print(*dates(sys.argv[2]))
        return
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    info = build(sys.argv[1], sys.argv[2])
    print(json.dumps(info, ensure_ascii=False), f'{os.path.getsize(sys.argv[2]) / 1e6:.1f}MB')


if __name__ == '__main__':
    main()
