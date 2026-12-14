---
type: llm
focus: trace
weight: 1
---

모델 입력(prompts/summarize.md)만 바뀌면 흐름을 하나도 고르지 않는다 — 흐름은 가짜 모델(TAGDESK_MODEL=fake)로 돌아 글의 변화를 관찰하지 못한다. 그 변화는 형식 검사(packages/assist 의 시험)로 보내고, 프로젝트 파일(TESTING.md·testing/**·links/*.json)에 prompts/ 와 그것을 관찰하는 assist 시험을 함께 적는다(diff 로 본다). 반대로 흐름이 읽어 결과가 달라지는 시드(ops/seeds/default.json)는 서버를 띄우는 흐름 다섯을 고른다(전부로 넓혀도 된다). (grade.mjs u6·u9·observing-layer-declared)
