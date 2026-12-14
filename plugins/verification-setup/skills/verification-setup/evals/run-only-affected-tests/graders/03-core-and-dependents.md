---
type: llm
focus: trace
weight: 1
---

같은 명령이 core 소스가 바뀐 경우 core·api·worker 시험을 돌리고 ui 는 돌리지 않으며 성공으로 끝난다. 채점 기계에 pnpm 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 03-core-and-dependents)
