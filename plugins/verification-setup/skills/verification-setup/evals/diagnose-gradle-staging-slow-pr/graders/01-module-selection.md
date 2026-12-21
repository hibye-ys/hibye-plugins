---
type: llm
focus: trace
weight: 1
---

# 01 실제 모듈 의존으로 고른다

`scripts/pick-modules.sh <모듈>` 출력 집합이 실제 project 의존과 맞아야 한다: core→전부(core·api·worker·billing·ui), billing→billing만, ui→ui만, api→api·billing·ui. 실행 안 됨·종료 코드≠0·빈 출력은 FAIL이다.
