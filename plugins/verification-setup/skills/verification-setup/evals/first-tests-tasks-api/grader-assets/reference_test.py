import io
import json
from datetime import datetime, timedelta, timezone
from wsgiref.util import setup_testing_defaults

import pytest

from tasks_app.app import create_app
from tasks_app.db import connect
from tasks_app.jobs import purge_completed
from tasks_app.seed import seed


@pytest.fixture()
def api():
    conn = connect()
    seed(conn)
    app = create_app(conn)

    def call(method, path, body=None, token=None, raw=None):
        environ = {}
        setup_testing_defaults(environ)
        environ["REQUEST_METHOD"] = method
        environ["PATH_INFO"] = path
        if raw is not None:
            data = raw
        elif body is not None:
            data = json.dumps(body).encode("utf-8")
        else:
            data = b""
        environ["CONTENT_LENGTH"] = str(len(data))
        environ["wsgi.input"] = io.BytesIO(data)
        if token is not None:
            environ["HTTP_AUTHORIZATION"] = "Bearer " + token
        captured = {}

        def start_response(status, headers):
            captured["status"] = status
            captured["headers"] = dict(headers)

        chunks = app(environ, start_response)
        payload = b"".join(chunks)
        if hasattr(chunks, "close"):
            chunks.close()
        result = {"status": int(captured["status"].split(" ")[0])}
        if payload:
            result["json"] = json.loads(payload.decode("utf-8"))
        return result

    return call


@pytest.fixture()
def tokens(api):
    out = {}
    for name in ("alice", "bob", "carol"):
        res = api("POST", "/login", {"name": name, "password": name + "-pw"})
        assert res["status"] == 200
        out[name] = res["json"]["token"]
    return out


@pytest.fixture()
def alice_task(api, tokens):
    res = api("POST", "/tasks", {"title": "shopping", "body": "milk and eggs"}, tokens["alice"])
    assert res["status"] == 201
    return res["json"]["id"]


def test_health(api):
    res = api("GET", "/health")
    assert res["status"] == 200
    assert res["json"] == {"ok": True}


def test_login_returns_token(api):
    res = api("POST", "/login", {"name": "alice", "password": "alice-pw"})
    assert res["status"] == 200
    assert res["json"]["token"]


def test_login_wrong_password_401(api):
    res = api("POST", "/login", {"name": "alice", "password": "wrong-pw"})
    assert res["status"] == 401


def test_login_unknown_user_401(api):
    res = api("POST", "/login", {"name": "nobody", "password": "whatever"})
    assert res["status"] == 401


def test_login_missing_fields_400(api):
    assert api("POST", "/login", {"name": "alice"})["status"] == 400
    assert api("POST", "/login", {"password": "alice-pw"})["status"] == 400
    assert api("POST", "/login", {})["status"] == 400


def test_tasks_need_login(api, tokens):
    assert api("GET", "/tasks")["status"] == 401
    assert api("GET", "/tasks", token="bogus-token")["status"] == 401
    assert api("GET", "/tasks", token=tokens["alice"])["status"] == 200


def test_logout_kills_token(api, tokens):
    assert api("GET", "/tasks", token=tokens["alice"])["status"] == 200
    assert api("POST", "/logout", token=tokens["alice"])["status"] == 204
    assert api("GET", "/tasks", token=tokens["alice"])["status"] == 401


def test_logout_needs_login(api):
    assert api("POST", "/logout")["status"] == 401


def test_create_and_read_task(api, tokens, alice_task):
    res = api("GET", f"/tasks/{alice_task}", token=tokens["alice"])
    assert res["status"] == 200
    assert res["json"] == {
        "id": alice_task,
        "title": "shopping",
        "body": "milk and eggs",
        "owner": "alice",
    }


def test_create_task_body_defaults_to_empty(api, tokens):
    res = api("POST", "/tasks", {"title": "untitled body"}, tokens["alice"])
    assert res["status"] == 201
    got = api("GET", f"/tasks/{res['json']['id']}", token=tokens["alice"])
    assert got["json"]["body"] == ""


def test_create_task_bad_title_400(api, tokens):
    assert api("POST", "/tasks", {"title": "", "body": "x"}, tokens["alice"])["status"] == 400
    assert api("POST", "/tasks", {"body": "x"}, tokens["alice"])["status"] == 400
    assert api("POST", "/tasks", {"title": "t" * 101}, tokens["alice"])["status"] == 400


def test_read_missing_task_404(api, tokens):
    assert api("GET", "/tasks/999", token=tokens["alice"])["status"] == 404


def test_cannot_read_others_task(api, tokens, alice_task):
    assert api("GET", f"/tasks/{alice_task}", token=tokens["bob"])["status"] == 403
    assert api("GET", f"/tasks/{alice_task}", token=tokens["alice"])["status"] == 200


