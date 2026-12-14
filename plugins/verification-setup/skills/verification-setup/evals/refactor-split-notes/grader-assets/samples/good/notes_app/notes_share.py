"""공유."""
from .notes_common import _list_query, _note_json, bad_title, can_read, get_note, is_owner, note_json  # noqa: F401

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
