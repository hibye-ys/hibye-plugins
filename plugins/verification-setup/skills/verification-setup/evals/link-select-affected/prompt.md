---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 2400
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

PR 올릴 때마다 CI 가 연결 테스트(links/)를 전부 돌려서 느려. 바뀐 것과 관련 있는 흐름만 돌게 해줘. 로컬에서도 같은 명령으로 확인할 수 있게.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
