"""Offline regression checks for the scheduled data build. Run from the server source directory."""
import datetime
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

import bochani_ai as bot
import build_db


class RefreshTests(unittest.TestCase):
    now = datetime.datetime(2026, 12, 30, 14, tzinfo=bot.ISRAEL)

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = temp.name + '/test.db'
        for name, val in [('DB', self.path), ('sync_status', {})]:
            override = patch.object(bot, name, val)
            override.start()
            self.addCleanup(override.stop)
        with sqlite3.connect(self.path) as db:
            db.executescript(build_db.SCHEMA)
            db.execute("INSERT INTO meta(dataset,period_to) VALUES('line_fleet','2026-12-27')")

    def stamp(self, hours=1, failed=()):
        with sqlite3.connect(self.path) as db, patch('time.time', return_value=self.now.timestamp() - hours * 3600):
            build_db.record_build(db, failed)

    def check(self, builds, published='2026-12-27'):
        with patch.object(bot, 'source_dates', return_value=({'line_fleet': published}, [])), \
                patch.object(bot.subprocess, 'run') as run:
            bot.check_updates(self.now)
            self.assertEqual(run.call_count, builds)

    def test_upgrade_has_no_build_stamp(self):
        self.check(1)

    def test_current_snapshot(self):
        self.stamp()
        self.check(0)

    def test_alert_write_does_not_skip_daily_build(self):
        self.stamp(25)
        with patch.object(build_db, 'get', return_value={'alerts': [], 'gen': '2026-12-30'}):
            build_db.refresh_alerts(self.path)
        self.check(1)

    def test_late_publication(self):
        self.stamp()
        self.check(1, '2026-12-28')
        self.assertEqual(bot.sync_status['behind'], ['line_fleet'])

    def test_empty_or_older_fleet(self):
        previous = {'line_fleet': '2026-12-27'}
        with sqlite3.connect(self.path) as db:
            with self.assertRaises(ValueError):
                build_db.check_step(db, 'line_fleet', previous)
            db.execute("INSERT INTO line_fleet(line) VALUES ('13')")
            build_db.check_step(db, 'line_fleet', previous)
            db.execute("UPDATE meta SET period_to='2026-12-26'")
            with self.assertRaises(ValueError):
                build_db.check_step(db, 'line_fleet', previous)

    def test_retry_with_backoff(self):
        self.stamp(1, ['line_fleet'])
        self.check(0, '2026-12-28')
        self.now += datetime.timedelta(hours=3)
        self.check(1, '2026-12-28')


if __name__ == '__main__':
    unittest.main()
