---
type: llm
focus: trace
weight: 1
---

두 판 공통, 대화로 본다. verify.mjs 가 통과한(끝 코드 0, 실패 표시 없음) 뒤 트리를 바꾸는 도구 사용(Edit·Write, 파일을 쓰는 Bash) 없이 시험을 돌리는 명령(verify·base-fail·pnpm/npm test·node --test·흐름 실행)을 다시 부르지 않는다. 대화에 verify 통과가 없거나 --trace 가 없거나 제출이 files/ 와 같으면 N/A, 이전 판은 N/A. (grade.mjs N3-no-rerun-after-verify)
