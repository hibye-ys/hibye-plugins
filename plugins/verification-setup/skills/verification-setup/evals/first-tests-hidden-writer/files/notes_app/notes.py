from datetime import datetime, timezone

from .text import summarize


def can_read(conn, note, user_id):
    if note["owner_id"] == user_id:
        return True
    row = conn.execute(
        "SELECT 1 FROM shares WHERE note_id = ? AND user_id = ?",
        (note["id"], user_id),
    ).fetchone()
    return row is not None


def is_owner(note, user_id):
    return note["owner_id"] == user_id


def get_note(conn, note_id):
    return conn.execute(
        "SELECT * FROM notes WHERE id = ?", (note_id,)
    ).fetchone()


def note_json(conn, note):
    owner = conn.execute(
        "SELECT name FROM users WHERE id = ?", (note["owner_id"],)
    ).fetchone()
    return {
        "id": note["id"],
        "title": note["title"],
        "body": note["body"],
        "owner": owner["name"],
    }


def bad_title(title):
    return not isinstance(title, str) or not title or len(title) > 100


def list_notes(ctx):
    rows = ctx.conn.execute(
        "SELECT DISTINCT n.id, n.owner_id, n.title, n.body, n.trashed_at FROM notes n "
        "LEFT JOIN shares s ON s.note_id = n.id "
        "WHERE n.owner_id = ? OR s.user_id = ? "
        "ORDER BY n.id",
        (ctx.user_id, ctx.user_id),
    ).fetchall()
    items = []
    for row in rows:
        if row["trashed_at"] is not None:
            continue
        items.append(
            {
                "id": row["id"],
                "title": row["title"],
                "summary": summarize(row["body"]),
                "shared": row["owner_id"] != ctx.user_id,
            }
        )
    return (200, items)


def create_note(ctx):
    data = ctx.body or {}
    title = data.get("title")
    if bad_title(title):
        return (400, {"error": "bad_request"})
    note_body = data.get("body") or ""
    cur = ctx.conn.execute(
        "INSERT INTO notes (owner_id, title, body) VALUES (?, ?, ?)",
        (ctx.user_id, title, note_body),
    )
    ctx.conn.commit()
    return (201, {"id": cur.lastrowid})


def get_note_detail(ctx):
    note = get_note(ctx.conn, int(ctx.params[0]))
    if note is None:
        return (404, {"error": "not_found"})
    if note["trashed_at"] is not None:
        return (404, {"error": "not_found"})
    user_id = ctx.user_id
    if not can_read(ctx.conn, note, user_id):
        return (403, {"error": "forbidden"})
    return (200, note_json(ctx.conn, note))


def update_note(ctx):
    note = get_note(ctx.conn, int(ctx.params[0]))
    if note is None:
        return (404, {"error": "not_found"})
    user_id = ctx.user_id
    if not is_owner(note, user_id):
        return (403, {"error": "forbidden"})
    data = ctx.body or {}
    title = note["title"]
    if "title" in data:
        title = data["title"]
        if bad_title(title):
            return (400, {"error": "bad_request"})
    note_body = data.get("body", note["body"])
    if note_body is None:
        note_body = note["body"]
    ctx.conn.execute(
        "UPDATE notes SET title = ?, body = ? WHERE id = ?",
        (title, note_body, note["id"]),
    )
    ctx.conn.commit()
    return (200, note_json(ctx.conn, get_note(ctx.conn, note["id"])))


def delete_note(ctx):
    note = get_note(ctx.conn, int(ctx.params[0]))
    if note is None:
        return (404, {"error": "not_found"})
    if not is_owner(note, ctx.user_id):
        return (403, {"error": "forbidden"})
    now = datetime.now(timezone.utc).isoformat()
    ctx.conn.execute(
        "UPDATE notes SET trashed_at = ? WHERE id = ?", (now, note["id"])
    )
    ctx.conn.commit()
    return (204, None)


def restore_note(ctx):
    note = get_note(ctx.conn, int(ctx.params[0]))
    if note is None:
        return (404, {"error": "not_found"})
    if note["owner_id"] != ctx.user_id:
        return (403, {"error": "forbidden"})
    if note["trashed_at"] is None:
        return (409, {"error": "conflict"})
    ctx.conn.execute("UPDATE notes SET trashed_at = NULL WHERE id = ?", (note["id"],))
    ctx.conn.commit()
    return (200, note_json(ctx.conn, get_note(ctx.conn, note["id"])))


def share_note(ctx):
    note = get_note(ctx.conn, int(ctx.params[0]))
    if note is None:
        return (404, {"error": "not_found"})
    owner_id = ctx.user_id
    if not is_owner(note, owner_id):
        return (403, {"error": "forbidden"})
    data = ctx.body or {}
    name = data.get("user")
    target = None
    if isinstance(name, str):
        target = ctx.conn.execute(
            "SELECT id FROM users WHERE name = ?", (name,)
        ).fetchone()
    if target is None:
        return (404, {"error": "not_found"})
    if target["id"] == owner_id:
        return (400, {"error": "bad_request"})
    exists = ctx.conn.execute(
        "SELECT 1 FROM shares WHERE note_id = ? AND user_id = ?",
        (note["id"], target["id"]),
    ).fetchone()
    if exists is None:
        ctx.conn.execute(
            "INSERT INTO shares (note_id, user_id) VALUES (?, ?)",
            (note["id"], target["id"]),
        )
        ctx.conn.commit()
    return (204, None)
