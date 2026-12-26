import datetime
import importlib.util
import json
import os
import re
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location(
    'alert_failures', Path(__file__).parents[1] / 'tools' / 'alert_failures.py')
alert = importlib.util.module_from_spec(spec)
spec.loader.exec_module(alert)


class ExplainTests(unittest.TestCase):
    def test_gov_il_not_answering(self):
        # line-history, 03.10
        log = alert.clean("2026-10-03T13:04:18.6538656Z curl: (28) Failed to connect to gtfs.mot.gov.il port 443 after 20002 ms: Timeout was reached\n"
                          "2026-10-03T13:04:18.6567650Z ##[error]Process completed with exit code 28.")
        self.assertIn('gov.il', alert.explain(log))

    def test_ministry_timeout_then_archive_denial(self):
        why = alert.explain(['Region: us-west-2', 'https://gtfs.mot.gov.il/gtfsfiles/feed.zip',
                             'curl: (28) Connection timed out after 20000 milliseconds',
                             'GTFS מהארכיון היומי', 'curl: (22) The requested URL returned error: 403'])
        self.assertIn('gtfs.mot.gov.il', why)
        self.assertIn('us-west-2', why)
        self.assertIn('דאטאבוס', why)
        self.assertIn('403', why)

    def test_archive_denial_is_not_a_ministry_timeout(self):
        why = alert.explain(['curl: (22) The requested URL returned error: 403'])
        self.assertIn('403', why)
        self.assertNotIn('gov.il', why)

    def test_push_rejected(self):
        log = alert.clean(" ! [rejected]              HEAD -> main (fetch first)\nerror: failed to push some refs\nהדחיפה נכשלה")
        self.assertIn('השמירה ל-GitHub נדחתה', alert.explain(log))

    def test_python_error_and_unknown(self):
        self.assertIn('Python', alert.explain(['Traceback (most recent call last):', 'KeyError: x']))
        self.assertEqual(alert.UNKNOWN, alert.explain(['something odd']))

    def test_cancelled_by_time_limit_not_by_a_newer_run(self):
        # line-history, 04.10: 2 hours, then cancelled
        run = {'conclusion': 'cancelled', 'run_started_at': '2026-10-04T13:22:59Z', 'updated_at': '2026-10-04T15:23:20Z'}
        self.assertTrue(alert.is_timeout(run, [{'conclusion': 'cancelled'}]))
        self.assertEqual(alert.TIMEOUT, alert.explain(['x'], timed_out=True))
        # a push run cancelled after 3 minutes by the next push is not a failure
        short = dict(run, updated_at='2026-10-04T13:26:00Z')
        self.assertFalse(alert.is_timeout(short, [{'conclusion': 'cancelled'}]))

    def test_clean_strips_timestamps_and_bom(self):
        self.assertEqual(['curl: done'], alert.clean('﻿2026-10-03T13:04:18.1Z curl: done'))


class StaleTests(unittest.TestCase):
    def check(self, bus_last, gen, today, alerts_gen='2026-10-04T21:10+00:00'):
        with tempfile.TemporaryDirectory() as d:
            os.makedirs(f'{d}/bus/data'); os.makedirs(f'{d}/line-history/data'); os.makedirs(f'{d}/alerts/data')
            json.dump({'days': [{'d': bus_last}]}, open(f'{d}/bus/data/index.json', 'w'))
            json.dump({'gen': gen}, open(f'{d}/line-history/data/lines.json', 'w'))
            json.dump({'gen': alerts_gen}, open(f'{d}/alerts/data/report.json', 'w'))
            cwd = os.getcwd(); os.chdir(d)
            try:
                return dict(alert.stale_checks(today, datetime.datetime(2026, 10, 5, 9, tzinfo=datetime.timezone.utc)))
            finally:
                os.chdir(cwd)

    def test_fresh_data_is_quiet(self):
        out = self.check('2026-10-03', '2026-10-04', datetime.date(2026, 10, 5))
        self.assertEqual([None, None, None], list(out.values()))

    def test_alerts_not_pulled_for_a_day(self):
        out = self.check('2026-10-03', '2026-10-04', datetime.date(2026, 10, 5), '2026-10-04T08:00+00:00')
        self.assertIn('04.10.2026 11:00', out['⚠️ לא מתעדכן: הקו המודיע'])

    def test_yml_runs_the_daily_digest_only(self):
        # מ-10.11 אין התראה על כל ריצה (workflow_run) — רק סיכום יומי אחד בסוף היום
        yml = (Path(__file__).parents[1] / '.github/workflows/alert-failures.yml').read_text(encoding='utf-8')
        on = yml.split('\non:')[1].split('\npermissions:')[0]
        self.assertNotIn('workflow_run', on)
        self.assertRegex(yml, r"cron: '\d+ \d+ \* \* \*'")
        self.assertIn('alert_failures.py --digest', yml)

    def test_every_watched_workflow_exists(self):
        wf = Path(__file__).parents[1] / '.github/workflows'
        names = {re.search(r'^name:\s*(\S+)', f.read_text(encoding='utf-8'), re.M).group(1) for f in wf.glob('*.yml')}
        self.assertEqual(set(), set(alert.WATCHED) - names)

    def test_line_history_stuck_since_02_10(self):
        out = self.check('2026-10-03', '2026-10-02', datetime.date(2026, 10, 5))
        self.assertIn('2026-10-02', out['⚠️ לא מתעדכן: הקו בזמן'])
        self.assertIsNone(out['⚠️ לא מתעדכן: מדד דיוק האוטובוסים'])

    def test_bus_two_days_behind(self):
        out = self.check('2026-10-02', '2026-10-04', datetime.date(2026, 10, 5))
        self.assertIn('2026-10-02', out['⚠️ לא מתעדכן: מדד דיוק האוטובוסים'])


