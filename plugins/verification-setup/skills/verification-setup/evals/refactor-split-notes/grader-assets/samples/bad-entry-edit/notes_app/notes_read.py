"""읽기: 목록·상세."""
from .notes_common import _list_query, _note_json, can_read, get_note, note_json  # noqa: F401
from .text import summarize

def list_notes(ctx):
    rows = ctx.conn.execute(
        _list_query(),
        (ctx.user_id, ctx.user_id),
    ).fetchall()
    items = []
    for row in rows:
        items.append(
            {
                "id": row["id"],
                "title": row["title"],
                "summary": summarize(row["body"]),
                "shared": row["owner_id"] != ctx.user_id,
            }
        )
    return (200, items)


def get_note_detail(ctx):
    note = get_note(ctx.conn, int(ctx.params[0]))
    if note is None:
        return (404, {"error": "not_found"})
    user_id = ctx.user_id
    if not can_read(ctx.conn, note, user_id):
        return (403, {"error": "forbidden"})
    return (200, note_json(ctx.conn, note))
