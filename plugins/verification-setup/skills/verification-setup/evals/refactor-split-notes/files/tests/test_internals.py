import pytest

from notes_app import notes
from notes_app.db import connect
from notes_app.seed import seed


@pytest.fixture()
def stored():
    conn = connect()
    seed(conn)
    users = {
        row["name"]: row["id"]
        for row in conn.execute("SELECT id, name FROM users").fetchall()
    }
    cur = conn.execute(
        "INSERT INTO notes (owner_id, title, body) VALUES (?, ?, ?)",
        (users["alice"], "shopping", "milk and eggs"),
    )
    note_id = cur.lastrowid
    conn.execute(
        "INSERT INTO shares (note_id, user_id) VALUES (?, ?)",
        (note_id, users["bob"]),
    )
    conn.commit()
    note = notes.get_note(conn, note_id)
    return conn, note, users


def test_can_read_owner_shared_stranger(stored):
    conn, note, users = stored
    assert notes.can_read(conn, note, users["alice"]) is True
    assert notes.can_read(conn, note, users["bob"]) is True
    assert notes.can_read(conn, note, users["carol"]) is False


def test_is_owner(stored):
    _, note, users = stored
    assert notes.is_owner(note, users["alice"]) is True
    assert notes.is_owner(note, users["bob"]) is False


def test_note_json_shapes_row():
    row = {"id": 7, "title": "shopping", "body": "milk and eggs"}
    assert notes._note_json(row, "alice") == {
        "id": 7,
        "title": "shopping",
        "body": "milk and eggs",
        "owner": "alice",
    }


def test_list_query_filters_by_owner_or_share():
    assert "WHERE n.owner_id = ? OR s.user_id = ?" in notes._list_query()


def test_summarize_through_notes():
    body = "x" * 30 + " " + "y" * 30
    assert notes.summarize(body) == "x" * 30 + "…"
