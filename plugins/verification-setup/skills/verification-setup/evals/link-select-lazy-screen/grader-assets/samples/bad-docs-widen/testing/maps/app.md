# app 지도

| 진입점 | 영역 | 등급 | 지키는 동작 | 테스트 |
|---|---|---|---|---|
| `app openApp` | app-shell | 연결 | 앱을 열면 지난 세션을 되살리고, 화면을 이름으로 연다 | 없음 — 흐름 ui/* 가 모두 지난다 |
| `screen notes` | screen-notes | 연결 | 노트 제목 목록을 보인다. 태그를 주면 그 태그의 노트만 | 없음 — 흐름 ui/notes-browse 가 확인한다 |
| `screen tags` | screen-tags | 연결 | 태그 이름 목록을 보이고 이름을 바꾼다 | 없음 — 흐름 ui/tags-rename 이 확인하고 ui/tag-filter 가 지난다 |
