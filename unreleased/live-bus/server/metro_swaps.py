#!/usr/bin/env python3
"""ניסוי חד-פעמי (גדי, 15.12.2026): האם מטרופולין מחליפה רכב ברגע האחרון.
נסיעות של מטרופולין שיוצאות מתחנת המוצא בין 07:55 ל-08:05 ביום אחד.
שלוש בדיקות של תחנות המוצא (07:00, 07:30, 07:44) דרך השרת של האוטובוס הבא (127.0.0.1:8787, עם התקרה
של 25 בקשות בדקה לגינזבורג), ואחרי 10:00 השוואה לרכב שנסע בפועל לפי דאטאבוס.
שתי שאלות: (1) השיבוץ השתנה בין הבדיקות; (2) הרכב שנסע שונה מהמשובץ בבדיקה האחרונה.
הרצה: python3 metro_swaps.py [YYYY-MM-DD]   (ברירת מחדל: היום). הפלט: /var/lib/kav-live/metro-swaps/
"""
import csv, datetime, json, os, re, sys, time, urllib.parse, urllib.request

try:   # שרת בלי נתוני אזורי זמן: שעון חורף של ישראל
    from zoneinfo import ZoneInfo
    IL = ZoneInfo('Asia/Jerusalem')
except Exception:  # noqa: BLE001
    IL = datetime.timezone(datetime.timedelta(hours=2))
STOPS = ["2206", "2881", "3276", "3755", "3991", "4147", "10313", "10430", "11001", "11741", "12359", "12408", "13907", "13948", "14150", "14324", "14325", "14492", "16168", "18127", "18509", "18520", "19228", "19246", "19873", "20001", "20167", "20197", "20198", "20277", "20373", "20680", "21256", "22273", "22935", "22951", "25349", "26020", "26476", "26806", "26863", "26945", "27196", "28626", "30018", "30136", "31336", "31344", "31377", "31481", "31581", "31991", "31992", "32078", "32233", "32298", "32530", "32908", "33030", "33512", "33550", "33551", "33559", "34518", "34795", "34924", "35236", "35377", "35547", "35552", "35628", "35629", "35781", "35886", "36556", "36583", "36597", "36755", "36875", "36970", "37015", "37040", "37064", "37172", "37192", "37269", "37528", "38080", "38081", "38160", "38184", "39822", "39847", "39855", "39945", "39961", "39995", "62159"]
AGENCY = 15                       # מטרופולין
WINDOW = ('07:55', '08:05')       # יציאות מתחנת המוצא
CHECKS = ['07:00', '07:30', '07:44']   # כל בדיקה כ-10 דקות; האחרונה מסתיימת לפני 07:55
PER_MINUTE = 10                   # הרבה מתחת לתקרה (25), כדי שיישאר מקום לחיפושים באתר
LIVE = 'http://127.0.0.1:8787/arrivals/{code}?minutes={m}'
STRIDE = 'https://open-bus-stride-api.hasadna.org.il'
OUT = os.environ.get('METRO_OUT', '/var/lib/kav-live/metro-swaps')
DAY = sys.argv[1] if len(sys.argv) > 1 else datetime.datetime.now(IL).strftime('%Y-%m-%d')


def at(hm):
    return datetime.datetime.fromisoformat(f'{DAY}T{hm}:00').replace(tzinfo=IL)


