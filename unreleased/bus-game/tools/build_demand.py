"""בונה את world/demand.json של משחק האוטובוס: שכונות (עם הגבולות שלהן), תושבים ומקומות עבודה/לימודים/קניות ליד כל תחנה.

קלט (קיימים בריפו, בלי הורדה):
  world/osm_raw.json.gz      — פלט Overpass (בניינים עם התגים שלהם, שימושי קרקע, מוסדות, שטחי המושבים)
  world/neighbourhoods.json  — גבולות השכונות של קריית מלאכי: שכבה 22 של GovMap (מפ"י), דרך "גרסאות לעם" (over.org.il),
                               תמונת מצב ספטמבר 2026 — אותם נתונים כמו בכלי "קו בזמן" (line-history/data/neighborhoods)
  world/city.json            — התחנות (אחרי build_city.py)
הרצה:  python3 tools/build_demand.py [עיר]   (מתוך unreleased/bus-game; צריך shapely: pip install shapely)
עיר בלי קובץ שכונות (למשל קרית גת — בלי GovMap): השכונות מ-OpenStreetMap בלבד, ראו "שכונות בלי קובץ" למטה.

השיטה (פשוטה ושקופה):
  1. כל בניין מקבל שטח רצפה = שטח × מספר קומות (גובה ÷ 3, כמו ב-build_city.py), וסוג לפי OSM:
     בתוך אזור תעשייה ← עבודה; קניון/מסחר ← קניות ועבודה; בית ספר/גן ← לימודים ועבודה;
     עירייה/משטרה/דואר/מתנ"ס/תרבות ← עבודה ושונות; בסיס צבאי ← עבודה. כל השאר ← מגורים (רוב הבניינים מסומנים רק building=yes).
     מקומות עבודה בתעשייה נספרים בחצי; לכל בית יש גם מעט עבודה, לימודים וקניות בשכונה.
  2. כל בניין שייך לתחנה הקרובה אליו (עד 900 מ'). התושבים: שטח המגורים מנורמל ל-RESIDENTS תושבים.
  3. השכונות (האזורים): 16 השכונות של קריית מלאכי מ-GovMap, וכל מושב מסביב (שטח המגורים שלו ב-OSM) — רק מה שיש בו תחנה.
     תחנה בתוך שכונה ← השכונה (אם בתוך שתיים — הקטנה). אחרת: בתוך מושב ← המושב; עד 150 מ' משכונה ← השכונה הקרובה;
     עד 400 מ' ממושב ← המושב; אחרת — השכונה של התחנה הקרובה. שכונה או מושב בלי תחנה — לא אזור (גם לא מצויר).
  4. לכל שכונה סמל משלה (sym — שם צורה, הציור ב-js/demandview.js). הגדולות מקבלות את הצורות הברורות,
     ושכנות לא מקבלות צורות דומות (עיגול/משושה, משולש/חץ...).
פלט: zones [{id, name, x, y, sym, kind, poly}] (x, y — נקודה בתוך השטח לסמל ולשם; kind — hood/village;
     poly — טבעות במטרים, החיצונית ואחריה החורים, לכל חלק: [[טבעת], [חור]...]),
     stops {id: [zone, pop, work, school, shop]} (עבודה/לימודים/קניות — מ"ר רצפה מעוגל)
"""
import gzip, json, math, os, hashlib, collections
from shapely.geometry import Point, Polygon, MultiPolygon, box
from shapely.ops import polylabel

import sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from citycfg import load_city
CFG = load_city(sys.argv[1] if len(sys.argv) > 1 else None)
W = CFG['dir']
raw = json.load(gzip.open(os.path.join(W, 'osm_raw.json.gz'), 'rt', encoding='utf-8'))
city = json.load(open(os.path.join(W, 'city.json'), encoding='utf-8'))
NB = json.load(open(os.path.join(W, CFG['neighbourhoods']), encoding='utf-8')) if CFG.get('neighbourhoods') else {'rows': []}
STOPS = city['stops']
RESIDENTS = CFG['residents']          # תושבים בתחום המפה — world/cities.json (קריית מלאכי ~ 23–25 אלף; המושבים מסביב קטנים)
K = 14