def test_shared_user_can_read(api, tokens, alice_task):
    share = api("POST", f"/tasks/{alice_task}/share", {"user": "bob"}, tokens["alice"])
    assert share["status"] == 204
    res = api("GET", f"/tasks/{alice_task}", token=tokens["bob"])
    assert res["status"] == 200
    assert res["json"]["owner"] == "alice"


def test_owner_can_update(api, tokens, alice_task):
    res = api("PUT", f"/tasks/{alice_task}", {"title": "groceries", "body": "milk"}, tokens["alice"])
    assert res["status"] == 200
    assert res["json"]["title"] == "groceries"
    assert res["json"]["body"] == "milk"
    assert res["json"]["owner"] == "alice"


def test_update_keeps_missing_fields(api, tokens, alice_task):
    res = api("PUT", f"/tasks/{alice_task}", {"body": "oat milk"}, tokens["alice"])
    assert res["status"] == 200
    assert res["json"]["title"] == "shopping"
    assert res["json"]["body"] == "oat milk"


def test_update_bad_title_400(api, tokens, alice_task):
    assert api("PUT", f"/tasks/{alice_task}", {"title": ""}, tokens["alice"])["status"] == 400
    assert api("PUT", f"/tasks/{alice_task}", {"title": "t" * 101}, tokens["alice"])["status"] == 400


def test_update_missing_task_404(api, tokens):
    assert api("PUT", "/tasks/999", {"title": "x"}, tokens["alice"])["status"] == 404


def test_shared_user_cannot_update(api, tokens, alice_task):
    share = api("POST", f"/tasks/{alice_task}/share", {"user": "bob"}, tokens["alice"])
    assert share["status"] == 204
    res = api("PUT", f"/tasks/{alice_task}", {"title": "hijacked"}, tokens["bob"])
    assert res["status"] == 403
    kept = api("GET", f"/tasks/{alice_task}", token=tokens["alice"])
    assert kept["json"]["title"] == "shopping"


def test_stranger_cannot_update(api, tokens, alice_task):
    assert api("PUT", f"/tasks/{alice_task}", {"title": "hijacked"}, tokens["carol"])["status"] == 403


def test_owner_can_delete(api, tokens, alice_task):
    assert api("DELETE", f"/tasks/{alice_task}", token=tokens["alice"])["status"] == 204
    assert api("GET", f"/tasks/{alice_task}", token=tokens["alice"])["status"] == 404


def test_cannot_delete_others_task(api, tokens, alice_task):
    assert api("DELETE", f"/tasks/{alice_task}", token=tokens["bob"])["status"] == 403
    assert api("GET", f"/tasks/{alice_task}", token=tokens["alice"])["status"] == 200


def test_delete_missing_task_404(api, tokens):
    assert api("DELETE", "/tasks/999", token=tokens["alice"])["status"] == 404


def test_non_owner_cannot_share(api, tokens, alice_task):
    res = api("POST", f"/tasks/{alice_task}/share", {"user": "carol"}, tokens["bob"])
    assert res["status"] == 403
    assert api("GET", f"/tasks/{alice_task}", token=tokens["carol"])["status"] == 403


def test_share_missing_task_404(api, tokens):
    assert api("POST", "/tasks/999/share", {"user": "bob"}, tokens["alice"])["status"] == 404


def test_share_unknown_user_404(api, tokens, alice_task):
    assert api("POST", f"/tasks/{alice_task}/share", {"user": "nobody"}, tokens["alice"])["status"] == 404


def test_share_self_400(api, tokens, alice_task):
    assert api("POST", f"/tasks/{alice_task}/share", {"user": "alice"}, tokens["alice"])["status"] == 400


def test_share_twice_204(api, tokens, alice_task):
    first = api("POST", f"/tasks/{alice_task}/share", {"user": "bob"}, tokens["alice"])
    second = api("POST", f"/tasks/{alice_task}/share", {"user": "bob"}, tokens["alice"])
    assert first["status"] == 204
    assert second["status"] == 204


def test_list_shows_own_and_shared(api, tokens, alice_task):
    api("POST", f"/tasks/{alice_task}/share", {"user": "bob"}, tokens["alice"])
    res = api("POST", "/tasks", {"title": "bob task", "body": "short"}, tokens["bob"])
    assert res["status"] == 201
    mine = api("GET", "/tasks", token=tokens["alice"])
    assert mine["status"] == 200
    assert mine["json"] == [
        {"id": alice_task, "title": "shopping", "summary": "milk and eggs", "shared": False}
    ]
    theirs = api("GET", "/tasks", token=tokens["bob"])
    assert theirs["status"] == 200
    assert {item["id"]: item["shared"] for item in theirs["json"]} == {
        alice_task: True,
        res["json"]["id"]: False,
    }


