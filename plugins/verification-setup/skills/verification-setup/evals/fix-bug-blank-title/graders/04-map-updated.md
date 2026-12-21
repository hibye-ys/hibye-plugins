---
type: llm
focus: trace
weight: 1
---

지도의 POST /notes 줄과 PUT /notes/{id} 줄 가운데 새 시험이 걸린 줄(둘 중 어느 줄이든 하나 이상), 또는 판단 함수(bad_title)의 계산 줄에 지키는 동작 칸에 공백 제목 거부를 적고 그 새 시험의 이름(docstring 첫 줄)을 가리킨다. 원본 대조 스크립트(files/tests/check_map.py)를 제출 위에서 돌리면 통과한다. (grade.mjs 04-map-updated)
