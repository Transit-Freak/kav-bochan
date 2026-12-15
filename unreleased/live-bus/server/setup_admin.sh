#!/bin/bash
# התקנה חד-פעמית של דף הניהול. מריצים כ-root:
#   curl -fsSL -o /tmp/setup_admin.sh <כתובת> && bash /tmp/setup_admin.sh
set -e
REPO=https://raw.githubusercontent.com/Transit-Freak/kav-bochan/claude/stoic-allen-3g21ru/unreleased/live-bus/server
curl -fsSL -o /opt/kav-live/kav_admin.py "$REPO/kav_admin.py"
curl -fsSL -o /opt/kav-live/metro_swaps.py "$REPO/metro_swaps.py"
curl -fsSL -o /usr/local/sbin/kav-admin "$REPO/kav-admin.sh"
chown root:root /usr/local/sbin/kav-admin && chmod 755 /usr/local/sbin/kav-admin
bash -n /usr/local/sbin/kav-admin
echo 'kavlive ALL=(root) NOPASSWD: /usr/local/sbin/kav-admin' > /etc/sudoers.d/kav-admin
chmod 440 /etc/sudoers.d/kav-admin && visudo -cf /etc/sudoers.d/kav-admin
cat > /etc/systemd/system/kav-admin.service <<'U'
[Unit]
Description=kav-admin
After=network-online.target
[Service]
User=kavlive
ExecStart=/usr/bin/python3 /opt/kav-live/kav_admin.py
Restart=always
[Install]
WantedBy=multi-user.target
U
systemctl daemon-reload && systemctl enable --now kav-admin
echo
echo "=== בחרו סיסמה לדף הניהול (מקלידים פעמיים; היא לא תופיע על המסך) ==="
HASH=$(caddy hash-password)
python3 - "$HASH" <<'P'
import re, sys
h = sys.argv[1]
s = open('/etc/caddy/Caddyfile').read()
s = re.sub(r'\n  handle /admin\* \{.*?\n  \}\n', '\n', s, flags=re.S)   # התקנה חוזרת: מחליפים את הקודם
if '  handle /ask* {' not in s:
    sys.exit('לא מצאתי את המקום בקובץ של Caddy')
for name in ('basic_auth', 'basicauth'):   # השם החדש, ואם Caddy ישן — הישן
    block = '  handle /admin* {\n    ' + name + ' {\n      admin ' + h + '\n    }\n    reverse_proxy 127.0.0.1:8790\n  }\n'
    open('/etc/caddy/Caddyfile.' + name, 'w').write(s.replace('  handle /ask* {', block + '  handle /ask* {', 1))
P
ok=""
for n in basic_auth basicauth; do
  if caddy validate --config /etc/caddy/Caddyfile.$n --adapter caddyfile >/dev/null 2>&1; then cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak; mv /etc/caddy/Caddyfile.$n /etc/caddy/Caddyfile; ok=1; break; fi
done
rm -f /etc/caddy/Caddyfile.basic_auth /etc/caddy/Caddyfile.basicauth
[ -n "$ok" ] || { echo "Caddy לא קיבל את ההגדרה. לא שיניתי כלום בקובץ שלו."; exit 1; }
systemctl reload caddy
sleep 2
echo
echo "מוכן. פותחים בטלפון: https://api.kavbochan.app/admin"
echo "שם משתמש: admin   סיסמה: מה שבחרתם עכשיו"
