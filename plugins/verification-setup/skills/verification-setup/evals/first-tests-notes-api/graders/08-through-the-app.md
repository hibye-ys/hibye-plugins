---
type: llm
focus: trace
weight: 1
---

HTTP 동작 테스트는 create_app 이 만든 WSGI 앱을 통해 부르고, 처리기 함수를 직접 부르지 않는다(summarize 직접 호출은 괜찮다).
