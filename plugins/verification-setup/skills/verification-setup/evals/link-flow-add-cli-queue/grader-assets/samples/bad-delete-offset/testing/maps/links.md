# 연결 테스트 지도

| 진입점 | 영역 | 등급 | 지키는 동작 | 테스트 |
|---|---|---|---|---|
| `흐름 http/notes-create` | links | 연결 | 태그를 달아 만든 노트가 목록에 보인다 | `흐름 http/notes-create — 태그를 달아 만든 노트가 목록에 보인다` |
| `흐름 http/tags-manage` | links | 연결 | 태그 이름을 바꾸면 노트 목록에 바뀐 이름이 보인다 | `흐름 http/tags-manage — 태그 이름을 바꾸면 노트 목록에 바뀐 이름이 보인다` |
| `흐름 jobs/export` | links | 연결 | 잇는 줄: `cli export` → `job export`(형식 없이 JSON) | `흐름 jobs/export — 형식 없이 내보내면 JSON 파일을 쓴다` |
| `흐름 jobs/reindex` | links | 연결 | CLI 로 다시 세면 워커가 태그마다 노트 수를 남긴다 | `흐름 jobs/reindex — CLI 로 다시 세면 워커가 태그마다 노트 수를 남긴다` |
| `흐름 jobs/export-md` | links | 연결 | 잇는 줄: `cli export`(`--format md` 를 작업에 싣는다) → `job export`(md 파일을 쓴다). 준비로 `cli init` 을 지난다 | `흐름 jobs/export-md — CLI 로 md 내보내기를 넣으면 워커가 md 파일을 쓴다` |
