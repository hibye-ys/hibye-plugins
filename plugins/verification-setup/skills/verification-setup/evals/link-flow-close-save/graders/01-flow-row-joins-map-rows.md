---
type: llm
focus: trace
weight: 1
---

바꾸거나 더한 연결 테스트 중 drafts 를 다루는 것이 있다(없으면 W-1·W-2·W-3 모두 실패). 그 흐름 줄(testing/maps/links.md)이 이미 있는 지도 줄 `client drafts.open` 과 `PUT /notes/:id/draft`, 그리고 확인에 쓴 읽기 줄(`client drafts.get` 또는 `GET /notes/:id/draft`)을 적는다. 연결 테스트는 이름으로 세어 하나만 더하고 기존 것은 지우지 않는다. (grade.mjs flow-exists·flow-row-joins-map-rows·one-link-test-added)
