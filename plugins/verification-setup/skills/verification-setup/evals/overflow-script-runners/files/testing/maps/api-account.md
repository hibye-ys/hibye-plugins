# api-account 지도 — packages/api/src/account/

| 진입점 | 등급 | 지키는 동작 | 테스트 |
|---|---|---|---|
| `POST /login` | 아픈 곳 | 맞는 비밀번호만 토큰을 준다 | `POST /login — 틀린 비밀번호는 401`, 흐름 `login` |
| `PUT /settings` | 보통 | 로그인한 사람의 설정을 바꾼다 | 흐름 `settings` |
