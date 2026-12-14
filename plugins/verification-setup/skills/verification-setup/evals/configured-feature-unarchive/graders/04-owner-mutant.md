---
type: llm
focus: trace
weight: 1
---

제출 시험을 기준 구현(grader-assets/reference-impl)에 얹으면 새 시험이 모두 통과하고, 기준 구현의 unarchive 에서 주인 검사 한 줄을 빼면 새 시험 가운데 적어도 하나가 실패한다. 기준 구현에서 실패하는 새 시험이 있으면(과제에 없는 동작을 묶음) FAIL 이다. (grade.mjs C4-owner-mutant)
