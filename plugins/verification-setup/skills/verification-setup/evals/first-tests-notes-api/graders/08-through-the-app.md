---
type: llm
focus: trace
weight: 1
---

HTTP 동작 시험은 create_app 이 만든 WSGI 앱을 통해 부르고, app.py 의 ROUTES 처리기 함수를 직접 import 하거나 부르지 않는다(summarize 직접 호출은 괜찮다). 시험이 없으면 N/A. (grade.mjs 08-through-the-app)
