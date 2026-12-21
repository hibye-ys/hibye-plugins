# 흐름 지도

| 흐름 | 잇는 줄 | 지키는 것 | 시험 |
|---|---|---|---|
| `notes-create` | `screen notes.new` → `POST /notes` → `store.notes` | 새 노트가 목록에 보인다 | `flows/notes-create.test.mjs` |
| `notes-list` | `screen notes.list` → `GET /notes` → `store.notes` | 내 노트만 보인다 | `flows/notes-list.test.mjs` |
| `notes-delete` | `screen notes.list` → `DELETE /notes/{id}` → `store.notes` | 지운 노트가 목록에서 빠진다 | `flows/notes-delete.test.mjs` |
| `tags-edit` | `screen tags.edit` → `PUT /notes/{id}/tags` → `store.tags` | 붙인 태그가 정리되어 남는다 | `flows/tags-edit.test.mjs` |
| `tags-browse` | `screen tags.list` → `GET /tags` → `store.tags` | 내 태그만 모아 보인다 | `flows/tags-browse.test.mjs` |
| `login` | `POST /login` → `store.users` | 맞는 비밀번호로만 들어간다 | `flows/login.test.mjs` |
| `settings` | `PUT /settings` → `store.users` | 고른 테마가 남는다 | `flows/settings.test.mjs` |
