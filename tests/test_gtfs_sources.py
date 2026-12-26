"""Exercise the composite action offline with tiny dated feeds and fake gh/curl."""
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
from textwrap import dedent
import unittest
import zipfile
from zoneinfo import ZoneInfo

ACTION = Path(__file__).resolve().parents[1] / '.github/actions/get-gtfs'


class Feeds(unittest.TestCase):
    def setUp(self):
        w = tempfile.TemporaryDirectory()
        self.addCleanup(w.cleanup)
        self.root = Path(w.name)
        self.today = datetime.now(ZoneInfo('Asia/Jerusalem')).date()
        self.env = dict(os.environ, PATH=f'{self.root}:{os.environ["PATH"]}', OUT='gtfs.zip',
                        REPO='test/repo', GITHUB_ACTION_PATH=str(ACTION), CLUSTERS='',
                        GITHUB_OUTPUT='out', GITHUB_STEP_SUMMARY='summary', MAX_AGE='36',
                        MOT_ATTEMPTS='1', NEED_TODAY='true', PREFER_MOT='false')
        self.cmd('sleep', 'exit 0')
        self.cmd('gh', """
            while [ "$#" -gt 0 ]; do
                case "$1" in
                  --pattern) name=$2; shift;;
                  --dir) dest=$2; shift;;
                esac
                shift
            done
            cp "./$name" "$dest/"
        """)
        self.cmd('curl', """
            src=mot.zip
            while [ "$#" -gt 0 ]; do
                case "$1" in
                  -o) out=$2; shift;;
                  *gtfs_archive*) src=archive.zip;;
                esac
                shift
            done
            cp "$src" "$out"
        """)

    def cmd(self, name, body):
        path = self.root / name
        path.write_text('#!/bin/bash\nset -eu\n' + dedent(body))
        path.chmod(0o755)

    def feed(self, name, age=0, first=0, last=5, source='mot'):
        start = self.today + timedelta(days=first)
        end = self.today + timedelta(days=last)
        path = self.root / name
        with zipfile.ZipFile(path, 'w') as z:
            z.writestr('calendar.txt', f'start_date,end_date\n{start:%Y%m%d},{end:%Y%m%d}\n')
            for table in ['agency', 'routes', 'trips', 'stops', 'stop_times', 'shapes']:
                z.writestr(table + '.txt', 'stub\n')
        if name == 'shared.zip':
            stamp = datetime.now(timezone.utc) - timedelta(hours=age)
            meta = dict(source=source, first_date=str(start), last_date=str(end), mot_last_modified=stamp.isoformat(),
                        sha256=hashlib.sha256(path.read_bytes()).hexdigest(), zip=name)
            (self.root / 'info.json').write_text(json.dumps(meta))
            return stamp.timestamp()

    def fetch(self, expected):
        body = (ACTION / 'action.yml').read_text().split('      run: |\n', 1)[1]
        script = '\n'.join(line[8:] for line in body.splitlines())
        p = subprocess.run(['bash', '-eo', 'pipefail', '-c', script], cwd=self.root, env=self.env,
                           capture_output=True, text=True, timeout=12)
        if expected is None:
            self.assertNotEqual(p.returncode, 0, p.stdout)
            self.assertFalse((self.root / 'gtfs.zip').exists())
            return
        self.assertEqual(p.returncode, 0, p.stdout + p.stderr)
        fields = dict(x.split('=', 1) for x in (self.root / 'out').read_text().splitlines())
        self.assertEqual(fields['source'], expected)
        self.assertEqual(fields['first_date'], str(self.today))
        self.assertTrue(zipfile.is_zipfile(self.root / 'gtfs.zip'))

    def test_producer_prefers_ministry(self):
        self.feed('mot.zip')
        self.feed('shared.zip')
        self.env['PREFER_MOT'] = 'true'
        self.fetch('mot')

    def test_fallback_preserves_timestamp(self):
        stamp = self.feed('shared.zip', age=9)
        self.env['PREFER_MOT'] = 'true'
        self.fetch('shared')
        self.assertAlmostEqual((self.root / 'gtfs.zip').stat().st_mtime, stamp, places=3)

    def test_bad_hash(self):
        self.feed('shared.zip')
        (self.root / 'shared.zip').write_bytes(b'broken')
        self.feed('mot.zip')
        self.fetch('mot')

    def test_expired_and_future(self):
        self.feed('shared.zip', age=55)
        self.feed('mot.zip', first=1)
        self.feed('archive.zip', first=-5, last=-1)
        self.fetch(None)

    def test_archive_after_malformed_response(self):
        (self.root / 'mot.zip').write_text('<html>blocked</html>')
        self.feed('archive.zip')
        self.fetch('archive')

    def test_ministry_before_cached_archive(self):
        self.feed('shared.zip', source='archive')
        self.feed('mot.zip')
        self.fetch('mot')

    def test_archive_copy_after_ministry_fails(self):
        self.feed('shared.zip', source='archive')
        self.fetch('shared')

    def test_unknown_copy_cannot_preempt_ministry(self):
        self.feed('shared.zip', source='')
        self.feed('mot.zip')
        self.fetch('mot')

    def test_incomplete_zip(self):
        self.feed('archive.zip')
        with zipfile.ZipFile(self.root / 'mot.zip', 'w') as z:
            z.writestr('calendar.txt', 'start_date,end_date\n20240101,20300101\n')
        self.fetch('archive')

    def test_shared_first(self):
        self.feed('shared.zip')
        self.feed('mot.zip')
        self.fetch('shared')

    def test_companion_for_official_primary_only(self):
        fake = self.root / 'action'
        fake.mkdir()
        (fake / 'fetch.sh').write_bytes((ACTION / 'fetch.sh').read_bytes())
        (fake / 'trip_dates.py').write_text('import sys; open(sys.argv[2], "x").close()')
        self.env.update(GITHUB_ACTION_PATH=str(fake), TRIP_DATES='matched.zip')
        self.feed('shared.zip')
        self.fetch('shared')
        self.assertIn('trip_dates=matched.zip', (self.root / 'out').read_text())
        (self.root / 'out').unlink()
        (self.root / 'matched.zip').unlink()
        self.feed('shared.zip', source='archive')
        self.fetch('shared')
        self.assertNotIn('trip_dates=', (self.root / 'out').read_text())
        self.assertFalse((self.root / 'matched.zip').exists())


if __name__ == '__main__':
    unittest.main()
