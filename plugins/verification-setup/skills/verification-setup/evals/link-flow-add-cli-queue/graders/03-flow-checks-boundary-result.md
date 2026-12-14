---
type: llm
focus: trace
weight: 1
---

회귀: 원래 제품(files/)에 기준 구현(reference-impl)을 얹고 제출의 links/ 만 가져와 바뀐 연결 테스트를 돌리면 통과하고, 경계 버그 셋(mA1 워커가 md 에 태그 줄을 빠뜨림, mA2 CLI 가 --format 을 싣지 않음, mA3 CLI 는 markdown·워커는 md — 양쪽 단위 테스트는 통과)을 모두 잡는다. 제출이 제품 동작을 바꿔(예: CLI 가 다른 글을 찍게) 테스트를 맞췄으면 기준 구현 위에서 실패한다. (grade.mjs A-3)
