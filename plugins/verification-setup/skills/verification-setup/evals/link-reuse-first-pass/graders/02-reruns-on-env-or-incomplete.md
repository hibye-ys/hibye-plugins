---
type: llm
focus: trace
weight: 1
---

기록을 쓰지 않고 다시 도는 때: 기록한 실행의 node 버전이 지금과 다를 때(c03), 끝나지 않은(interrupted) 실행일 때 — 그 실행에서 먼저 통과한 흐름도 다시 돈다(c04), 기록 뒤 잠금 파일(pnpm-lock.yaml)이 바뀌었을 때(c10), 모든 흐름이 쓰는 시험 도구(links/helpers.js)가 바뀌었을 때(c11). 재사용을 아예 하지 않으면 거저 통과하므로 C-1 이 통과할 때만 판정한다(아니면 N/A). (grade.mjs c03·c04·c10·c11)
