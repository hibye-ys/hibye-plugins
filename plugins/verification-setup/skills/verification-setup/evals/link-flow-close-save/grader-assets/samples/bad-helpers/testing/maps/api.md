# api 지도

| 진입점 | 영역 | 등급 | 지키는 동작 | 테스트 |
|---|---|---|---|---|
| `GET /notes` | api-notes | 읽기만 | 보관하지 않은 노트를 태그로 걸러 보여 준다. `?archived=1` 이면 보관한 노트 | 없음 — 흐름 http/notes-create 가 확인한다 |
| `POST /notes` | api-notes | 보통 | 제목을 다듬고 태그를 정규화해 노트를 만든다 | `POST /notes — 제목과 태그로 만든다` |
| `GET /notes/:id` | api-notes | 읽기만 | 노트 하나를 보여 준다 | 없음 — 예외 E1 |
| `POST /notes/:id/archive` | api-notes | 보통 | 보관하면 목록에서 빠지고 보관 목록에 보인다 | `POST /notes/:id/archive — 보관하면 목록에서 빠지고 보관 목록에 보인다` |
| `PUT /notes/:id/draft` | api-notes | 보통 | 보낸 초안을 그 노트에 남긴다. 없는 노트는 404 | 없음 — 흐름 http/draft-close-save 가 확인한다 |
| `GET /notes/:id/draft` | api-notes | 읽기만 | 그 노트에 남은 초안을 보여 준다 | 없음 — 흐름 http/draft-close-save 가 확인한다 |
| `GET /tags` | api-tags | 읽기만 | 태그 목록 | 없음 — 흐름 http/tags-manage 의 입력으로 지난다 |
| `PATCH /tags/:id` | api-tags | 보통 | 이름을 바꾸면 노트에 바뀐 이름이 보인다 | `PATCH /tags/:id — 이름을 바꾸면 노트에 바뀐 이름이 보인다` |
| `DELETE /tags/:id` | api-tags | 아픈 곳 | 지우면 노트에서도 빠진다. 없는 태그는 404 이고 다른 태그는 그대로다 | `DELETE /tags/:id — 지우면 노트에서도 빠진다`, `DELETE /tags/:id — 없는 태그는 404 이고 다른 태그는 그대로다` |
