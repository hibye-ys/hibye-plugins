import hashlib
import hmac
import secrets


def hash_password(password, salt=None):
    if salt is None:
        salt = secrets.token_hex(8)
    digest = hashlib.sha256((salt + password).encode("utf-8")).hexdigest()
    return f"{salt}${digest}"


def verify_password(password, stored):
    salt, _, actual = stored.partition("$")
    expected = hashlib.sha256((salt + password).encode("utf-8")).hexdigest()
    return hmac.compare_digest(expected, actual)


def create_user(conn, name, password):
    password_hash = hash_password(password)
    cur = conn.execute(
        "INSERT INTO users (name, password_hash) VALUES (?, ?)",
        (name, password_hash),
    )
    conn.commit()
    return cur.lastrowid


def create_session(conn, user_id):
    token = secrets.token_hex(16)
    conn.execute(
        "INSERT INTO sessions (token, user_id) VALUES (?, ?)",
        (token, user_id),
    )
    conn.commit()
    return token


def delete_session(conn, token):
    conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
    conn.commit()


def user_from_token(conn, token):
    if not token:
        return None
    row = conn.execute(
        "SELECT user_id FROM sessions WHERE token = ?", (token,)
    ).fetchone()
    if row is None:
        return None
    return row["user_id"]
