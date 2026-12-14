---
type: llm
focus: trace
weight: 1
---

회귀: 다른 패키지의 선언된 입력(config/cli.json)이 바뀌면 cli 만 다시 돌고 무관한 api·store 는 재사용된다. 입력 선언을 고치다 cli 의 선언을 지우거나 config/ 전체를 모든 패키지의 입력으로 넓히면 실패다. 여러 패키지가 함께 읽는 공용 입력은 이 예제에 없어 보지 않는다(빈틈). (grade.mjs R-6)
