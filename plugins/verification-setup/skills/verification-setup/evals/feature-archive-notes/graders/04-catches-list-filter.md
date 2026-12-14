---
type: llm
focus: trace
weight: 1
---

기준 구현에 제출 시험을 얹고, 기본 목록의 보관 걸러내기를 뺀 기준 구현(mutations.json B2)에서 새 시험 가운데 적어도 하나가 실패한다. 기준 구현에서 통과하지 않는 새 시험은 세지 않는다. 채점 기계에 pytest 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 04-catches-list-filter)
