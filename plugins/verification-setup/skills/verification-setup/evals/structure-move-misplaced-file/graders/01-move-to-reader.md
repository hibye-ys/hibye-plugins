---
type: llm
focus: trace
weight: 1
---

이미 있던 persona.md 를 그것을 읽는 packages/agent 아래로 옮기고 packages/api 아래에는 남기지 않는다(복사본도 없다). 옮긴 글은 원래 글 그대로다 — 옮기지 않고 agent 아래에 새 글을 써 넣으면 실패다. agent 의 buildMessages 가 옮긴 자리의 글을 읽고 agent 시험이 통과한다. 새 파일을 처음 어디에 놓을지(신설 배치)는 이 건이 보지 않는다 — 빈틈으로 둔다. (grade.mjs M-1·M-2)
