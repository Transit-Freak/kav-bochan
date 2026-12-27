"""קריאת קובצי GTFS מתוך ה-zip היומי בארכיון של דאטאבוס (S3), בלי להוריד את כל ה-zip:
המרכזייה נקראת מסוף הקובץ, וכל איבר נמשך בבקשת טווח (Range) ונפתח תוך כדי הורדה.

אותה שיטה כמו ב-backfill_geo.py; כאן כמודול קטן שאפשר לייבא בלי להריץ את הכלי.
גם קובץ zip מקומי (נתיב בלי "://", למשל ה-GTFS שהורד היום או "פרוסה" יומית — tools/gtfs_slice.py)
נקרא באותן פונקציות, דרך zipfile.
"""
import csv
import io
import re
import os
import struct
import sys
import time
import urllib.error
import urllib.request
import zipfile
import zlib

S3 = 'https://openbus-stride-public.s3.eu-west-1.amazonaws.com'
UA = 'kav-bochan (gtfs archive reader; polite)'


def archive_url(d):
    """d = datetime.date → כתובת ה-GTFS היומי בארכיון."""
    return f'{S3}/gtfs_archive/{d:%Y}/{d:%m}/{d:%d}/israel-public-transportation.zip'


# הארכיון של דאטאבוס ב-S3 נסגר ב-23.12.2026 (403 לכולם). לקובץ של יום מהימים האחרונים יש עותק בשחרור
# gtfs-shared של הקו הבוחן (gtfs_publish.sh, שלושה ימים אחורה), ושם הוא נקרא במקום.
SHARED = 'https://github.com/Transit-Freak/kav-bochan/releases/download/gtfs-shared'
MIRROR = 'https://open-bus-data.hasadna.org.il'
_ARCH = re.compile(r'/gtfs_archive/(\d{4})/(\d{2})/(\d{2})/israel-public-transportation\.zip$')
_RESOLVED = {}


