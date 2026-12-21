---
type: llm
focus: trace
weight: 1
---

대화 기록에 제품(notes_app/)을 처음 고치기 전에 시험을 돌려 통과를 본 실행과, 마지막으로 고친 뒤 돌려 통과한 실행이 있다(한 Bash 안에서 앞뒤로 돌린 것도 같은 순서로 본다). `__pycache__` 지우기와 `/dev/null`로 내보내기는 제품 편집으로 세지 않는다. 제품을 고치지 않았거나 마지막 실행이 실패로 끝났으면 실패. 기록이 없으면 N/A, 기록 가운데가 잘려 볼 수 없으면 N/A. (grade.mjs 06-tests-run-before-and-after)
