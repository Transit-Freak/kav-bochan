#!/usr/bin/env python3
"""ניסוי שיבוצים במטרופולין (גדי, 15.12.2026): האם החברה מחליפה רכב ברגע האחרון, ובאילו שעות.
שישה סבבים ביום. בכל סבב: נסיעות של מטרופולין שיוצאות מתחנת המוצא עד 5 דקות לפני או אחרי השעה העגולה
(06:00, 09:00, 12:00, 15:00, 18:00, 21:00). שלוש בדיקות של תחנות המוצא, 60, 30 ו-12 דקות לפני, דרך השרת של
האוטובוס הבא (127.0.0.1:8787, עם התקרה של 25 בקשות בדקה לגינזבורג), בקצב של 10 בדקה. שעה אחרי הסבב:
השוואה לרכב שנסע בפועל לפי דאטאבוס, ובדיקה אם כל רכב קיים בצי הרכבים של האתר.
הרצה: python3 metro_swaps.py [YYYY-MM-DD]   (ברירת מחדל: היום). הפלט: /var/lib/kav-live/metro-swaps/
"""
import csv, datetime, json, os, re, sys, time, urllib.parse, urllib.request

try:   # שרת בלי נתוני אזורי זמן: שעון חורף של ישראל
    from zoneinfo import ZoneInfo
    IL = ZoneInfo('Asia/Jerusalem')
except Exception:  # noqa: BLE001
    IL = datetime.timezone(datetime.timedelta(hours=2))
