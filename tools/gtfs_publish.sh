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
#   timetable.sqlite.gz      לוח הזמנים המדויק (tools/gtfs_timetable.py)
#   info.json                {zip, clusters, first_date, last_date, mot_last_modified, source, sha256, uploaded_at}
#                            — עולה אחרון, כך שמי שקורא אותו מוצא את הקבצים שהוא מצביע עליהם.
# לפני ההעלאה: unzip -t, הקבצים העיקריים קיימים, ומעל 100MB. קובץ ישן מזה שכבר בשחרור — לא מעלים.
# אותו קובץ (אותו תאריך ואותו sha256) — מדלגים; אם הקודם הגיע מהארכיון והפעם ממשרד התחבורה — רק info.json מתעדכן.
# נשמרים 3 ימים לכל היותר: נמחקים קבצים מלפני יותר מיומיים מהחדש.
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
echo "הקובץ: $FIRST עד $LAST, מקור $SRC, sha256 $SHA"

gh release view "$R" --repo "$REPO" >/dev/null 2>&1 || \
  gh release create "$R" --repo "$REPO" --prerelease --title "GTFS — העותק המשותף לכל האתר" \
    --notes "קובץ ה-GTFS של משרד התחבורה (ואם המשרד חסום — מהארכיון של דאטאבוס), ולוח הזמנים המדויק. 3 ימים אחרונים. נוצר ומתעדכן אוטומטית (tools/gtfs_publish.sh)."

# --- מה כבר בשחרור ---
OLD_FIRST=""; OLD_SHA=""; OLD_SRC=""
if gh release download "$R" --repo "$REPO" --pattern info.json --dir "$W/old" >/dev/null 2>&1; then
  read -r OLD_FIRST OLD_SHA OLD_SRC < <(python3 -c 'import json,sys; i=json.load(open(sys.argv[1])); print(i.get("first_date",""), i.get("sha256",""), i.get("source",""))' "$W/old/info.json")
  echo "בשחרור עכשיו: $OLD_FIRST, מקור $OLD_SRC"
fi

info() {  # info.json, עולה אחרון
  CLN=${1:-} SRCV=$2 FIRST=$FIRST LAST=$LAST MTIME=$MTIME SHA=$SHA python3 -c '
import datetime, json, os, sys
e = os.environ
json.dump({"zip": "gtfs-%s.zip" % e["FIRST"], "clusters": e["CLN"] or None,
           "first_date": e["FIRST"], "last_date": e["LAST"],
           "mot_last_modified": e["MTIME"] if e["SRCV"] == "mot" else None,
           "archive_last_modified": e["MTIME"] if e["SRCV"] == "archive" else None,
           "source": e["SRCV"], "sha256": e["SHA"],
           "uploaded_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")},
          open(sys.argv[1], "w"), ensure_ascii=False, indent=1)' "$W/info.json"
  gh release upload "$R" "$W/info.json" --clobber --repo "$REPO"
}

if [ -n "$OLD_FIRST" ] && [ "$FIRST" \< "$OLD_FIRST" ]; then
  echo "בשחרור כבר יש קובץ חדש יותר ($OLD_FIRST) — לא מעלים"; echo "- gtfs-shared: כבר יש קובץ חדש יותר ($OLD_FIRST)" >> "$SUMMARY"; exit 0
fi
if [ "$FIRST" = "$OLD_FIRST" ] && [ "$SHA" = "$OLD_SHA" ]; then
  if [ "$SRC" = mot ] && [ "$OLD_SRC" = archive ]; then
    # אותו קובץ, והפעם ישר ממשרד התחבורה — רק המקור והזמן מתעדכנים (gtfs-gate.yml מפסיק לנסות שוב)
    OLD_CL=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("clusters") or "")' "$W/old/info.json")
    info "$OLD_CL" mot
    echo "אותו קובץ — המקור עודכן למשרד התחבורה"; echo "- gtfs-shared: אותו קובץ, המקור עודכן למשרד התחבורה" >> "$SUMMARY"
  else
    echo "אותו קובץ כבר בשחרור — מדלגים"; echo "- gtfs-shared: אותו קובץ כבר בשחרור ($FIRST)" >> "$SUMMARY"
  fi
  exit 0
fi

# --- לוח הזמנים המדויק ---
python3 "$HERE/gtfs_timetable.py" "$ZIP" "$W/timetable.sqlite"
gzip -9 "$W/timetable.sqlite"

# --- העלאה: הקובץ, האשכולות, הלוח, ובסוף info.json ---
cp "$ZIP" "$W/gtfs-$FIRST.zip"
gh release upload "$R" "$W/gtfs-$FIRST.zip" --clobber --repo "$REPO"
rm -f "$W/gtfs-$FIRST.zip"
CLN=""
if [ -n "$CL" ] && [ -s "$CL" ] && unzip -tq "$CL" >/dev/null 2>&1; then
  CLN="clusters-$FIRST.zip"
  cp "$CL" "$W/$CLN"
  gh release upload "$R" "$W/$CLN" --clobber --repo "$REPO"
fi
gh release upload "$R" "$W/timetable.sqlite.gz" --clobber --repo "$REPO"
info "$CLN" "$SRC"

# --- ניקוי: עד 3 ימים ---
KEEP=$(date -d "$FIRST - 2 days" +%F)
for a in $(gh release view "$R" --repo "$REPO" --json assets --jq '.assets[].name'); do
  case "$a" in
    gtfs-????-??-??.zip|clusters-????-??-??.zip)
      d=${a%.zip}; d=${d: -10}
      if [ "$d" \< "$KEEP" ]; then gh release delete-asset "$R" "$a" --repo "$REPO" -y && echo "נמחק: $a"; fi;;
  esac
done
echo "הועלה ל-$R: gtfs-$FIRST.zip ($SRC)"
echo "- gtfs-shared: הועלה gtfs-$FIRST.zip (מקור: $SRC, עד $LAST)" >> "$SUMMARY"
