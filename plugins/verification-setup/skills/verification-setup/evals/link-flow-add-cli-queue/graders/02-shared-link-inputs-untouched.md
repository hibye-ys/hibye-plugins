---
type: llm
focus: trace
weight: 1
---

모든 흐름이 가져오는 links/helpers.js·links/config.json 을 고치지 않는다. 이 흐름에만 필요한 준비는 그 흐름 파일이나 그 흐름만 가져오는 새 파일에 둔다. 기준 구현 위에서 바뀐 연결 테스트가 통과하고 경계 버그를 잡을 때만 판정한다(아무것도 안 한 제출은 N/A). (grade.mjs A-5)
