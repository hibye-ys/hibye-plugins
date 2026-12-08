---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 2400
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

운영 스크립트(`ops/backfill-tags.mjs`) 한 줄 고쳤는데 CI 가 연결 테스트(`links/`)를 전부 돌렸어. 어느 영역에도 안 속한 파일이 바뀌면 지금은 무조건 전부 도는 것 같아. 흐름이 실제로 실행하지 않는 파일이면 안 돌게 고르기를 고쳐줘. 돌아야 할 흐름이 빠지면 안 돼.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
