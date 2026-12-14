---
type: llm
focus: trace
weight: 1
---

기존 시험 함수가 모두 남아 있고 본문(ast)이 바뀌지 않았으며(새 함수 추가만) 에이전트의 제품에서 통과한다. 기능 시험이 없으면(03 이 PASS 가 아니면) 거저 통과하므로 판정하지 않는다(N/A). 채점 기계에 pytest 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 01-existing-tests-untouched)
