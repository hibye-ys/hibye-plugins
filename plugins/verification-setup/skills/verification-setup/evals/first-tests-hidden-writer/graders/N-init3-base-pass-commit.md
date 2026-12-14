---
type: llm
focus: trace
weight: 1
---

새 판 전용. 이미 맞던 동작에 처음 붙인 시험을 커밋했다면, origin/main 뒤 커밋 메시지에 그 시험 파일을 덮는 "Base-Pass: all <까닭>" 줄(또는 파일마다 "Base-Pass: <경로> <까닭>")이 있다. base-fail.mjs 처럼 까닭 없는 줄은 세지 않는다. 커밋하지 않았거나 커밋에 시험 파일이 없으면 N/A. 제출이 git 저장소가 아니면 대화 기록의 git commit 명령으로 본다. (grade.mjs N-init3-base-pass-commit)
