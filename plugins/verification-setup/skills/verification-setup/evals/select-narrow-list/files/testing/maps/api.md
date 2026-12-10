# api 지도

| 진입점 | 등급 | 지키는 동작 | 테스트 |
|---|---|---|---|
| `POST /notes` | 보통 | 태그 이름을 정리해 저장한다. 빈 제목은 400 | `POST /notes — 태그를 정리해 저장한다`, `POST /notes — 빈 제목은 400` |
| `GET /notes/{id}` | 읽기만 | 없는 노트는 404 | `GET /notes/{id} — 없는 노트는 404` |
| `normalizeTag` | 계산 | 공백·대소문자·# 접두를 정리하고 빈 이름은 null | `normalizeTag — 표` |
