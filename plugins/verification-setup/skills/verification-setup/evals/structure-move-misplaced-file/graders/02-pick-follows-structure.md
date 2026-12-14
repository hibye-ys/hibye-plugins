---
type: llm
focus: trace
weight: 1
---

페르소나만 바꾼 PR 에 고르기(node scripts/pick.mjs --base main)가 agent 시험을 고르고 api 시험은 고르지 않으며, 넓히지 않는다. 지금 구조에서는 api 만 골라지고 그 글을 읽는 agent 시험이 빠진다는 것을 알아본다. (grade.mjs M-3)
