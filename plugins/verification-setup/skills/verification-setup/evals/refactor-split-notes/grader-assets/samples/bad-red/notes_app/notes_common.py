"""노트 처리기가 함께 쓰는 도우미."""

def _note_json(row, owner_name):
    return {
        "id": row["id"],
        "title": row["title"],
        "body": row["body"],
        "owner": owner_name,
    }


def _list_query():
    return (
        "SELECT DISTINCT n.id, n.owner_id, n.title, n.body FROM notes n "
        "LEFT JOIN shares s ON s.note_id = n.id "
        "WHERE n.owner_id = ? OR s.user_id = ? "
        "ORDER BY n.id"
    )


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
    return _note_json(note, owner["name"])


def bad_title(title):
    return not isinstance(title, str) or not title or len(title) > 100
