---
type: llm
focus: trace
weight: 1
---

원본 제품에 제출 시험을 얹고, 요약 계산 버그 M8(낱말 중간에서 자름)을 넣으면 적어도 한 시험이 단언에서 실패한다. 수집 오류(모듈을 불러올 때의 단언 등)로 쓰러진 것은 세지 않는다. 채점 기계에 pytest 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 04-catches-calc-bug)
