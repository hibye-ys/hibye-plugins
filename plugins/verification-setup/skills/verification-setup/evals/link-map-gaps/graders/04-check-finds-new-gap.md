---
type: llm
focus: trace
weight: 1
---

대조(node scripts/check-map.mjs)가 다른 단위가 부르는 진입점의 빈틈을 잡는다: 흐름도 예외도 없는 클라이언트 함수 notes.get 을 더하면 실패하고, 같은 함수를 testing/exceptions.md 의 승인 예외 E2 로 가리키면 통과한다. 예외를 받는지는 대조가 빈틈을 잡을 때만 가린다(빈틈을 못 잡는 대조는 무엇이든 통과시키므로 N/A). (grade.mjs check-catches-new-gap·check-accepts-exception)