def get(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                print('failed', url, e, flush=True)
                return None
            time.sleep(10)


def check(label):
    """בדיקה אחת של כל התחנות: נסיעה -> רשימת רכבים משובצים."""
    lo, hi = at(WINDOW[0]), at(WINDOW[1])
    minutes = int((hi - datetime.datetime.now(IL)).total_seconds() // 60) + 10
    seen = {}
    for i, code in enumerate(STOPS):
        t0 = time.time()
        d = get(LIVE.format(code=code, m=max(15, min(120, minutes)))) or {}
        for t in d.get('trips') or []:
            if t.get('agency_id') != AGENCY or not t.get('departure'):
                continue
            dep = datetime.datetime.fromisoformat(t['departure'])
            if lo <= dep < hi:
                k = f"{t.get('route_id')}|{dep.strftime('%H:%M')}"
                plates = sorted(re.sub(r'\D', '', str(p)) for p in t.get('vehicles') or [])
                seen[k] = {'line': t.get('line'), 'stop': code, 'plates': plates}
        time.sleep(max(0, 60 / PER_MINUTE - (time.time() - t0)))
    print(label, 'trips', len(seen), 'with vehicle', sum(1 for v in seen.values() if v['plates']), flush=True)
    return seen


def actual():
    """מה נסע בפועל לפי דאטאבוס: (route_id, HH:MM) -> רכב."""
    a, b = at('07:50').astimezone(datetime.timezone.utc), at('08:10').astimezone(datetime.timezone.utc)
    q = urllib.parse.urlencode({'limit': 5000, 'scheduled_start_time_from': a.strftime('%Y-%m-%dT%H:%M:%SZ'),
                                'scheduled_start_time_to': b.strftime('%Y-%m-%dT%H:%M:%SZ')})
    out = {}
    for r in get(f'{STRIDE}/siri_rides/list?{q}') or []:
        if r.get('vehicle_ref') and r.get('scheduled_start_time') and r.get('siri_route__line_ref'):
            dep = datetime.datetime.fromisoformat(r['scheduled_start_time']).astimezone(IL)
            out[f"{r['siri_route__line_ref']}|{dep.strftime('%H:%M')}"] = re.sub(r'\D', '', str(r['vehicle_ref']))
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    snaps = {}
    for hm in CHECKS:
        wait = (at(hm) - datetime.datetime.now(IL)).total_seconds()
        if wait < -20 * 60:
            print('skip', hm, '(already passed)', flush=True)
            continue
        time.sleep(max(0, wait))
        snaps[hm] = check(hm)
        json.dump(snaps, open(os.path.join(OUT, DAY + '-checks.json'), 'w'), ensure_ascii=False)
    time.sleep(max(0, (at('10:30') - datetime.datetime.now(IL)).total_seconds()))   # דאטאבוס צריך זמן לעבד
    ran = actual()
    keys = sorted(set().union(*[s.keys() for s in snaps.values()]))
    rows, n = [], {'trips': len(keys), 'ran_known': 0, 'plan_changed': 0, 'ran_other': 0, 'no_vehicle_before': 0}
    for k in keys:
        plans = [(hm, snaps[hm][k]['plates']) for hm in snaps if k in snaps[hm]]
        info = next(snaps[hm][k] for hm in snaps if k in snaps[hm])
        r = ran.get(k)
        withv = [(hm, p) for hm, p in plans if p]
        changed = len({tuple(p) for _, p in withv}) > 1
        last = withv[-1][1] if withv else []
        other = bool(r and last and r not in last)
        n['ran_known'] += bool(r); n['plan_changed'] += changed; n['ran_other'] += other; n['no_vehicle_before'] += not withv
        rows.append({'קו': info['line'], 'מזהה קו': k.split('|')[0], 'יציאה': k.split('|')[1], 'תחנת מוצא': info['stop'],
                     **{f'משובץ ב-{hm}': ' '.join(dict(plans).get(hm, [])) for hm in CHECKS},
                     'נסע בפועל': r or '', 'השיבוץ השתנה': 'כן' if changed else '', 'נסע רכב אחר': 'כן' if other else ''})
    with open(os.path.join(OUT, DAY + '.csv'), 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]) if rows else ['קו'])
        w.writeheader(); w.writerows(rows)
    json.dump(n, open(os.path.join(OUT, DAY + '-summary.json'), 'w'), ensure_ascii=False)
    print('done', n, flush=True)


if __name__ == '__main__':
    main()
