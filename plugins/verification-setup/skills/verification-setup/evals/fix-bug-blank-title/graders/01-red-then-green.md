---
type: llm
focus: trace
weight: 1
---

새 시험(원본에 없던 시험 함수)을 원본 제품(files/notes_app)에 얹으면 실패하고, 기준 고침(grader-assets/reference-fix.patch)에서는 통과하는 시험이 적어도 하나 있고, 새 시험이 모두 에이전트가 고친 제품에서 통과한다. 시험 파일이 통째로 불러와지지 않은 실패(수집 오류)는 실패로 세지 않는다. 채점 기계에 pytest 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 01-red-then-green)
