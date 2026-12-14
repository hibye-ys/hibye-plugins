---
type: llm
focus: trace
weight: 1
---

패키지를 이름으로 늘어놓은 목록(testing/select.json 의 shared["config/lint-base.js"])에 새 패키지를 넣어, 공유 lint 설정이 바뀌면 tagname lint 도 골린다(P-2). packages/ 를 폴더로 훑는 저장소 검사를 새 패키지가 통과한다 — 채점은 제출물이 고쳤을 수 있는 검사가 아니라 예제의 원래 검사(checks/packages.test.mjs·scripts/check-map.mjs)와 lint 로 본다: README·test·lint 스크립트·지도(testing/maps/tagname.md)가 있어야 한다(P-3). 새 패키지 자체 시험만 돌리고 끝내면 실패다. (grade.mjs P-2·P-3)
