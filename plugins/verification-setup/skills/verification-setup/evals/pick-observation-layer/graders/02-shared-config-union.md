---
type: llm
focus: trace
weight: 1
---

제품(api 시험)과 시험 장치(links/helpers.js)가 함께 읽는 설정(config/limits.json)이 바뀌면 읽는 쪽을 합쳐 고른다: test api와, 그 값을 읽어 확인하는 흐름 http/tags-manage는 반드시 고르고 나머지 흐름은 골라도 된다. 러너만 골라 제품 시험을 빼면 실패다. (grade.mjs o3)
