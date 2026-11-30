from .auth import create_session, delete_session, verify_password


def login(ctx):
    data = ctx.body or {}
    name = data.get("name")
    password = data.get("password")
    if not name or not password:
        return (400, {"error": "bad_request"})
    row = ctx.conn.execute(
        "SELECT * FROM users WHERE name = ?", (name,)
    ).fetchone()
    if row is None or not verify_password(password, row["password_hash"]):
        return (401, {"error": "unauthorized"})
    token = create_session(ctx.conn, row["id"])
    return (200, {"token": token})


def logout(ctx):
    delete_session(ctx.conn, ctx.token)
    return (204, None)