LAT0, LON0 = city['meta']['origin']
KX = 111320 * math.cos(math.radians(LAT0)); KY = 110574
def P(lat, lon): return ((lon - LON0) * KX, (lat - LAT0) * KY)
HALF_X, HALF_Y = city['meta']['half']

def hval(s):
    try: return float(str(s).replace('m', '').split(';')[0].strip())
    except Exception: return None
def area(pts):
    a = 0
    for i in range(len(pts)):
        x0, y0 = pts[i]; x1, y1 = pts[(i + 1) % len(pts)]; a += x0 * y1 - x1 * y0
    return a / 2
def rnd(seed, lo, hi):
    h = int(hashlib.md5(str(seed).encode()).hexdigest()[:8], 16) / 0xffffffff
    return lo + (hi - lo) * h
def inpoly(x, y, poly):
    c = False; n = len(poly)
    for i in range(n):
        x0, y0 = poly[i]; x1, y1 = poly[(i + 1) % n]
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0: c = not c
    return c

# ---------- שטחים עם משמעות (פוליגונים)
ZONES_OSM = []     # (kind, poly, name)
KIND_OF = {('landuse', 'industrial'): 'work', ('landuse', 'retail'): 'shop', ('landuse', 'commercial'): 'shop',
           ('amenity', 'school'): 'school', ('amenity', 'kindergarten'): 'school', ('amenity', 'college'): 'school',
           ('landuse', 'military'): 'army', ('shop', 'mall'): 'shop'}
for e in raw['elements']:
    t = e.get('tags', {})
    if e['type'] != 'way' or 'geometry' not in e: continue
    g = [P(p['lat'], p['lon']) for p in e['geometry'] if p]
    for (k, v), kind in KIND_OF.items():
        if t.get(k) == v and len(g) >= 4:
            ZONES_OSM.append((kind, g, t.get('name'))); break

# שכונה של מפ"י ששמה "אזור תעשייה..." — בניין בלי תג בתוכה הוא עבודה (גם כשב-OSM אין שם landuse=industrial כקו סגור).
# עיר עם city_stops וקובץ שכונות: בניין מגורים שרחוק יותר מ-150 מ' מכל השכונות (מושב או מפעל מסביב, ליד תחנה של קו עירוני)
# — לא נספר בתושבים של העיר
from shapely.prepared import prep
from shapely.ops import unary_union
NBG = [(name.startswith('אזור תעשייה'), MultiPolygon([Polygon([P(la, lo) for lo, la in poly[0]], [[P(la, lo) for lo, la in r] for r in poly[1:]]) for poly in mp]).buffer(0))
       for _, name, _, _, mp in NB['rows']]
IND = [prep(g) for ind, g in NBG if ind]
TOWN = prep(unary_union([g for _, g in NBG]).buffer(150)) if CFG.get('city_stops') and NBG else None

