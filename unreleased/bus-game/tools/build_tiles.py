"""משבצות ציור: world/<עיר>/t/<x>_<y>.json ו-t/index.json — רק לציור העולם (js/world.js, TileWorld).

משבצת = 800×800 מ' בצירים של העיר (x מזרחה, y צפונה, 0,0 = מרכז העיר): המשבצת x_y מכסה
[x·800, (x+1)·800) × [y·800, (y+1)·800). כל קובץ באותו מבנה של city.json (אותם שדות ואותן יחידות — דצימטרים),
כך ש-parseCity ב-js/world.js קורא גם אותו. city.json נשאר מלא (הגרף, התחנות, הביקוש ו-tools/check_bus_room.mjs).

מה נכנס לכל משבצת:
- בניין, עץ ודוד שמש — במשבצת של המרכז שלו (בניין: מרכז התיבה שלו).
- שטח ואספלט בפנייה (patches) — בכל משבצת שהתיבה שלו נוגעת בה. השכבות השטוחות נחתכות בדפדפן בדיוק בגבול
  המשבצת (כל השכבות של נקודה נמצאות במשבצת אחת, וסדר הציור נשמר — בלי תפרים).
- רחוב ומסילה — חתוכים בגבול המשבצת ועוד MARGIN מטרים, תמיד בקודקוד, ועם קודקוד אחד נוסף מכל צד:
  כך החיבור המשופע (miter) בכל קודקוד שבתוך המשבצת זהה לזה של הרחוב השלם. rdash — אורך הרחוב לפני החלק
  (דצימטרים), כדי שקווי ההפרדה ימשיכו באותו קצב. tree_ids — המספר של כל עץ ב-city.json (להסתרת עץ בגלל מפרץ).

הרצה (מתוך הקבצים שכבר נבנו): python3 tools/build_tiles.py rehovot
build_city.py קורא לזה בעצמו בסוף, לעיר שב-world/cities.json יש לה "tiles": true.
"""
import json, math, os, sys

TILE = 800          # מטרים
MARGIN = 20         # מטרים: חצי הרוחב הגדול ביותר של רצועה (שוליים של רחוב ראשי) קטן מזה


def _bbox(flat, start):
    xs, ys = flat[start::2], flat[start + 1::2]
    return min(xs), min(ys), max(xs), max(ys)


def _tid(v):
    return math.floor(v / 10 / TILE)


def _pieces(flat, start, tx, ty):
    """קטעי הקו (מ-start: x0,y0,x1,y1,... בדצימטרים) שנוגעים במשבצת ועוד MARGIN, חתוכים בקודקודים, עם קודקוד נוסף מכל צד.
    מחזיר [(i0, i1)] — טווחי קודקודים (כולל)"""
    m = MARGIN * 10
    x0, y0, x1, y1 = tx * TILE * 10 - m, ty * TILE * 10 - m, (tx + 1) * TILE * 10 + m, (ty + 1) * TILE * 10 + m
    n = (len(flat) - start) // 2
    P = lambda i: (flat[start + 2 * i], flat[start + 2 * i + 1])
    hit = []
    for i in range(n - 1):
        (ax, ay), (bx, by) = P(i), P(i + 1)
        hit.append(not (max(ax, bx) < x0 or min(ax, bx) > x1 or max(ay, by) < y0 or min(ay, by) > y1))
    out, i = [], 0
    while i < n - 1:
        if not hit[i]: i += 1; continue
        j = i
        while j + 1 < n - 1 and hit[j + 1]: j += 1
        out.append((max(0, i - 1), min(n - 1, j + 2)))      # הקטעים i..j, ועוד קטע אחד מכל צד
        i = j + 1
    # טווחים שנוגעים זה בזה (בגלל ההרחבה) — מאוחדים
    merged = []
    for a, b in out:
        if merged and a <= merged[-1][1]: merged[-1] = (merged[-1][0], max(merged[-1][1], b))
        else: merged.append((a, b))
    return merged


