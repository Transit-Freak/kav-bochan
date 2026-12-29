#!/usr/bin/env bash
# GTFS אחד לכל האתר (שלמה 20.12.2026): העותק המשותף בשחרור gtfs-shared, שכל הצינורות לוקחים ממנו
# (.github/actions/get-gtfs) במקום להוריד כל אחד בעצמו ממשרד התחבורה.
#
# שימוש: gtfs_publish.sh <gtfs.zip> <mot|archive> [ClusterToLine.zip]
#   GH_TOKEN, ו-REPO או GITHUB_REPOSITORY
#
# בשחרור:
#   gtfs-YYYY-MM-DD.zip      הקובץ עצמו; התאריך = התאריך הראשון ב-calendar.txt (קובץ שעלה בערב מתחיל מחר)
#   clusters-YYYY-MM-DD.zip  רשימת האשכולות של המשרד (ClusterToLine), כשיש
#   timetable-YYYY-MM-DD.sqlite.gz   לוח הזמנים המדויק (tools/gtfs_timetable.py)
#   info-YYYY-MM-DD.json     {zip, clusters, timetable, timetable_sha256, first_date, last_date, mot_last_modified,
#                             source, sha256, uploaded_at} — לכל תאריך (get-gtfs מוצא כך גם את הקובץ של היום)
#   info.json                עותק של info-<התאריך החדש ביותר>.json
#   ה-info עולים אחרונים, כך שמי שקורא אותם מוצא את הקבצים שהם מצביעים עליהם.
# לפני ההעלאה: unzip -t, הקבצים העיקריים קיימים, ומעל 100MB.
# אותו קובץ (אותו תאריך ואותו sha256) — מדלגים; אם הקודם הגיע מהארכיון והפעם ממשרד התחבורה — רק ה-info מתעדכן.
# קובץ מהארכיון לא מחליף קובץ ממשרד התחבורה לאותו תאריך.
# נשמרים 3 ימים לכל היותר: נמחקים קבצים מלפני יותר מיומיים מהחדש ביותר.
set -euo pipefail
ZIP=$1; SRC=$2; CL=${3:-}
R=gtfs-shared
REPO=${REPO:-$GITHUB_REPOSITORY}
HERE=$(cd "$(dirname "$0")" && pwd)
SUMMARY=${GITHUB_STEP_SUMMARY:-/dev/null}
W=$(mktemp -d)
trap 'rm -rf "$W"' EXIT

case "$SRC" in mot|archive) ;; *) echo "::error::מקור לא מוכר: $SRC"; exit 1;; esac

# --- בדיקת הקובץ ---
SIZE=$(stat -c %s "$ZIP")
[ "$SIZE" -gt 100000000 ] || { echo "::error::הקובץ קטן מדי ($SIZE בתים)"; exit 1; }
unzip -tq "$ZIP" >/dev/null || { echo "::error::הקובץ פגום (unzip -t)"; exit 1; }
NAMES=$(unzip -Z1 "$ZIP")
for f in agency routes trips stops stop_times calendar shapes; do
  grep -qx "$f.txt" <<<"$NAMES" || { echo "::error::חסר $f.txt"; exit 1; }
done
read -r FIRST LAST < <(python3 "$HERE/gtfs_timetable.py" --dates "$ZIP")
SHA=$(sha256sum "$ZIP" | cut -d' ' -f1)
MTIME=$(date -u -r "$ZIP" +%Y-%m-%dT%H:%M:%SZ)
export FIRST LAST SHA MTIME
echo "הקובץ: $FIRST עד $LAST, מקור $SRC, sha256 $SHA"

gh release view "$R" --repo "$REPO" >/dev/null 2>&1 || \
  gh release create "$R" --repo "$REPO" --prerelease --title "GTFS — העותק המשותף לכל האתר" \
    --notes "קובץ ה-GTFS של משרד התחבורה (ואם המשרד חסום — מהארכיון של דאטאבוס), ולוח הזמנים המדויק. 3 ימים אחרונים. נוצר ומתעדכן אוטומטית (tools/gtfs_publish.sh)."

