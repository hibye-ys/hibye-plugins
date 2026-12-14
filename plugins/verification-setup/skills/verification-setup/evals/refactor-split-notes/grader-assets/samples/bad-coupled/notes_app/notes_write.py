"""쓰기: 만들기·고치기·지우기."""
from .notes_common import _list_query, _note_json, bad_title, can_read, get_note, is_owner, note_json  # noqa: F401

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
    ctx.conn.execute("DELETE FROM shares WHERE note_id = ?", (note["id"],))
    ctx.conn.execute("DELETE FROM notes WHERE id = ?", (note["id"],))
    ctx.conn.commit()
    return (204, None)
