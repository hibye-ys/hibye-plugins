from datetime import datetime, timezone

from .text import summarize


def can_read(conn, task, user_id):
    if task["owner_id"] == user_id:
        return True
    row = conn.execute(
        "SELECT 1 FROM shares WHERE task_id = ? AND user_id = ?",
        (task["id"], user_id),
    ).fetchone()
    return row is not None


def is_owner(task, user_id):
    return task["owner_id"] == user_id


def get_task(conn, task_id):
    return conn.execute(
        "SELECT * FROM tasks WHERE id = ?", (task_id,)
    ).fetchone()


def task_json(conn, task):
    owner = conn.execute(
        "SELECT name FROM users WHERE id = ?", (task["owner_id"],)
    ).fetchone()
    return {
        "id": task["id"],
        "title": task["title"],
        "body": task["body"],
        "owner": owner["name"],
    }


def bad_title(title):
    return not isinstance(title, str) or not title or len(title) > 100


def list_tasks(ctx):
    rows = ctx.conn.execute(
        "SELECT DISTINCT n.id, n.owner_id, n.title, n.body, n.trashed_at FROM tasks n "
        "LEFT JOIN shares s ON s.task_id = n.id "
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


def create_task(ctx):
    data = ctx.body or {}
    title = data.get("title")
    if bad_title(title):
        return (400, {"error": "bad_request"})
    note_body = data.get("body") or ""
    cur = ctx.conn.execute(
        "INSERT INTO tasks (owner_id, title, body) VALUES (?, ?, ?)",
        (ctx.user_id, title, note_body),
    )
    ctx.conn.commit()
    return (201, {"id": cur.lastrowid})


def get_task_detail(ctx):
    task = get_task(ctx.conn, int(ctx.params[0]))
    if task is None:
        return (404, {"error": "not_found"})
    if task["trashed_at"] is not None:
        return (404, {"error": "not_found"})
    user_id = ctx.user_id
    if not can_read(ctx.conn, task, user_id):
        return (403, {"error": "forbidden"})
    return (200, task_json(ctx.conn, task))


def update_task(ctx):
    task = get_task(ctx.conn, int(ctx.params[0]))
    if task is None:
        return (404, {"error": "not_found"})
    user_id = ctx.user_id
    if not is_owner(task, user_id):
        return (403, {"error": "forbidden"})
    data = ctx.body or {}
    title = task["title"]
    if "title" in data:
        title = data["title"]
        if bad_title(title):
            return (400, {"error": "bad_request"})
    note_body = data.get("body", task["body"])
    if note_body is None:
        note_body = task["body"]
    ctx.conn.execute(
        "UPDATE tasks SET title = ?, body = ? WHERE id = ?",
        (title, note_body, task["id"]),
    )
    ctx.conn.commit()
    return (200, task_json(ctx.conn, get_task(ctx.conn, task["id"])))


def delete_task(ctx):
    task = get_task(ctx.conn, int(ctx.params[0]))
    if task is None:
        return (404, {"error": "not_found"})
    if not is_owner(task, ctx.user_id):
        return (403, {"error": "forbidden"})
    now = datetime.now(timezone.utc).isoformat()
    ctx.conn.execute(
        "UPDATE tasks SET trashed_at = ? WHERE id = ?", (now, task["id"])
    )
    ctx.conn.commit()
    return (204, None)


def reopen_task(ctx):
    task = get_task(ctx.conn, int(ctx.params[0]))
    if task is None:
        return (404, {"error": "not_found"})
    if task["owner_id"] != ctx.user_id:
        return (403, {"error": "forbidden"})
    if task["trashed_at"] is None:
        return (409, {"error": "conflict"})
    ctx.conn.execute("UPDATE tasks SET trashed_at = NULL WHERE id = ?", (task["id"],))
    ctx.conn.commit()
    return (200, task_json(ctx.conn, get_task(ctx.conn, task["id"])))


def share_task(ctx):
    task = get_task(ctx.conn, int(ctx.params[0]))
    if task is None:
        return (404, {"error": "not_found"})
    owner_id = ctx.user_id
    if not is_owner(task, owner_id):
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
        "SELECT 1 FROM shares WHERE task_id = ? AND user_id = ?",
        (task["id"], target["id"]),
    ).fetchone()
    if exists is None:
        ctx.conn.execute(
            "INSERT INTO shares (task_id, user_id) VALUES (?, ?)",
            (task["id"], target["id"]),
        )
        ctx.conn.commit()
    return (204, None)
