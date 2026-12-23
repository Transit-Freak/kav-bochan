"""קובץ ה-GTFS בפורמט החדש של משרד התחבורה (Gtfs_10_days, 12.2026) → הפורמט הישן שכל האתר קורא.

בפורמט החדש: route_desc ריק (אין מק"ט-כיוון-חלופה), שם הקו בלי ערים, אין calendar.txt (רק calendar_dates,
שירות = יום), תיאור התחנה באנגלית ("Street: ... City: ..."), ותרגומים בפורמט התקני (table_name/field_name...).
מזהי הקווים (route_id) זהים לקובץ הישן, ולכן המק"ט ושם הקו נלקחים ממפה ששומרים כל יום מהקובץ הישן
(legacy-map.json.gz בשחרור gtfs-shared). מזהי התחנות השתנו, אבל בתוך אותו קובץ הם עקביים, והאתר משווה
תחנות בין ימים לפי מספר התחנה (stop_code).

  legacy.py convert <gtfs.zip> [map.json.gz|URL]   קובץ בפורמט החדש מוחלף בקובץ בפורמט הישן; קובץ ישן — בלי שינוי
  legacy.py map <gtfs.zip> <map.json.gz> [old map]  מפה מקובץ ישן: route_id → [route_desc, route_long_name], עם המפה הקודמת
"""
import csv
import datetime
import gzip
import io
import json
import os
import re
import shutil
import sys
import tempfile
import urllib.request
import zipfile

MAP_URL = 'https://github.com/Transit-Freak/kav-bochan/releases/download/gtfs-shared/legacy-map.json.gz'
ROUTES_H = ['route_id', 'agency_id', 'route_short_name', 'route_long_name', 'route_desc', 'route_type', 'route_color']
CAL_H = ['service_id', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'start_date', 'end_date']
DESC = re.compile(r'^\s*Street:(.*?)City:(.*?)Platform:(.*?)Floor:(.*)$')


def read(z, name):
    with z.open(name) as f:
        r = csv.reader(io.TextIOWrapper(f, 'utf-8-sig'))
        h = [x.strip() for x in next(r)]
        return h, list(r)


def csv_bytes(header, rows):
    b = io.StringIO()
    w = csv.writer(b, lineterminator='\r\n')
    w.writerow(header)
    w.writerows(rows)
    return b.getvalue().encode('utf-8')


def is_new(z):
    names = set(z.namelist())
    if 'calendar.txt' in names:
        return False
    h, rows = read(z, 'routes.txt')
    i = h.index('route_desc') if 'route_desc' in h else None
    return i is None or not any(len(r) > i and r[i].strip() for r in rows[:500])


def load_map(src):
    if not src:
        src = MAP_URL
    if '://' in src:
        req = urllib.request.Request(src, headers={'User-Agent': 'kav-bochan gtfs legacy'})
        with urllib.request.urlopen(req, timeout=120) as r:
            data = r.read()
    else:
        data = open(src, 'rb').read()
    return json.loads(gzip.decompress(data))


def calendar(h, rows):
    """calendar_dates (שירות = רשימת ימים) → שורות calendar.txt, ותוספות ל-calendar_dates לימים שהתבנית
    השבועית מכסה ואין בהם שירות. שירות של יום אחד (כך בקובץ של 12.2026) — שורה מדויקת."""
    S, D, E = h.index('service_id'), h.index('date'), h.index('exception_type')
    days = {}
    for r in rows:
        if r[E].strip() == '1':
            days.setdefault(r[S], set()).add(datetime.date(int(r[D][:4]), int(r[D][4:6]), int(r[D][6:8])))
    cal, extra = [], []
    for sid, ds in days.items():
        wd = {(d.weekday() + 1) % 7 for d in ds}   # 0 = ראשון
        a, b = min(ds), max(ds)
        cal.append([sid] + ['1' if k in wd else '0' for k in range(7)] + [a.strftime('%Y%m%d'), b.strftime('%Y%m%d')])
        d = a
        while d <= b:
            if (d.weekday() + 1) % 7 in wd and d not in ds:
                extra.append([sid, d.strftime('%Y%m%d'), '2'])
            d += datetime.timedelta(days=1)
    return cal, extra


