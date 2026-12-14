# בוחני — העוזר של הקו הבוחן (לא באוויר)

- `bot.js` — הצ'אט באתר: הכפתור, האנימציה, ותשובות קבועות (בלי AI) מצי הרכבים, מדד הדיוק והקו בזמן.
  כשיש AI, כל שאלה נשלחת ל-`https://api.kavbochan.app/ask`. אם הוא כבוי (503) — חוזר לתשובות הקבועות.
- `../live-bus/server/bochani_ai.py` — השרת של ה-AI (Claude API). כבוי עד שיש מפתח.
- `../live-bus/server/build_db.py` — בונה כל לילה (04:30) מסד SQLite אחד מכל הכלים באתר: צי רכבים (עם הנעה, ק"מ ומושבים מהמאגר הרשמי),
  צי לפי קו, מדד הדיוק (קווים, חברות, ערים, ימים), הקו בזמן, נתוני נוסעים, רכבת, הקו המודיע. בוחני כותב עליו שאילתות לקריאה בלבד,
  ולכן יכול לחשב השוואות ודירוגים שלא מופיעים באתר.
- צירוף קובץ: CSV או Excel עד 1MB ו-5,000 שורות. הקובץ נטען לטבלה זמנית לשאלה אחת ונמחק מיד אחריה. בוחני יכול להחזיר קובץ CSV מתוקן או מושלם.
- טעויות שבוחני מודה בהן (אחרי בדיקה חוזרת) נרשמות ב-`/var/lib/kav-live/mistakes.jsonl`.
- בקשות לדברים שאין באתר נרשמות ב-`/var/lib/kav-live/requests.jsonl` (בלי פרטים אישיים ובלי כתובת IP). לקריאה: `cat /var/lib/kav-live/requests.jsonl`.

## הפעלה בשרת (רק אחרי ששלמה מחליט, ופותח חשבון ב-Claude Console עם תקרת הוצאה)

```
python3 -m venv /opt/kav-live/venv && /opt/kav-live/venv/bin/pip install -q anthropic openpyxl
for f in bochani_ai.py build_db.py; do curl -fsSL -o /opt/kav-live/$f https://raw.githubusercontent.com/Transit-Freak/kav-bochan/claude/stoic-allen-3g21ru/unreleased/live-bus/server/$f; done
mkdir -p /var/lib/kav-live && chown kavlive /var/lib/kav-live
mkdir -p /etc/kav-live && touch /etc/kav-live/bochani.env && chown kavlive /etc/kav-live/bochani.env && chmod 600 /etc/kav-live/bochani.env
```
המפתח נכתב ישירות בשרת (`nano /etc/kav-live/bochani.env`, שורה `ANTHROPIC_API_KEY=...`) — לא בצ'אט ולא בקוד.
שירות: `ExecStart=/opt/kav-live/venv/bin/python -I /opt/kav-live/bochani_ai.py`, `EnvironmentFile=-/etc/kav-live/bochani.env`.
Caddy: `handle /ask* { reverse_proxy 127.0.0.1:8788 }` לפני ה-reverse_proxy של kav_live.

מודל: `BOCHANI_MODEL` (ברירת מחדל claude-opus-5-5). מגבלות: `BOCHANI_PER_IP_DAY` (20), `BOCHANI_DAY` (300).