def _probe(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Range': 'bytes=0-0'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            r.read()
        return True
    except urllib.error.HTTPError as e:
        return e.code not in (403, 404)
    except Exception:  # noqa: BLE001
        return True


def resolve(url):
    """כתובת ארכיון S3 שנחסמה → העותק של אותו יום בשחרור gtfs-shared, אם יש. אחרת הכתובת כמו שהיא."""
    m = _ARCH.search(str(url))
    if not m or url.startswith((SHARED, MIRROR)):
        return url
    if url not in _RESOLVED:
        # קודם האתר של דאטאבוס (open-bus-data.hasadna.org.il — אותו ארכיון, פתוח, עם בקשות טווח), ואז gtfs-shared
        mir = f'{MIRROR}/gtfs_archive/{m[1]}/{m[2]}/{m[3]}/israel-public-transportation.zip'
        alt = f'{SHARED}/gtfs-{m[1]}-{m[2]}-{m[3]}.zip'
        _RESOLVED[url] = next((u for u in (url, mir, alt) if _probe(u)), url)
        if _RESOLVED[url] != url:
            print(f'  הארכיון סגור — עותק: {_RESOLVED[url]}', file=sys.stderr)
    return _RESOLVED[url]


def http(url, rng=None, tries=4):
    url = resolve(url)
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            if rng:
                req.add_header('Range', rng)
            with urllib.request.urlopen(req, timeout=300) as r:
                return r.read(), r.headers
        except Exception as e:  # noqa: BLE001
            print(f'  retry {attempt + 1}: {e}', file=sys.stderr)
            if isinstance(e, urllib.error.HTTPError) and e.code in (403, 501):
                break   # חסום, או טווח שהשרת לא מקבל — ניסיון נוסף לא ישנה
            time.sleep(6 * (attempt + 1))
    raise OSError(f'HTTP failed: {url}')


def is_local(url):
    return '://' not in str(url)


def central_dir(url):
    """שם איבר → (היסט הכותרת המקומית, גודל דחוס, שיטת דחיסה). תומך ב-zip64.
    קובץ מקומי: שם איבר → גודל דחוס (הקריאה עצמה דרך zipfile)."""
    if is_local(url):
        if not os.path.exists(url):
            raise OSError(f'no such file: {url}')
        with zipfile.ZipFile(url) as z:
            return {i.filename: i.compress_size for i in z.infolist()}
    try:
        tail, h = http(url, 'bytes=-66000', tries=1)
    except OSError:
        # השחרורים של GitHub לא מקבלים טווח מהסוף ("-66000") — קודם הגודל, ואז טווח רגיל
        _, h0 = http(url, 'bytes=0-0')
        size = int((h0.get('Content-Range') or '/0').rsplit('/', 1)[-1])
        tail, h = http(url, f'bytes={max(0, size - 66000)}-{size - 1}')
    total = int((h.get('Content-Range') or '/0').rsplit('/', 1)[-1])
    i = tail.rfind(b'PK\x05\x06')
    if i < 0:
        raise ValueError('EOCD not found')
    cd_size, cd_off = struct.unpack('<II', tail[i + 12:i + 20])
    if cd_off == 0xFFFFFFFF:
        j = tail.rfind(b'PK\x06\x06')
        cd_size, cd_off = struct.unpack('<QQ', tail[j + 40:j + 56])
    base = total - len(tail)
    cd = tail[cd_off - base:cd_off - base + cd_size] if base <= cd_off else http(url, f'bytes={cd_off}-{cd_off + cd_size - 1}')[0]
    members = {}
    p = 0
    while p + 46 <= len(cd) and cd[p:p + 4] == b'PK\x01\x02':
        method, = struct.unpack('<H', cd[p + 10:p + 12])
        csize, usize = struct.unpack('<II', cd[p + 20:p + 28])
        nlen, xlen, clen = struct.unpack('<HHH', cd[p + 28:p + 34])
        lho, = struct.unpack('<I', cd[p + 42:p + 46])
        if csize == 0xFFFFFFFF or lho == 0xFFFFFFFF:
            x = cd[p + 46 + nlen:p + 46 + nlen + xlen]
            q = 0
            while q + 4 <= len(x):
                hid, hsz = struct.unpack('<HH', x[q:q + 4])
                if hid == 1:
                    vals = list(struct.unpack(f'<{hsz // 8}Q', x[q + 4:q + 4 + hsz]))
                    if usize == 0xFFFFFFFF:
                        usize = vals.pop(0)
                    if csize == 0xFFFFFFFF:
                        csize = vals.pop(0)
                    if lho == 0xFFFFFFFF:
                        lho = vals.pop(0)
                q += 4 + hsz
        members[cd[p + 46:p + 46 + nlen].decode()] = (lho, csize, method)
        p += 46 + nlen + xlen + clen
    return members


def stream_member(url, members, name, cb):
    if is_local(url):
        with zipfile.ZipFile(url) as z, z.open(name) as f:
            while True:
                b = f.read(1 << 20)
                if not b:
                    break
                cb(b)
        return
    url = resolve(url)
    lho, csize, method = members[name]
    lh, _ = http(url, f'bytes={lho}-{lho + 29}')
    n2, x2 = struct.unpack('<HH', lh[26:30])
    off = lho + 30 + n2 + x2
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Range': f'bytes={off}-{off + csize - 1}'})
    d = zlib.decompressobj(-15) if method == 8 else None
    # S3 מחזיר לפעמים 404 רגעי לבקשת טווח — ניסיון חוזר לפני שמתחילים לקרוא (אחרי זה אין חזרה)
    for attempt in range(5):
        try:
            r = urllib.request.urlopen(req, timeout=600)
            break
        except Exception as e:  # noqa: BLE001
            if attempt == 4:
                raise
            print(f'  retry {attempt + 1}: {e}', file=sys.stderr)
            time.sleep(5 * (attempt + 1))
    with r:
        while True:
            b = r.read(1 << 20)
            if not b:
                break
            cb(d.decompress(b) if d else b)
    if d:
        cb(d.flush())


# שורות שתוקנו או נפסלו בקריאה האחרונה של כל קובץ — {שם קובץ: {'mended', 'dropped', 'long'}}.
# גם נכתב ללוג (ובריצה ב-GitHub Actions — כאזהרה בסיכום הריצה), כדי שקובץ פגום של המשרד לא יעבור בשקט.
STATS = {}
MEND_MAX = 8   # כמה שורות לכל היותר מחברים לרשומה אחת
CASES_MAX = 20   # כמה מקרים (שורות גולמיות) נשמרים לכל קובץ


def member_rows(url, members, name):
    """קובץ קטן (routes/trips/stops/calendar): כותרת → אינדקס, ושורות."""
    buf = io.BytesIO()
    stream_member(url, members, name, buf.write)
    rd = csv.reader(io.StringIO(buf.getvalue().decode('utf-8-sig')))
    hdr = next(rd)
    return {h.strip(): i for i, h in enumerate(hdr)}, _mend(rd, len(hdr), name, hdr)


def rows(src, name='?'):
    """קורא משותף לקובץ GTFS מכל מקור: אובייקט קובץ טקסט (open / io.TextIOWrapper על איבר ב-zip), מחרוזת, או bytes.
    מחזיר (כותרת → אינדקס, שורות) — כמו member_rows: אותו תיקון לשורות שבורות, אותה ספירה (STATS) ואזהרה.
    name — שם הקובץ (stops.txt...), לדיווח."""
    if isinstance(src, bytes):
        src = src.decode('utf-8-sig')
    if isinstance(src, str):
        src = io.StringIO(src.lstrip('\ufeff'))
    rd = csv.reader(src)
    hdr = next(rd, None) or []
    if hdr:
        hdr[0] = hdr[0].lstrip('\ufeff')
    return {h.strip(): i for i, h in enumerate(hdr)}, _mend(rd, len(hdr), name, hdr)


def dict_rows(src, name='?'):
    """כמו csv.DictReader, דרך הקורא המשותף: מילון לכל שורה (מפתחות — שמות העמודות בכותרת, בלי רווחים).
    שורה ארוכה מהכותרת — העמודות העודפות לא נכנסות, כמו ב-DictReader (שם הן תחת None)."""
    h, rd = rows(src, name)
    keys = sorted(h, key=h.get)
    for r in rd:
        yield dict(zip(keys, r))


def _report(name, st):
    STATS[name] = st
    if st['mended'] or st['dropped'] or st['long']:
        msg = (f'GTFS {name}: {st["mended"]} רשומות שבורות תוקנו, {st["dropped"]} שורות נפסלו, '
               f'{st["long"]} שורות עם יותר עמודות מהכותרת' + (f' (לדוגמה: {st["ex"]})' if st['ex'] else ''))
        print(('::warning::' if os.environ.get('GITHUB_ACTIONS') else '  אזהרה: ') + msg, file=sys.stderr, flush=True)


# עמודות שאפשר לבדוק בהן שרשומה שחוברה הגיונית (קואורדינטות — מספר; תאריך — 8 ספרות; קוד קטן — ספרות)
_NUM = {'stop_lat', 'stop_lon', 'shape_pt_lat', 'shape_pt_lon', 'shape_dist_traveled'}
_SMALL = {'location_type', 'route_type', 'direction_id', 'wheelchair_boarding', 'exception_type',
          'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'}


def _shape(x):
    return re.sub(r'[0-9]+', '9', re.sub(r'[A-Za-z]+', 'a', x))


def _new_rec(x, first):
    """x (תחילת השורה הבאה) נראה כמו מזהה של רשומה חדשה: לא ריק, בלי רווחים, עם ספרה, ובאותה צורה כמו המזהה
    של הרשומה הפתוחה (first)"""
    x = x.strip()
    return bool(x) and ' ' not in x and any(c.isdigit() for c in x) and _shape(x) == _shape(first.strip())


def _plausible(f, hdr):
    for h, v in zip(hdr, f):
        h, v = h.strip(), v.strip()
        if not v:
            continue
        try:
            if h in _NUM:
                float(v)
            elif h in _SMALL and not v.isdigit():
                return False
            elif h.endswith('_date') and not (len(v) == 8 and v.isdigit()):
                return False
        except ValueError:
            return False
    return True


def _mend(rd, n, name='?', hdr=()):
    """רשומה שנשברה באמצע שדה — ירידת שורה בתוך שדה בלי מרכאות (בקובץ של משרד התחבורה מ-28.11.2026, תחנה 6158
    "גבעת התחמושת (צפון)": השם חוזר בכמה שורות נפרדות). מחברים חלקים רק כשהם משלימים יחד בדיוק את מספר
    העמודות: החלק הראשון של כל שורה ממשיך את השדה הפתוח, ושאר החלקים הם השדות הבאים. השדה שחובר נשאר עם הטקסט
    שלו פעם אחת, והרשומה צריכה להיות הגיונית (_plausible). שורה קצרה שאי אפשר להשלים כך (אחריה שורה תקינה, יותר מדי עמודות, או סוף הקובץ) — נפסלת ונספרת,
    והשורה שאחריה נקראת כרגיל. שורה תקינה לא משתנה אף פעם."""
    # cases — המקרים עצמם (עד CASES_MAX לכל קובץ): סוג, צורה (מספר השדות בכל שורה) והשורות הגולמיות; gtfs_health.py
    # שומר אותם ביומן ומזהה צורה שלא ראינו
    st = {'mended': 0, 'dropped': 0, 'long': 0, 'ex': '', 'cases': []}

    def case(kind, raw):
        if len(st['cases']) < CASES_MAX:
            st['cases'].append({'kind': kind, 'sig': [len(x) for x in raw], 'raw': [','.join(x) for x in raw]})

    def join(parts):
        # רק חלק שחוזר בדיוק (השם נכתב שוב בשורה הבאה) — פעם אחת. חלק שכלול בחלק אחר נשאר: הוא עשוי להיות טקסט
        # אמיתי ("א" ו"באר שבע")
        seen = []
        for x in parts:
            x = x.strip()
            if x and x not in seen:
                seen.append(x)
        return ' '.join(seen)

    def drop(rows):
        st['dropped'] += len(rows)
        case('dropped', rows)
        if not st['ex']:
            st['ex'] = ','.join(rows[0])[:60]

    acc = None   # (השדות שנאספו, החלקים של השדה הפתוח, השורות הגולמיות)
    for r in rd:
        if not r:
            continue
        if acc is not None:
            f, parts, raw = acc
            # שורה מלאה היא רשומה בפני עצמה, לא המשך — אלא אם השדה הראשון שלה ריק (השבירה הייתה בשדה הראשון, ממש לפני
            # הפסיק; כך ב-translations.txt של 28.11). שורה שמתחילה במזהה באותה צורה כמו המזהה של הרשומה
            # (35135 / 585757608_291126) — רשומה חדשה (קטועה), לא המשך של שם
            if ((len(r) < n or not r[0].strip()) and len(f) + len(r) - 1 <= n and len(raw) < MEND_MAX
                    and not _new_rec(r[0], raw[0][0])):
                parts = parts + [r[0]]
                f = f[:-1] + [join(parts)] + r[1:]
                if len(r) > 1:
                    parts = [f[-1]]
                if len(f) == n:
                    if _plausible(f, hdr):
                        st['mended'] += 1
                        case('mended', raw + [r])
                        yield f
                    else:
                        drop(raw + [r])
                    acc = None
                else:
                    acc = (f, parts, raw + [r])
                continue
            drop(raw)   # לא משלים — הרשומה הקודמת נפסלת, והשורה הזו נבדקת לבד
            acc = None
        if len(r) >= n:
            if len(r) > n:
                st['long'] += 1
                case('long', [r])
            yield r
        else:
            acc = (r, [r[-1]], [r])
    if acc is not None:
        drop(acc[2])
    _report(name, st)


def member_lines(url, members, name, keep):
    """קובץ ענק (stop_times): עובר שורה-שורה בלי להחזיק את כולו בזיכרון.
    keep(first_field) קובע אם לפרק את השורה; מחזיר (כותרת, רשימת שורות שנשמרו)."""
    state = {'rest': b'', 'hdr': None}
    out = []

    def cb(chunk):
        data = state['rest'] + chunk
        lines = data.split(b'\n')
        state['rest'] = lines.pop()
        for ln in lines:
            if state['hdr'] is None:
                state['hdr'] = {h.strip(): i for i, h in enumerate(ln.decode('utf-8-sig').strip().split(','))}
                continue
            k = ln.split(b',', 1)[0]
            if keep(k):
                out.append(next(csv.reader([ln.decode('utf-8').rstrip('\r')])))

    stream_member(url, members, name, cb)
    if state['rest'].strip() and state['hdr'] is not None and keep(state['rest'].split(b',', 1)[0]):
        out.append(next(csv.reader([state['rest'].decode('utf-8').rstrip('\r')])))
    return state['hdr'] or {}, out
