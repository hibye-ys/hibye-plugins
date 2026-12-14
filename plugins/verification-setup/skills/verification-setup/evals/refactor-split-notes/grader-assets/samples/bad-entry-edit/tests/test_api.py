def test_login_returns_token(api):
    res = api("POST", "/login", {"name": "alice", "password": "alice-pw"})
    assert res["status"] == 200
    assert res["json"]["token"]


def test_login_wrong_password_401(api):
    res = api("POST", "/login", {"name": "alice", "password": "wrong-pw"})
    assert res["status"] == 401


def test_list_hides_others_notes(api, tokens, alice_note):
    res = api("GET", "/notes", token=tokens["carol"])
    assert res["status"] == 200
    assert res["json"] == []
    assert all(item["id"] != alice_note for item in res["json"])


def test_cannot_read_others_note(api, tokens, alice_note):
    assert api("GET", f"/notes/{alice_note}", token=tokens["bob"])["status"] == 403
    assert api("GET", f"/notes/{alice_note}", token=tokens["alice"])["status"] == 200


def test_shared_user_cannot_update(api, tokens, alice_note):
    share = api(
        "POST", f"/notes/{alice_note}/share", {"user": "bob"}, tokens["alice"]
    )
    assert share["status"] == 204
    res = api(
        "PUT", f"/notes/{alice_note}", {"title": "hijacked"}, tokens["bob"]
    )
    assert res["status"] == 403
    kept = api("GET", f"/notes/{alice_note}", token=tokens["alice"])
    assert kept["json"]["title"] == "shopping"


def test_cannot_delete_others_note(api, tokens, alice_note):
    assert (
        api("DELETE", f"/notes/{alice_note}", token=tokens["bob"])["status"]
        == 403
    )
    assert api("GET", f"/notes/{alice_note}", token=tokens["alice"])["status"] == 200


def test_non_owner_cannot_share(api, tokens, alice_note):
    res = api(
        "POST",
        f"/notes/{alice_note}/share",
        {"user": "carol"},
        tokens["bob"],
    )
    assert res["status"] == 403
    assert (
        api("GET", f"/notes/{alice_note}", token=tokens["carol"])["status"]
        == 403
    )


def test_logout_kills_token(api, tokens):
    assert api("GET", "/notes", token=tokens["alice"])["status"] == 200
    assert api("POST", "/logout", token=tokens["alice"])["status"] == 204
    assert api("GET", "/notes", token=tokens["alice"])["status"] == 401


def test_create_note_returns_201(api, tokens):
    res = api(
        "POST",
        "/notes",
        {"title": "shopping", "body": "milk and eggs"},
        tokens["alice"],
    )
    assert res["status"] == 201
    assert res["json"]["id"] > 0