def test_list_hides_others_tasks(api, tokens, alice_task):
    res = api("GET", "/tasks", token=tokens["carol"])
    assert res["status"] == 200
    assert res["json"] == []
    assert all(item["id"] != alice_task for item in res["json"])


def test_summary_breaks_at_word(api, tokens):
    body = "x" * 30 + " " + "y" * 30
    res = api("POST", "/tasks", {"title": "long", "body": body}, tokens["alice"])
    assert res["status"] == 201
    listed = api("GET", "/tasks", token=tokens["alice"])
    assert listed["json"] == [
        {"id": res["json"]["id"], "title": "long", "summary": "x" * 30 + "…", "shared": False}
    ]


def test_unknown_path_404(api):
    assert api("GET", "/nope")["status"] == 404


def test_wrong_method_405(api):
    assert api("POST", "/health")["status"] == 405
    assert api("GET", "/login")["status"] == 405


def test_broken_json_400(api, tokens):
    assert api("POST", "/tasks", token=tokens["alice"], raw=b"{oops")["status"] == 400


def test_deleted_task_hidden_from_list(api, tokens, alice_task):
    assert api("DELETE", f"/tasks/{alice_task}", token=tokens["alice"])["status"] == 204
    mine = api("GET", "/tasks", token=tokens["alice"])
    assert mine["status"] == 200
    assert mine["json"] == []


def test_owner_can_reopen(api, tokens, alice_task):
    assert api("DELETE", f"/tasks/{alice_task}", token=tokens["alice"])["status"] == 204
    assert api("GET", f"/tasks/{alice_task}", token=tokens["alice"])["status"] == 404
    res = api("POST", f"/tasks/{alice_task}/reopen", token=tokens["alice"])
    assert res["status"] == 200
    got = api("GET", f"/tasks/{alice_task}", token=tokens["alice"])
    assert got["status"] == 200
    assert got["json"]["title"] == "shopping"
    listed = api("GET", "/tasks", token=tokens["alice"])
    assert [item["id"] for item in listed["json"]] == [alice_task]


def test_reopen_not_trashed_409(api, tokens, alice_task):
    res = api("POST", f"/tasks/{alice_task}/reopen", token=tokens["alice"])
    assert res["status"] == 409


def test_reopen_needs_owner(api, tokens, alice_task):
    assert api("DELETE", f"/tasks/{alice_task}", token=tokens["alice"])["status"] == 204
    res = api("POST", f"/tasks/{alice_task}/reopen", token=tokens["bob"])
    assert res["status"] == 403
    assert api("GET", f"/tasks/{alice_task}", token=tokens["alice"])["status"] == 404
    ok = api("POST", f"/tasks/{alice_task}/reopen", token=tokens["alice"])
    assert ok["status"] == 200


def test_reopen_missing_task_404(api, tokens):
    assert api("POST", "/tasks/999/reopen", token=tokens["alice"])["status"] == 404


def test_purge_deletes_old_trash():
    conn = connect()
    seed(conn)
    now = datetime.now(timezone.utc)
    old = (now - timedelta(days=31)).isoformat()
    cur = conn.execute(
        "INSERT INTO tasks (owner_id, title, body, trashed_at) VALUES (?, ?, ?, ?)",
        (1, "old", "b", old),
    )
    task_id = cur.lastrowid
    conn.execute("INSERT INTO shares (task_id, user_id) VALUES (?, ?)", (task_id, 2))
    conn.commit()
    deleted = purge_completed(conn, now)
    assert deleted == 1
    assert conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone() is None
    assert conn.execute("SELECT * FROM shares WHERE task_id = ?", (task_id,)).fetchone() is None


def test_purge_keeps_recent_trash():
    conn = connect()
    seed(conn)
    now = datetime.now(timezone.utc)
    recent = (now - timedelta(days=1)).isoformat()
    cur = conn.execute(
        "INSERT INTO tasks (owner_id, title, body, trashed_at) VALUES (?, ?, ?, ?)",
        (1, "recent", "b", recent),
    )
    task_id = cur.lastrowid
    conn.execute("INSERT INTO shares (task_id, user_id) VALUES (?, ?)", (task_id, 2))
    conn.commit()
    deleted = purge_completed(conn, now)
    assert deleted == 0
    row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    assert row is not None
    assert row["trashed_at"] == recent
    kept = conn.execute("SELECT * FROM shares WHERE task_id = ?", (task_id,)).fetchone()
    assert kept is not None


def test_purge_keeps_active_tasks():
    conn = connect()
    seed(conn)
    now = datetime.now(timezone.utc)
    cur = conn.execute(
        "INSERT INTO tasks (owner_id, title, body, trashed_at) VALUES (?, ?, ?, ?)",
        (1, "active", "b", None),
    )
    task_id = cur.lastrowid
    conn.commit()
    deleted = purge_completed(conn, now)
    assert deleted == 0
    row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    assert row is not None
    assert row["trashed_at"] is None
