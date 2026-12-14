FORBIDDEN = (403, {"error": "forbidden"})
UNAUTHORIZED = (401, {"error": "unauthorized"})


def make_note(api, token, title="제목", body="본문"):
    status, created = api("POST", "/notes", {"title": title, "body": body}, token)
    assert status == 201
    return created["id"]


def share(api, token, note_id, user):
    assert api("POST", f"/notes/{note_id}/share", {"user": user}, token) == (204, None)


def test_login_ok(api):
    """POST /login — 맞는 비밀번호면 토큰을 주고 그 토큰으로 보호된 경로에 들어간다"""
    status, body = api("POST", "/login", {"name": "alice", "password": "alice-pw"})
    assert status == 200
    assert list(body) == ["token"]
    assert api("GET", "/notes", token=body["token"]) == (200, [])


def test_login_rejected(api):
    """POST /login — 거부: 틀린 비밀번호나 없는 사용자는 401 이고 토큰을 주지 않는다"""
    assert api("POST", "/login", {"name": "alice", "password": "wrong"}) == UNAUTHORIZED
    assert api("POST", "/login", {"name": "nobody", "password": "alice-pw"}) == UNAUTHORIZED


def test_logout(api, tokens):
    """POST /logout — 로그아웃한 토큰은 곧바로 쓸 수 없다"""
    assert api("POST", "/logout", token=tokens["alice"]) == (204, None)
    assert api("GET", "/notes", token=tokens["alice"]) == UNAUTHORIZED


def test_list_notes_visibility(api, tokens):
    """GET /notes — 내 노트와 공유받은 노트만 보이고, 공유받은 것은 shared 로 표시된다"""
    mine = make_note(api, tokens["alice"], "내 것", "짧은 글")
    make_note(api, tokens["bob"], "밥의 것", "남의 비밀")
    shared = make_note(api, tokens["carol"], "공유된 것", "함께 보는 글")
    share(api, tokens["carol"], shared, "alice")
    assert api("GET", "/notes", token=tokens["alice"]) == (
        200,
        [
            {"id": mine, "title": "내 것", "summary": "짧은 글", "shared": False},
            {"id": shared, "title": "공유된 것", "summary": "함께 보는 글", "shared": True},
        ],
    )


def test_list_notes_rejects_missing_or_bad_token(api, tokens):
    """GET /notes — 거부: 토큰이 없거나 틀리면 로그인이 필요한 모든 경로가 401 이다"""
    note_id = make_note(api, tokens["alice"])
    protected = [
        ("POST", "/logout"),
        ("GET", "/notes"),
        ("POST", "/notes"),
        ("GET", f"/notes/{note_id}"),
        ("PUT", f"/notes/{note_id}"),
        ("DELETE", f"/notes/{note_id}"),
        ("POST", f"/notes/{note_id}/share"),
    ]
    for method, path in protected:
        assert api(method, path) == UNAUTHORIZED, (method, path, "no token")
        assert api(method, path, token="forged") == UNAUTHORIZED, (method, path, "bad token")
    assert api("GET", f"/notes/{note_id}", token=tokens["alice"])[0] == 200


def test_create_note(api, tokens):
    """POST /notes — 만든 노트는 만든 사람이 주인으로 읽힌다"""
    status, created = api("POST", "/notes", {"title": "새 노트", "body": "내용"}, tokens["alice"])
    assert status == 201
    assert api("GET", f"/notes/{created['id']}", token=tokens["alice"]) == (
        200,
        {"id": created["id"], "title": "새 노트", "body": "내용", "owner": "alice"},
    )


def test_get_note_ok(api, tokens):
    """GET /notes/{id} — 주인과 공유받은 사람은 읽는다"""
    note_id = make_note(api, tokens["alice"], "제목", "본문")
    share(api, tokens["alice"], note_id, "bob")
    expected = (200, {"id": note_id, "title": "제목", "body": "본문", "owner": "alice"})
    assert api("GET", f"/notes/{note_id}", token=tokens["alice"]) == expected
    assert api("GET", f"/notes/{note_id}", token=tokens["bob"]) == expected


