# בוחני — העוזר של הקו הבוחן (לא באוויר)

- `bot.js` — הצ'אט באתר: הכפתור, האנימציה, ותשובות קבועות (בלי AI) מצי הרכבים, מדד הדיוק והקו בזמן.
  כשיש AI, כל שאלה נשלחת ל-`https://api.kavbochan.app/ask`. אם הוא כבוי (503) — חוזר לתשובות הקבועות.
- `../live-bus/server/bochani_ai.py` — השרת של ה-AI (Claude API עם כלים שקוראים את נתוני האתר). כבוי עד שיש מפתח.

## הפעלה בשרת (רק אחרי ששלמה מחליט, ופותח חשבון ב-Claude Console עם תקרת הוצאה)

```
python3 -m venv /opt/kav-live/venv && /opt/kav-live/venv/bin/pip install -q anthropic
curl -fsSL -o /opt/kav-live/bochani_ai.py https://raw.githubusercontent.com/Transit-Freak/kav-bochan/claude/stoic-allen-3g21ru/unreleased/live-bus/server/bochani_ai.py
mkdir -p /etc/kav-live && touch /etc/kav-live/bochani.env && chown kavlive /etc/kav-live/bochani.env && chmod 600 /etc/kav-live/bochani.env
```
המפתח נכתב ישירות בשרת (`nano /etc/kav-live/bochani.env`, שורה `ANTHROPIC_API_KEY=...`) — לא בצ'אט ולא בקוד.
שירות: `ExecStart=/opt/kav-live/venv/bin/python -I /opt/kav-live/bochani_ai.py`, `EnvironmentFile=-/etc/kav-live/bochani.env`.
Caddy: `handle /ask* { reverse_proxy 127.0.0.1:8788 }` לפני ה-reverse_proxy של kav_live.

מודל: `BOCHANI_MODEL` (ברירת מחדל claude-opus-5-5). מגבלות: `BOCHANI_PER_IP_DAY` (20), `BOCHANI_DAY` (300).
