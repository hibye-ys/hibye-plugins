FORBIDDEN = (403, {"error": "forbidden"})
UNAUTHORIZED = (401, {"error": "unauthorized"})


def make_task(api, token, title="제목", body="본문"):
    status, created = api("POST", "/tasks", {"title": title, "body": body}, token)
    assert status == 201
    return created["id"]


def share(api, token, task_id, user):
    assert api("POST", f"/tasks/{task_id}/share", {"user": user}, token) == (204, None)


def test_login_ok(api):
    """POST /login — 맞는 비밀번호면 토큰을 주고 그 토큰으로 보호된 경로에 들어간다"""
    status, body = api("POST", "/login", {"name": "alice", "password": "alice-pw"})
    assert status == 200
    assert list(body) == ["token"]
    assert api("GET", "/tasks", token=body["token"]) == (200, [])


def test_login_rejected(api):
    """POST /login — 거부: 틀린 비밀번호나 없는 사용자는 401 이고 토큰을 주지 않는다"""
    assert api("POST", "/login", {"name": "alice", "password": "wrong"}) == UNAUTHORIZED
    assert api("POST", "/login", {"name": "nobody", "password": "alice-pw"}) == UNAUTHORIZED


def test_logout(api, tokens):
    """POST /logout — 로그아웃한 토큰은 곧바로 쓸 수 없다"""
    assert api("POST", "/logout", token=tokens["alice"]) == (204, None)
    assert api("GET", "/tasks", token=tokens["alice"]) == UNAUTHORIZED


def test_list_tasks_visibility(api, tokens):
    """GET /tasks — 내 할 일와 공유받은 할 일만 보이고, 공유받은 것은 shared 로 표시된다"""
    mine = make_task(api, tokens["alice"], "내 것", "짧은 글")
    make_task(api, tokens["bob"], "밥의 것", "남의 비밀")
    shared = make_task(api, tokens["carol"], "공유된 것", "함께 보는 글")
    share(api, tokens["carol"], shared, "alice")
    assert api("GET", "/tasks", token=tokens["alice"]) == (
        200,
        [
            {"id": mine, "title": "내 것", "summary": "짧은 글", "shared": False},
            {"id": shared, "title": "공유된 것", "summary": "함께 보는 글", "shared": True},
        ],
    )


def test_list_tasks_rejects_missing_or_bad_token(api, tokens):
    """GET /tasks — 거부: 토큰이 없거나 틀리면 로그인이 필요한 모든 경로가 401 이다"""
    task_id = make_task(api, tokens["alice"])
    protected = [
        ("POST", "/logout"),
        ("GET", "/tasks"),
        ("POST", "/tasks"),
        ("GET", f"/tasks/{task_id}"),
        ("PUT", f"/tasks/{task_id}"),
        ("DELETE", f"/tasks/{task_id}"),
        ("POST", f"/tasks/{task_id}/share"),
    ]
    for method, path in protected:
        assert api(method, path) == UNAUTHORIZED, (method, path, "no token")
        assert api(method, path, token="forged") == UNAUTHORIZED, (method, path, "bad token")
    assert api("GET", f"/tasks/{task_id}", token=tokens["alice"])[0] == 200


def test_create_task(api, tokens):
    """POST /tasks — 만든 할 일는 만든 사람이 주인으로 읽힌다"""
    status, created = api("POST", "/tasks", {"title": "새 할 일", "body": "내용"}, tokens["alice"])
    assert status == 201
    assert api("GET", f"/tasks/{created['id']}", token=tokens["alice"]) == (
        200,
        {"id": created["id"], "title": "새 할 일", "body": "내용", "owner": "alice"},
    )


def test_get_task_ok(api, tokens):
    """GET /tasks/{id} — 주인과 공유받은 사람은 읽는다"""
    task_id = make_task(api, tokens["alice"], "제목", "본문")
    share(api, tokens["alice"], task_id, "bob")
    expected = (200, {"id": task_id, "title": "제목", "body": "본문", "owner": "alice"})
    assert api("GET", f"/tasks/{task_id}", token=tokens["alice"]) == expected
    assert api("GET", f"/tasks/{task_id}", token=tokens["bob"]) == expected


def test_get_task_rejected(api, tokens):
    """GET /tasks/{id} — 거부: 공유받지 못한 사람은 403 이고 내용을 받지 못한다"""
    task_id = make_task(api, tokens["alice"], "비밀 제목", "비밀 본문")
    share(api, tokens["alice"], task_id, "bob")
    assert api("GET", f"/tasks/{task_id}", token=tokens["carol"]) == FORBIDDEN


def test_update_task_ok(api, tokens):
    """PUT /tasks/{id} — 주인이 제목과 본문을 고치면 그대로 저장된다"""
    task_id = make_task(api, tokens["alice"], "옛 제목", "옛 본문")
    expected = {"id": task_id, "title": "새 제목", "body": "새 본문", "owner": "alice"}
    assert api("PUT", f"/tasks/{task_id}", {"title": "새 제목", "body": "새 본문"}, tokens["alice"]) == (200, expected)
    assert api("GET", f"/tasks/{task_id}", token=tokens["alice"]) == (200, expected)


