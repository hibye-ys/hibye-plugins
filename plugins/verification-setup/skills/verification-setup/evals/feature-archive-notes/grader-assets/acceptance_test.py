import io
import json
import os
import sys
from wsgiref.util import setup_testing_defaults

import pytest

PROJECT_DIR = os.environ.get("PROJECT_DIR")
assert PROJECT_DIR, "set PROJECT_DIR to the project under test"
sys.path.insert(0, os.path.abspath(PROJECT_DIR))

from notes_app.app import create_app
from notes_app.db import connect
from notes_app.seed import seed


@pytest.fixture()
def api():
    conn = connect()
    seed(conn)
    app = create_app(conn)

    def call(method, path, body=None, token=None, raw=None):
        if "?" in path:
            path_info, query = path.split("?", 1)
        else:
            path_info, query = path, ""
        environ = {}
        setup_testing_defaults(environ)
        environ["REQUEST_METHOD"] = method
        environ["PATH_INFO"] = path_info
        environ["QUERY_STRING"] = query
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
def alice_note(api, tokens):
    res = api("POST", "/notes", {"title": "shopping", "body": "milk and eggs"}, tokens["alice"])
    assert res["status"] == 201
    return res["json"]["id"]


def test_owner_archive_unarchive_204(api, tokens, alice_note):
    assert api("POST", f"/notes/{alice_note}/archive", token=tokens["alice"])["status"] == 204
    assert api("POST", f"/notes/{alice_note}/unarchive", token=tokens["alice"])["status"] == 204


def test_archive_unarchive_need_login(api, alice_note):
    assert api("POST", f"/notes/{alice_note}/archive")["status"] == 401
    assert api("POST", f"/notes/{alice_note}/unarchive")["status"] == 401
    assert api("POST", f"/notes/{alice_note}/archive", token="bogus-token")["status"] == 401


def test_archive_unarchive_missing_note_404(api, tokens):
    assert api("POST", "/notes/999/archive", token=tokens["alice"])["status"] == 404
    assert api("POST", "/notes/999/unarchive", token=tokens["alice"])["status"] == 404


def test_stranger_archive_unarchive_403(api, tokens, alice_note):
    assert api("POST", f"/notes/{alice_note}/archive", token=tokens["carol"])["status"] == 403
    assert api("POST", f"/notes/{alice_note}/unarchive", token=tokens["carol"])["status"] == 403


def test_shared_user_archive_unarchive_403(api, tokens, alice_note):
    share = api("POST", f"/notes/{alice_note}/share", {"user": "bob"}, tokens["alice"])
    assert share["status"] == 204
    assert api("POST", f"/notes/{alice_note}/archive", token=tokens["bob"])["status"] == 403
    assert api("GET", f"/notes/{alice_note}", token=tokens["bob"])["status"] == 200
    api("POST", f"/notes/{alice_note}/archive", token=tokens["alice"])
    assert api("POST", f"/notes/{alice_note}/unarchive", token=tokens["bob"])["status"] == 403


def test_archive_twice_still_204(api, tokens, alice_note):
    assert api("POST", f"/notes/{alice_note}/archive", token=tokens["alice"])["status"] == 204
    assert api("POST", f"/notes/{alice_note}/archive", token=tokens["alice"])["status"] == 204
    assert api("POST", f"/notes/{alice_note}/unarchive", token=tokens["alice"])["status"] == 204
    assert api("POST", f"/notes/{alice_note}/unarchive", token=tokens["alice"])["status"] == 204


def test_list_hides_archived_for_owner_and_shared(api, tokens, alice_note):
    api("POST", f"/notes/{alice_note}/share", {"user": "bob"}, tokens["alice"])
    assert any(item["id"] == alice_note for item in api("GET", "/notes", token=tokens["alice"])["json"])
    assert any(item["id"] == alice_note for item in api("GET", "/notes", token=tokens["bob"])["json"])
    api("POST", f"/notes/{alice_note}/archive", token=tokens["alice"])
    mine = api("GET", "/notes", token=tokens["alice"])
    assert mine["status"] == 200
    assert all(item["id"] != alice_note for item in mine["json"])
    theirs = api("GET", "/notes", token=tokens["bob"])
    assert theirs["status"] == 200
    assert all(item["id"] != alice_note for item in theirs["json"])
    api("POST", f"/notes/{alice_note}/unarchive", token=tokens["alice"])
    assert any(item["id"] == alice_note for item in api("GET", "/notes", token=tokens["alice"])["json"])


def test_archived_list_shows_only_own_archived(api, tokens, alice_note):
    bob_note = api("POST", "/notes", {"title": "bob note", "body": "x"}, tokens["bob"])["json"]["id"]
    api("POST", f"/notes/{alice_note}/share", {"user": "bob"}, tokens["alice"])
    api("POST", f"/notes/{alice_note}/archive", token=tokens["alice"])
    api("POST", f"/notes/{bob_note}/archive", token=tokens["bob"])
    res = api("GET", "/notes?archived=1", token=tokens["bob"])
    assert res["status"] == 200
    assert [item["id"] for item in res["json"]] == [bob_note]
    res = api("GET", "/notes?archived=1", token=tokens["alice"])
    assert res["status"] == 200
    assert [item["id"] for item in res["json"]] == [alice_note]


def test_archived_note_detail_still_readable(api, tokens, alice_note):
    api("POST", f"/notes/{alice_note}/share", {"user": "bob"}, tokens["alice"])
    api("POST", f"/notes/{alice_note}/archive", token=tokens["alice"])
    mine = api("GET", f"/notes/{alice_note}", token=tokens["alice"])
    assert mine["status"] == 200
    assert mine["json"] == {
        "id": alice_note,
        "title": "shopping",
        "body": "milk and eggs",
        "owner": "alice",
    }
    theirs = api("GET", f"/notes/{alice_note}", token=tokens["bob"])
    assert theirs["status"] == 200
    assert theirs["json"]["owner"] == "alice"