def write_tiles(city, wdir):
    """city: התוכן של city.json (כמו שנכתב). כותב את המשבצות ל-<wdir>/t/"""
    tdir = os.path.join(wdir, 't')
    os.makedirs(tdir, exist_ok=True)
    for f in os.listdir(tdir):
        if f.endswith('.json'): os.remove(os.path.join(tdir, f))
    T = {}

    def tile(x, y):
        k = (x, y)
        if k not in T:
            T[k] = {'meta': {'tile': [x, y], 'size': TILE, 'units': 'dm'}, 'buildings': [], 'bstyle': [], 'roads': [], 'rinfo': [], 'rdash': [],
                    'areas': [], 'patches': [], 'trees': [], 'tree_ids': [], 'solar': [], 'rail': []}
        return T[k]

    def tiles_of_box(bx0, by0, bx1, by1, m=0):
        for x in range(_tid(bx0 - m * 10), _tid(bx1 + m * 10) + 1):
            for y in range(_tid(by0 - m * 10), _tid(by1 + m * 10) + 1):
                yield x, y

    bst = city.get('bstyle') or [0] * len(city['buildings'])
    for b, st in zip(city['buildings'], bst):
        x0, y0, x1, y1 = _bbox(b, 1)
        t = tile(_tid((x0 + x1) / 2), _tid((y0 + y1) / 2))
        t['buildings'].append(b); t['bstyle'].append(st)
    for a in city['areas']:
        if len(a) < 7: continue
        for x, y in tiles_of_box(*_bbox(a, 1)): tile(x, y)['areas'].append(a)
    for p in city.get('patches', []):
        if len(p) < 6: continue
        for x, y in tiles_of_box(*_bbox(p, 0)): tile(x, y)['patches'].append(p)
    rinfo = city.get('rinfo') or [None] * len(city['roads'])
    for r, inf in zip(city['roads'], rinfo):
        flat = r
        cum = [0.0]
        for i in range(2, len(flat) - 2, 2):
            cum.append(cum[-1] + math.hypot(flat[i + 2] - flat[i], flat[i + 3] - flat[i + 1]))
        for x, y in tiles_of_box(*_bbox(r, 2), m=MARGIN):
            for a, b in _pieces(r, 2, x, y):
                t = tile(x, y)
                t['roads'].append(r[:2] + r[2 + 2 * a: 2 + 2 * b + 2])
                t['rinfo'].append(inf)
                t['rdash'].append(round(cum[a]))
    for r in city.get('rail', []):
        for x, y in tiles_of_box(*_bbox(r, 0), m=MARGIN):
            for a, b in _pieces(r, 0, x, y): tile(x, y)['rail'].append(r[2 * a: 2 * b + 2])
    tr = city.get('trees', [])
    for i in range(len(tr) // 4):
        t = tile(_tid(tr[4 * i]), _tid(tr[4 * i + 1]))
        t['trees'] += tr[4 * i: 4 * i + 4]; t['tree_ids'].append(i)
    so = city.get('solar', [])
    for i in range(len(so) // 4):
        tile(_tid(so[4 * i]), _tid(so[4 * i + 1]))['solar'] += so[4 * i: 4 * i + 4]

    index = {'size': TILE, 'units': 'm', 'built': city['meta'].get('built'), 'tiles': []}
    total = 0
    for (x, y), t in sorted(T.items()):
        if not any(t[k] for k in ('buildings', 'roads', 'areas', 'patches', 'trees', 'solar', 'rail')): continue
        if not any(i is not None for i in t['rinfo']): t.pop('rinfo')
        p = os.path.join(tdir, f'{x}_{y}.json')
        json.dump(t, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        sz = os.path.getsize(p); total += sz
        # משולשים (בערך, ברמה המלאה): בניינים — 2 לכל קיר ועוד הגג; עצים — 28 לעץ; דוד שמש — 60
        bt = sum(3 * ((len(b) - 1) // 2) - 2 for b in t['buildings'])
        index['tiles'].append({'x': x, 'y': y, 'bytes': sz, 'n': {'b': len(t['buildings']), 'r': len(t['roads']), 'a': len(t['areas']),
                               't': len(t['tree_ids']), 's': len(t['solar']) // 4}, 'tris': {'b': bt, 't': 28 * len(t['tree_ids']), 's': 60 * (len(t['solar']) // 4)}})
    json.dump(index, open(os.path.join(tdir, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('tiles', len(index['tiles']), 'bytes', total, '->', tdir)
    return index


if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from citycfg import load_city
    cfg = load_city(sys.argv[1] if len(sys.argv) > 1 else None)
    write_tiles(json.load(open(cfg['path']('city.json'), encoding='utf-8')), cfg['dir'])
