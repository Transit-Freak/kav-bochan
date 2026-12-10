import json, random, subprocess, datetime, math, sys, collections
sys.path.insert(0, '/home/user/kav-bochan/tools')
from line_successors import near_cover, len_cover, segments, stops_of, fsafe

REPO = '/home/user/kav-bochan'
L = json.load(open('lines.json'))['lines']
S = {}
import glob
for f in glob.glob('successors/*.json'):
    if not f.endswith('index.json'):
        S.update(json.load(open(f)))


def city_of(part):
    p = part.split('-')
    return p[1].strip() if len(p) > 1 else ''


def cities(x):
    return {c for c in (city_of(p) for p in x['dest'].split('<->')) if c}


bus = [x for x in L if not x['rd'].startswith(('archive', 'website', 'R')) and not x.get('tt')]
rem = [x for x in bus if x.get('lk') == 'removed' and '2022-01-01' <= x['ld'] <= '2026-11-30']
hs = lambda rd: isinstance(S.get(rd), dict) and bool(S[rd].get('to'))
random.seed(7)
withg = [x for x in rem if hs(x['rd'])]
nog = [x for x in rem if not hs(x['rd'])]
seen, sample = set(), []
for pool, n in ((withg, 20), (nog, 30)):
    random.shuffle(pool)
    k = 0
    for x in pool:
        fam = x['rd'].split('-')[0]
        if fam in seen:
            continue
        seen.add(fam); sample.append(x); k += 1
        if k == n:
            break

# candidate pool: bus lines sharing a city with some sample line
need = set()
scity = {x['rd']: cities(x) for x in sample}
allc = set().union(*scity.values())
for x in bus:
    if cities(x) & allc:
        need.add(x['rd'])
need |= {x['rd'] for x in sample}
print('files to load', len(need), file=sys.stderr)

files = {}
inp = '\n'.join(f'origin/main:line-history/data/lines/{fsafe(rd)}.json' for rd in sorted(need)) + '\n'
out = subprocess.run(['git', '-C', REPO, 'cat-file', '--batch'], input=inp.encode(), capture_output=True).stdout
i = 0
order = sorted(need)
for rd in order:
    nl = out.index(b'\n', i)
    head = out[i:nl].split()
    if head[-1] == b'missing':
        i = nl + 1; continue
    size = int(head[2])
    files[rd] = json.loads(out[nl + 1:nl + 1 + size])
    i = nl + 1 + size + 1
print('loaded', len(files), file=sys.stderr)

xy, names, info = {}, {}, {}
for rd, f in files.items():
    for q in f.get('pool') or []:
        if len(q) > 3 and q[2]:
            xy.setdefault(str(q[0]), (q[2], q[3]))
        if len(q) > 1:
            names.setdefault(str(q[0]), q[1])
    vs = [v for v in f.get('versions') or [] if v.get('d')]
    ws = [v for v in vs if v.get('stops')]
    if not ws:
        continue
    rems = [v['d'] for v in vs if v.get('k') == 'removed']
    info[rd] = {'first': ws[0]['d'], 'fs': stops_of(f, ws[0]), 'last': stops_of(f, ws[-1]),
                'segs': segments(f, ws[-1]), 'removed': rems[-1] if rems else None, 'lastd': ws[-1]['d']}
idx = {x['rd']: x for x in bus}


def dd(s, n):
    return (datetime.date.fromisoformat(s) + datetime.timedelta(days=n)).isoformat()


cases = []
for x in sample:
    rd = x['rd']
    if rd not in info:
        continue
    o = info[rd]
    rdate = o['removed'] or x['ld']
    Sset = set(o['last'])
    cands = []
    for c, ci in info.items():
        if c.split('-')[0] == rd.split('-')[0]:
            continue
        if not (dd(rdate, -180) <= ci['first'] <= dd(rdate, 60)):
            continue
        C = ci['fs']
        cov = near_cover(o['last'], C, xy)
        exact = len(Sset & set(C))
        if len(cov) < 2 and not (idx[c]['line'] == x['line'] and scity[rd] & cities(idx[c])):
            continue
        lc = len_cover(o['segs'], cov, C, xy)
        cands.append({'rd': c, 'line': idx[c]['line'], 'op': idx[c]['op'], 'dest': idx[c]['dest'], 'opened': ci['first'],
                      'shared_exact': exact, 'shared_near_400m': len(cov), 'old_stops': len(Sset), 'new_stops': len(set(C)),
                      'pct_old_covered_by_length': round(lc * 100), 'pct_new_from_old': round(100 * len(cov & set(C) | (set(C) & Sset)) / max(1, len(set(C)))),
                      'still_active': idx[c].get('lk') != 'removed',
                      'first_last_stop': [names.get(C[0], C[0]), names.get(C[-1], C[-1])]})
    cands.sort(key=lambda z: (-z['pct_old_covered_by_length'], -z['shared_near_400m']))
    cands = cands[:6]
    st = o['last']
    cases.append({'rd': rd, 'line': x['line'], 'op': x['op'], 'dest': x['dest'], 'removed': rdate,
                  'stops': len(st), 'first_last_stop': [names.get(st[0], st[0]), names.get(st[-1], st[-1])],
                  'stops_sample': [names.get(s, s) for s in st[::max(1, len(st) // 8)]],
                  'algorithm_today': S.get(rd) if hs(rd) else None, 'candidates': cands})
json.dump(cases, open('cases.json', 'w'), ensure_ascii=False, indent=1)
print('cases', len(cases), 'with no candidates', sum(not c['candidates'] for c in cases), file=sys.stderr)