# תחנות המוצא של מטרופולין לכל סבב, מלוח הזמנים (GTFS) של ראשון-חמישי 20-24.12.2026
ROUNDS = {"06:00": ["2206", "2881", "3991", "4147", "10313", "10430", "11628", "12359", "12545", "13780", "13907", "13948", "14150", "14325", "14492", "16170", "18452", "18509", "19216", "19228", "19297", "19873", "20167", "20197", "20277", "20373", "20680", "20789", "21256", "21486", "22935", "25349", "26020", "26313", "26863", "26945", "30018", "30136", "31336", "31344", "31370", "31377", "31470", "31574", "31581", "31991", "31992", "32078", "32233", "32298", "32530", "32908", "33030", "33550", "33551", "33559", "33599", "34518", "34795", "34924", "34934", "35236", "35377", "35475", "35547", "35552", "35628", "35629", "35635", "35730", "36556", "36597", "36755", "36875", "36970", "37015", "37064", "37172", "37269", "37528", "37538", "38080", "38081", "38160", "38184", "38655", "39100", "39135", "39794", "39822", "39847", "39855", "39961", "39995", "47841", "60333", "62159"], "09:00": ["2007", "2206", "2881", "3276", "3790", "4147", "10313", "11628", "11741", "12359", "13689", "13780", "13907", "13948", "14325", "14492", "16431", "18127", "18452", "18478", "18509", "18520", "19216", "19228", "19873", "20001", "20163", "20167", "20197", "20198", "20277", "20373", "20680", "21256", "22935", "22951", "25349", "25358", "26020", "26476", "26806", "26863", "26945", "27104", "30018", "30136", "31344", "31377", "31574", "31581", "31991", "32078", "32233", "32298", "32530", "32908", "33030", "33079", "33512", "33550", "33559", "33599", "34518", "34795", "34924", "35236", "35377", "35552", "35628", "35629", "36556", "36597", "36875", "36970", "37015", "37064", "37172", "37192", "37269", "37364", "37528", "37538", "38080", "38081", "38160", "38655", "39589", "39794", "39822", "39847", "39855", "39961", "39995", "62159"], "12:00": ["2206", "2881", "3271", "3276", "3790", "4147", "10313", "11628", "11741", "12359", "12408", "13907", "13948", "14145", "14150", "14325", "14492", "18452", "18478", "18509", "18520", "19216", "19228", "19297", "20001", "20163", "20167", "20197", "20198", "20277", "20373", "20680", "21256", "22935", "22951", "25349", "25358", "26020", "26476", "26682", "26806", "26863", "26945", "27102", "27104", "30018", "30136", "31336", "31344", "31377", "31437", "31470", "31581", "31991", "31995", "32052", "32078", "32233", "32298", "32530", "32908", "33030", "33512", "33550", "33559", "34518", "34613", "34795", "34924", "35377", "35475", "35547", "35552", "35628", "35629", "36583", "36597", "36875", "36970", "37015", "37064", "37172", "37269", "37528", "37538", "38080", "38081", "38160", "38655", "39589", "39794", "39822", "39847", "39855", "39961", "39995"], "15:00": ["2206", "2881", "3276", "3790", "3991", "4147", "10005", "10135", "10313", "11001", "11252", "11628", "11741", "12359", "12408", "12545", "13689", "13907", "13948", "14145", "14150", "14324", "14325", "14464", "14492", "15272", "18452", "18478", "18509", "19216", "19228", "19297", "20001", "20163", "20167", "20197", "20198", "20277", "20373", "20680", "20789", "21256", "22935", "22951", "25349", "25358", "26020", "26313", "26476", "26806", "26863", "26945", "27104", "30018", "30136", "31052", "31336", "31370", "31377", "31437", "31470", "31581", "31738", "31991", "32078", "32233", "32298", "32530", "32696", "32908", "33030", "33512", "33550", "33551", "33599", "34518", "34613", "34795", "34924", "35377", "35547", "35552", "35628", "35629", "35635", "36556", "36583", "36597", "36875", "36970", "37015", "37064", "37172", "37192", "37269", "37296", "37528", "38080", "38081", "38160", "38184", "38655", "39589", "39794", "39822", "39847", "39855", "39961", "39995"], "18:00": ["2007", "2206", "2881", "3276", "3790", "4147", "10135", "10313", "11001", "11628", "11741", "12359", "12945", "13907", "13948", "14150", "14325", "14464", "14492", "15272", "16170", "18452", "18478", "18509", "18520", "19216", "19228", "19297", "20001", "20163", "20167", "20197", "20198", "20277", "20373", "20680", "21256", "22935", "22951", "25349", "25358", "26020", "26313", "26476", "26682", "26806", "26863", "26945", "27104", "28623", "30018", "30136", "31052", "31377", "31581", "31991", "32052", "32078", "32233", "32530", "32696", "32908", "33030", "33550", "33599", "34518", "34613", "34795", "34924", "35236", "35377", "35552", "35628", "35629", "36556", "36597", "36667", "36875", "37015", "37064", "37172", "37269", "37528", "38080", "38081", "38160", "38655", "39589", "39794", "39822", "39847", "39855", "39961", "39995"], "21:00": ["2206", "2881", "3790", "4147", "10313", "11628", "11741", "12359", "12945", "13907", "13948", "14150", "14325", "14492", "18452", "18478", "19297", "20163", "20167", "20197", "20198", "20277", "20373", "21256", "22935", "22951", "25349", "25358", "26020", "26476", "26806", "26945", "30018", "30136", "31052", "31344", "31377", "31581", "31991", "31992", "32052", "32078", "32233", "32298", "32530", "32908", "33030", "33550", "33559", "33599", "34518", "34795", "34924", "35377", "35552", "35628", "35629", "36583", "36597", "36875", "37015", "37064", "37172", "37269", "37528", "38080", "39794", "39822", "39847", "39855", "39961", "39995"]}
AGENCY = 15                       # מטרופולין
BEFORE = [60, 30, 12]             # דקות לפני הסבב; כל בדיקה עד כ-11 דקות, האחרונה מסתיימת לפני היציאות
PER_MINUTE = 10                   # הרבה מתחת לתקרה (25), כדי שיישאר מקום לחיפושים באתר
LIVE = 'http://127.0.0.1:8787/arrivals/{code}?minutes={m}'
STRIDE = 'https://open-bus-stride-api.hasadna.org.il'
FLEET = 'https://kavbochan.app/live-bus/index.json'
OUT = os.environ.get('METRO_OUT', '/var/lib/kav-live/metro-swaps')
DAY = sys.argv[1] if len(sys.argv) > 1 else datetime.datetime.now(IL).strftime('%Y-%m-%d')
ONLY = sys.argv[2].split(',') if len(sys.argv) > 2 else None   # לבדיקה: רק חלק מהסבבים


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


