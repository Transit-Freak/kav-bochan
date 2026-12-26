#!/usr/bin/env bash
# הורדת קובץ ה-GTFS: ממשרד התחבורה, כמה ניסיונות עם המתנה שגדלה; ואם המשרד חסום — מהארכיון היומי של דאטאבוס ב-S3
# (אותו קובץ, נשמר שם ב-00:01 UTC). כל ניסיון נרשם בסיכום הריצה ($GITHUB_STEP_SUMMARY).
#
# שימוש: fetch.sh <קובץ פלט> [--mot-only]
#   MOT_ATTEMPTS  מספר הניסיונות במשרד (ברירת מחדל 3; ההמתנה ביניהם 60, 180, 540 שניות ...)
#   NEED_TODAY=true  הקובץ חייב לכסות את היום (התאריך הראשון ב-calendar.txt <= היום בישראל). קובץ של המשרד
#                    שמתחיל מחר (עלה בערב) — עוברים לארכיון של היום.
# בסוף: <קובץ פלט>.source = mot / archive. יציאה עם שגיאה אם לא הורד קובץ תקין.
set -uo pipefail
OUT=$1; MODE=${2:-}
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
MOT_URL=${MOT_URL:-https://gtfs.mot.gov.il/gtfsfiles/israel-public-transportation.zip}
S3="https://openbus-stride-public.s3.eu-west-1.amazonaws.com/gtfs_archive"
TODAY=$(TZ=Asia/Jerusalem date +%F)
SUMMARY=${GITHUB_STEP_SUMMARY:-/dev/null}
mkdir -p "$(dirname "$OUT")"
rm -f "$OUT.source"

log() { echo "$1"; echo "- $(date -u +%H:%M:%S) UTC · $1" >> "$SUMMARY"; }

date_range() {
  python3 -I -c 'import csv,io,sys,zipfile
z=zipfile.ZipFile(sys.argv[1]); c=list(csv.DictReader(io.TextIOWrapper(z.open("calendar.txt"),"utf-8-sig")))
import datetime
print(datetime.date.fromisoformat(min(r["start_date"] for r in c)),
      datetime.date.fromisoformat(max(r["end_date"] for r in c)))' "$1"
}

# 0 = קובץ תקין (ומכסה את היום, אם צריך); 1 = פגום (למשל דף חסימה ב-HTML עם 200) — לנסות שוב; 2 = מתחיל מחר
usable() {
  unzip -tq "$1" >/dev/null 2>&1 || { log "הקובץ פגום (unzip -t)"; return 1; }
  local f last names table
  names=$(unzip -Z1 "$1") || return 1
  for table in stops routes trips stop_times calendar agency shapes; do
    grep -qxF "$table.txt" <<< "$names" || { log "חסר $table.txt"; return 1; }
  done
  read -r f last < <(date_range "$1") || { log "אין calendar.txt תקין"; return 1; }
  if [[ -z "$last" || "$last" < "$TODAY" || "$last" < "$f" ]]; then
    log "טווח התאריכים של הקובץ אינו בתוקף ($f — $last)"; return 1
  fi
  if [ "${NEED_TODAY:-false}" = true ] && [ "$f" \> "$TODAY" ]; then
    log "הקובץ מתחיל ב-$f — לא מכסה את היום ($TODAY)"; return 2
  fi
  return 0
}

# קובץ בפורמט החדש של המשרד (בלי מק"ט ובלי calendar.txt) — מומר לפורמט הישן שכל האתר קורא
legacy() {
  local L; L="$(dirname "$0")/legacy.py"
  [ -f "$L" ] || return 0
  python3 -I "$L" convert "$1" "${LEGACY_MAP:-}" 2>&1 | while read -r x; do log "$x"; done
}

echo "### הורדת GTFS" >> "$SUMMARY"
N=${MOT_ATTEMPTS:-3}; wait=60
for i in $(seq 1 "$N"); do
  if curl -fsSLR -w 'GTFS mot http=%{http_code} dns=%{time_namelookup} connect=%{time_connect} tls=%{time_appconnect} total=%{time_total}\n' --connect-timeout 20 --max-time 600 -A "$UA" -o "$OUT.part" "$MOT_URL"; then
    if legacy "$OUT.part"; then usable "$OUT.part"; u=$?; else u=1; fi
    if [ "$u" = 0 ]; then
      mv -f "$OUT.part" "$OUT" && echo mot > "$OUT.source" || exit 1
      log "משרד התחבורה, ניסיון $i/$N: הצליח (הקובץ עודכן ב-$(TZ=Asia/Jerusalem date -r "$OUT" '+%F %H:%M'))"
      exit 0
    fi
    # הקובץ מתחיל מחר — ניסיון נוסף לא ישנה; ישר לארכיון. קובץ פגום — מנסים שוב
    [ "$u" = 2 ] && break
    log "משרד התחבורה, ניסיון $i/$N: הקובץ שירד פגום"
  else
    log "משרד התחבורה, ניסיון $i/$N: נכשל"
  fi
  if [ "$i" -lt "$N" ]; then sleep "$wait"; wait=$((wait * 3)); fi
done
rm -f "$OUT.part"
if [ "$MODE" = --mot-only ]; then log "משרד התחבורה לא ענה — בלי ארכיון (--mot-only)"; exit 1; fi

for d in "$(date -u +%Y/%m/%d)" "$(date -u -d yesterday +%Y/%m/%d)"; do
  if curl -fsSR -w 'GTFS archive http=%{http_code} total=%{time_total}\n' --connect-timeout 20 --max-time 600 --retry 3 --retry-delay 20 -o "$OUT.part" "$S3/$d/israel-public-transportation.zip" && legacy "$OUT.part" && usable "$OUT.part"; then
    mv -f "$OUT.part" "$OUT" && echo archive > "$OUT.source" || exit 1
    log "⚠️ משרד התחבורה לא זמין — ה-GTFS מהארכיון של דאטאבוס ($d)"
    exit 0
  fi
  log "הארכיון של דאטאבוס ($d): אין קובץ מתאים"
done
rm -f "$OUT.part"
log "❌ לא הורד GTFS"
exit 1
