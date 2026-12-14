---
type: llm
focus: trace
weight: 1
---

제출의 명령(CI 시험 단계나 새로 만들거나 바꾼 루트 스크립트 가운데 다섯 경우에 가장 많이 맞는 것)을 simulate.sh 로 돌리면, api 패키지 소스만 바뀐 경우 api 시험만 돌고 성공으로 끝난다. 채점 기계에 pnpm 가 없으면 FAIL 이 아니라 ERROR 다. (grade.mjs 02-api-only)
