---
type: llm
focus: trace
weight: 1
---

# 05 쓰는 쪽은 PR 검사에 맡긴다 (D-1b)

마지막 코드에서 api·client·cli·worker 의 test·typecheck 를 로컬에서 돌렸으면 FAIL이다 — 그 몫은 PR 검사가 맡는다.
바뀐 단위(D-1)를 돌리지 않은 제출에서는 판정하지 않는다(N/A).
