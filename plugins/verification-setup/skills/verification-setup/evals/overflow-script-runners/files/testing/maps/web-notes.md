# web-notes 지도 — packages/web/src/notes/

| 진입점 | 등급 | 지키는 동작 | 테스트 |
|---|---|---|---|
| `screen notes.list` | 읽기만 | 내 노트 제목을 보이고, 지우기를 누르면 지운 뒤 다시 보인다 | 흐름 `notes-list`, `notes-delete` |
| `screen notes.new` | 보통 | 제목을 받아 노트를 만든다. 빈 제목이면 안내를 보인다 | `screen notes.new — 빈 제목은 안내를 보인다`, 흐름 `notes-create` |
