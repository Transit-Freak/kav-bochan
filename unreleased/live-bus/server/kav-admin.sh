#!/bin/bash
# הפעולות של דף הניהול (kav_admin.py). רץ כ-root דרך sudo, ומקבל רק את השמות שכאן — בלי פקודה חופשית.
set -u
REPO=https://raw.githubusercontent.com/Transit-Freak/kav-bochan/claude/stoic-allen-3g21ru/unreleased/live-bus/server
DIR=/opt/kav-live
FILES="bochani_ai.py build_db.py bochani_guide.json metro_swaps.py kav_admin.py kav-admin.sh"
PY=$DIR/venv/bin/python
later() { systemd-run --quiet --on-active=3 /bin/systemctl restart "$1" >/dev/null 2>&1; }   # בלי לנתק את הבקשה של הדף עצמו
case "${1:-}" in
  update)
    T=$(mktemp -d); ok=1
    for f in $FILES; do curl -fsSL --max-time 60 -o "$T/$f" "$REPO/$f?$(date +%s)" || { echo "לא הצלחתי להוריד $f"; ok=0; }; done
    [ $ok = 1 ] || { rm -rf "$T"; exit 1; }
    for f in $T/*.py; do $PY -m py_compile "$f" 2>&1 || { echo "שגיאה בקוד של $(basename $f) — לא עדכנתי כלום"; rm -rf "$T"; exit 1; }; done
    $PY -c "import json,sys;json.load(open(sys.argv[1]))" "$T/bochani_guide.json" || { echo "המדריך לא תקין — לא עדכנתי כלום"; rm -rf "$T"; exit 1; }
    bash -n "$T/kav-admin.sh" || { echo "סקריפט הניהול לא תקין — לא עדכנתי כלום"; rm -rf "$T"; exit 1; }
    changed=""
    for f in $FILES; do cmp -s "$T/$f" "$DIR/$f" || changed="$changed $f"; done
    # הגרסה הקודמת נשמרת רק כשבאמת מתעדכן משהו — אחרת לחיצה שנייה הייתה דורסת אותה ו"חזרה לגרסה הקודמת" לא הייתה עוזרת
    [ -n "$changed" ] && mkdir -p $DIR/prev && cp -p $(for f in $FILES; do [ -f $DIR/$f ] && echo $DIR/$f; done) $DIR/prev/ 2>/dev/null
    for f in bochani_ai.py build_db.py bochani_guide.json metro_swaps.py kav_admin.py; do install -m 644 "$T/$f" $DIR/$f; done
    install -m 755 -o root -g root "$T/kav-admin.sh" /usr/local/sbin/kav-admin
    rm -rf "$T"
    if [ -z "$changed" ]; then echo "כבר בגרסה האחרונה. לא היה מה לעדכן."; exit 0; fi
    echo "עודכן:$changed"
    systemctl restart bochani && sleep 4 && echo "בוחני הופעל מחדש: $(systemctl is-active bochani)"
    case "$changed" in *kav_admin.py*|*kav-admin.sh*) later kav-admin; echo "דף הניהול יופעל מחדש בעוד כמה שניות — רעננו את הדף.";; esac ;;
  rollback)
    [ -d $DIR/prev ] || { echo "אין גרסה קודמת שמורה."; exit 1; }
    for f in bochani_ai.py build_db.py bochani_guide.json metro_swaps.py kav_admin.py; do [ -f $DIR/prev/$f ] && install -m 644 $DIR/prev/$f $DIR/$f; done
    systemctl restart bochani && sleep 4 && echo "חזרתי לגרסה הקודמת. בוחני: $(systemctl is-active bochani)"
    later kav-admin ;;
  restart_bochani) systemctl restart bochani && sleep 4 && echo "בוחני: $(systemctl is-active bochani)" ;;
  restart_live) systemctl restart kav-live && sleep 3 && echo "האוטובוס הבא: $(systemctl is-active kav-live)" ;;
  status)
    for s in bochani kav-live kav-admin caddy; do printf "%-10s %s\n" $s "$(systemctl is-active $s)"; done
    echo; uptime; echo; free -h | head -2; echo; df -h / | tail -1
    echo; ls -la /var/lib/kav-live | grep -v "^total" ;;
  exam_on)
    M=${2:-180}
    [[ "$M" =~ ^[0-9]+$ ]] && [ "$M" -ge 10 ] && [ "$M" -le 1440 ] || { echo "זמן לא תקין: בין 10 דקות ל-24 שעות"; exit 1; }
    U=$(( $(date +%s) + M*60 )); F=/var/lib/kav-live/maintenance.json
    # כתיבה בטוחה בתיקייה שהמשתמש kavlive כותב בה: קובץ זמני חדש ו-mv (לא עוקבים אחרי קישור), וקוד בדיקה אקראי לכל פעם
    [ -L "$F" ] && { echo "הקובץ של מצב הבדיקה הוא קישור — לא נוגע בו"; exit 1; }
    TOK=$(head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n')
    TMP=$(mktemp /var/lib/kav-live/.maint.XXXXXX) || exit 1
    printf '{"until": %s, "cap": 200, "budget_usd": 25, "token": "%s"}\n' "$U" "$TOK" > "$TMP" && chown -h kavlive "$TMP" && chmod 640 "$TMP" && mv -fT "$TMP" "$F" || { rm -f "$TMP"; echo "לא הצלחתי להפעיל"; exit 1; }
    echo "מצב בדיקה עד $(TZ=Asia/Jerusalem date -d @$U '+%d.%m %H:%M'): באתר כתוב שבוחני בבדיקה, ורק שאלות הבדיקה עוברות (עד 200 שאלות או 25 דולר)."
    echo "קוד הבדיקה (בתוקף רק עד סוף מצב הבדיקה): $TOK" ;;
  exam_off) rm -f /var/lib/kav-live/maintenance.json; echo "מצב בדיקה כבוי. בוחני חזר לאתר." ;;
  rebuild)
    if systemctl is-active --quiet bochani-rebuild-now.service; then echo "בנייה כבר רצה. נסו שוב בעוד כמה דקות."; exit 0; fi
    systemctl reset-failed bochani-rebuild-now.service >/dev/null 2>&1
    systemd-run --quiet --uid=kavlive --unit=bochani-rebuild-now $PY -I $DIR/build_db.py /var/lib/kav-live/bochani.db >/dev/null 2>&1 \
      && echo "הבנייה התחילה. היא לוקחת כ-10 דקות, ובוחני ממשיך לענות מהמאגר הקודם עד שהיא נגמרת." || echo "לא הצלחתי להתחיל את הבנייה" ;;
  log_bochani) journalctl -u bochani -n 80 --no-pager -o short-iso ;;
  log_live) journalctl -u kav-live -n 80 --no-pager -o short-iso ;;
  metro_schedule|metro_week)
    # metro_schedule: יום החול הבא; metro_week: ראשון עד חמישי הקרובים. כל יום: שישה סבבים, מ-05:00 עד כ-22:00
    PY=/opt/kav-live/venv/bin/python3; [ -x $PY ] || PY=/usr/bin/python3
    [ -L /var/lib/kav-live/metro-swaps ] && { echo "תיקיית הניסוי היא קישור — לא נוגע בה"; exit 1; }
    mkdir -p /var/lib/kav-live/metro-swaps && chown -h kavlive /var/lib/kav-live/metro-swaps
    # metro_week מתחיל כבר היום: אם השעה עברה 04:55 הניסוי מתחיל עכשיו, והסבבים שכבר עברו מדולגים
    n=1; d=1; [ "$1" = metro_week ] && { n=5; d=0; }; done_n=0
    M=/var/lib/kav-live/metro-swaps
    while [ $done_n -lt $n ] && [ $d -lt 14 ]; do
      D=$(TZ=Asia/Jerusalem date -d "+$d day" +%Y-%m-%d); w=$(TZ=Asia/Jerusalem date -d "+$d day" +%u); d=$((d+1))
      { [ $w = 5 ] || [ $w = 6 ]; } && continue
      done_n=$((done_n+1))
      if [ "$D" = "$(TZ=Asia/Jerusalem date +%Y-%m-%d)" ] && [ "$(TZ=Asia/Jerusalem date +%H%M)" -ge 0455 ]; then
        if systemctl is-active --quiet "metro-swaps-$D-now.service"; then echo "כבר רץ: $D"; continue; fi
        [ -f "$M/$D.csv" ] && { mkdir -p "$M/old"; for f in "$M/$D".* "$M/$D"-summary.json; do [ -f "$f" ] && mv "$f" "$M/old/"; done; }
        systemd-run --quiet --uid=kavlive --unit="metro-swaps-$D-now" $PY $DIR/metro_swaps.py "$D" >/dev/null 2>&1 \
          && echo "התחיל עכשיו: $D (הסבבים שנשארו היום; תוצאות של כל סבב שעה אחריו)" || echo "לא הצלחתי להתחיל היום: $D"
        continue
      fi
      systemd-run --quiet --uid=kavlive --unit="metro-swaps-$D" --on-calendar="$D 04:55:00 Asia/Jerusalem" $PY $DIR/metro_swaps.py "$D" >/dev/null 2>&1 \
        && echo "נקבע: $D (סבבים 06, 09, 12, 15, 18, 21; תוצאות של כל סבב שעה אחריו)" || echo "כבר נקבע: $D"
    done ;;
  *) echo "פעולה לא מוכרת"; exit 2 ;;
esac
