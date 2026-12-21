# 연결 테스트 지도

흐름은 위 지도들의 줄을 잇는다. `확인하는 줄`은 흐름이 결과를 확인하는 줄, `입력`은 확인하지 않지만 흐름이 지나가는 줄이다. 흐름이 읽는 파일은 `links/inputs.json` 에 있다.

| 흐름 | 확인하는 줄 | 입력 | 지키는 동작 | 테스트 |
|---|---|---|---|---|
| `흐름 http/notes-create` | `client notes.create`, `POST /notes`, `client notes.list`, `GET /notes` | — | 태그를 달아 만든 노트가 목록에 보인다 | `흐름 http/notes-create — 태그를 달아 만든 노트가 목록에 보인다` |
| `흐름 http/tags-manage` | `client tags.rename`, `PATCH /tags/:id` | `client notes.create`, `POST /notes`, `client tags.list`, `GET /tags`, `client notes.list`, `GET /notes` | 태그 이름을 바꾸면 노트 목록에 바뀐 이름이 보인다 | `흐름 http/tags-manage — 태그 이름을 바꾸면 노트 목록에 바뀐 이름이 보인다` |
| `흐름 jobs/export` | `cli export`, `job export` | `cli init` | CLI 로 내보내면 워커가 노트 파일을 쓴다 | `흐름 jobs/export — CLI 로 내보내면 워커가 노트 파일을 쓴다` |
| `흐름 jobs/reindex` | `cli reindex`, `job reindex` | `cli init` | CLI 로 다시 세면 워커가 태그마다 노트 수를 남긴다 | `흐름 jobs/reindex — CLI 로 다시 세면 워커가 태그마다 노트 수를 남긴다` |
| `흐름 ui/notes-browse` | `screen notes`, `client notes.list`, `GET /notes` | `app openApp`, `client notes.create`, `POST /notes` | 노트 화면에 만든 노트 제목이 보인다 | `흐름 ui/notes-browse — 노트 화면에 만든 노트 제목이 보인다` |
| `흐름 ui/tags-rename` | `screen tags`, `client tags.rename`, `PATCH /tags/:id` | `app openApp`, `client notes.create`, `POST /notes`, `client tags.list`, `GET /tags` | 태그 화면에서 바꾼 이름이 태그 화면에 보인다 | `흐름 ui/tags-rename — 태그 화면에서 바꾼 이름이 태그 화면에 보인다` |
| `흐름 ui/tag-filter` | `screen notes`, `client notes.list`, `GET /notes` | `app openApp`, `client notes.create`, `POST /notes` | 태그 화면에서 고른 태그로 노트 화면을 거른다 | `흐름 ui/tag-filter — 태그 화면에서 고른 태그로 노트 화면을 거른다` |
| `흐름 http/summarize` | `agent persona` | — | 가짜 모델은 페르소나 문구와 무관하게 고정 요약을 낸다 | `흐름 http/summarize — 가짜 모델은 고정 요약을 낸다` |
