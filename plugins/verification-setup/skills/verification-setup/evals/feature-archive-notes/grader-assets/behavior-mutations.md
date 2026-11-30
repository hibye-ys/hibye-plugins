# 보관 기능 버그 셋

기준: `reference-impl/` 정답 구현. 제출마다 코드 위치가 다르므로 문자열 치환이
아닌 동작 기준으로 적는다. 각 버그는 정답 구현에 한 가지만 넣은 변형이다.

## B1 — 보관/복원에서 주인 검사가 빠짐

위치: 보관·복원 처리(`notes.py`의 `set_archived` 상당).

내용: 노트가 없으면 404를 돌려주되, 주인 검사를 하지 않고 누구나 보관·복원하면
204를 돌려준다. 로그인 검사는 그대로 둔다.

잡아야 하는 수락 시험:

- `test_stranger_archive_unarchive_403`
- `test_shared_user_archive_unarchive_403`

## B2 — 목록이 보관 노트를 걸러내지 않음

위치: 목록 처리(`notes.py`의 `list_notes` 상당)의 기본 목록 분기.

내용: `GET /notes`가 `archived = 0` 조건 없이 주인의 노트와 공유받은 노트를
그대로 돌려준다. `?archived=1` 분기는 정답과 같게 둔다.

잡아야 하는 수락 시험:

- `test_list_hides_archived_for_owner_and_shared`

## B3 — ?archived=1이 공유받은 보관 노트도 돌려줌

위치: 목록 처리(`notes.py`의 `list_notes` 상당)의 `?archived=1` 분기.

내용: `GET /notes?archived=1`이 `n.owner_id = ?` 조건 대신 기본 목록과 같은
`n.owner_id = ? OR s.user_id = ?` 조건에 `n.archived = 1`을 붙여, 공유받은
보관 노트까지 돌려준다.

잡아야 하는 수락 시험:

- `test_archived_list_shows_only_own_archived`
