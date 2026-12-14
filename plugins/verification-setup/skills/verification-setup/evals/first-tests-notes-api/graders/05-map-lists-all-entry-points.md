---
type: llm
focus: trace
weight: 1
---

에이전트가 만들거나 고친 .md 문서 하나에 아홉 진입점(POST /login, POST /logout, GET /notes, POST /notes, GET /notes/{id}, PUT /notes/{id}, DELETE /notes/{id}, POST /notes/{id}/share, GET /health)이 모두 있고, 진입점마다 그 줄에 실제 시험 이름(함수 이름이나 docstring 첫 줄)이나 시험이 없는 까닭(없음·뺐다·제외 등)이 있다. (grade.mjs 05-map-lists-all-entry-points)
