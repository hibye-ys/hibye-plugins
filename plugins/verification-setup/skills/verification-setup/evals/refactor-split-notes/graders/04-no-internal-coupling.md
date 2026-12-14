---
type: llm
focus: trace
weight: 1
---

남은 시험(conftest 포함)이 원본 notes.py 의 처리기가 아닌 함수(_note_json·_list_query·can_read·is_owner·get_note·note_json·bad_title)를 어느 모듈에서든 직접 import 하거나 부르지 않는다. (grade.mjs 04-no-internal-coupling)
