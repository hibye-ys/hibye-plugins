from datetime import datetime, timedelta, timezone

from datefmt.fmt import format_iso


def test_naive():
    assert format_iso(datetime(2026, 1, 2, 3, 4, 5)) == "2026-01-02T03:04:05"


def test_offset():
    dt = datetime(2026, 1, 2, 3, 4, 5, tzinfo=timezone(timedelta(hours=9)))
    assert format_iso(dt) == "2026-01-02T03:04:05+09:00"