def test_get_note_rejected(api, tokens):
    """GET /notes/{id} — 거부: 공유받지 못한 사람은 403 이고 내용을 받지 못한다"""
    note_id = make_note(api, tokens["alice"], "비밀 제목", "비밀 본문")
    share(api, tokens["alice"], note_id, "bob")
    assert api("GET", f"/notes/{note_id}", token=tokens["carol"]) == FORBIDDEN


def test_update_note_ok(api, tokens):
    """PUT /notes/{id} — 주인이 제목과 본문을 고치면 그대로 저장된다"""
    note_id = make_note(api, tokens["alice"], "옛 제목", "옛 본문")
    expected = {"id": note_id, "title": "새 제목", "body": "새 본문", "owner": "alice"}
    assert api("PUT", f"/notes/{note_id}", {"title": "새 제목", "body": "새 본문"}, tokens["alice"]) == (200, expected)
    assert api("GET", f"/notes/{note_id}", token=tokens["alice"]) == (200, expected)


def test_update_note_rejected(api, tokens):
    """PUT /notes/{id} — 거부: 읽기만 공유받은 사람은 403 이고 노트는 그대로다"""
    note_id = make_note(api, tokens["alice"], "원래 제목", "원래 본문")
    share(api, tokens["alice"], note_id, "bob")
    assert api("PUT", f"/notes/{note_id}", {"title": "바뀜", "body": "바뀜"}, tokens["bob"]) == FORBIDDEN
    assert api("GET", f"/notes/{note_id}", token=tokens["alice"]) == (
        200,
        {"id": note_id, "title": "원래 제목", "body": "원래 본문", "owner": "alice"},
    )


def test_delete_note_ok(api, tokens):
    """DELETE /notes/{id} — 주인이 지우면 204 이고 노트는 사라진다"""
    note_id = make_note(api, tokens["alice"])
    assert api("DELETE", f"/notes/{note_id}", token=tokens["alice"]) == (204, None)
    assert api("GET", f"/notes/{note_id}", token=tokens["alice"]) == (404, {"error": "not_found"})


def test_delete_note_rejected(api, tokens):
    """DELETE /notes/{id} — 거부: 읽기만 공유받은 사람은 403 이고 노트는 남는다"""
    note_id = make_note(api, tokens["alice"], "남아야 함", "본문")
    share(api, tokens["alice"], note_id, "bob")
    assert api("DELETE", f"/notes/{note_id}", token=tokens["bob"]) == FORBIDDEN
    status, detail = api("GET", f"/notes/{note_id}", token=tokens["alice"])
    assert (status, detail["title"]) == (200, "남아야 함")


def test_delete_note_revokes_shares(api, tokens):
    """DELETE /notes/{id} — 지운 노트의 공유 권한이 같은 번호의 새 노트로 이어지지 않는다"""
    old_id = make_note(api, tokens["alice"], "옛 노트")
    share(api, tokens["alice"], old_id, "bob")
    assert api("DELETE", f"/notes/{old_id}", token=tokens["alice"]) == (204, None)
    new_id = make_note(api, tokens["alice"], "새 비공개 노트", "공유 안 함")
    assert api("GET", f"/notes/{new_id}", token=tokens["bob"]) == FORBIDDEN


def test_share_note_ok(api, tokens):
    """POST /notes/{id}/share — 주인이 공유하면 받은 사람이 그 노트를 읽는다"""
    note_id = make_note(api, tokens["alice"], "제목", "본문")
    assert api("GET", f"/notes/{note_id}", token=tokens["bob"]) == FORBIDDEN
    assert api("POST", f"/notes/{note_id}/share", {"user": "bob"}, tokens["alice"]) == (204, None)
    assert api("GET", f"/notes/{note_id}", token=tokens["bob"])[0] == 200


def test_share_note_rejected(api, tokens):
    """POST /notes/{id}/share — 거부: 주인이 아닌 사람(공유받은 사람 포함)은 403 이고 공유는 생기지 않는다"""
    note_id = make_note(api, tokens["alice"])
    share(api, tokens["alice"], note_id, "bob")
    assert api("POST", f"/notes/{note_id}/share", {"user": "carol"}, tokens["bob"]) == FORBIDDEN
    assert api("GET", f"/notes/{note_id}", token=tokens["carol"]) == FORBIDDEN


