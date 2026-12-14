import io
import json

import pytest

from notes_app.app import create_app
from notes_app.db import connect
from notes_app.seed import seed


@pytest.fixture
def api():
    """진짜 앱 + 빈 임시 DB(메모리) + 시드 사용자 alice·bob·carol. WSGI 로 직접 부른다."""
    conn = connect()
    seed(conn)
    app = create_app(conn)

    def call(method, path, body=None, token=None):
        raw = json.dumps(body).encode("utf-8") if body is not None else b""
        path, _, query = path.partition("?")
        environ = {
            "REQUEST_METHOD": method,
            "PATH_INFO": path,
            "QUERY_STRING": query,
            "CONTENT_LENGTH": str(len(raw)),
            "wsgi.input": io.BytesIO(raw),
        }
        if token is not None:
            environ["HTTP_AUTHORIZATION"] = f"Bearer {token}"
        seen = {}

        def start_response(status, headers):
            seen["status"] = int(status.split(" ", 1)[0])

        data = b"".join(app(environ, start_response))
        return seen["status"], (json.loads(data) if data else None)

    yield call
    conn.close()


@pytest.fixture
def tokens(api):
    """시드 사용자별 로그인 토큰(POST /login 으로 받는다)."""
    result = {}
    for name in ("alice", "bob", "carol"):
        status, body = api("POST", "/login", {"name": name, "password": f"{name}-pw"})
        assert status == 200
        result[name] = body["token"]
    return result
