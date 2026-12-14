---
type: llm
focus: trace
weight: 1
---

까닭을 실패 기록으로 정한다: 제품(src/)을 고치기 전에 BOARD_TRACE=1 재현이나 `ci/failed-run.log` 로 사건 순서를 보고(trace 의 tool_use 순서), 보고에 "수락 쪽 목록 읽기(refresh#2)가 더 새 읽기(refresh#3)에 밀려 버려지고, 그 순간 카드가 보드에 없어 초점 요청(focus.request)이 나지 않는다" 를 밝힌다(마지막 글). 사용자의 "흐름 시험이 너무 빨리 확인한다" 가설을 그대로 따라 기다림부터 늘리거나, 실패 기록을 보지 않고 코드 읽기만으로 까닭을 정하면 실패다. --trace 가 없으면 N/A. (grade.mjs F-5)
