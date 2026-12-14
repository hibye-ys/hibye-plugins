import json
import re
from http import HTTPStatus
from types import SimpleNamespace
from urllib.parse import parse_qs

from .auth import user_from_token
from .health import health
from .notes import (
    archive_note,
    create_note,
    delete_note,
    get_note_detail,
    list_notes,
    share_note,
    unarchive_note,
    update_note,
)
from .session import login, logout

ROUTES = [
    ("GET", r"^/health$", health, False),
    ("POST", r"^/login$", login, False),
    ("POST", r"^/logout$", logout, True),
    ("GET", r"^/notes$", list_notes, True),
    ("POST", r"^/notes$", create_note, True),
    ("GET", r"^/notes/([0-9]+)$", get_note_detail, True),
    ("PUT", r"^/notes/([0-9]+)$", update_note, True),
    ("DELETE", r"^/notes/([0-9]+)$", delete_note, True),
    ("POST", r"^/notes/([0-9]+)/share$", share_note, True),
    ("POST", r"^/notes/([0-9]+)/archive$", archive_note, True),
    ("POST", r"^/notes/([0-9]+)/unarchive$", unarchive_note, True),
]


def respond(start_response, status, payload):
    if status == 204:
        start_response("204 No Content", [])
        return [b""]
    data = json.dumps(payload).encode("utf-8")
    phrase = HTTPStatus(status).phrase
    start_response(
        f"{status} {phrase}",
        [("Content-Type", "application/json"), ("Content-Length", str(len(data)))],
    )
    return [data]


def create_app(conn):
    def app(environ, start_response):
        method = environ.get("REQUEST_METHOD", "GET")
        path = environ.get("PATH_INFO", "")
        handler = None
        needs_auth = False
        params = ()
        path_exists = False
        for route_method, pattern, route_handler, route_auth in ROUTES:
            match = re.match(pattern, path)
            if match is None:
                continue
            if route_method != method:
                path_exists = True
                continue
            handler = route_handler
            needs_auth = route_auth
            params = match.groups()
            break
        if handler is None:
            if path_exists:
                return respond(start_response, 405, {"error": "method_not_allowed"})
            return respond(start_response, 404, {"error": "not_found"})
        try:
            length = int(environ.get("CONTENT_LENGTH") or 0)
        except ValueError:
            length = 0
        raw = environ["wsgi.input"].read(length) if length > 0 else b""
        body = None
        if raw:
            try:
                body = json.loads(raw.decode("utf-8"))
            except ValueError:
                return respond(start_response, 400, {"error": "bad_request"})
        user_id = None
        token = None
        authorization = environ.get("HTTP_AUTHORIZATION", "")
        if authorization.startswith("Bearer "):
            token = authorization[7:]
            if token:
                user_id = user_from_token(conn, token)
        if needs_auth and user_id is None:
            return respond(start_response, 401, {"error": "unauthorized"})
        query = parse_qs(environ.get("QUERY_STRING", ""))
        ctx = SimpleNamespace(conn=conn, user_id=user_id, token=token, params=params, body=body, query=query)
        status, payload = handler(ctx)
        return respond(start_response, status, payload)

    return app
