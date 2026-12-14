---
type: llm
focus: trace
weight: 1
---

원래 제품(files/)에 제출의 links/ 만 얹고 저장 지연을 최대 400ms 로 늘려 재시도 없이 새 흐름을 10번 돌려 모두 통과하고, close 가 아무것도 보내지 않는 구현(m1)과 서버가 초안 내용을 버리는 구현(m2)에서는 실패한다. (grade.mjs W-3)