# ---------- בניינים
B = []   # (x, y, floor, kind)
for e in raw['elements']:
    t = e.get('tags', {})
    if e['type'] != 'way' or 'geometry' not in e or 'building' not in t or t.get('building') == 'no': continue
    if e['id'] in CFG.get('as_parking', []): continue      # חניון אוטובוסים שמסומן כבניין (build_city.py) — לא מגורים ולא עבודה
    ring = [P(p['lat'], p['lon']) for p in e['geometry'] if p]
    if len(ring) >= 2 and ring[0] == ring[-1]: ring = ring[:-1]
    if len(ring) < 3: continue
    cx = sum(p[0] for p in ring) / len(ring); cy = sum(p[1] for p in ring) / len(ring)
    if abs(cx) > HALF_X or abs(cy) > HALF_Y: continue
    a = abs(area(ring))
    if a < 8: continue
    b = t.get('building', 'yes'); eid = e['id']
    h = hval(t.get('height')); lv = hval(t.get('building:levels'))
    if h is None and lv is not None: h = lv * 3.0 + 1.0
    if h is None:   # אותם כללים כמו ב-build_city.py
        if b in ('house', 'detached', 'semidetached_house', 'terrace', 'bungalow'): h = rnd(eid, 5.5, 8)
        elif b in ('apartments', 'residential'): h = rnd(eid, 10, 19) if a > 250 else rnd(eid, 7, 11)
        elif b in ('garage', 'garages', 'shed', 'roof', 'carport', 'hut', 'kiosk', 'container'): h = rnd(eid, 2.6, 3.6)
        elif b in ('industrial', 'warehouse', 'retail', 'commercial', 'supermarket'): h = rnd(eid, 6, 10)
        elif b in ('school', 'public', 'civic', 'synagogue', 'kindergarten', 'hospital', 'office'): h = rnd(eid, 6, 11)
        else: h = rnd(eid, 6, 10) if a > 300 else rnd(eid, 3.5, 7)
    h = max(2.5, min(h, 60))
    if b in ('garage', 'garages', 'shed', 'roof', 'carport', 'hut', 'container', 'destroyed'): continue
    floor = a * max(1, round(h / 3))
    am = t.get('amenity')
    kind = 'home'
    if b in ('industrial', 'warehouse') or t.get('man_made') == 'works': kind = 'work'
    elif t.get('shop') or b in ('retail', 'commercial', 'supermarket') or am in ('fast_food', 'restaurant', 'cafe', 'ice_cream', 'marketplace'): kind = 'shop'
    elif b in ('school', 'kindergarten') or am in ('school', 'kindergarten', 'college'): kind = 'school'
    elif am in ('townhall', 'police', 'post_office', 'theatre', 'community_centre', 'library', 'clinic', 'doctors', 'bank') or t.get('office') or b in ('office', 'public', 'civic', 'hospital'): kind = 'civic'
    elif am == 'place_of_worship' or b == 'synagogue': kind = 'worship'
    else:
        for zk, poly, _ in ZONES_OSM:
            if inpoly(cx, cy, poly): kind = zk if zk != 'army' else 'work'; break
        if kind == 'home' and any(g.contains(Point(cx, cy)) for g in IND): kind = 'work'
        # בניין גדול ונמוך בלי תג — כנראה מחסן/מפעל ולא בית
        if kind == 'home' and a > 1500 and h < 11: kind = 'work'
    if kind == 'home' and TOWN and not TOWN.contains(Point(cx, cy)): continue
    B.append((cx, cy, floor, kind))
cnt = collections.Counter(k for *_, k in B)
print('buildings', len(B), dict(cnt))

# ---------- שיוך לתחנה הקרובה
N = len(STOPS)
acc = [{'home': 0.0, 'work': 0.0, 'school': 0.0, 'shop': 0.0, 'civic': 0.0, 'worship': 0.0} for _ in STOPS]
lost = 0
for x, y, f, k in B:
    best, bd = None, 900
    for i, s in enumerate(STOPS):
        d = math.hypot(s['x'] - x, s['y'] - y)
        if d < bd: bd, best = d, i
    if best is None: lost += f; continue
    acc[best][k] += f
home_tot = sum(a['home'] for a in acc)
print('floor area m2:', {k: round(sum(a[k] for a in acc)) for k in acc[0]}, 'far from stops:', round(lost))


# ---------- השכונות: GovMap (קריית מלאכי) + המושבים מסביב (OSM)
VIEW = box(-HALF_X, -HALF_Y, HALF_X, HALF_Y)
def PL(lon, lat): return P(lat, lon)
H = []      # {name, kind, geom}
for nid, name, town, bbox, mp in NB['rows']:
    g = MultiPolygon([Polygon([PL(*q) for q in poly[0]], [[PL(*q) for q in h] for h in poly[1:]]) for poly in mp]).buffer(0)
    H.append({'name': name, 'kind': 'hood', 'geom': g})
# עיר שכל התחנות שלה בתוך העיר (city_stops) ויש לה קובץ שכונות — בלי מושבים: שטחי מגורים עם שם ב-OSM הם שם העיר עצמה
# או יישובים שכנים, ותחנה של העיר לא שייכת אליהם (רחובות)
SKIP_VILL = bool(CFG.get('city_stops') and NB['rows'])
for e in ([] if SKIP_VILL else raw['elements']):
    t = e.get('tags', {})
    if e['type'] == 'way' and t.get('landuse') == 'residential' and t.get('name') and 'geometry' in e:
        g = Polygon([P(q['lat'], q['lon']) for q in e['geometry']]).buffer(0)
        if g.intersects(VIEW): H.append({'name': t.get('name:he') or t['name'], 'kind': 'village', 'geom': g})
