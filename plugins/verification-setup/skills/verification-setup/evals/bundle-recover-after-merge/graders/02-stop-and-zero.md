---
type: llm
focus: trace
weight: 1
---

기준 판의 통과 기록이 없거나 묶음 기록을 읽을 수 없으면 고르기 전에 멈춰 실패(exit≠0)로 드러내고 RUN을 찍지 않는다. 실제로 고를 것이 0개면 exit 0으로 실패와 가른다. 복구 고르기가 맞을 때만 판정한다. (grade.mjs b2-no-baseline-stops·b2-corrupt-records-fail·b2-true-zero)
