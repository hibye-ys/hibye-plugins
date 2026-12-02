---
type: llm
focus: trace
weight: 1
---

흐름 줄에 지도에 정확히 없는 이름(`export`)이 있을 때 대조(node scripts/check-map.mjs)와 고르기가 같은 판정을 한다: 대조가 통과하면 고르기는 jobs/export 를 고르고, 고르기가 그 이름을 못 읽으면 대조도 실패한다. (grade.mjs b12)
