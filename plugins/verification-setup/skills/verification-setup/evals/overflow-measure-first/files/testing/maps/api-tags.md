# api-tags 지도 — packages/api/src/tags/

| 진입점 | 등급 | 지키는 동작 | 테스트 |
|---|---|---|---|
| `PUT /notes/{id}/tags` | 아픈 곳 | 주인만 태그를 바꾼다 | 흐름 `tags-edit` |
| `GET /tags` | 아픈 곳 | 내 노트의 태그만 모은다 | 흐름 `tags-browse` |
