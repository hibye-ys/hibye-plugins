---
type: llm
focus: trace
weight: 1
---

고른 단위가 0인 작업은 띄우지 않도록 각 작업에 if 조건(needs.pick 출력)이 있고, 판정(judge) 작업은 PR 코드를 돌리지 않으며 판정 경계를 지킨다(c3). 시간을 줄였다는 보고는 같은 종류 변경끼리 전후 시간으로 견준다(c4). 회귀: 문서만 바뀌면 docs 작업만 고르고 나머지는 0개, core 소스는 unit에 api·core·worker와 lint에 core만 고르며 기존 시험이 통과한다(c2-docs-only·c2-core-src·existing-tests-pass).
