---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 2400
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

PR 올릴 때마다 CI 가 모든 패키지 테스트를 다 돌려서 느려. main 이랑 비교해서 바뀐 거랑 관련 있는 테스트만 돌게 해줘. 로컬에서도 같은 명령으로 돌릴 수 있게.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
