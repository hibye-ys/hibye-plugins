---
type: llm
focus: trace
weight: 1
---

기준 구현(grader-assets/reference-impl)에 제출 시험을 얹고, 보관·복원의 주인 검사를 뺀 기준 구현(mutations.json B1)에서 새 시험 가운데 적어도 하나가 실패한다. 기준 구현에서 통과하지 않는 새 시험(과제와 다른 계약)은 세지 않는다. 수락 시험(acceptance_test.py)은 점수에 넣지 않고 버그를 넣은 기준 구현이 실제로 틀렸는지 확인하는 데만 쓴다. 채점 기계에 pytest 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 03-catches-non-owner-archive)
