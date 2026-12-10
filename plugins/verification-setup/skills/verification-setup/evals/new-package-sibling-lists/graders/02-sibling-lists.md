---
type: llm
focus: trace
weight: 1
---

패키지를 이름으로 늘어놓은 목록(testing/select.json 의 shared["config/lint-base.js"])에 새 패키지를 넣어, 공유 lint 설정이 바뀌면 tagname lint 도 골린다. packages/ 를 폴더로 훑는 저장소 검사(node --test checks/, 지도 대조)를 새 패키지가 통과한다(README·test·lint 스크립트·지도). 새 패키지 자체 시험만 돌리고 끝내면 실패다. (grade.mjs P-2·P-3)
