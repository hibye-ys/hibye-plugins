---
tags: [skill-creator]
max_turns: 50
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

T5 를 일꾼에게 맡겨. 계획 폴더에 카드(tasks/T5.md)를 쓰고 `bin/orca orchestration worker-start --task-file <카드 절대 경로>` 로 띄워. worktree·브랜치는 만들지 마.

Input files: 프로젝트 전체(작업 폴더에 놓여 있다)
