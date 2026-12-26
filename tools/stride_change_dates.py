"""Exact-day fallback for backfill_change_dates when the archive denies listing.

Use the same Stride service as backfill_stops. Only date a transition observed
on two consecutive service days with a strict majority for each stop sequence.
S3 offsets cannot be reused here because its calendar contains holes.
"""
from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta
import json
import time as clock
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

API = 'https://open-bus-stride-api.hasadna.org.il'
IL = ZoneInfo('Asia/Jerusalem')
DAY = timedelta(days=1)
LIMIT = 1000


class BudgetReached(Exception):
    pass


def request(path, deadline, pause, **params):
    remaining = deadline - clock.time()
    if remaining < 5:
        raise BudgetReached
    url = f'{API}/{path}/list?{urlencode(params)}'
    req = Request(url, headers={'User-Agent': 'kav-bochan/line-history (route change dates)'})
    with urlopen(req, timeout=min(45, remaining)) as response:
        data = json.load(response)
    clock.sleep(max(pause, 0.4))
    if not isinstance(data, list):
        raise ValueError('Unexpected response from Stride')
    return data


def sequence(rows):
    rows.sort(key=lambda r: r['stop_sequence'])
    if len(rows) < 2 or rows[0]['stop_sequence'] not in (0, 1):
        return None
    out = []
    for i, row in enumerate(rows, rows[0]['stop_sequence']):
        if row['stop_sequence'] != i or not row.get('gtfs_stop__code'):
            return None
        lat, lon = row.get('gtfs_stop__lat'), row.get('gtfs_stop__lon')
        if lat is None or lon is None:
            return None
        out.append([str(row['gtfs_stop__code']), row.get('gtfs_stop__name') or '',
                    round(float(lat), 5), round(float(lon), 5)])
    return out


def day_stops(rd, day, get):
    mkt, direction, alt = rd.split('-', 2)
    ds = day.isoformat()
    for code in dict.fromkeys((mkt, mkt.zfill(5))):
        routes = get('gtfs_routes', route_mkt=code, route_direction=direction,
                     route_alternative=alt, date_from=ds, date_to=ds, limit=5)
        if routes:
            break
    if len(routes) != 1:
        return None
    row = routes[0]
    if (row['date'] != ds or str(row['route_mkt']).lstrip('0') != mkt
            or str(row['route_direction']) != direction or str(row['route_alternative']) != alt):
        raise ValueError('Stride returned a different route or date')
    start = datetime.combine(day, time.min, IL)
    rides = get('gtfs_rides', gtfs_route_id=row['id'], start_time_from=start.isoformat(),
                start_time_to=datetime.combine(day, time.max, IL).isoformat(), limit=LIMIT)
    if not rides or len(rides) >= LIMIT:
        return None
    ids = [ride['id'] for ride in rides]
    if len(set(ids)) != len(ids) or any(r['gtfs_route_id'] != row['id'] for r in rides):
        raise ValueError('Unexpected ride selection')
    votes = Counter()
    # Short batches fit below the response limit even on long routes.
    for i in range(0, len(ids), 5):
        batch = ids[i:i + 5]
        stops = get('gtfs_ride_stops', gtfs_ride_ids=','.join(map(str, batch)),
                    arrival_time_from=start.isoformat(),
                    arrival_time_to=(start + 2 * DAY).isoformat(), limit=LIMIT)
        if len(stops) >= LIMIT:
            return None
        groups = defaultdict(list)
        for stop in stops:
            if stop['gtfs_ride_id'] not in batch:
                raise ValueError('Unexpected ride in stop list')
            groups[stop['gtfs_ride_id']].append(stop)
        for rows in groups.values():
            seq = sequence(rows)
            if seq:
                key = tuple(s[0] for s in seq)
                votes[key] += 1
                if votes[key] * 2 > len(ids):
                    return seq
    return None


def transition(case, first, last, get):
    lo = max(date.fromisoformat(first), date.fromisoformat(case['a_d']))
    hi = min(date.fromisoformat(last), date.fromisoformat(case['b_d']))
    samples = {}

    def at(day):
        if day not in samples:
            samples[day] = day_stops(case['rd'], day, get)
        return tuple(s[0] for s in samples[day] or [])

    if hi <= lo:
        return None
    while hi - lo > DAY:
        mid = lo + DAY * ((hi - lo).days // 2)
        # Try either side of a weekend. Never bridge missing days at the boundary.
        for shift in (0, -1, 1, -2, 2):
            d = mid + shift * DAY
            if lo < d < hi and at(d):
                if at(d) == case['a']:
                    lo = d
                elif at(d) == case['b']:
                    hi = d
                else:
                    return None  # intermediate variant: leave for the full archive
                break
        else:
            return None
    if at(lo) == case['a'] and at(hi) == case['b']:
        return hi.isoformat(), samples[hi]
    return None


def scan(cases, state, first, last, deadline, pause):
    """Round robin across gaps. A failed request never marks a gap done/dead."""
    from bisect import bisect_right
    keys = sorted(cases)
    start = bisect_right(keys, state.get('stride_after', ''))
    def get(path, **kw):
        return request(path, deadline, pause, **kw)

    for cid in keys[start:] + keys[:start]:
        try:
            match = transition(cases[cid], first, last, get)
        except BudgetReached:
            break
        yield (cid, *match) if match else (cid, None, None)
        state['stride_after'] = cid