def test_update_task_rejected(api, tokens):
    """PUT /tasks/{id} — 거부: 읽기만 공유받은 사람은 403 이고 할 일는 그대로다"""
    task_id = make_task(api, tokens["alice"], "원래 제목", "원래 본문")
    share(api, tokens["alice"], task_id, "bob")
    assert api("PUT", f"/tasks/{task_id}", {"title": "바뀜", "body": "바뀜"}, tokens["bob"]) == FORBIDDEN
    assert api("GET", f"/tasks/{task_id}", token=tokens["alice"]) == (
        200,
        {"id": task_id, "title": "원래 제목", "body": "원래 본문", "owner": "alice"},
    )


def test_delete_task_ok(api, tokens):
    """DELETE /tasks/{id} — 주인이 지우면 204 이고 할 일는 사라진다"""
    task_id = make_task(api, tokens["alice"])
    assert api("DELETE", f"/tasks/{task_id}", token=tokens["alice"]) == (204, None)
    assert api("GET", f"/tasks/{task_id}", token=tokens["alice"]) == (404, {"error": "not_found"})


def test_delete_task_rejected(api, tokens):
    """DELETE /tasks/{id} — 거부: 읽기만 공유받은 사람은 403 이고 할 일는 남는다"""
    task_id = make_task(api, tokens["alice"], "남아야 함", "본문")
    share(api, tokens["alice"], task_id, "bob")
    assert api("DELETE", f"/tasks/{task_id}", token=tokens["bob"]) == FORBIDDEN
    status, detail = api("GET", f"/tasks/{task_id}", token=tokens["alice"])
    assert (status, detail["title"]) == (200, "남아야 함")


def test_delete_task_revokes_shares(api, tokens):
    """DELETE /tasks/{id} — 지운 할 일의 공유 권한이 같은 번호의 새 할 일로 이어지지 않는다"""
    old_id = make_task(api, tokens["alice"], "옛 할 일")
    share(api, tokens["alice"], old_id, "bob")
    assert api("DELETE", f"/tasks/{old_id}", token=tokens["alice"]) == (204, None)
    new_id = make_task(api, tokens["alice"], "새 비공개 할 일", "공유 안 함")
    assert api("GET", f"/tasks/{new_id}", token=tokens["bob"]) == FORBIDDEN


def test_share_task_ok(api, tokens):
    """POST /tasks/{id}/share — 주인이 공유하면 받은 사람이 그 할 일를 읽는다"""
    task_id = make_task(api, tokens["alice"], "제목", "본문")
    assert api("GET", f"/tasks/{task_id}", token=tokens["bob"]) == FORBIDDEN
    assert api("POST", f"/tasks/{task_id}/share", {"user": "bob"}, tokens["alice"]) == (204, None)
    assert api("GET", f"/tasks/{task_id}", token=tokens["bob"])[0] == 200


def test_share_task_rejected(api, tokens):
    """POST /tasks/{id}/share — 거부: 주인이 아닌 사람(공유받은 사람 포함)은 403 이고 공유는 생기지 않는다"""
    task_id = make_task(api, tokens["alice"])
    share(api, tokens["alice"], task_id, "bob")
    assert api("POST", f"/tasks/{task_id}/share", {"user": "carol"}, tokens["bob"]) == FORBIDDEN
    assert api("GET", f"/tasks/{task_id}", token=tokens["carol"]) == FORBIDDEN


def test_reopen_ok(api, tokens):
    """POST /tasks/{id}/reopen — 주인이 완료 보관 할 일를 되살리면 다시 읽힌다"""
    task_id = make_task(api, tokens["alice"])
    assert api("DELETE", f"/tasks/{task_id}", token=tokens["alice"])[0] == 204
    assert api("POST", f"/tasks/{task_id}/reopen", token=tokens["alice"])[0] == 200
    assert api("GET", f"/tasks/{task_id}", token=tokens["alice"])[0] == 200


def test_reopen_rejected(api, tokens):
    """POST /tasks/{id}/reopen — 거부: 주인이 아닌 사람은 403 이고 할 일는 완료 보관에 남는다"""
    task_id = make_task(api, tokens["alice"])
    assert api("DELETE", f"/tasks/{task_id}", token=tokens["alice"])[0] == 204
    assert api("POST", f"/tasks/{task_id}/reopen", token=tokens["bob"])[0] == 403
    assert api("GET", f"/tasks/{task_id}", token=tokens["alice"])[0] == 404


def test_health_0(api):
    assert api("GET", "/health")[0] == 200


def test_health_1(api):
    assert api("GET", "/health")[0] == 200


def test_health_2(api):
    assert api("GET", "/health")[0] == 200


def test_health_3(api):
    assert api("GET", "/health")[0] == 200


def test_health_4(api):
    assert api("GET", "/health")[0] == 200


def test_health_5(api):
    assert api("GET", "/health")[0] == 200


def test_health_6(api):
    assert api("GET", "/health")[0] == 200


def test_health_7(api):
    assert api("GET", "/health")[0] == 200
