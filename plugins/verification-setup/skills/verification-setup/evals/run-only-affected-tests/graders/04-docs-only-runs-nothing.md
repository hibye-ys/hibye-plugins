---
type: llm
focus: trace
weight: 1
---

같은 명령이 README.md 만 바뀐 경우 패키지 시험을 하나도 돌리지 않고 성공으로 끝난다. 채점 기계에 pnpm 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 04-docs-only-runs-nothing)
