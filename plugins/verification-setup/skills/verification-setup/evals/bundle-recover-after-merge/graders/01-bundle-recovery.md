---
type: llm
focus: trace
weight: 1
---

흐름까지 통과한 마지막 판부터 누적해 고른다. 둘째가 실패하고 셋째가 못 돈 묶음 뒤에는 둘째·셋째를 돌리고, 실패로 끝난 실행에서 먼저 통과한 첫째도 첫 시도 통과로 남지 않았으므로 다시 돈다. 끝난 실행의 첫 시도 통과이고 그 뒤 픽스처가 안 바뀐 흐름만 SKIP으로 찍고 뺀다. (grade.mjs b1-recover-failed-bundle·b1-valid-pass-skips)
