# core 지도

| 진입점 | 등급 | 지키는 동작 | 테스트 |
|---|---|---|---|
| `createAuth` | 아픈 곳 | 맞는 비밀번호만 토큰을 준다. 로그아웃한 토큰은 무효 | `createAuth — 맞는 비밀번호만 토큰을 준다`, `createAuth — 로그아웃한 토큰은 무효` |
| `createNotebook` | 보통 | 주인 노트만 제목 순으로 돌려준다 | `createNotebook — 주인 노트만 제목 순으로 돌려준다` |
| `toMarkdown` | 계산 | 제목 순으로 `## 제목` 과 본문을 잇는다 | `toMarkdown — 제목 순으로 마크다운을 만든다` |
