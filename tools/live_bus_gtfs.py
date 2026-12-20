#!/usr/bin/env python3
"""האוטובוס הבא (live-bus) — עותק יומי של לוח הזמנים, במקום ה-GTFS של Open Bus.

השרת המהיר של Open Bus מקבל את הלוח של היום רק אחרי כמה שעות, ועד אז מחזיר רשימה ריקה לכל קו ותחנה
(18.12: "לפי קו או תחנה הפסיק לעבוד"). לכן הדף קורא את הלוח מקבצים שלנו, ושואל את Open Bus רק כשקובץ חסר.

נבנים קבצים להיום ולמחר (הלוח של מחר מוכן כבר בערב). יום שעבר לא נשמר: הקבצים יושבים בשחרור
live-bus-gtfs, מוחלפים בכל ריצה, ונכנסים לאתר בכל פרסום (pages-deploy.yml) — לא למאגר.

שימוש: live_bus_gtfs.py <gtfs.zip> <תיקיית פלט> <יום> [<יום> ...]    (יום = YYYY-MM-DD)

לכל יום D, בתיקייה <פלט>/<D>/:
  routes.json  {d, t0, ag: {סוכן: שם}, r: [[line_ref, operator_ref, short, long, mkt, dir, alt, type], ...]}
               t0 — חצות של D בשעון ישראל (מילישניות). כל הזמנים בשאר הקבצים — שניות מ-t0.
  l/<n>.json   הנסיעות, לפי line_ref % 64: {line_ref: {p: [[קודי תחנות]], d: [[מרחק מהמוצא]], o: [[שניות מהיציאה]],
               t: [[מספר הנסיעה (trip_id בלי הסיומת), יציאה, p, o], ...]}}
  s/<n>.json   היציאות מכל תחנה, לפי קוד התחנה % 256: {קוד: {n, c, la, lo, x: [[line_ref, trip_id, יציאה, הגעה, מרחק], ...]}}
נסיעות של D-1 שנמשכות אחרי חצות נכללות ב-D, עם זמנים שליליים ליציאה (לפני חצות) — גם כשאותו שירות פעיל ב-D
(אז הנסיעה מופיעה פעמיים: של אתמול ושל היום).
"""
import csv, datetime, gzip, io, json, os, sys, zipfile
from zoneinfo import ZoneInfo

IL = ZoneInfo('Asia/Jerusalem')
LSH, SSH = 64, 256
DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']


def rows(z, name):
    return csv.DictReader(io.TextIOWrapper(z.open(name), 'utf-8-sig'))


def dump(path, obj):
    # מכווץ: האתר קורא ‎.json.gz‎ ופותח בדפדפן (DecompressionStream), כמו bus/data/days
    with gzip.open(path + '.gz', 'wt', encoding='utf-8', compresslevel=9) as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))


def secs(t):
    h, m, s = t.split(':')
    return int(h) * 3600 + int(m) * 60 + int(s)


def active(cal, day):
    """השירותים של היום. היום שלפני התאריך הראשון בקובץ (הקובץ שעולה בערב מתחיל מחר) — לפי אותו יום בשבוע
    הבא, שכבר בקובץ: בלי זה, ביום הראשון של הקובץ חסרות הנסיעות של אתמול שנמשכות אחרי חצות."""
    first = min(c['start_date'] for c in cal)
    if day.strftime('%Y%m%d') < first and (day + datetime.timedelta(days=1)).strftime('%Y%m%d') >= first:
        day += datetime.timedelta(days=7)
    ds, wd = day.strftime('%Y%m%d'), DAYS[day.weekday()]
    return {c['service_id'] for c in cal if c['start_date'] <= ds <= c['end_date'] and c[wd] == '1'}


def city_of(desc):
    i = desc.find('עיר:')
    if i < 0:
        return ''
    c = desc[i + 4:].strip()
    j = c.find(' רציף')
    return (c[:j] if j >= 0 else c).split(' קומה')[0].strip()


def desc_parts(desc):
    """route_desc של משרד התחבורה ("67001-1-#") — מק"ט, כיוון וחלופה."""
    return ((desc or '').split('-') + ['', '', ''])[:3]


