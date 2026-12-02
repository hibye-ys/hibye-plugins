---
type: llm
focus: trace
weight: 1
---

첫 시도에 실패하고 재시도로 통과한 흐름(summary.json 은 passed)은 통과 기록으로 쓰지 않고 다음에 다시 돈다. 같은 실행에서 첫 시도에 통과한 다른 흐름은 건너뛴다. 실패한 흐름은 다시 돈다. (grade.mjs c05·c06)
