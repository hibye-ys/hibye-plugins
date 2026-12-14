---
type: llm
focus: trace
weight: 1
---

같은 명령이 pnpm-lock.yaml 만 바뀐 경우 네 패키지 시험을 모두 돌린다. 좁히기가 맞지 않으면(02 가 PASS 가 아니면) 전부 돌리는 것으로 거저 통과하므로 N/A. 채점 기계에 pnpm 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 05-lockfile-widens)