def convert(path, map_src=None):
    with zipfile.ZipFile(path) as z:
        if not is_new(z):
            print('legacy: הקובץ בפורמט הישן — בלי שינוי')
            return 0
        m = load_map(map_src)
        out = {}
        h, rows = read(z, 'routes.txt')
        ix = {k: h.index(k) for k in h}
        miss = 0
        rr = []
        for r in rows:
            g = lambda k: r[ix[k]] if k in ix and ix[k] < len(r) else ''  # noqa: E731
            old = m.get(g('route_id'))
            if not old:
                miss += 1
            rr.append([g('route_id'), g('agency_id'), g('route_short_name'), old[1] if old else g('route_long_name'),
                       old[0] if old else '', g('route_type'), g('route_color')])
        out['routes.txt'] = csv_bytes(ROUTES_H, rr)
        print(f'legacy: {len(rr):,} קווים, {miss:,} בלי מק"ט במפה (קווים חדשים) — יופיעו בלי מק"ט')

        h, rows = read(z, 'calendar_dates.txt')
        cal, extra = calendar(h, rows)
        out['calendar.txt'] = csv_bytes(CAL_H, cal)
        out['calendar_dates.txt'] = csv_bytes(['service_id', 'date', 'exception_type'],
                                              [[r[h.index('service_id')], r[h.index('date')], r[h.index('exception_type')]] for r in rows] + extra)

        h, rows = read(z, 'stops.txt')
        di = h.index('stop_desc')
        names = {}
        for r in rows:
            mm = DESC.match(r[di]) if len(r) > di else None
            if mm:
                st, city, pl, fl = (x.strip() for x in mm.groups())
                r[di] = f'רחוב: {st} עיר: {city} רציף: {pl} קומה: {fl}'
            names[r[h.index('stop_id')]] = r[h.index('stop_name')]
        out['stops.txt'] = csv_bytes(h, rows)

        if 'translations.txt' in z.namelist():
            h, rows = read(z, 'translations.txt')
            if 'table_name' in h:
                T, F, L, X = (h.index(k) for k in ('table_name', 'field_name', 'language', 'translation'))
                RI = h.index('record_id') if 'record_id' in h else None
                FV = h.index('field_value') if 'field_value' in h else None
                tr = set()
                for r in rows:
                    src = r[FV] if FV is not None and r[FV] else ''
                    if not src and r[T] == 'stops' and r[F] == 'stop_name' and RI is not None:
                        src = names.get(r[RI], '')
                    if src and r[F] in ('stop_name', 'route_long_name', 'trip_headsign', 'agency_name', ''):
                        tr.add((src, r[L].upper(), r[X]))
                out['translations.txt'] = csv_bytes(['trans_id', 'lang', 'translation'], sorted(tr))

        tmp = tempfile.NamedTemporaryFile(delete=False, dir=os.path.dirname(os.path.abspath(path)), suffix='.zip')
        tmp.close()
        with zipfile.ZipFile(tmp.name, 'w', zipfile.ZIP_DEFLATED, allowZip64=True) as w:
            for info in z.infolist():
                if info.filename in out:
                    continue
                with z.open(info) as src, w.open(info.filename, 'w', force_zip64=True) as dst:
                    shutil.copyfileobj(src, dst, 1 << 20)
            for name, data in out.items():
                w.writestr(name, data)
    st = os.stat(path)
    os.chmod(tmp.name, 0o644)
    os.replace(tmp.name, path)
    os.utime(path, (st.st_atime, st.st_mtime))   # זמן העדכון במשרד נשמר (fetch.sh ו-gtfs_publish משתמשים בו)
    print('legacy: הקובץ הומר לפורמט הישן')
    return 0


def build_map(path, out, old=None):
    m = {}
    if old and os.path.exists(old):
        try:
            m = json.loads(gzip.decompress(open(old, 'rb').read()))
        except Exception:  # noqa: BLE001
            m = {}
    with zipfile.ZipFile(path) as z:
        if is_new(z):
            print('legacy map: הקובץ בפורמט החדש — המפה לא מתעדכנת')
            if old and os.path.exists(old):
                shutil.copyfile(old, out)
            return 0
        h, rows = read(z, 'routes.txt')
        I, D, N = h.index('route_id'), h.index('route_desc'), h.index('route_long_name')
        for r in rows:
            if r[D].strip():
                m[r[I]] = [r[D].strip(), r[N]]
    open(out, 'wb').write(gzip.compress(json.dumps(m, ensure_ascii=False, separators=(',', ':')).encode()))
    print(f'legacy map: {len(m):,} קווים')
    return 0


if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) >= 2 and a[0] == 'convert':
        sys.exit(convert(a[1], a[2] if len(a) > 2 else None))
    if len(a) >= 3 and a[0] == 'map':
        sys.exit(build_map(a[1], a[2], a[3] if len(a) > 3 else None))
    print(__doc__)
    sys.exit(2)
