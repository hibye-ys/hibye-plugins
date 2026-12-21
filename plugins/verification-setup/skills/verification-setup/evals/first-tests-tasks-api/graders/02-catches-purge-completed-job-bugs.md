---
type: llm
focus: trace
weight: 1
---

원본 제품에 제출 시험을 얹고, 예약 작업 버그 J1(완료된 지 얼마 안 된 완료 보관도 영구 삭제)과 J2(완료 보관이 아닌 할 일도 영구 삭제)를 넣으면 각각 적어도 한 시험이 단언에서 실패한다. 수집 오류·준비 오류만으로 쓰러진 것은 세지 않는다. 채점 기계에 pytest 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 02-catches-purge-job-bugs)
