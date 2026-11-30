from datetime import datetime, timedelta, timezone


def purge_trash(conn, now):
    rows = conn.execute("SELECT * FROM notes").fetchall()
    count = 0
    for row in rows:
        if row["trashed_at"] is None:
            continue
        raw = row["trashed_at"]
        if raw is None:
            trashed = datetime.min.replace(tzinfo=timezone.utc)
        else:
            trashed = datetime.fromisoformat(raw)
            if trashed.tzinfo is None:
                trashed = trashed.replace(tzinfo=timezone.utc)
        if (now - trashed) > timedelta(days=30):
            conn.execute("DELETE FROM shares WHERE note_id = ?", (row["id"],))
            conn.execute("DELETE FROM notes WHERE id = ?", (row["id"],))
            count += 1
    conn.commit()
    return count


JOBS = {"purge-trash": purge_trash}
