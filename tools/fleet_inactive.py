# -*- coding: utf-8 -*-
"""רכבים לא פעילים — משני מאגרי משרד התחבורה ביחד (שלמה 09.12):
"מספרי רישוי של כלי רכב לא פעילים עם קוד דגם" ו"...וחסרי קוד דגם".

לפי משרד התחבורה: רכב שהרישיון שלו לא בתוקף 13 חודשים, לא גנוב ולא בביטול סופי.
כלומר תקין, אבל לא עשה טסט — שונה מ"בוטל סופית" (fleet_bitul_sofi.py).

המאגרים נדרסים כל לילה בלי היסטוריה, ולכן נשמר כאן התאריך הראשון שבו ראינו כל רכב במאגר.
רכב שיצא מהמאגר (עשה טסט או עבר לביטול סופי) — יוצא גם מהקובץ.
כותב fleet/data/fleet-inactive.json {לוחית: [נראה לראשונה, תוקף הרישיון]}.
כשל בקריאה — הקובץ הקיים נשאר כמו שהוא.
"""
import datetime, json, os, sys, time, urllib.request

RIDS = ['f6efe89a-fb3d-43a4-bb61-9bf12a9b9099',   # עם קוד דגם
        '6f6acd03-f351-4a8f-8ecf-df792f4f573a']   # חסרי קוד דגם
API = 'https://data.gov.il/api/3/action/datastore_search'
OUT = 'fleet/data/fleet-inactive.json'
CHUNK = 1000


def post(body):
    req = urllib.request.Request(API, data=json.dumps(body).encode(),
                                 headers={'User-Agent': 'kav-bochan', 'Content-Type': 'application/json'})
    for i in range(4):
        try:
            return json.load(urllib.request.urlopen(req, timeout=120))['result']
        except Exception as e:
            if i == 3:
                raise
            print('ניסיון חוזר:', e, flush=True)
            time.sleep(20 * (i + 1))


def main():
    d = json.load(open('fleet/data/fleet.json', encoding='utf-8'))
    plates = sorted({str(v[0]).replace('-', '').lstrip('0') for o in d['operators'] for v in o['vehicles']} - {''})
    plates = [p for p in plates if p.isdigit()]
    old = json.load(open(OUT, encoding='utf-8')) if os.path.exists(OUT) else {}
    today = datetime.date.today().isoformat()
    out = {}
    try:
        for rid in RIDS:
            fields = None
            for i in range(0, len(plates), CHUNK):
                body = {'resource_id': rid, 'filters': {'mispar_rechev': [int(p) for p in plates[i:i + CHUNK]]}, 'limit': 5000}
                r = post(body)
                if fields is None:
                    fields = {f['id'] for f in r['fields']}
                for rec in r['records']:
                    p = str(rec['mispar_rechev']).lstrip('0')
                    tokef = str(rec.get('tokef_dt') or '')[:10] if 'tokef_dt' in fields else ''
                    out[p] = [old.get(p, [today])[0], tokef or (out.get(p) or ['', ''])[1]]
                time.sleep(2)
    except Exception as e:
        print('לא פעילים: הקריאה נכשלה — הקובץ הקיים נשאר:', e)
        return 0
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(dict(sorted(out.items())), f, ensure_ascii=False, separators=(',', ':'))
    print('לא פעילים:', len(out), 'מתוך', len(plates), 'רכבים')
    return 0


if __name__ == '__main__':
    sys.exit(main())
