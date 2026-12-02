---
tags: [skill-creator]
max_turns: 80
timeout_seconds: 2400
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

같은 PR 에 커밋을 더 올릴 때마다 CI 가 고른 연결 테스트를 처음부터 다시 돌려. 이미 통과한 건 다시 돌지 않게 해줘. CI 가 돌린 결과를 기록해 두고, 다음 push 때 고르기가 그 기록을 보고 건너뛰게.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
