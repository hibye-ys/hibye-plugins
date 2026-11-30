from wsgiref.simple_server import make_server

from .app import create_app
from .db import connect


def main():
    conn = connect("notes.db")
    app = create_app(conn)
    with make_server("", 8000, app) as server:
        server.serve_forever()


if __name__ == "__main__":
    main()