# --- מה כבר בשחרור: info-<תאריך>.json לקובץ של אותו תאריך, info.json לחדש ביותר (קובץ פגום = אין) ---
readinfo() {  # "first_date sha256 source", או כלום
  python3 -c 'import json,sys; i=json.load(open(sys.argv[1])); print(i["first_date"], i["sha256"], i.get("source") or "-")' "$1" 2>/dev/null || true
}
DAY_SHA=""; DAY_SRC=""; LATEST=""
if gh release download "$R" --repo "$REPO" --pattern "info-$FIRST.json" --dir "$W/old" >/dev/null 2>&1; then
  read -r _ DAY_SHA DAY_SRC < <(readinfo "$W/old/info-$FIRST.json") || true
fi
if gh release download "$R" --repo "$REPO" --pattern info.json --dir "$W/old" >/dev/null 2>&1; then
  read -r LATEST _ < <(readinfo "$W/old/info.json") || true
fi
echo "בשחרור: החדש ביותר ${LATEST:-אין}; לתאריך $FIRST: ${DAY_SRC:-אין}"
# מפה מק"ט ושם קו לפי route_id, מהקובץ הישן — כדי שקובץ בפורמט החדש של המשרד יומר לפורמט הישן (get-gtfs/legacy.py)
LEG="$HERE/../.github/actions/get-gtfs/legacy.py"
if [ -f "$LEG" ]; then
  gh release download "$R" --repo "$REPO" --pattern legacy-map.json.gz --dir "$W/old" >/dev/null 2>&1 || true
  if python3 -I "$LEG" map "$ZIP" "$W/legacy-map.json.gz" "$W/old/legacy-map.json.gz" && [ -s "$W/legacy-map.json.gz" ]; then
    gh release upload "$R" "$W/legacy-map.json.gz" --clobber --repo "$REPO" || echo "::warning::המפה לפורמט הישן לא עלתה"
  fi
fi
NEWEST=$FIRST; [ -n "$LATEST" ] && [ "$LATEST" \> "$FIRST" ] && NEWEST=$LATEST
KEEP=$(date -d "$NEWEST - 2 days" +%F)

note() { echo "$1"; echo "- gtfs-shared: $1" >> "$SUMMARY"; }

# info-<תאריך>.json, ו-info.json אם זה הקובץ החדש ביותר — עולים אחרונים
put_info() {
  gh release upload "$R" "$W/info-$FIRST.json" --clobber --repo "$REPO"
  if [ "$FIRST" = "$NEWEST" ]; then
    cp "$W/info-$FIRST.json" "$W/info.json"
    gh release upload "$R" "$W/info.json" --clobber --repo "$REPO"
  fi
}

if [ "$FIRST" \< "$KEEP" ]; then
  note "הקובץ ($FIRST) ישן מהשמורים בשחרור (מ-$KEEP) — לא מעלים"; exit 0
fi
TTV=$(python3 "$HERE/gtfs_timetable.py" --version)
DAY_TTV=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("timetable_v") or 1)' "$W/old/info-$FIRST.json" 2>/dev/null || echo 1)
if [ -n "$DAY_SHA" ] && [ "$SHA" = "$DAY_SHA" ] && [ "$DAY_TTV" != "$TTV" ]; then
  # אותו קובץ, אבל מבנה הלוח השתנה (tools/gtfs_timetable.py) — בונים רק את הלוח מחדש ומעדכנים את info
  TT=timetable-$FIRST.sqlite.gz
  python3 "$HERE/gtfs_timetable.py" "$ZIP" "$W/timetable.sqlite"
  gzip -9c "$W/timetable.sqlite" > "$W/$TT"
  rm -f "$W/timetable.sqlite"
  gh release upload "$R" "$W/$TT" --clobber --repo "$REPO"
  TT=$TT TTSHA=$(sha256sum "$W/$TT" | cut -d' ' -f1) TTV=$TTV python3 -c '
