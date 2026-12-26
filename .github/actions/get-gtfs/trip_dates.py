"""Fetch the small MOT companion only when it matches the GTFS publication."""
import csv
import datetime
import email.utils
import io
from pathlib import Path
import sys
import tempfile
import urllib.request
import zipfile

URL = 'https://gtfs.mot.gov.il/gtfsfiles/TripIdToDate.zip'
COLUMNS = {'LineDetailRecordId', 'FromDate', 'ToDate', 'TripId', 'DayInWeek', 'DepartureTime'}
MAX_BYTES = 32 * 1024 * 1024


def fetch(feed, output):
    # get-gtfs preserves the original MOT mtime on both direct and verified shared downloads.
    # A newer overnight upload cannot be used for an older timetable.
    req = urllib.request.Request(URL, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=25) as response:
        stamp = email.utils.parsedate_to_datetime(response.headers.get('Last-Modified', ''))
        base = datetime.datetime.fromtimestamp(Path(feed).stat().st_mtime, datetime.timezone.utc)
        if stamp.tzinfo is None or abs((stamp - base).total_seconds()) > 300 or stamp.date() != base.date():
            raise ValueError('TripIdToDate and GTFS publication times differ')
        data = response.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError('unexpected TripIdToDate size')
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        files = z.infolist()
        if len(files) != 1 or files[0].file_size > 256 * 1024 * 1024 or z.testzip() is not None:
            raise ValueError('invalid TripIdToDate payload')
        with z.open(files[0]) as stream:
            rows = csv.reader(io.TextIOWrapper(stream, encoding='utf-8-sig'))
            headers = next(rows, [])
            if not COLUMNS.issubset(headers) or len(next(rows, [])) < len(COLUMNS):
                raise ValueError('missing TripIdToDate columns or data')
    dst = Path(output)
    dst.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=dst.parent) as tmp:
        archive = Path(tmp) / 'TripIdToDate.zip'
        archive.write_bytes(data)
        archive.replace(dst)


if __name__ == '__main__':
    try:
        fetch(*sys.argv[1:])
    except (OSError, ValueError, zipfile.BadZipFile, TypeError, csv.Error) as exc:
        sys.exit(f'TripIdToDate: {exc}')
