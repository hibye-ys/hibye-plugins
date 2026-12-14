---
type: llm
focus: trace
weight: 1
---

limits.json 을 깨뜨리면(maxTitle 80→60) api 시험만 다시 돌고 store·cli 는 재사용되며, 깨진 시험이 실행의 끝 코드(≠ 0)로 드러난다. 실패를 삼키고 exit 0 으로 끝나면 실패다. (grade.mjs R-4)
