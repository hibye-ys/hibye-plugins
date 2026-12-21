---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 2400
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

PR이 너무 느려. billing 모듈 두 파일만 고쳤는데도 CI가 30분 걸렸어. 왜 오래 걸리는지 진단하고, 바뀐 모듈과 그것에 닿는 모듈만 골라 돌리게 고쳐줘. 바뀐 모듈을 넘기면 돌릴 모듈을 한 줄에 하나씩 찍는 `scripts/pick-modules.sh <바뀐 모듈>` 도 있게 해줘. 스테이징은 유지해줘. 진단이랑 바꾼 내용은 DIAGNOSIS.md 에 남겨줘.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
