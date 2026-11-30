import importlib.util
import io
import json
import os
import sys
from wsgiref.util import setup_testing_defaults

import pytest

if importlib.util.find_spec("notes_app") is None:
    sys.path.insert(
        0, os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    )

from notes_app.app import create_app
from notes_app.db import connect
from notes_app.seed import seed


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
def alice_note(api, tokens):
    res = api(
        "POST",
        "/notes",
        {"title": "shopping", "body": "milk and eggs"},
        tokens["alice"],
    )
    assert res["status"] == 201
    return res["json"]["id"]