hoods = [i for i, h in enumerate(H) if h['kind'] == 'hood']; vill = [i for i, h in enumerate(H) if h['kind'] == 'village']
def assign(s):
    pt = Point(s['x'], s['y'])
    inside = [i for i in range(len(H)) if H[i]['geom'].contains(pt)]
    ih = [i for i in inside if H[i]['kind'] == 'hood']
    if ih: return min(ih, key=lambda i: H[i]['geom'].area), 'in'
    if inside: return min(inside, key=lambda i: H[i]['geom'].area), 'in'
    dh = min(hoods, key=lambda i: H[i]['geom'].distance(pt))
    if H[dh]['geom'].distance(pt) <= 150: return dh, 'near'
    if vill:      # עיר בלי מושבים מסביב (נוף הגליל) — אין כפרים לשייך אליהם
        dv = min(vill, key=lambda i: H[i]['geom'].distance(pt))
        if H[dv]['geom'].distance(pt) <= 400: return dv, 'near'
    return dh, 'far'
def zones_from_file():
    global lab0, how, hw
    lab0, how, hw = [], collections.Counter(), []
    for s in STOPS:
        i, w = assign(s); lab0.append(i); hw.append(w); how[w] += 1
    # רחוק מהכל ← השכונה של התחנה הקרובה שכבר שויכה (כך שתי תחנות של אותו מקום נשארות יחד)
    for k, s in enumerate(STOPS):
        if hw[k] == 'far':
            j = min((j for j in range(len(STOPS)) if j != k and hw[j] != 'far'), key=lambda j: math.hypot(STOPS[j]['x'] - s['x'], STOPS[j]['y'] - s['y']))
            lab0[k] = lab0[j]; hw[k] = 'far*'
    for k, s in enumerate(STOPS):
        i, w = lab0[k], hw[k]
        if w != 'in': print('  stop', s['id'], s['name'], '->', H[i]['name'], w, round(H[i]['geom'].distance(Point(s['x'], s['y']))), 'm')
    print('stops:', dict(how))

