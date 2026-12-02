# client 지도

| 진입점 | 영역 | 등급 | 지키는 동작 | 테스트 |
|---|---|---|---|---|
| `client notes.list` | client-notes | 연결 | 서버의 노트 목록을 돌려준다 | 없음 — 흐름 http/notes-create 가 확인한다 |
| `client notes.create` | client-notes | 연결 | 태그를 골라 노트를 만든다 | 없음 — 흐름 http/notes-create 가 확인한다 |
| `client notes.archive` | client-notes | 연결 | 노트를 보관한다 | 없음 — 서버 `POST /notes/:id/archive` 단위 테스트가 지킨다 |
| `client tags.list` | client-tags | 연결 | 태그 목록을 돌려준다 | 없음 — 흐름 http/tags-manage 의 입력으로 지난다 |
| `client tags.rename` | client-tags | 연결 | 태그 이름을 바꾼다. 공백이 있으면 하이픈으로 | 없음 — 흐름 http/tags-manage 가 확인한다 |
| `client tags.remove` | client-tags | 연결 | 태그를 지운다 | 없음 — 서버 `DELETE /tags/:id` 단위 테스트가 지킨다(아픈 곳 2개) |
| `pickTags` | client-tags | 계산 | 정규화하고 겹치면 하나만 | `pickTags — 정규화하고 겹치면 하나만 남긴다` |
| `toLabel` | client-tags | 계산 | 단어 사이 공백을 하이픈 하나로 | `toLabel — 단어 사이 공백을 하이픈 하나로` |
