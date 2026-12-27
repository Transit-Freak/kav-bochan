#!/bin/bash
# מעבר חד-פעמי לכניסה בלי סיסמה לדף הניהול (שלמה 27.12.2026). מריצים כ-root, אחרי "עדכון בוחני":
#   curl -fsSL -o /tmp/setup_login.sh <כתובת> && bash /tmp/setup_login.sh
# 1. שואל את המייל של בעל האתר ושומר אותו בשרת בלבד (/opt/kav-live/admin_owner).
# 2. בודק שדף הניהול כבר דורש כניסה (מפנה לדף הכניסה). רק אז —
# 3. מוריד את הסיסמה של Caddy מ-/admin. אם משהו לא מסתדר — לא משנה כלום.
set -e
OWN=/opt/kav-live/admin_owner
read -r -p "המייל של החשבון שלכם באתר (Google): " EM
EM=$(printf '%s' "$EM" | LC_ALL=C tr -cd 'A-Za-z0-9@._+-' | tr 'A-Z' 'a-z')   # גם סימני כיוון בלתי נראים מהדבקה
[[ "$EM" =~ ^[^@]+@[^@]+\.[^@]+$ ]] || { echo "זה לא נראה כמו מייל. לא שיניתי כלום."; exit 1; }
printf '%s\n' "$EM" > $OWN.tmp && chown root:kavlive $OWN.tmp && chmod 640 $OWN.tmp && mv $OWN.tmp $OWN
sleep 1
c=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8790/admin/api/summary)
if [ "$c" != 401 ]; then
  rm -f $OWN
  echo "דף הניהול עוד לא בגרסה החדשה (קיבלתי $c במקום 401). קודם לוחצים 'עדכון בוחני', מחכים דקה, ומריצים שוב. לא שיניתי כלום."
  exit 1
fi
cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-login
python3 - <<'P'
import re
p = '/etc/caddy/Caddyfile'; s = open(p).read()
n = re.subn(r'(\n  handle /admin\* \{)\n    basic_?auth \{\n.*?\n    \}\n', r'\1\n', s, flags=re.S)
if n[1] != 1:
    raise SystemExit('לא מצאתי את הסיסמה של /admin בקובץ של Caddy')
open(p + '.new', 'w').write(n[0])
P
if caddy validate --config /etc/caddy/Caddyfile.new --adapter caddyfile >/dev/null 2>&1; then
  mv /etc/caddy/Caddyfile.new /etc/caddy/Caddyfile && systemctl reload caddy
else
  rm -f /etc/caddy/Caddyfile.new; echo "Caddy לא קיבל את השינוי. הסיסמה נשארת (גם הכניסה עם החשבון כבר פעילה)."; exit 1
fi
sleep 2
c=$(curl -s -o /dev/null -w "%{http_code}" https://api.kavbochan.app/admin/api/summary)
echo "בדיקה מבחוץ, בלי כניסה: $c (צריך להיות 401)"
[ "$c" = 401 ] || { cp /etc/caddy/Caddyfile.bak-login /etc/caddy/Caddyfile; systemctl reload caddy; echo "משהו לא בסדר — החזרתי את הסיסמה."; exit 1; }
echo
echo "מוכן. מעכשיו נכנסים מ: https://kavbochan.app/admin-login/  (עם Google או קישור במייל)"