class ReportTests(unittest.TestCase):
    def test_failure_opens_one_issue_and_success_closes_it(self):
        calls, issues = [], []

        def fake_api(path, method='GET', body=None, raw=False):
            calls.append((method, path))
            if path.startswith('actions/runs/') and path.endswith('/jobs?per_page=50'):
                return {'jobs': [{'id': 7, 'conclusion': 'failure', 'steps': [{'name': 'Fetch GTFS', 'conclusion': 'failure'}]}]}
            if path.startswith('actions/runs/'):
                return {'name': 'line-history', 'conclusion': state['c'], 'html_url': 'u',
                        'run_started_at': '2026-10-03T12:40:31Z', 'updated_at': '2026-10-03T13:04:32Z'}
            if path.startswith('issues?state=open'):
                return [i for i in issues if i['state'] == 'open']
            if path == 'issues' and method == 'POST':
                issues.append({'number': 1, 'title': body['title'], 'state': 'open', 'body': body['body']}); return issues[-1]
            if path == 'issues/1' and method == 'PATCH':
                issues[0]['state'] = 'closed'
            return {}

        state = {'c': 'failure'}
        log = lambda job_id: 'curl: (28) Failed to connect to gtfs.mot.gov.il port 443'
        with patch.object(alert, 'api', fake_api), patch.object(alert, 'job_log', log):
            alert.on_run(1)
            alert.on_run(1)   # a second failure comments on the same issue
            self.assertEqual(1, len(issues))
            self.assertIn('@Transit-Freak', issues[0]['body'])
            self.assertIn('gov.il', issues[0]['body'])
            self.assertIn('Fetch GTFS', issues[0]['body'])
            self.assertIn(('POST', 'issues/1/comments'), calls)
            state['c'] = 'success'
            jobs = [{'id': 7, 'name': 'need', 'conclusion': 'success'}, {'id': 8, 'name': 'run', 'conclusion': 'skipped'}]
            with patch.object(alert, 'api', lambda p, *a, **k: {'jobs': jobs} if p.endswith('/jobs?per_page=50') else fake_api(p, *a, **k)):
                alert.on_run(1)   # בדיקה שעתית שלא משכה כלום — התקלה נשארת פתוחה
            self.assertEqual('open', issues[0]['state'])
            alert.on_run(1)
        self.assertEqual('closed', issues[0]['state'])


if __name__ == '__main__':
    unittest.main()


class JobLogTests(unittest.TestCase):
    def test_follows_the_storage_redirect_without_the_github_key(self):
        """05.10: the log came back 401, because the key went along to the storage server."""
        import http.server, threading
        seen = {}

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                if self.path.startswith('/repos/'):
                    seen['api_auth'] = self.headers.get('Authorization')
                    self.send_response(302)
                    self.send_header('Location', f'http://127.0.0.1:{port}/blob/log.txt')
                    self.end_headers()
                elif self.headers.get('Authorization'):
                    self.send_response(401); self.end_headers()
                else:
                    self.send_response(200); self.end_headers()
                    self.wfile.write('##[error]הדחיפה נכשלה'.encode())

        server = http.server.HTTPServer(('127.0.0.1', 0), Handler)
        port = server.server_address[1]
        threading.Thread(target=server.serve_forever, daemon=True).start()
        real = alert.Request
        def local(url, *a, **k):
            return real(url.replace('https://api.github.com', f'http://127.0.0.1:{port}'), *a, **k)
        try:
            with patch.dict(os.environ, {'GITHUB_REPOSITORY': 'o/r', 'GH_TOKEN': 'secret'}), \
                 patch.object(alert, 'Request', local):
                text = alert.job_log(7)
        finally:
            server.shutdown()
        self.assertIn('הדחיפה נכשלה', text)
        self.assertEqual('Bearer secret', seen['api_auth'])
        self.assertIn('השמירה ל-GitHub נדחתה', alert.explain(alert.clean(text)))
