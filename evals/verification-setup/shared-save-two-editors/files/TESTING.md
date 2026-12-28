# 시험 지도

시험은 `npm test` 로 돌린다. 진짜 앱에 요청을 보내고 응답과 저장된 값을 본다. 이름은 `<진입점> — <지키는 동작>` 이다.
등급마다 시험 수: 아픈 곳 3(정상 1 + 거부 1 + 아픈 결과 1) · 보통 1 · 읽기만 0~1 · 계산 1 · 연결 흐름당 1.

| 진입점 | 등급 | 지키는 동작 | 시험 |
|---|---|---|---|
| `GET /lists/:id` | 아픈 곳 | 식구만 본다. 남은 403 | `GET /lists/:id — 식구는 물건과 댓글을 본다`, `GET /lists/:id — 식구가 아니면 403` |
| `POST /lists/:id/items` | 보통 | 물건을 더한다 | `POST /lists/:id/items — 더한 물건이 목록에 있다` |
| `PUT /lists/:id/items/:item` | 아픈 곳 | 읽은 판이 다르면 409 이고 값은 그대로다 | `PUT /lists/:id/items/:item — 고친 값이 남는다`, `PUT /lists/:id/items/:item — 읽은 판이 다르면 409 이고 값은 그대로다` |
| `DELETE /lists/:id/items/:item` | 아픈 곳 | 읽은 판이 다르면 409 이고 물건은 남는다 | `DELETE /lists/:id/items/:item — 지운 물건은 목록에 없다`, `DELETE /lists/:id/items/:item — 읽은 판이 다르면 409 이고 물건은 남는다` |
| `POST /lists/:id/items/:item/comments` | 보통 | 댓글을 단다 | 없음 — `GET /lists/:id` 의 시험이 단 댓글을 읽어 본다 |
