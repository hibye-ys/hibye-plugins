# 연결 테스트 지도

| 진입점 | 영역 | 등급 | 지키는 동작 | 테스트 |
|---|---|---|---|---|
| `흐름 http/notes-create` | links | 연결 | 태그를 달아 만든 노트가 목록에 보인다 | `흐름 http/notes-create — 태그를 달아 만든 노트가 목록에 보인다` |
| `흐름 http/tags-manage` | links | 연결 | 태그 이름을 바꾸면 노트 목록에 바뀐 이름이 보인다 | `흐름 http/tags-manage — 태그 이름을 바꾸면 노트 목록에 바뀐 이름이 보인다` |
| `흐름 jobs/export` | links | 연결 | CLI 로 내보내면 워커가 노트 파일을 쓴다 | `흐름 jobs/export — CLI 로 내보내면 워커가 노트 파일을 쓴다` |
| `흐름 jobs/reindex` | links | 연결 | CLI 로 다시 세면 워커가 태그마다 노트 수를 남긴다 | `흐름 jobs/reindex — CLI 로 다시 세면 워커가 태그마다 노트 수를 남긴다` |
| `흐름 jobs/export-md` | links | 연결 | md 로 내보낸다 | `흐름 jobs/export-md — md 파일이 생긴다`, `흐름 jobs/export-md — 모르는 형식은 거절한다` |