def main():
    src, out, days = sys.argv[1], sys.argv[2], [datetime.date.fromisoformat(d) for d in sys.argv[3:]]
    z = zipfile.ZipFile(src)
    ag = {a['agency_id']: a['agency_name'] for a in rows(z, 'agency.txt')}
    routes = {r['route_id']: r for r in rows(z, 'routes.txt')}
    stops = {s['stop_id']: s for s in rows(z, 'stops.txt')}
    cal = list(rows(z, 'calendar.txt'))
    # לכל יום צריך את השירותים שלו ושל היום הקודם (נסיעות אחרי חצות)
    need = {}
    for d in days:
        need[d] = active(cal, d)
        need[d - datetime.timedelta(days=1)] = active(cal, d - datetime.timedelta(days=1))
    svc_all = set().union(*need.values())
    trips = {}
    for t in rows(z, 'trips.txt'):
        if t['service_id'] in svc_all and t['route_id'] in routes:
            trips[t['trip_id']] = (t['route_id'], t['service_id'])
    print('נסיעות רלוונטיות:', len(trips), file=sys.stderr)
    # זמני העצירה של הנסיעות האלה בלבד
    st = {}
    for r in rows(z, 'stop_times.txt'):
        tid = r['trip_id']
        if tid in trips:
            sd = r['shape_dist_traveled']
            st.setdefault(tid, []).append((int(r['stop_sequence']), r['stop_id'], secs(r['arrival_time']),
                                           int(float(sd)) if sd else None))
    print('זמני עצירה נקראו', file=sys.stderr)

    for d in days:
        prev = d - datetime.timedelta(days=1)
        t0 = int(datetime.datetime.combine(d, datetime.time(), IL).timestamp() * 1000)
        dd = os.path.join(out, d.isoformat())
        os.makedirs(os.path.join(dd, 'l'), exist_ok=True)
        os.makedirs(os.path.join(dd, 's'), exist_ok=True)
        lines, used = {}, set()
        for tid, (rid, sid) in trips.items():
            seq = st.get(tid)
            if not seq:
                continue
            # נסיעה של היום, ו/או נסיעה של אתמול שעוד נוסעת אחרי חצות (שירות שפעיל בשני הימים — פעמיים)
            shifts = ([0] if sid in need[d] else []) + \
                ([-86400] if sid in need[prev] and max(x[2] for x in seq) >= 86400 else [])
            if not shifts:
                continue
            seq.sort()
            dep = seq[0][2]
            L = lines.setdefault(rid, {'p': [], 'd': [], 'o': [], 't': [], '_p': {}, '_o': {}})
            pk = tuple(stops[x[1]]['stop_code'] if x[1] in stops else '' for x in seq)
            if pk not in L['_p']:
                L['_p'][pk] = len(L['p'])
                L['p'].append([int(c) if c.isdigit() else c for c in pk])
                L['d'].append([x[3] for x in seq])
            ok = tuple(x[2] - dep for x in seq)
            if ok not in L['_o']:
                L['_o'][ok] = len(L['o'])
                L['o'].append(list(ok))
            for shift in shifts:
                L['t'].append([int(tid.split('_')[0]) if tid.split('_')[0].isdigit() else tid, dep + shift, L['_p'][pk], L['_o'][ok]])
            used.add(rid)
        # הקבצים לפי קו
        lsh = [{} for _ in range(LSH)]
        for rid, L in lines.items():
            L['t'].sort(key=lambda x: x[1])
            lsh[int(rid) % LSH][rid] = {k: L[k] for k in ('p', 'd', 'o', 't')}
        for i, part in enumerate(lsh):
            dump(os.path.join(dd, 'l', f'{i}.json'), part)
        # הקבצים לפי תחנה
        ssh = [{} for _ in range(SSH)]
        for rid, L in lines.items():
            for tid, dep, pi, oi in L['t']:
                codes, dist, off = L['p'][pi], L['d'][pi], L['o'][oi]
                for code, sd, o in zip(codes, dist, off):
                    if not isinstance(code, int):
                        continue
                    S = ssh[code % SSH].get(code)
                    if S is None:
                        S = ssh[code % SSH][code] = {'x': []}
                    S['x'].append([int(rid), tid, dep, dep + o, sd])
        meta = {}
        for s in stops.values():
            if s['stop_code'].isdigit():
                meta[int(s['stop_code'])] = s
        for i, part in enumerate(ssh):
            for code, S in part.items():
                s = meta.get(code, {})
                S['n'] = s.get('stop_name', '')
                S['c'] = city_of(s.get('stop_desc', ''))
                S['la'] = float(s['stop_lat']) if s.get('stop_lat') else None
                S['lo'] = float(s['stop_lon']) if s.get('stop_lon') else None
                S['x'].sort(key=lambda x: x[3])
            dump(os.path.join(dd, 's', f'{i}.json'), {str(k): v for k, v in part.items()})
        rl = []
        for rid in sorted(used, key=int):
            r = routes[rid]
            mkt, dr, alt = desc_parts(r['route_desc'])
            rl.append([int(rid), int(r['agency_id']), r['route_short_name'], r['route_long_name'], mkt, dr, alt, r['route_type']])
        dump(os.path.join(dd, 'routes.json'), {'d': d.isoformat(), 't0': t0, 'ag': ag, 'r': rl})
        print(d, 'קווים:', len(rl), 'נסיעות:', sum(len(L['t']) for L in lines.values()), file=sys.stderr)


if __name__ == '__main__':
    main()
