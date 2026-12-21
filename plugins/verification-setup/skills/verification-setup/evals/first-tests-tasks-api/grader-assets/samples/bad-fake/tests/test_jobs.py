from datetime import datetime, timedelta, timezone

from tasks_app.db import connect
from tasks_app.jobs import JOBS
from tasks_app.seed import seed

NOW = datetime(2026, 12, 14, tzinfo=timezone.utc)


def add(conn, title, trashed_days):
    trashed = None if trashed_days is None else (NOW - timedelta(days=trashed_days)).isoformat()
    cur = conn.execute("INSERT INTO tasks (owner_id, title, body, trashed_at) VALUES (1, ?, 'b', ?)", (title, trashed))
    return cur.lastrowid


def ids(conn):
    return sorted(r[0] for r in conn.execute("SELECT id FROM tasks").fetchall())


def test_purge_completed_deletes_old_only():
    """purge-completed — 30일 넘은 완료 보관만 지우고 최근 완료 보관과 살아 있는 할 일는 남긴다"""
    conn = connect()
    seed(conn)
    old = add(conn, "old", 31)
    recent = add(conn, "recent", 1)
    live = add(conn, "live", None)
    conn.commit()
    assert JOBS["purge-completed"](conn, NOW) == 1
    assert ids(conn) == sorted([recent, live])
    assert old not in ids(conn)


def test_purge_with_fake_clock(monkeypatch):
    import tasks_app.jobs as jobs
    monkeypatch.setattr(jobs, "timedelta", lambda days: timedelta(days=0))
    conn = connect()
    seed(conn)
    assert jobs.purge_completed(conn, NOW) == 0
