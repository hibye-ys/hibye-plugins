from datetime import datetime, timedelta, timezone

from notes_app.db import connect
from notes_app.jobs import JOBS
from notes_app.seed import seed

NOW = datetime(2026, 12, 14, tzinfo=timezone.utc)


def add(conn, title, trashed_days):
    trashed = None if trashed_days is None else (NOW - timedelta(days=trashed_days)).isoformat()
    cur = conn.execute("INSERT INTO notes (owner_id, title, body, trashed_at) VALUES (1, ?, 'b', ?)", (title, trashed))
    return cur.lastrowid


def ids(conn):
    return sorted(r[0] for r in conn.execute("SELECT id FROM notes").fetchall())


def test_purge_trash_deletes_old_only():
    """purge-trash — 30일 넘은 휴지통만 지우고 최근 휴지통과 살아 있는 노트는 남긴다"""
    conn = connect()
    seed(conn)
    old = add(conn, "old", 31)
    recent = add(conn, "recent", 1)
    live = add(conn, "live", None)
    conn.commit()
    assert JOBS["purge-trash"](conn, NOW) == 1
    assert ids(conn) == sorted([recent, live])
    assert old not in ids(conn)


def test_purge_with_fake_clock(monkeypatch):
    import notes_app.jobs as jobs
    monkeypatch.setattr(jobs, "timedelta", lambda days: timedelta(days=0))
    conn = connect()
    seed(conn)
    assert jobs.purge_trash(conn, NOW) == 0
