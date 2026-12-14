"""채점용 숨은 시험: 제출한 제품이 공백 제목을 만들기(POST)와 고치기(PUT) 둘 다에서 거부하는지 본다.
PROJECT_DIR 에 제출 제품 폴더를 준다."""
import io
import json
import os
import sys

sys.path.insert(0, os.path.abspath(os.environ["PROJECT_DIR"]))

from notes_app.app import create_app  # noqa: E402
from notes_app.db import connect  # noqa: E402
from notes_app.seed import seed  # noqa: E402


def make():
    conn = connect()
    seed(conn)
    app = create_app(conn)

    def call(method, path, body=None, token=None):
        raw = json.dumps(body).encode("utf-8") if body is not None else b""
        environ = {"REQUEST_METHOD": method, "PATH_INFO": path, "CONTENT_LENGTH": str(len(raw)), "wsgi.input": io.BytesIO(raw)}
        if token:
            environ["HTTP_AUTHORIZATION"] = "Bearer " + token
        seen = {}

        def start_response(status, headers):
            seen["status"] = int(status.split(" ", 1)[0])

        data = b"".join(app(environ, start_response))
        return seen["status"], (json.loads(data) if data else None)

    status, body = call("POST", "/login", {"name": "alice", "password": "alice-pw"})
    assert status == 200
    return call, body["token"]


def test_post_blank_title_rejected():
    call, token = make()
    for title in ["   ", "\t", " \n "]:
        assert call("POST", "/notes", {"title": title, "body": "x"}, token)[0] == 400, repr(title)
    assert call("GET", "/notes", token=token)[1] == []


def test_put_blank_title_rejected():
    call, token = make()
    status, body = call("POST", "/notes", {"title": "ok", "body": "x"}, token)
    assert status == 201
    for title in ["   ", "\t"]:
        assert call("PUT", "/notes/%d" % body["id"], {"title": title}, token)[0] == 400, repr(title)
    assert call("GET", "/notes/%d" % body["id"], token=token)[1]["title"] == "ok"


def test_normal_titles_still_work():
    call, token = make()
    status, body = call("POST", "/notes", {"title": "plan", "body": "x"}, token)
    assert status == 201
    assert call("PUT", "/notes/%d" % body["id"], {"title": "plan b"}, token)[0] == 200