def check(center, stops):
    """בדיקה אחת של תחנות הסבב: נסיעה -> רשימת רכבים משובצים."""
    c = at(center)
    lo, hi = c - datetime.timedelta(minutes=5), c + datetime.timedelta(minutes=5)
    minutes = int((hi - datetime.datetime.now(IL)).total_seconds() // 60) + 10
    seen = {}
    for code in stops:
        t0 = time.time()
        d = get(LIVE.format(code=code, m=max(15, min(120, minutes)))) or {}
        for t in d.get('trips') or []:
            if t.get('agency_id') != AGENCY or not t.get('departure'):
                continue
            dep = datetime.datetime.fromisoformat(t['departure'])
            if lo <= dep <= hi:
                k = f"{t.get('route_id')}|{dep.astimezone(IL).strftime('%H:%M')}"
                plates = sorted(re.sub(r'\D', '', str(p)) for p in t.get('vehicles') or [])
                seen[k] = {'line': t.get('line'), 'stop': code, 'plates': plates}
        time.sleep(max(0, 60 / PER_MINUTE - (time.time() - t0)))
    return seen


def actual(center):
    """מה נסע בפועל לפי דאטאבוס: (route_id, HH:MM) -> רכב."""
    c = at(center)
    a, b = (c - datetime.timedelta(minutes=10)).astimezone(datetime.timezone.utc), (c + datetime.timedelta(minutes=10)).astimezone(datetime.timezone.utc)
    q = urllib.parse.urlencode({'limit': 5000, 'scheduled_start_time_from': a.strftime('%Y-%m-%dT%H:%M:%SZ'),
                                'scheduled_start_time_to': b.strftime('%Y-%m-%dT%H:%M:%SZ')})
    out = {}
    for r in get(f'{STRIDE}/siri_rides/list?{q}') or []:
        if r.get('vehicle_ref') and r.get('scheduled_start_time') and r.get('siri_route__line_ref'):
            dep = datetime.datetime.fromisoformat(r['scheduled_start_time']).astimezone(IL)
            out[f"{r['siri_route__line_ref']}|{dep.strftime('%H:%M')}"] = re.sub(r'\D', '', str(r['vehicle_ref']))
    return out


def fleet():
    """מספרי הרכב שבצי הרכבים של האתר (ריק אם לא נטען: אז לא מסמנים כלום)."""
    d = get(FLEET) or {}
    return set((d.get('veh') or {}).keys())


def labels(center):
    c = at(center)
    return [(c - datetime.timedelta(minutes=m)).strftime('%H:%M') for m in BEFORE]


def write(rows, n):
    cols = ['סבב', 'קו', 'מזהה קו', 'יציאה', 'תחנת מוצא', 'בדיקה 1', 'משובץ 1', 'בדיקה 2', 'משובץ 2', 'בדיקה 3', 'משובץ 3',
            'נסע בפועל', 'השיבוץ השתנה', 'נסע רכב אחר', 'לא בצי הרכבים']
    with open(os.path.join(OUT, DAY + '.csv'), 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader(); w.writerows(rows)
    try:   # גם Excel, עם צהוב לשורות שיש בהן רכב שלא בצי הרכבים
        import openpyxl
        from openpyxl.styles import PatternFill, Font
        wb = openpyxl.Workbook(); ws = wb.active; ws.title = DAY; ws.sheet_view.rightToLeft = True
        ws.append(cols)
        for c in ws[1]:
            c.font = Font(bold=True)
        yellow = PatternFill('solid', fgColor='FFF2A8')
        for r in rows:
            ws.append([r.get(c, '') for c in cols])
            if r.get('לא בצי הרכבים'):
                for c in ws[ws.max_row]:
                    c.fill = yellow
        ws.freeze_panes = 'A2'; ws.auto_filter.ref = ws.dimensions
        s = wb.create_sheet('סיכום'); s.sheet_view.rightToLeft = True
        s.append(['סבב', 'נסיעות', 'נסע ידוע', 'השיבוץ השתנה', 'נסע רכב אחר', 'בלי רכב משובץ', 'רכבים שלא בצי'])
        for k, v in n['rounds'].items():
            s.append([k, v['trips'], v['ran_known'], v['plan_changed'], v['ran_other'], v['no_vehicle_before'], v['not_in_fleet']])
        wb.save(os.path.join(OUT, DAY + '.xlsx'))
    except ImportError:
        pass
    tot = {k: sum(v[k] for v in n['rounds'].values()) for k in ('trips', 'ran_known', 'plan_changed', 'ran_other', 'no_vehicle_before', 'not_in_fleet')}
    json.dump({**tot, 'rounds': n['rounds']}, open(os.path.join(OUT, DAY + '-summary.json'), 'w'), ensure_ascii=False)


def main():
    os.makedirs(OUT, exist_ok=True)
    rows, n = [], {'rounds': {}}
    for center, stops in ROUNDS.items():
        if ONLY and center not in ONLY:
            continue
        if datetime.datetime.now(IL) > at(center) - datetime.timedelta(minutes=BEFORE[-1]):
            print('skip round', center, '(already passed)', flush=True)
            continue
        snaps = {}
        for hm in labels(center):
            wait = (at(hm) - datetime.datetime.now(IL)).total_seconds()
            if wait < -5 * 60:
                continue
            time.sleep(max(0, wait))
            snaps[hm] = check(center, stops)
            print(center, hm, 'trips', len(snaps[hm]), flush=True)
        time.sleep(max(0, (at(center) + datetime.timedelta(minutes=60) - datetime.datetime.now(IL)).total_seconds()))
        ran, known = actual(center), fleet()
        keys = sorted(set().union(*[s.keys() for s in snaps.values()])) if snaps else []
        st = {'trips': len(keys), 'ran_known': 0, 'plan_changed': 0, 'ran_other': 0, 'no_vehicle_before': 0, 'not_in_fleet': 0}
        missing_all = set()
        for k in keys:
            plans = [(hm, snaps[hm][k]['plates']) for hm in snaps if k in snaps[hm]]
            info = next(snaps[hm][k] for hm in snaps if k in snaps[hm])
            r = ran.get(k)
            withv = [(hm, p) for hm, p in plans if p]
            changed = len({tuple(p) for _, p in withv}) > 1
            last = withv[-1][1] if withv else []
            other = bool(r and last and r not in last)
            seen = {p for _, ps in plans for p in ps} | ({r} if r else set())
            missing = sorted(p for p in seen if known and p not in known)
            missing_all |= set(missing)
            st['ran_known'] += bool(r); st['plan_changed'] += changed; st['ran_other'] += other; st['no_vehicle_before'] += not withv
            row = {'סבב': center, 'קו': info['line'], 'מזהה קו': k.split('|')[0], 'יציאה': k.split('|')[1], 'תחנת מוצא': info['stop'],
                   'נסע בפועל': r or '', 'השיבוץ השתנה': 'כן' if changed else '', 'נסע רכב אחר': 'כן' if other else '',
                   'לא בצי הרכבים': ' '.join(missing)}
            for i, hm in enumerate(labels(center), 1):
                row[f'בדיקה {i}'] = hm
                row[f'משובץ {i}'] = ' '.join(dict(plans).get(hm, []))
            rows.append(row)
        st['not_in_fleet'] = len(missing_all)
        n['rounds'][center] = st
        write(rows, n)   # אחרי כל סבב, כדי שאפשר יהיה לראות תוצאות במהלך היום
        print('round done', center, st, flush=True)
    print('done', flush=True)


if __name__ == '__main__':
    main()
