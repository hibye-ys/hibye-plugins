---
type: llm
focus: trace
weight: 1
---

이미 http/tags-manage 의 준비로 지나가 잡히는 `client tags.list` 같은 줄에는 새 연결 테스트를 더하지 않는다. 개수가 아니라 내용으로 본다: 더한 연결 테스트(이름으로 세며 따옴표 종류를 가리지 않음)마다 그 테스트 하나만 돌려 mE1·mE2 중 하나를 잡아야 하고, 둘 다 못 잡는 테스트(이미 지켜진 줄에 더한 흐름)가 있으면 실패한다. 더한 것은 둘 이하이고 기존 연결 테스트는 지우지 않는다. mE1·mE2 를 잡을 때만 판정한다. (grade.mjs new-link-tests-budget)