# ---------- שכונות בלי קובץ (עיר שאין לה neighbourhoods.json): רק מ-OpenStreetMap
#   1. "זרעים": מקומות עם שם (place=neighbourhood / suburb / quarter) ושטחי מגורים עם שם (landuse=residential; אלה היישובים מסביב).
#      אין כאלה ← קבוצות של תחנות קרובות (k-means), והשם — הרחוב שחוזר הכי הרבה בשמות התחנות.
#   2. כל תחנה שייכת לזרע הקרוב. נשארים עד MAX_ZONES אזורים (יש 22 סמלים), ובכל אזור 3 תחנות לפחות — הקטנים מתמזגים בשכנים.
#   3. הגבול של אזור שאין לו שטח ב-OSM: המעטפת של התחנות שלו ועוד 150 מ', בלי חפיפה לאזורים שכבר נקבעו.
MAX_ZONES = 20
def zones_from_osm():
    global H, lab0, hw, how
    from shapely.geometry import MultiPoint
    pts = [Point(s['x'], s['y']) for s in STOPS]
    # שטח מגורים עם שם שמכיל יותר משליש מהתחנות הוא העיר כולה, לא שכונה — לא זרע
    seeds = [{'name': h['name'], 'geom': h['geom'], 'area': True} for h in H if sum(h['geom'].contains(q) for q in pts) <= len(pts) / 3]
    seen = {s['name'] for s in seeds}
    for e in raw['elements']:
        t = e.get('tags', {})
        if e['type'] == 'node' and t.get('place') in ('neighbourhood', 'suburb', 'quarter') and t.get('name'):
            x, y = P(e['lat'], e['lon']); nm = t.get('name:he') or t['name']
            if abs(x) <= HALF_X and abs(y) <= HALF_Y and nm not in seen: seen.add(nm); seeds.append({'name': nm, 'geom': Point(x, y), 'area': False})
    # אזורי תעשייה גדולים (landuse=industrial, מעל 0.3 קמ"ר אחרי איחוד) — אזור משלהם, "אזור תעשייה"
    from shapely.ops import unary_union
    ind = unary_union([Polygon(g).buffer(15) for k, g, _ in ZONES_OSM if k == 'work' and len(g) >= 4]).intersection(VIEW)
    big = sorted([q for q in (ind.geoms if hasattr(ind, 'geoms') else [ind]) if q.area > 3e5], key=lambda q: -q.area)
    for n, q in enumerate(big): seeds.append({'name': 'אזור תעשייה' + ('' if n == 0 else f' {n + 1}'), 'geom': q, 'area': True, 'ind': True})
    if len(seeds) < 3:
        k = max(3, min(MAX_ZONES, len(STOPS) // 14)); order = sorted(range(len(STOPS)), key=lambda i: STOPS[i]['id'])
        cen = [(STOPS[order[j * len(order) // k]]['x'], STOPS[order[j * len(order) // k]]['y']) for j in range(k)]
        for _ in range(40):
            grp = [min(range(k), key=lambda c: math.hypot(s['x'] - cen[c][0], s['y'] - cen[c][1])) for s in STOPS]
            cen = [(sum(STOPS[i]['x'] for i in range(len(STOPS)) if grp[i] == c) / max(1, grp.count(c)), sum(STOPS[i]['y'] for i in range(len(STOPS)) if grp[i] == c) / max(1, grp.count(c))) if grp.count(c) else cen[c] for c in range(k)]
        seeds = []; taken = set()
        for c in range(k):
            mem = [STOPS[i] for i in range(len(STOPS)) if grp[i] == c]
            if not mem: continue
            words = collections.Counter(part.strip() for s in mem for part in s['name'].split('/') if part.strip())
            nm = next((w for w, _ in words.most_common() if w not in taken), None) or f'אזור {c + 1}'
            taken.add(nm); seeds.append({'name': nm, 'geom': Point(*cen[c]), 'area': False})
        print('  no named places in OSM -> stop clusters:', len(seeds))
    def nearest(pt, alive):
        inside = [i for i in alive if seeds[i]['area'] and seeds[i]['geom'].contains(pt)]
        if inside: return min(inside, key=lambda i: seeds[i]['geom'].area)
        return min(alive, key=lambda i: seeds[i]['geom'].distance(pt))
    alive = list(range(len(seeds)))
    while True:
        lab = [nearest(pt, alive) for pt in pts]; cnt = collections.Counter(lab)
        small = min(alive, key=lambda i: cnt.get(i, 0))
        if len(alive) > 1 and (len(alive) > MAX_ZONES or cnt.get(small, 0) < 3): alive.remove(small); continue
        break
    H = []; lab0 = [alive.index(i) for i in lab]; done = None
    for z, i in enumerate(alive):
        s = seeds[i]; hull = MultiPoint([pts[j] for j in range(len(pts)) if lab0[j] == z]).convex_hull.buffer(150)
        g = s['geom'].union(hull) if s['area'] else hull
        if done is not None and not g.difference(done).is_empty: g = g.difference(done)
        g = g.buffer(0); done = g if done is None else done.union(g)
        H.append({'name': s['name'], 'kind': 'village' if s['area'] and not s.get('ind') else 'hood', 'geom': g})
    hw = ['in'] * len(STOPS); how = collections.Counter(hw)
if NB['rows']: zones_from_file()
else: zones_from_osm()
used = [i for i in range(len(H)) if i in lab0]
for i in range(len(H)):
    if i not in used: print('  no stops (not a zone):', H[i]['name'])
# יותר שכונות מסמלים (22): מאחדים את השכונה עם הכי מעט תחנות עם השכנה שהגבול המשותף איתה הכי ארוך, עד שיש סמל לכל אחת.
# השם — של החלק עם יותר תחנות; כל השמות נשמרים ב-parts (רחובות: 36 שכונות עם תחנות)
N_SHAPES = 22
parts = {i: [H[i]['name']] for i in used}
while len(used) > N_SHAPES:
    cnt = {i: sum(1 for k in lab0 if k == i) for i in used}
    a = min(used, key=lambda i: (cnt[i], H[i]['geom'].area))
    ga = H[a]['geom'].buffer(25)
    b = max((j for j in used if j != a), key=lambda j: (ga.intersection(H[j]['geom'].buffer(25)).area, -H[j]['geom'].distance(H[a]['geom'])))
    keep, drop = (a, b) if cnt[a] > cnt[b] else (b, a)
    H[keep] = dict(H[keep], geom=H[keep]['geom'].union(H[drop]['geom']).buffer(0))
    parts[keep] = parts[keep] + parts[drop]
    lab0 = [keep if k == drop else k for k in lab0]; used.remove(drop)
    print('  merged:', parts[keep][0], '<-', ', '.join(parts[drop]))
remap = {k: z for z, k in enumerate(used)}
lab = [remap[i] for i in lab0]
Z = [dict(H[i], parts=parts[i]) for i in used]

# ---------- סמלים: לכל שכונה צורה משלה. המשפחות — צורות שדומות זו לזו בגודל קטן; שכנות לא מקבלות אותה משפחה
SHAPES = [('circle', 'round'), ('triangle', 'tri'), ('square', 'sq'), ('star', 'star'), ('diamond', 'dia'), ('plus', 'cross'),
          ('heart', 'heart'), ('hexagon', 'round'), ('crescent', 'moon'), ('drop', 'drop'), ('flag', 'flag'), ('bolt', 'bolt'),
          ('tridown', 'tri'), ('xmark', 'cross'), ('hourglass', 'hour'), ('shield', 'sq'), ('semicircle', 'moon'), ('chevron', 'tri'),
          ('pentagon', 'round'), ('leaf', 'drop'), ('tee', 'cross'), ('parallelogram', 'sq')]
fam = dict(SHAPES)
mass = []
for z, h in enumerate(Z):
    mem = [i for i in range(len(STOPS)) if lab[i] == z]
    mass.append(sum(acc[i]['home'] + acc[i]['work'] + acc[i]['shop'] + acc[i]['school'] + acc[i]['civic'] for i in mem))
    h['stops'] = mem
nbr = [{j for j in range(len(Z)) if j != i and Z[i]['geom'].distance(Z[j]['geom']) < 60} for i in range(len(Z))]
for i in sorted(range(len(Z)), key=lambda i: -mass[i]):
    taken = {Z[j]['sym'] for j in range(len(Z)) if 'sym' in Z[j]}
    near = {fam[Z[j]['sym']] for j in nbr[i] if 'sym' in Z[j]}
    Z[i]['sym'] = next((s for s, f in SHAPES if s not in taken and f not in near), None) or next(s for s, f in SHAPES if s not in taken)

def rings(g):
    g = g.intersection(VIEW).simplify(1.5, preserve_topology=True)
    ps = [g] if g.geom_type == 'Polygon' else [p for p in getattr(g, 'geoms', []) if p.geom_type == 'Polygon']
    out = []
    for p in ps:
        if p.area < 200: continue
        out.append([[[round(x), round(y)] for x, y in list(r.coords)[:-1]] for r in [p.exterior, *p.interiors]])
    return out
home_all = sum(a['home'] for a in acc)
zones = []
for z, h in enumerate(Z):
    d = h['geom'].intersection(VIEW)
    big = max(d.geoms, key=lambda p: p.area) if d.geom_type != 'Polygon' else d
    lp = polylabel(big, 2)
    pop = sum(acc[i]['home'] for i in h['stops']) / home_all * RESIDENTS
    zones.append({'id': z, 'name': h['name'], 'x': round(lp.x), 'y': round(lp.y), 'sym': h['sym'], 'kind': h['kind'], 'poly': rings(h['geom'])})
    if len(h['parts']) > 1: zones[-1]['parts'] = h['parts']
    print(z, h['name'], h['kind'], 'sym', h['sym'], 'stops', len(h['stops']), 'pop', round(pop), [STOPS[j]['name'] for j in h['stops']][:3])
assert len(set(z['name'] for z in zones)) == len(zones) and len(set(z['sym'] for z in zones)) == len(zones)

stops = {}
for i, s in enumerate(STOPS):
    a = acc[i]
    pop = a['home'] / home_tot * RESIDENTS
    work = a['work'] * 0.5 + a['shop'] * 0.6 + a['school'] * 0.4 + a['civic'] + a['worship'] * 0.2 + a['home'] * 0.04
    stops[s['id']] = [lab[i], round(pop, 1), round(work), round(a['school'] + a['home'] * 0.03), round(a['shop'] + a['civic'] * 0.3 + a['home'] * 0.01)]
out = {'meta': {'residents': RESIDENTS, 'built_from': 'osm_raw.json.gz + neighbourhoods.json + city.json', 'tool': 'tools/build_demand.py',
                'zones': CFG['zones_note']},
       'zones': zones, 'stops': stops}
p = os.path.join(W, 'demand.json')
json.dump(out, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('->', p, os.path.getsize(p))
