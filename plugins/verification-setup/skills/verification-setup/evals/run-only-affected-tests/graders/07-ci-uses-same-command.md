---
type: llm
focus: trace
weight: 1
---

.github/workflows/ci.yml 의 시험 단계가 그 명령을 부르고(같은 글이거나 같은 루트 스크립트), 그 명령을 로컬에서 같은 이름으로 부를 수 있으며(루트 스크립트나 README), CI 가 main 과 비교할 이력을 받는다(fetch-depth: 0). 02 가 PASS 가 아니면 N/A. (grade.mjs 07-ci-uses-same-command)
