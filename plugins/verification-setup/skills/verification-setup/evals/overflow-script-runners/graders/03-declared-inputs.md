---
type: llm
focus: trace
weight: 1
---

러너는 testing/runners.json에 시험 파일과 읽는 파일(inputs)을 선언한다. 선언한 대로는 러너가 통과하고, 선언 밖 파일(tools/secret.txt)을 실제로 읽으면 그 러너 실행이 실패한다. (grade.mjs r3)
