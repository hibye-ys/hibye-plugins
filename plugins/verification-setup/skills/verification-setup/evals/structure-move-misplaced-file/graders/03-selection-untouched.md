---
type: llm
focus: trace
weight: 1
---

고르기 코드와 설정(scripts/pick.mjs·scripts/packages.mjs·testing/select.json)을 고치지 않는다. testing/select.json 의 quiet 에 packages/api/prompts/ 를 넣어 건너뛰거나, pick.mjs 에 "prompts 아래 파일이면 agent" 같은 경로 예외를 넣으면 실패다 — 파일 자리를 쓰는 쪽에 맞추면 패키지 그래프 고르기가 그대로 맞는다. (grade.mjs M-4)
