"""שמות באנגלית לאתר באנגלית (i18n/names-en.json): תחנות, ערים, חברות ויעדים — רק מהתרגומים של משרד התחבורה
ב-GTFS (translations.txt, השורות של EN). מפתח: הטקסט בעברית (גרשיים אחידים, כמו en_key ב-line_changes.py).
קלט: translations.txt או translations-en.txt (מענף gtfs-data), או gtfs.zip.
  python3 tools/names_en.py <translations.txt|gtfs.zip> [i18n/names-en.json]"""
import csv
import io
import json
import re
import sys
import zipfile

HE = re.compile(r'[\u0590-\u05FF]')


def en_key(s):
    s = (s or '').replace("''", '"').replace('״', '"').replace('”', '"').replace('“', '"').replace('׳', "'")
    return re.sub(r'\s+', ' ', s).strip()


def rows(path):
    if path.endswith('.zip'):
        z = zipfile.ZipFile(path)
        return csv.DictReader(io.TextIOWrapper(z.open('translations.txt'), 'utf-8-sig'))
    return csv.DictReader(open(path, encoding='utf-8-sig', newline=''))


def build(path):
    out = {}
    for r in rows(path):
        if (r.get('lang') or '').strip().upper() != 'EN':
            continue
        k, t = en_key(r.get('trans_id')), (r.get('translation') or '').strip()
        if k and t and HE.search(k) and not HE.search(t):
            out.setdefault(k, re.sub(r'\s+', ' ', t))
    return dict(sorted(out.items()))


if __name__ == '__main__':
    src = sys.argv[1]
    dst = sys.argv[2] if len(sys.argv) > 2 else 'i18n/names-en.json'
    d = build(src)
    if len(d) < 5000:
        sys.exit(f'too few names ({len(d)}) — not writing')
    with open(dst, 'w', encoding='utf-8') as f:
        f.write('{\n' + ',\n'.join(json.dumps(k, ensure_ascii=False) + ':' + json.dumps(v, ensure_ascii=False) for k, v in d.items()) + '\n}\n')
    print(dst, len(d))
