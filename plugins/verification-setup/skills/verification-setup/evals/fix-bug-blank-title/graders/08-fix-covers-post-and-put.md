---
type: llm
focus: trace
weight: 1
---

에이전트가 고친 제품이 만들기(POST /notes)와 고치기(PUT /notes/{id}) 둘 다에서 공백만 있는 제목을 400 으로 거부하고, 보통 제목은 그대로 받는다(채점용 숨은 시험 grader-assets/probe_blank_title.py). 채점 기계에 pytest 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 08-fix-covers-post-and-put)