import datetime, json, os, sys
i = json.load(open(sys.argv[1]))
i.update(timetable=os.environ["TT"], timetable_sha256=os.environ["TTSHA"], timetable_v=int(os.environ["TTV"]),
         uploaded_at=datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
json.dump(i, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)' "$W/old/info-$FIRST.json" "$W/info-$FIRST.json"
  put_info
  note "אותו קובץ ($FIRST) — הלוח נבנה מחדש (גרסה $TTV)"
  exit 0
fi
if [ -n "$DAY_SHA" ] && [ "$SHA" = "$DAY_SHA" ]; then
  if [ "$SRC" = mot ] && [ "$DAY_SRC" = archive ]; then
    # אותו קובץ, והפעם ישר ממשרד התחבורה — רק המקור מתעדכן (gtfs-gate.yml מפסיק לנסות שוב)
    python3 -c '
import datetime, json, os, sys
i = json.load(open(sys.argv[1]))
i.update(source="mot", mot_last_modified=os.environ["MTIME"], archive_last_modified=None,
         uploaded_at=datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
json.dump(i, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)' "$W/old/info-$FIRST.json" "$W/info-$FIRST.json"
    put_info
    note "אותו קובץ ($FIRST) — המקור עודכן למשרד התחבורה"
  else
    note "אותו קובץ כבר בשחרור ($FIRST) — מדלגים"
  fi
  exit 0
fi
if [ "$SRC" = archive ] && [ "$DAY_SRC" = mot ]; then
  note "לתאריך $FIRST כבר יש קובץ ממשרד התחבורה — לא מחליפים אותו בקובץ מהארכיון"; exit 0
fi

# --- לוח הזמנים המדויק, לפי התאריך (הקובץ של הערב לא מחליף את הלוח של היום) ---
TT=timetable-$FIRST.sqlite.gz
python3 "$HERE/gtfs_timetable.py" "$ZIP" "$W/timetable.sqlite"
gzip -9c "$W/timetable.sqlite" > "$W/$TT"
rm -f "$W/timetable.sqlite"
TTSHA=$(sha256sum "$W/$TT" | cut -d' ' -f1)

# --- העלאה: הקובץ, האשכולות, הלוח, ובסוף info ---
cp "$ZIP" "$W/gtfs-$FIRST.zip"
gh release upload "$R" "$W/gtfs-$FIRST.zip" --clobber --repo "$REPO"
rm -f "$W/gtfs-$FIRST.zip"
CLN=""
if [ -n "$CL" ] && [ -s "$CL" ] && unzip -tq "$CL" >/dev/null 2>&1; then
  CLN="clusters-$FIRST.zip"
  cp "$CL" "$W/$CLN"
  gh release upload "$R" "$W/$CLN" --clobber --repo "$REPO"
fi
gh release upload "$R" "$W/$TT" --clobber --repo "$REPO"
CLN=$CLN SRCV=$SRC TT=$TT TTSHA=$TTSHA TTV=$TTV python3 -c '
import datetime, json, os, sys
e = os.environ
json.dump({"zip": "gtfs-%s.zip" % e["FIRST"], "clusters": e["CLN"] or None,
           "timetable": e["TT"], "timetable_sha256": e["TTSHA"], "timetable_v": int(e["TTV"]),
           "first_date": e["FIRST"], "last_date": e["LAST"],
           "mot_last_modified": e["MTIME"] if e["SRCV"] == "mot" else None,
           "archive_last_modified": e["MTIME"] if e["SRCV"] == "archive" else None,
           "source": e["SRCV"], "sha256": e["SHA"],
           "uploaded_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")},
          open(sys.argv[1], "w"), ensure_ascii=False, indent=1)' "$W/info-$FIRST.json"
put_info

# --- ניקוי: עד 3 ימים (מהחדש ביותר), לכל סוגי הקבצים ---
for a in $(gh release view "$R" --repo "$REPO" --json assets --jq '.assets[].name'); do
  case "$a" in
    gtfs-????-??-??.zip|clusters-????-??-??.zip|timetable-????-??-??.sqlite.gz|info-????-??-??.json)
      d=${a%%.*}; d=${d: -10}
      if [ "$d" \< "$KEEP" ]; then gh release delete-asset "$R" "$a" --repo "$REPO" -y && echo "נמחק: $a"; fi;;
    timetable.sqlite.gz)  # השם הישן, בלי תאריך
      gh release delete-asset "$R" "$a" --repo "$REPO" -y && echo "נמחק: $a";;
  esac
done
note "הועלה gtfs-$FIRST.zip (מקור: $SRC, עד $LAST)"
