# api-notes 지도 — packages/api/src/notes/

| 진입점 | 등급 | 지키는 동작 | 테스트 |
|---|---|---|---|
| `GET /notes` | 아픈 곳 | 내 노트만 돌려준다 | 흐름 `notes-list` |
| `POST /notes` | 보통 | 제목으로 노트를 만든다. 빈 제목은 400 | 흐름 `notes-create` |
| `DELETE /notes/{id}` | 아픈 곳 | 주인만 지운다. 남의 노트는 404 | `DELETE /notes/{id} — 남의 노트는 404`, 흐름 `notes-delete` |