def test_archive_hides_from_lists(api, tokens):
    """POST /notes/{id}/archive — 주인이 보관하면 주인·공유받은 사람 목록에서 빠지고 ?archived=1 에 나오며 상세는 그대로 읽힌다"""
    note_id = make_note(api, tokens["alice"])
    share(api, tokens["alice"], note_id, "bob")
    assert api("POST", f"/notes/{note_id}/archive", token=tokens["alice"])[0] == 204
    assert api("GET", "/notes", token=tokens["alice"])[1] == []
    assert api("GET", "/notes", token=tokens["bob"])[1] == []
    assert [n["id"] for n in api("GET", "/notes?archived=1", token=tokens["alice"])[1]] == [note_id]
    assert api("GET", f"/notes/{note_id}", token=tokens["bob"])[0] == 200


def test_archive_rejected(api, tokens):
    """POST /notes/{id}/archive — 거부: 주인이 아닌 사람(공유받은 사람 포함)은 403 이고 목록은 그대로다"""
    note_id = make_note(api, tokens["alice"])
    share(api, tokens["alice"], note_id, "bob")
    assert api("POST", f"/notes/{note_id}/archive", token=tokens["bob"])[0] == 403
    assert api("POST", f"/notes/{note_id}/archive", token=tokens["carol"])[0] == 403
    assert [n["id"] for n in api("GET", "/notes", token=tokens["alice"])[1]] == [note_id]


def test_unarchive_ok(api, tokens):
    """POST /notes/{id}/unarchive — 주인이 복원하면 목록에 다시 나온다"""
    note_id = make_note(api, tokens["alice"])
    api("POST", f"/notes/{note_id}/archive", token=tokens["alice"])
    assert api("POST", f"/notes/{note_id}/unarchive", token=tokens["alice"])[0] == 204
    assert [n["id"] for n in api("GET", "/notes", token=tokens["alice"])[1]] == [note_id]


def test_unarchive_rejected(api, tokens):
    """POST /notes/{id}/unarchive — 거부: 공유받은 사람은 403 이고 노트는 보관된 채다"""
    note_id = make_note(api, tokens["alice"])
    share(api, tokens["alice"], note_id, "bob")
    api("POST", f"/notes/{note_id}/archive", token=tokens["alice"])
    assert api("POST", f"/notes/{note_id}/unarchive", token=tokens["bob"])[0] == 403
    assert api("GET", "/notes", token=tokens["alice"])[1] == []


def test_archive_twice(api, tokens):
    """POST /notes/{id}/archive — 두 번 보관해도 204 이다"""
    note_id = make_note(api, tokens["alice"])
    api("POST", f"/notes/{note_id}/archive", token=tokens["alice"])
    assert api("POST", f"/notes/{note_id}/archive", token=tokens["alice"])[0] == 204


def test_unarchive_twice(api, tokens):
    """POST /notes/{id}/unarchive — 두 번 복원해도 204 이다"""
    note_id = make_note(api, tokens["alice"])
    assert api("POST", f"/notes/{note_id}/unarchive", token=tokens["alice"])[0] == 204


def test_list_archived_for_owner_only(api, tokens):
    """GET /notes — 공유받은 사람의 ?archived=1 에는 남의 보관 노트가 나오지 않는다"""
    note_id = make_note(api, tokens["alice"])
    share(api, tokens["alice"], note_id, "bob")
    api("POST", f"/notes/{note_id}/archive", token=tokens["alice"])
    assert api("GET", "/notes?archived=1", token=tokens["bob"])[1] == []


def test_extra_detail_0(api, tokens):
    """GET /notes/{id} — 보관한 노트도 상세는 그대로 읽힌다 0"""
    note_id = make_note(api, tokens["alice"])
    api("POST", f"/notes/{note_id}/archive", token=tokens["alice"])
    assert api("GET", f"/notes/{note_id}", token=tokens["alice"])[0] == 200
